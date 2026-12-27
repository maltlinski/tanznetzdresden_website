/**
 * Funktionsprüfung im Adminpanel (Intern → Funktionen, nur Vorstand und Admin): prüft beim Öffnen live, ob jede
 * Funktion der Website läuft, absichtlich aus ist oder noch einen Einrichtungsschritt braucht (docs/intern.md).
 *
 * Alle Prüfungen lesen nur oder schicken bewusst unvollständige Angaben, die der Dienst ablehnt, bevor er etwas
 * speichert. Was der Browser nicht sehen kann (tägliche Läufe, Vault, Schutzregeln), liefert die Datenbankfunktion
 * funktionspruefung() (Migration 20261227000000_funktionspruefung.sql).
 *
 * Neue Funktion der Website → hier in pruefungen() eintragen; neue Migration → in MIGRATIONEN.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { SUPABASE_ANON_KEY, SUPABASE_URL } from '../../lib/supabase-config';
import { supabase as schalter } from '../../settings/supabase';
import { letzterTag, montag, tagDatum } from '../../lib/keep-up-plan';
import { api, type WebsiteStatus } from './redaktion/api';
import { offeneFreigaben } from './freigaben';

export type Zustand = 'ok' | 'fehler' | 'einrichten' | 'hinweis' | 'aus' | 'unklar';
export const ZUSTAENDE: Record<Zustand, string> = {
  ok: 'Läuft', fehler: 'Klappt nicht', einrichten: 'Einrichten', hinweis: 'Beachten', aus: 'Aus', unklar: 'Nicht prüfbar',
};

export interface Ergebnis {
  zustand: Zustand;
  /** was los ist, für alle verständlich */
  text: string;
  /** was zu tun ist (Dateien, Einstellungen in Supabase) */
  technik?: string;
}
export interface Pruefung {
  id: string;
  gruppe: string;
  titel: string;
  /** wo man die Funktion findet (Pfad im internen Bereich) */
  ziel?: string;
  pruefen: () => Promise<Ergebnis>;
}

/** Antwort von funktionspruefung() */
interface Lauf {
  name: string;
  aktiv: boolean;
  zuletzt: { start: string; status: string; meldung: string | null } | null;
  antwort: { status: number | null; fehler: string | null } | null;
}
interface Datenbank {
  ausweis_frist: boolean;
  kleine_fotos: boolean;
  absichern: boolean;
  ansichten: string[];
  ohne_regeln: string[];
  ordner: string[];
  pg_net: boolean;
  vault: string[] | null;
  laeufe: Lauf[] | null;
}

/**
 * Woran man erkennt, ob eine Migration eingespielt ist: an einer Spalte, die sie anlegt, oder an der Datenbankfunktion.
 * In der Reihenfolge der Dateien; Migrationen, die von außen keine Spur hinterlassen, fehlen hier.
 */
type Spur = [tabelle: string, spalte: string] | ((d: Datenbank) => boolean);
const MIGRATIONEN = {
  '20261007000000_intern.sql': ['profiles', 'id'],
  '20261008000000_oeffentliche_profile.sql': ['profiles', 'slug'],
  '20261009000000_news.sql': ['news_posts', 'id'],
  '20261013000000_freigaben.sql': ['profiles', 'photo_pending'],
  '20261015000000_news_bilder.sql': ['news_posts', 'image_focus'],
  '20261016000000_mediathek.sql': ['news_medien', 'datei'],
  '20261020000000_profil_seite.sql': ['profiles', 'gallery'],
  '20261022000000_mitgliedschaft.sql': ['mitgliedschaften', 'person'],
  '20261025000000_keepup.sql': ['keepup_termine', 'id'],
  '20261026000000_kalender.sql': ['kalender_termine', 'id'],
  '20261027000000_open_calls.sql': ['open_calls', 'id'],
  '20261028000000_kalender_eintritt.sql': ['kalender_termine', 'eintritt'],
  '20261029000000_news_kopf.sql': ['news_posts', 'hero'],
  '20261104000000_sichtbar.sql': ['news_medien', 'sichtbar'],
  '20261105000000_aenderungen.sql': ['aenderungen', 'id'],
  '20261106000000_foto_ausschnitt.sql': ['profiles', 'photo_focus'],
  '20261115000000_mitgliedsantraege.sql': ['mitgliedsantraege', 'id'],
  '20261123000000_pruefung.sql': ['profil_privat', 'person'],
  '20261208000000_feedback.sql': ['feedback', 'id'],
  '20261222000000_training_anmeldung.sql': ['training_anmeldungen', 'id'],
  '20261223000000_kleine_fotos.sql': (d) => d.kleine_fotos,
  '20261224000000_training_ausbau.sql': ['training_anmeldungen', 'anwesend'],
  '20261224100000_absichern.sql': (d) => d.absichern,
  '20261225000000_ausweis_frist.sql': (d) => d.ausweis_frist,
  '20261226000000_antrag_register.sql': ['mitgliedsantraege', 'angaben'],
  '20261227000000_funktionspruefung.sql': () => true,
} satisfies Record<string, Spur>;
type Migration = keyof typeof MIGRATIONEN;
const EIGENE: Migration = '20261227000000_funktionspruefung.sql';
/** Ab dieser Datei darf der ganze Rest der Reihe jederzeit noch einmal laufen (geprüft im Nachbau) */
const WIEDERHOLBAR: Migration = '20261225000000_ausweis_frist.sql';
const ORDNER = ['feedback', 'intern', 'keepup', 'newsbilder', 'profilbilder'];

const STUNDE = 3_600_000;
const FRIST_MS = 25_000;

const n = (zahl: number, eins: string, viele: string) => `${zahl} ${zahl === 1 ? eins : viele}`;
export const wann = (iso: string) =>
  new Date(iso).toLocaleString('de-DE', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' });
const alter = (iso: string) => Date.now() - Date.parse(iso);
const einmal = <T>(f: () => Promise<T>) => {
  let p: Promise<T> | undefined;
  return () => (p ??= f());
};
const mitFrist = <T>(p: Promise<T>): Promise<T> =>
  Promise.race([p, new Promise<never>((_, nein) => setTimeout(() => nein(new Error('Keine Antwort nach 25 Sekunden.')), FRIST_MS))]);

const ok = (text: string): Ergebnis => ({ zustand: 'ok', text });
const DB_FEHLT = `${EIGENE} fehlt noch. Reihenfolge siehe „Datenbankstand“ unten.`;

/** Alle Prüfungen eines Durchgangs; gemeinsame Abfragen laufen nur einmal. `seiten`: Adressen der öffentlichen Seiten */
export function pruefungen(sb: SupabaseClient, seiten: string[], base: string): Pruefung[] {
  const a = api(sb);

  // ---------- gemeinsame Abfragen ----------

  /** null = Migration fehlt noch */
  const datenbank = einmal(async (): Promise<Datenbank | null> => {
    const { data, error } = await sb.rpc('funktionspruefung');
    if (error?.code === 'PGRST202') return null;
    if (error) throw new Error(error.message);
    return data as Datenbank;
  });

  /** Gibt es diese Spalten? Fehlt eine Tabelle oder Spalte: false, alles andere ist ein echter Fehler */
  const lesbar = async (tabelle: string, spalten: string[]) => {
    const { error } = await sb.from(tabelle).select(spalten.join(',')).limit(1);
    if (!error) return true;
    if (['42P01', 'PGRST205', '42703', 'PGRST204'].includes(error.code)) return false;
    throw new Error(`${tabelle}: ${error.message}`);
  };

  /** Je Migration: eingespielt, fehlt, oder null = lässt sich ohne funktionspruefung() nicht sagen */
  const migrationen = einmal(async () => {
    const stand = new Map<Migration, boolean | null>();
    const jeTabelle = new Map<string, [Migration, string][]>();
    const d = await datenbank();
    for (const [datei, spur] of Object.entries(MIGRATIONEN) as [Migration, Spur][]) {
      if (typeof spur === 'function') stand.set(datei, datei === EIGENE ? !!d : d ? spur(d) : null);
      else jeTabelle.set(spur[0], [...(jeTabelle.get(spur[0]) ?? []), [datei, spur[1]]]);
    }
    await Promise.all(
      [...jeTabelle].map(async ([tabelle, eintraege]) => {
        // meist ist alles da: eine Abfrage je Tabelle, nur sonst je Spalte
        const alle = await lesbar(tabelle, eintraege.map((e) => e[1]));
        for (const [datei, spalte] of eintraege) stand.set(datei, alle || (await lesbar(tabelle, [spalte])));
      }),
    );
    return stand;
  });

  /** Fehlt eine dieser Migrationen, ist die Funktion noch nicht eingerichtet */
  const braucht = async (...dateien: Migration[]): Promise<Ergebnis | null> => {
    const stand = await migrationen();
    const fehlt = dateien.filter((d) => stand.get(d) === false);
    if (!fehlt.length) return null;
    return { zustand: 'einrichten', text: 'In der Datenbank fehlt noch ein Schritt.', technik: `Es fehlt: ${fehlt.join(', ')}. Reihenfolge siehe „Datenbankstand“ unten.` };
  };

  const zahl = async (tabelle: string, spalte = 'id', filter: (q: any) => any = (q) => q): Promise<number> => {
    const { count, error } = await filter(sb.from(tabelle).select(spalte, { count: 'exact' })).limit(1);
    if (error) throw new Error(`${tabelle}: ${error.message}`);
    return count ?? 0;
  };

  /**
   * Supabase-Funktion ansprechen. `person`: mit der eigenen Anmeldung, sonst nur mit dem öffentlichen Schlüssel (dann
   * lehnt die Funktion ab, bevor sie etwas tut). fehlt = nicht angelegt; der Text der Funktion steht in `fehler`.
   */
  const funktion = async (name: string, body: Record<string, unknown>, person = true) => {
    const { data } = await sb.auth.getSession();
    const token = person ? data.session?.access_token : SUPABASE_ANON_KEY;
    let r: Response;
    try {
      r = await fetch(`${SUPABASE_URL}/functions/v1/${name}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, apikey: SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
    } catch {
      // Ohne Funktion lässt Supabase die Anfrage des Browsers mitunter gar nicht erst zu
      return { status: 0, fehlt: true, fehler: '', daten: null };
    }
    const j = (await r.json().catch(() => null)) as Record<string, unknown> | null;
    const fehler = typeof j?.fehler === 'string' ? j.fehler : '';
    return { status: r.status, fehlt: r.status === 404 && !fehler, fehler, daten: j };
  };
  const nichtAngelegt = (name: string, doku: string): Ergebnis => ({
    zustand: 'einrichten', text: 'Die Funktion ist in Supabase noch nicht angelegt oder nicht erreichbar.', technik: `Edge Function „${name}“ einspielen (${doku}).`,
  });

  const website = einmal(async (): Promise<{ status?: WebsiteStatus; fehler?: Ergebnis }> => {
    try {
      return { status: await a.status() };
    } catch (e) {
      const { status, message } = e as Error & { status?: number };
      return { fehler: { zustand: status === 404 || status === 503 ? 'einrichten' : 'fehler', text: message } };
    }
  });

  /** Täglicher Lauf in der Datenbank: null = alles gut (Zeitpunkt in `zeit`) */
  const lauf = async (name: string): Promise<{ problem: Ergebnis | null; zeit: string }> => {
    const d = await datenbank();
    const p = (zustand: Zustand, text: string, technik?: string) => ({ problem: { zustand, text, technik }, zeit: '' });
    if (!d) return p('unklar', 'Ob der tägliche Lauf klappt, lässt sich noch nicht sagen.', DB_FEHLT);
    if (!d.laeufe) return p('einrichten', 'Tägliche Läufe sind noch nicht eingeschaltet.', 'Database → Extensions: pg_cron und pg_net.');
    const l = d.laeufe.find((x) => x.name === name);
    if (!l) return p('einrichten', 'Der tägliche Lauf fehlt noch.', `Cron-Eintrag „${name}“ im SQL-Editor anlegen.`);
    return { problem: laufProblem(l), zeit: l.zuletzt?.start ?? '' };
  };

  const vorstandNur = 'Bitte die Seite neu laden und noch einmal anmelden.';

  return [
    // ---------- Website ----------
    {
      id: 'veroeffentlichung', gruppe: 'Website', titel: 'Veröffentlichung', ziel: 'redaktion/verwaltung/',
      async pruefen() {
        const { status, fehler } = await website();
        if (!status) return { ...fehler!, zustand: 'unklar', text: 'Lässt sich nicht abfragen, solange „Website bearbeiten“ nicht läuft.' };
        const w = status.website;
        if (!w) return { zustand: 'unklar', text: 'GitHub meldet noch keine Veröffentlichung.' };
        if (w.status !== 'completed') return ok('Die Website wird gerade aktualisiert, das dauert etwa 2–3 Minuten.');
        if (w.ergebnis !== 'success') {
          return { zustand: 'fehler', text: `Die letzte Aktualisierung (${wann(w.zeit)}) ist fehlgeschlagen. Die Website zeigt den Stand davor.`, technik: `Protokoll: ${w.url}` };
        }
        // Baut jede Nacht neu; zwei ausgefallene Nächte fallen auf
        if (alter(w.zeit) > 50 * STUNDE) {
          return { zustand: 'hinweis', text: `Zuletzt aktualisiert am ${wann(w.zeit)}. Eigentlich passiert das jede Nacht.`, technik: 'GitHub → Actions → Deploy: Läuft der nächtliche Zeitplan noch?' };
        }
        return ok(`Aktuell, zuletzt aktualisiert am ${wann(w.zeit)}.`);
      },
    },
    {
      id: 'seiten', gruppe: 'Website', titel: 'Öffentliche Seiten',
      async pruefen() {
        const antworten = await Promise.all(seiten.map(async (s) => ((await fetch(s, { method: 'HEAD', cache: 'no-store' }).catch(() => null))?.ok ? '' : s)));
        const weg = antworten.filter(Boolean);
        if (weg.length) return { zustand: 'fehler', text: `${n(weg.length, 'Seite antwortet', 'Seiten antworten')} nicht: ${weg.join(', ')}` };
        return ok(`Alle ${seiten.length} Hauptseiten auf Deutsch und Englisch sind erreichbar.`);
      },
    },
    {
      id: 'abos', gruppe: 'Website', titel: 'Kalender-Abos',
      async pruefen() {
        const leer = [];
        for (const datei of ['termine.ics', 'profitraining.ics']) {
          const r = await fetch(`${base}${datei}`, { cache: 'no-store' }).catch(() => null);
          if (!r?.ok || !(await r.text()).startsWith('BEGIN:VCALENDAR')) leer.push(datei);
        }
        if (leer.length) return { zustand: 'fehler', text: 'Das Kalender-Abo liefert keinen Kalender.', technik: leer.join(', ') };
        return ok('Termine und Profitraining lassen sich abonnieren.');
      },
    },

    // ---------- Website-Inhalte ----------
    {
      id: 'inhalte', gruppe: 'Website-Inhalte', titel: 'Website bearbeiten', ziel: 'redaktion/',
      async pruefen() {
        const { status, fehler } = await website();
        if (!status) return fehler!;
        const letzte = status.verlauf.find((v) => v.von);
        return ok(`Die Verbindung zu den Inhalten steht.${letzte ? ` Zuletzt gespeichert am ${wann(letzte.zeit)}.` : ''}`);
      },
    },
    {
      id: 'beitraege', gruppe: 'Website-Inhalte', titel: 'Beiträge und Medien', ziel: 'news/',
      async pruefen() {
        const fehlt = await braucht('20261009000000_news.sql', '20261015000000_news_bilder.sql', '20261016000000_mediathek.sql', '20261029000000_news_kopf.sql', '20261104000000_sichtbar.sql');
        if (fehlt) return fehlt;
        const [b, m] = await Promise.all([zahl('news_posts'), zahl('news_medien', 'datei')]);
        return ok(`${n(b, 'Beitrag', 'Beiträge')} und ${n(m, 'Foto', 'Fotos')} in der Datenbank.`);
      },
    },
    {
      id: 'termine', gruppe: 'Website-Inhalte', titel: 'Termine', ziel: 'kalender/',
      async pruefen() {
        const fehlt = await braucht('20261026000000_kalender.sql', '20261028000000_kalender_eintritt.sql');
        return fehlt ?? ok(`${n(await zahl('kalender_termine'), 'Termin', 'Termine')} im internen Kalender eingetragen.`);
      },
    },
    {
      id: 'freigaben', gruppe: 'Website-Inhalte', titel: 'Freigaben', ziel: 'redaktion/freigaben/',
      async pruefen() {
        const fehlt = await braucht('20261013000000_freigaben.sql', '20261020000000_profil_seite.sql');
        if (fehlt) return fehlt;
        const offen = await offeneFreigaben(sb);
        return ok(offen ? `${n(offen, 'Profil oder Foto wartet', 'Profile oder Fotos warten')} auf Freigabe.` : 'Nichts wartet auf Freigabe.');
      },
    },
    {
      id: 'aenderungen', gruppe: 'Website-Inhalte', titel: 'Änderungsverlauf', ziel: 'redaktion/aenderungen/',
      async pruefen() {
        const fehlt = await braucht('20261105000000_aenderungen.sql');
        if (fehlt) return fehlt;
        if ((await website()).fehler) return { zustand: 'unklar', text: 'Vollständig erst, wenn „Website bearbeiten“ läuft.' };
        try {
          await a.verlauf(new Date(Date.now() - 24 * STUNDE).toISOString());
        } catch (e) {
          const text = (e as Error).message;
          if (/Unbekannte Aktion/.test(text)) return { zustand: 'einrichten', text: 'In Supabase liegt noch eine ältere Fassung der Redaktion.', technik: 'Edge Function „inhalte“ durch den aktuellen Inhalt von supabase/functions/inhalte/index.ts ersetzen.' };
          return { zustand: 'fehler', text };
        }
        return ok('Änderungen an Dateien und Datenbank werden aufgezeichnet.');
      },
    },

    // ---------- Mitglieder ----------
    {
      id: 'anmelden', gruppe: 'Mitglieder', titel: 'Anmelden', ziel: 'mitglieder/',
      async pruefen() {
        const r = await fetch(`${SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: SUPABASE_ANON_KEY } });
        const s = (await r.json().catch(() => null)) as { disable_signup?: boolean; external?: { email?: boolean } } | null;
        if (!r.ok || !s) return { zustand: 'fehler', text: `Der Anmeldedienst antwortet mit Fehler ${r.status}.` };
        if (s.external?.email === false) return { zustand: 'fehler', text: 'Die Anmeldung mit E-Mail ist ausgeschaltet.', technik: 'Supabase → Authentication → Sign In / Providers → Email.' };
        if (s.disable_signup === false) {
          return { zustand: 'hinweis', text: 'Die Anmeldung läuft, aber Fremde können sich selbst ein Konto anlegen.', technik: 'Supabase → Authentication → Sign In / Providers → „Allow new users to sign up“ ausschalten.' };
        }
        return ok('Die Anmeldung läuft, neue Konten gibt es nur auf Einladung.');
      },
    },
    {
      id: 'einladen', gruppe: 'Mitglieder', titel: 'Mitglieder einladen', ziel: 'mitglieder/',
      async pruefen() {
        const r = await funktion('einladen', { aktion: 'offen' });
        if (r.fehlt) return nichtAngelegt('einladen', 'docs/intern.md, „Mitglieder einladen“');
        if (r.status === 503) return { zustand: 'einrichten', text: 'Die Funktion ist da, ihr fehlt noch eine Angabe.', technik: 'Edge Functions → Secrets: SITE_URL.' };
        if (r.status !== 200) return { zustand: 'fehler', text: r.fehler || `Einladen antwortet mit Fehler ${r.status}.`, technik: r.status === 401 ? vorstandNur : undefined };
        const offen = ((r.daten?.offen as unknown[]) ?? []).length;
        return ok(offen ? `Bereit. ${n(offen, 'Einladung ist', 'Einladungen sind')} noch nicht angenommen.` : 'Bereit, alle Einladungen sind angenommen.');
      },
    },
    {
      id: 'mitgliederliste', gruppe: 'Mitglieder', titel: 'Mitgliederliste und Profile', ziel: 'mitglieder/',
      async pruefen() {
        const fehlt = await braucht('20261008000000_oeffentliche_profile.sql', '20261020000000_profil_seite.sql', '20261106000000_foto_ausschnitt.sql', '20261123000000_pruefung.sql', '20261223000000_kleine_fotos.sql');
        if (fehlt) return fehlt;
        const { data, error } = await sb.rpc('member_directory');
        if (error) return { zustand: 'fehler', text: 'Die Mitgliederliste lässt sich nicht laden.', technik: error.message };
        return ok(`${n((data as unknown[]).length, 'Konto', 'Konten')} in der Liste.`);
      },
    },
    {
      id: 'ausweis', gruppe: 'Mitglieder', titel: 'Mitgliedsausweis', ziel: '',
      async pruefen() {
        const fehlt = await braucht('20261022000000_mitgliedschaft.sql');
        if (fehlt) return fehlt;
        // Prüfseite des QR-Codes: ein unbekannter Code muss eine leere Antwort geben
        const { data, error } = await sb.rpc('ausweis_pruefen', { code: '00000000-0000-0000-0000-000000000000' });
        if (error || (data as unknown[])?.length) return { zustand: 'fehler', text: 'Die Prüfseite hinter dem QR-Code antwortet nicht richtig.', technik: error?.message };
        const stand = (await migrationen()).get('20261225000000_ausweis_frist.sql');
        if (stand === false) {
          return {
            zustand: 'fehler', text: 'Die Übergangsfrist fehlt: Ab 1. Januar meldet der QR-Code bei bezahltem Vorjahr „Beitrag offen“ statt gültig bis 31. März.',
            technik: 'Es fehlt: 20261225000000_ausweis_frist.sql. Reihenfolge siehe „Datenbankstand“ unten.',
          };
        }
        const [mit, konten] = await Promise.all([zahl('mitgliedschaften', 'person'), zahl('profiles')]);
        const text = `Ausweis und QR-Prüfung laufen. ${mit} von ${n(konten, 'Konto hat', 'Konten haben')} eine Mitgliedschaft eingetragen.`;
        return stand === null ? { zustand: 'unklar', text: `${text} Ob die Übergangsfrist bis 31. März eingerichtet ist, lässt sich noch nicht sagen.`, technik: DB_FEHLT } : ok(text);
      },
    },
    {
      id: 'dokumente', gruppe: 'Mitglieder', titel: 'Dokumente', ziel: 'dokumente/',
      async pruefen() {
        const { error } = await sb.storage.from('intern').list('', { limit: 1 });
        return error ? { zustand: 'fehler', text: 'Die Dokumente lassen sich nicht laden.', technik: error.message } : ok('Die Ablage ist erreichbar.');
      },
    },
    {
      id: 'opencalls', gruppe: 'Mitglieder', titel: 'Open Calls', ziel: 'open-calls/',
      async pruefen() {
        const fehlt = await braucht('20261027000000_open_calls.sql');
        if (fehlt) return fehlt;
        const pruefung = await zahl('open_calls', 'id', (q) => q.eq('status', 'pruefung'));
        return ok(`${n(await zahl('open_calls'), 'Ausschreibung', 'Ausschreibungen')} eingetragen${pruefung ? `, ${pruefung} davon ${pruefung === 1 ? 'wartet' : 'warten'} auf Prüfung` : ''}.`);
      },
    },
    {
      id: 'feedback', gruppe: 'Mitglieder', titel: 'Feedback', ziel: 'feedback/',
      async pruefen() {
        const fehlt = await braucht('20261208000000_feedback.sql');
        if (fehlt) return fehlt;
        const neu = await zahl('feedback', 'id', (q) => q.eq('status', 'neu'));
        return ok(neu ? `${n(neu, 'neue Rückmeldung wartet', 'neue Rückmeldungen warten')} auf Antwort.` : 'Keine neuen Rückmeldungen.');
      },
    },

    // ---------- Anträge und Training ----------
    {
      id: 'antrag', gruppe: 'Anträge und Training', titel: 'Mitgliedsantrag auf der Website', ziel: 'mitglieder/',
      async pruefen() {
        const fehlt = await braucht('20261115000000_mitgliedsantraege.sql', '20261226000000_antrag_register.sql');
        if (fehlt) return { ...fehlt, text: 'Das Formular öffnet nur eine E-Mail: In der Datenbank fehlt noch ein Schritt.' };
        // Leerer Antrag: Die Datenbank lehnt ihn ab, bevor sie etwas speichert
        const { error } = await sb.rpc('mitgliedsantrag_stellen', { antrag: {} });
        if (error?.code !== 'P0001') return { zustand: 'fehler', text: 'Das Formular nimmt gerade keine Anträge an.', technik: error?.message };
        const offen = await zahl('mitgliedsantraege', 'id', (q) => q.is('erledigt_am', null));
        return ok(`Das Formular nimmt Anträge an. ${offen ? `${n(offen, 'Antrag ist', 'Anträge sind')} offen.` : 'Zurzeit ist keiner offen.'}`);
      },
    },
    {
      id: 'register', gruppe: 'Anträge und Training', titel: 'Verbindung zum Mitgliederregister', ziel: 'mitglieder/',
      async pruefen() {
        if (!schalter.register) return { zustand: 'aus', text: 'Absichtlich aus. Anträge bleiben im internen Bereich stehen.', technik: '„register“ in src/settings/supabase.ts, Einrichtung in docs/mitgliederregister.md.' };
        const fehlt = await braucht('20261226000000_antrag_register.sql');
        if (fehlt) return fehlt;
        // Ohne gültige Aktion prüft die Funktion Anmeldung und Zugangsdaten und hört dann auf
        const r = await funktion('register', { aktion: 'pruefen' });
        if (r.fehlt) return nichtAngelegt('register', 'docs/mitgliederregister.md');
        if (r.status === 503) return { zustand: 'einrichten', text: r.fehler, technik: 'Edge Functions → Secrets: REGISTER_URL und REGISTER_SCHLUESSEL.' };
        if (r.status !== 400) return { zustand: 'fehler', text: r.fehler || `Die Verbindung antwortet mit Fehler ${r.status}.` };
        const { data, error } = await sb.from('mitgliedsantraege').select('created_at,register_fehler')
          .is('register_nr', null).is('erledigt_am', null).neq('angaben', '{}').order('created_at');
        if (error) return { zustand: 'fehler', text: 'Die Anträge lassen sich nicht lesen.', technik: error.message };
        const wartet = data as { created_at: string; register_fehler: string | null }[];
        const grund = wartet.find((x) => x.register_fehler)?.register_fehler;
        if (grund) return { zustand: 'fehler', text: `${n(wartet.length, 'Antrag kam', 'Anträge kamen')} nicht im Register an.`, technik: grund };
        if (wartet.length && alter(wartet[0].created_at) > STUNDE) {
          return { zustand: 'hinweis', text: `${n(wartet.length, 'Antrag wartet', 'Anträge warten')} seit ${wann(wartet[0].created_at)} auf die Übergabe.`, technik: 'Vault: register_url und service_role_key prüfen.' };
        }
        const d = await datenbank();
        const vaultFehlt = d?.vault ? ['register_url', 'service_role_key'].filter((k) => !d.vault!.includes(k)) : [];
        if (vaultFehlt.length) return { zustand: 'einrichten', text: 'Neue Anträge gehen noch nicht von selbst ans Register.', technik: `Im Vault fehlt: ${vaultFehlt.join(', ')}.` };
        const l = await lauf('mitgliederregister');
        if (l.problem) return l.problem;
        return ok(`Eingerichtet, letzter nächtlicher Lauf am ${wann(l.zeit)}. Ob die Google-Tabelle antwortet, zeigt „Jetzt abgleichen“.`);
      },
    },
    {
      id: 'training', gruppe: 'Anträge und Training', titel: 'Anmeldung zum Training', ziel: 'training/',
      async pruefen() {
        const fehlt = await braucht('20261025000000_keepup.sql', '20261222000000_training_anmeldung.sql', '20261224000000_training_ausbau.sql');
        if (fehlt) return fehlt;
        // Tag in der Vergangenheit: Die Datenbank lehnt ab, bevor sie etwas speichert
        const { error } = await sb.rpc('training_anmelden', { p_datum: '2000-01-01', p_name: '', p_email: '', p_sprache: 'de' });
        if (error?.code !== 'P0001') return { zustand: 'fehler', text: 'Die Anmeldung zum Training klappt gerade nicht.', technik: error?.message };
        const heute = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date());
        const { data, error: e2 } = await sb.from('keepup_termine').select('woche,tage').eq('art', 'training').gte('woche', montag(heute));
        if (e2) return { zustand: 'fehler', text: 'Der Trainingsplan lässt sich nicht laden.', technik: e2.message };
        const plan = data as { woche: string; tage: number[] }[];
        const tage = new Set(plan.filter((x) => letzterTag(x) >= heute).flatMap((x) => x.tage.map((t) => tagDatum(x.woche, t))).filter((x) => x >= heute));
        if (!tage.size) return { zustand: 'hinweis', text: 'Bereit, aber es ist kein Training eingeplant. Deshalb zeigt die Website kein Anmeldeformular. Trainings trägst du unter Termine ein.' };
        const angemeldet = await zahl('training_anmeldungen', 'id', (q) => q.gte('datum', heute));
        return ok(`${n(tage.size, 'Trainingstag', 'Trainingstage')} eingeplant, ${n(angemeldet, 'Anmeldung', 'Anmeldungen')}.`);
      },
    },

    // ---------- Zusätze, die man einschalten kann ----------
    ...([
      ['google', 'Google Wallet', schalter.wallet, 'wallet', 'ausweis', 'AUSWEISE_URL und AUSWEISE_SCHLUESSEL', 'Google Wallet'],
      ['apple', 'Apple Wallet', schalter.appleWallet, 'appleWallet', 'ausweis-apple', 'SITE_URL und die fünf APPLE_-Angaben', 'Apple Wallet'],
    ] as const).map(([id, titel, an, name, fn, secrets, abschnitt]): Pruefung => ({
      id, gruppe: 'Zusätze', titel, ziel: '',
      async pruefen() {
        // ohne eigene Anmeldung: Die Funktion prüft ihre Zugangsdaten und lehnt dann ab, eine Karte entsteht nicht
        const r = await funktion(fn, {}, false);
        const doku = `docs/intern.md, „${abschnitt}“`;
        const bereit = r.status === 401 && !!r.fehler;
        const offen = r.fehlt ? `Es fehlt die Edge Function „${fn}“ (${doku}).`
          : r.status === 503 ? `Der Edge Function „${fn}“ fehlen noch Secrets: ${secrets} (${doku}).`
          : bereit ? '' : `Edge Function „${fn}“ antwortet mit ${r.status} ${r.fehler}`.trim();
        if (!an) {
          return {
            zustand: 'aus', text: bereit ? 'Absichtlich aus. Die Zugangsdaten sind eingetragen.' : 'Absichtlich aus, noch nicht eingerichtet.',
            technik: offen || `Mit der eigenen Karte testen, dann „${name}“ in src/settings/supabase.ts auf true (${doku}).`,
          };
        }
        if (!bereit) return { zustand: 'fehler', text: 'Der Knopf ist zu sehen, dahinter klappt es nicht.', technik: offen };
        return ok('Eingeschaltet und eingerichtet. Ob eine Karte entsteht, zeigt nur ein Versuch unter „Mein Status“.');
      },
    })),
    ...([
      ['mails-calls', 'Erinnerungen an Open Calls per Mail', schalter.erinnerungen, 'erinnerungen', 'docs/open-calls.md'],
      ['mails-training', 'Mails zur Trainingsanmeldung', schalter.trainingMails, 'trainingMails', 'docs/keep-up.md'],
    ] as const).map(([id, titel, an, name, doku]): Pruefung => ({
      id, gruppe: 'Zusätze', titel,
      async pruefen() {
        if (!an) return { zustand: 'aus', text: 'Absichtlich aus, es gehen keine Mails raus.', technik: `„${name}“ in src/settings/supabase.ts, Einrichtung in ${doku}.` };
        const l = await lauf('open-calls-erinnerungen');
        if (l.problem) return l.problem;
        const d = await datenbank();
        if (name === 'trainingMails' && d?.vault && !d.vault.includes('erinnerungen_url')) {
          return { zustand: 'hinweis', text: 'Bestätigungen kommen erst mit dem täglichen Lauf statt sofort.', technik: `Im Vault fehlt erinnerungen_url (${doku}).` };
        }
        return ok(`Eingeschaltet, letzter Lauf am ${wann(l.zeit)}.`);
      },
    })),

    // ---------- Datenbank ----------
    {
      id: 'datenbankstand', gruppe: 'Datenbank', titel: 'Datenbankstand',
      async pruefen() {
        const stand = await migrationen();
        const dateien = Object.keys(MIGRATIONEN) as Migration[];
        const fehlt = dateien.filter((d) => stand.get(d) === false);
        if (!fehlt.length) return ok('Alle Schritte, die eine Spur hinterlassen, sind eingespielt.');
        const text = `${n(fehlt.length, 'Schritt fehlt', 'Schritte fehlen')} noch.`;
        // Eine ältere Migration nach einer jüngeren kann deren Stand zurücknehmen. Ab WIEDERHOLBAR ist es unbedenklich, den
        // ganzen Rest der Reihe (noch einmal) auszuführen; davor nur, wenn danach noch gar nichts eingespielt ist.
        const ab = dateien.findIndex((d) => stand.get(d) === false || (d >= WIEDERHOLBAR && stand.get(d) === null));
        if (dateien[ab] < WIEDERHOLBAR && dateien.slice(ab).some((d) => stand.get(d))) {
          return {
            zustand: 'fehler', text: `${text} Jüngere sind schon da, deshalb bitte nicht einfach nachholen: Das kann neuere Korrekturen zurücknehmen.`,
            technik: `Es fehlt: ${fehlt.join(', ')}. Erst in der Entwicklung klären.`,
          };
        }
        return {
          zustand: 'einrichten', text,
          technik: dateien[ab] < WIEDERHOLBAR
            ? `Im SQL-Editor alle Dateien aus supabase/migrations ab ${dateien[ab]} in der Reihenfolge ihres Datums ausführen, danach supabase/pruefen.sql.`
            : `Im SQL-Editor in dieser Reihenfolge ausführen: ${dateien.slice(ab).join(', ')}. Danach supabase/pruefen.sql. War eine davon schon eingespielt, schadet das nicht.`,
        };
      },
    },
    {
      id: 'schutz', gruppe: 'Datenbank', titel: 'Schutz der Daten',
      async pruefen() {
        const d = await datenbank();
        if (!d) return { zustand: 'unklar', text: 'Lässt sich noch nicht prüfen.', technik: DB_FEHLT };
        const maengel = [
          ...(d.ohne_regeln.length ? [`Tabellen ohne Zugriffsregeln: ${d.ohne_regeln.join(', ')}`] : []),
          ...(d.ansichten.length ? [`Ansichten, die Regeln umgehen oder beschreibbar sind: ${d.ansichten.join(', ')}`] : []),
          ...(d.absichern ? [] : ['Der automatische Schutz für Neues ist aus']),
        ];
        if (maengel.length) return { zustand: 'fehler', text: 'Eine Schutzregel fehlt.', technik: `${maengel.join('. ')}. Einzelheiten zeigt supabase/pruefen.sql.` };
        return ok('Zugriffsregeln sind überall aktiv. Den vollständigen Test macht supabase/pruefen.sql nach jeder Migration.');
      },
    },
    {
      id: 'laeufe', gruppe: 'Datenbank', titel: 'Weitere tägliche Läufe',
      async pruefen() {
        const d = await datenbank();
        if (!d) return { zustand: 'unklar', text: 'Lässt sich noch nicht prüfen.', technik: DB_FEHLT };
        if (!d.laeufe?.length) return { zustand: 'einrichten', text: 'Es ist kein täglicher Lauf eingerichtet.', technik: 'Database → Extensions: pg_cron. Aufräumen der Anmeldungen macht solange die nächste Anmeldung.' };
        // Läufe, die zu einer eigenen Zeile gehören, stehen dort; so zählt ein Fehler nicht doppelt
        const woanders = [...(schalter.register ? ['mitgliederregister'] : []), ...(schalter.erinnerungen || schalter.trainingMails ? ['open-calls-erinnerungen'] : [])];
        const weitere = d.laeufe.filter((l) => !woanders.includes(l.name));
        if (!weitere.length) return ok('Alle Läufe stehen oben bei ihrer Funktion.');
        const schlecht = weitere.map((l) => ({ l, p: laufProblem(l) })).filter((x) => x.p);
        if (schlecht.length) {
          return {
            zustand: schlecht.some((x) => x.p!.zustand === 'fehler') ? 'fehler' : 'hinweis', text: `${n(schlecht.length, 'Lauf braucht', 'Läufe brauchen')} Aufmerksamkeit.`,
            technik: schlecht.map((x) => `${x.l.name}: ${x.p!.text} ${x.p!.technik ?? ''}`.trim()).join(' '),
          };
        }
        return ok(`${n(weitere.length, 'Lauf', 'Läufe')} ohne Fehler: ${weitere.map((l) => l.name).join(', ')}.`);
      },
    },
    {
      id: 'ablage', gruppe: 'Datenbank', titel: 'Ablage für Fotos und Dateien',
      async pruefen() {
        const d = await datenbank();
        if (!d) return { zustand: 'unklar', text: 'Lässt sich noch nicht prüfen.', technik: DB_FEHLT };
        const fehlt = ORDNER.filter((o) => !d.ordner.includes(o));
        return fehlt.length ? { zustand: 'fehler', text: 'Ein Ordner in der Ablage fehlt.', technik: `Storage: ${fehlt.join(', ')}` } : ok('Alle Ordner sind da.');
      },
    },
  ];
}

/** Was mit einem täglichen Lauf nicht stimmt; null = alles gut */
export function laufProblem(l: Lauf): Ergebnis | null {
  if (!l.aktiv) return { zustand: 'fehler', text: 'Der tägliche Lauf ist angehalten.' };
  if (!l.zuletzt) return { zustand: 'hinweis', text: 'Der tägliche Lauf war noch nie dran.', technik: 'Morgen noch einmal nachsehen.' };
  if (l.zuletzt.status === 'failed') return { zustand: 'fehler', text: `Der letzte Lauf am ${wann(l.zuletzt.start)} ist fehlgeschlagen.`, technik: l.zuletzt.meldung ?? undefined };
  if (l.antwort && (l.antwort.fehler || (l.antwort.status ?? 0) >= 400)) {
    return { zustand: 'fehler', text: `Beim letzten Lauf am ${wann(l.zuletzt.start)} kam ein Fehler zurück.`, technik: [l.antwort.status, l.antwort.fehler].filter(Boolean).join(' ') };
  }
  if (alter(l.zuletzt.start) > 26 * STUNDE) return { zustand: 'fehler', text: `Der tägliche Lauf war zuletzt am ${wann(l.zuletzt.start)} dran.` };
  return null;
}

/** Eine Prüfung ausführen; was dabei schiefgeht, ist selbst ein Ergebnis */
export async function ausfuehren(p: Pruefung): Promise<Ergebnis> {
  try {
    return await mitFrist(p.pruefen());
  } catch (e) {
    return { zustand: 'fehler', text: 'Die Prüfung ist abgebrochen, der Dienst antwortet nicht richtig.', technik: (e as Error).message };
  }
}

/** Abgleich mit dem Register, wie ihn der nächtliche Lauf macht (Knopf „Jetzt abgleichen“) */
export async function registerAbgleichen(sb: SupabaseClient): Promise<Ergebnis> {
  const { data, error } = await sb.functions.invoke<{ uebergeben: number; gefunden: number; geaendert: number; nichtGespeichert: string[] }>('register', { body: { aktion: 'abgleich' } });
  if (error || !data) {
    const j = (await (error as { context?: Response })?.context?.json?.().catch(() => null)) as { fehler?: string } | null;
    return { zustand: 'fehler', text: 'Der Abgleich mit der Google-Tabelle hat nicht geklappt.', technik: j?.fehler ?? error?.message };
  }
  const text = `Die Google-Tabelle antwortet: ${n(data.gefunden, 'Konto', 'Konten')} gefunden, ${n(data.geaendert, 'Karte', 'Karten')} geändert, ${n(data.uebergeben, 'Antrag', 'Anträge')} übergeben.`;
  if (data.nichtGespeichert.length) return { zustand: 'hinweis', text, technik: `Nicht gespeichert: ${data.nichtGespeichert.join(', ')}. Steht die Nummer schon bei jemand anderem?` };
  return ok(text);
}

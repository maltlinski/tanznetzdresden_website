/**
 * Nachgebautes Supabase für die Redaktions-Tests (Beiträge, Editor, Mediathek, Mein Profil, Freigaben):
 * Anmeldung als Pia (Presse), Tabellen news_posts, news_medien, profiles, mitgliedschaften und keepup_termine,
 * Buckets newsbilder, profilbilder und keepup, Funktionen „inhalte“, „ausweis“, galerie_freigabe, ausweis_pruefen,
 * keepup_ich und keepup_kontakte, Open Calls (open_calls, open_call_stand, open_call_netz), Feedback (feedback, Bucket feedback).
 * Hochgeladene Fotos werden aus dem Speicher wieder ausgeliefert (echte Fotos aus src/assets/photos/).
 */
import type { Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { supabase } from '../src/settings/supabase';

export const SB = supabase.url.replace(/\/+$/, '');
export const FOTOS = ['solo-blau.jpg', 'sprung.jpg', 'duo-rot.jpg'].map((n) => `src/assets/photos/${n}`);

export interface Mock {
  /** jede Speicherung (insert/update) von news_posts */
  gespeichert: Record<string, unknown>[];
  hochgeladen: string[];
  /** was der Browser geschickt hat (Formular mit dem Foto), je Upload */
  hochgeladenDaten: Buffer[];
  geloescht: string[][];
  /** Tabelle news_medien (datei → Zeile) */
  medien: Map<string, Record<string, unknown>>;
  neubau: number;
  /** jede Änderung am eigenen Profil (PATCH profiles) */
  profilGespeichert: Record<string, unknown>[];
  /** jede Speicherung in profil_privat (Telefon, Migration 20261123000000) */
  privatGespeichert: Record<string, unknown>[];
  /** Aufrufe von rpc/galerie_freigabe */
  galerieFreigaben: Record<string, unknown>[];
  /** Speicherungen in mitgliedschaften (Vorstand) */
  mitgliedschaftGespeichert: Record<string, unknown>[];
  /** Aufrufe der Funktion „ausweis“ (Google Wallet) */
  wallet: number;
  /** Aufrufe der Funktion „einladen“ (Vorstand) */
  einladen: Record<string, unknown>[];
  /** Tabelle keepup_termine (aktueller Stand) und jede Änderung daran */
  keepup: Record<string, unknown>[];
  keepupAenderungen: { methode: string; body: Record<string, unknown> | null }[];
  /** Tabelle kalender_termine (Intern → Kalender) und jede Änderung daran */
  kalender: Record<string, unknown>[];
  kalenderAenderungen: { methode: string; body: Record<string, unknown> | null }[];
  /** Tabellen open_calls, open_call_stand, open_call_netz (aktueller Stand) und jede Änderung daran */
  openCalls: Record<string, unknown>[];
  ocStand: Record<string, unknown>[];
  ocNetz: Record<string, unknown>[];
  ocAenderungen: { tabelle: string; methode: string; body: Record<string, unknown> | null; query: string }[];
  /** Tabelle feedback (aktueller Stand) und jede Änderung daran */
  feedback: Record<string, unknown>[];
  feedbackAenderungen: { methode: string; body: Record<string, unknown> | null; query: string }[];
  /** Tabelle training_anmeldungen (aktueller Stand) */
  anmeldungen: Record<string, unknown>[];
}

export interface MockOptionen {
  /** vorhandener Beitrag für ?id=n1 */
  zeile?: Record<string, unknown>;
  /** weitere Beiträge (Liste, Mediathek) */
  andere?: Record<string, unknown>[];
  /** Zeilen in news_medien */
  medien?: Record<string, unknown>[];
  /** Tabelle news_medien fehlt (Migration nicht eingespielt) */
  ohneMediathek?: boolean;
  /** Felder des eigenen Profils (Pia); ohne „gallery“ = Migration 20261020 fehlt */
  profil?: Record<string, unknown>;
  /** eigene Zeile in profil_privat (Telefon); null = noch keine; undefined = Tabelle fehlt (Migration 20261123) */
  privat?: Record<string, unknown> | null;
  /** Mitgliederprofile für Redaktion → Freigaben */
  freigaben?: Record<string, unknown>[];
  /** eigene Zeile in mitgliedschaften; null = noch nicht angelegt; undefined = Tabelle fehlt (Migration 20261022) */
  mitgliedschaft?: Record<string, unknown> | null;
  /** weitere Zeilen in mitgliedschaften (Vorstand sieht alle) */
  mitgliedschaften?: Record<string, unknown>[];
  /** Mitgliederliste (rpc/member_directory) */
  verzeichnis?: Record<string, unknown>[];
  /** Zeilen in keepup_termine; undefined = Tabelle fehlt (Migration 20261025) */
  keepup?: Record<string, unknown>[];
  /** Kürzel der angemeldeten Person (rpc/keepup_ich), null = keine Dozent:in */
  keepupIch?: string | null;
  /** rpc/keepup_kontakte (nur Vorstand) */
  keepupKontakte?: Record<string, unknown>[];
  /** Zeilen in kalender_termine; undefined = Tabelle fehlt (Migration 20261026) */
  kalender?: Record<string, unknown>[];
  /** offene Einladungen (Funktion „einladen“); undefined = Funktion nicht angelegt */
  einladungen?: Record<string, unknown>[];
  /** Zeilen in open_calls (Intern → Open Calls); undefined = Tabelle fehlt (Migration 20261027) */
  openCalls?: Record<string, unknown>[];
  /** eigener Stand (open_call_stand) und Netzwerk (open_call_netz) */
  ocStand?: Record<string, unknown>[];
  ocNetz?: Record<string, unknown>[];
  /** andere Profile (profiles?id=in.(…)), z. B. für Namen bei Open Calls */
  personen?: Record<string, unknown>[];
  /** Zeilen in feedback (Intern → Feedback); undefined = Tabelle fehlt (Migration 20261208) */
  feedback?: Record<string, unknown>[];
  /** Zeilen in training_anmeldungen, die die Person sehen darf; undefined = Tabelle fehlt (Migration 20261222) */
  anmeldungen?: Record<string, unknown>[];
  /** offene Mitgliedsanträge (nur Vorstand); undefined = Tabelle fehlt (Migration 20261115) */
  antraege?: Record<string, unknown>[];
  /** alle Plätze vergeben: training_anmelden() lehnt ab */
  trainingVoll?: boolean;
}

/** Rückmeldung mit den Standardwerten der Tabelle */
export const feedbackZeile = (z: Record<string, unknown>): Record<string, unknown> => ({
  id: `f${Math.random().toString(36).slice(2, 8)}`, person: 'u1', art: 'fehler', seite: '', text: '', foto: null, status: 'neu', antwort: '',
  beantwortet_von: null, beantwortet_am: null, created_at: '2026-12-01T10:00:00Z', ...z,
});

/** Open Call mit den Standardwerten der Tabelle */
export const openCallZeile = (z: Record<string, unknown>): Record<string, unknown> => ({
  id: `oc${Math.random().toString(36).slice(2, 8)}`, art: 'residenz', reichweite: 'dd', ort: '', uhrzeit: '23:59:00', start: null, link: '', leistung: '',
  honoriert: false, englisch: false, zeitraum: '', zielgruppe: '', sprache: '', wiederkehrend: '', beschreibung: '', unterlagen: [], hinweis: '',
  gemeinsam: false, vom_netzwerk: false, nur_mitglieder: false, quelle: '', status: 'frei', gemeldet_von: null, geprueft_am: null,
  created_at: '2026-10-01T10:00:00Z', ...z,
});

/** Neue Einplanung mit den Standardwerten der Tabelle */
export const keepupZeile = (z: Record<string, unknown>): Record<string, unknown> => ({
  id: `k${Math.random().toString(36).slice(2, 8)}`, art: 'training', zeit: '10:00–11:30', ort: '', notiz: '', titel: '', kurz: '', text: '',
  schwerpunkte: [], mitbringen: '', bild: null, bild_alt: '', veroeffentlicht: null, veroeffentlicht_am: null, erinnert_am: null, ...z,
});
const INHALT = ['titel', 'kurz', 'text', 'schwerpunkte', 'mitbringen', 'bild', 'bild_alt'];

/** Schmale Bildschirme: das Menü des internen Bereichs ist eingeklappt, erst „Menü“ öffnet es */
export async function menue(page: Page) {
  if ((page.viewportSize()?.width ?? 1280) <= 900) await page.locator('[data-menue][aria-expanded="false"]').click();
}

export async function redaktion(page: Page, o: MockOptionen = {}): Promise<Mock> {
  const ref = new URL(SB).hostname.split('.')[0];
  const m: Mock = { gespeichert: [], hochgeladen: [], geloescht: [], medien: new Map((o.medien ?? []).map((r) => [String(r.datei), r])), hochgeladenDaten: [], neubau: 0, profilGespeichert: [], privatGespeichert: [], galerieFreigaben: [], mitgliedschaftGespeichert: [], wallet: 0, einladen: [], keepup: (o.keepup ?? []).map(keepupZeile), keepupAenderungen: [], kalender: [...(o.kalender ?? [])], kalenderAenderungen: [],
    openCalls: (o.openCalls ?? []).map(openCallZeile), ocStand: [...(o.ocStand ?? [])], ocNetz: [...(o.ocNetz ?? [])], ocAenderungen: [],
    feedback: (o.feedback ?? []).map(feedbackZeile), feedbackAenderungen: [],
    anmeldungen: [...(o.anmeldungen ?? [])] };
  const mitglieder = new Map<string, Record<string, unknown>>([...(o.mitgliedschaft ? [o.mitgliedschaft] : []), ...(o.mitgliedschaften ?? [])].map((z) => [String(z.person), z]));
  let privat = o.privat;
  let profil: Record<string, unknown> = { id: 'u1', display_name: 'Pia Presse', role: 'presse', verified: false, public_listing: false, tags: [], ags: [], ...o.profil };
  const dateien = new Map<string, Buffer>();
  let zeile = o.zeile;
  const b64 = (x: object) => Buffer.from(JSON.stringify(x)).toString('base64url');
  const token = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'u1', role: 'authenticated', exp: 4102444800 })}.x`;
  const session = {
    access_token: token, refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: 4102444800,
    user: { id: 'u1', aud: 'authenticated', role: 'authenticated', email: 'pia@example.org', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' },
  };
  await page.addInitScript(([k, v]) => {
    localStorage.setItem(k, v);
    localStorage.setItem('tndd-consent', JSON.stringify({ v: 1, date: '2026-10-15T00:00:00Z', categories: { notwendig: true } }));
  }, [`sb-${ref}-auth-token`, JSON.stringify(session)]);
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*', 'Access-Control-Expose-Headers': 'Content-Range' };
  await page.route(`${SB}/**`, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
      route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body), headers: { ...cors, ...headers } });
    const einzeln = req.headers()['accept']?.includes('vnd.pgrst.object');
    if (req.method() === 'OPTIONS') return json({});
    if (url.pathname === '/rest/v1/profiles') {
      if (req.method() === 'HEAD') return route.fulfill({ status: 200, headers: { ...cors, 'Content-Range': '0-0/0' } });
      if (req.method() === 'PATCH') {
        const body = req.postDataJSON() as Record<string, unknown>;
        // Profil einer anderen Person (Vorstand vergibt Rollen): merken, eigenes Profil bleibt
        const fremd = url.searchParams.get('id');
        if (fremd && fremd !== 'eq.u1') {
          m.profilGespeichert.push({ id: fremd.replace(/^eq\./, ''), ...body });
          return json(einzeln ? body : [body]);
        }
        if ('gallery' in body && !('gallery' in profil)) return json({ message: 'column "gallery" does not exist', code: '42703' }, 400);
        m.profilGespeichert.push(body);
        // wie der Trigger profiles_galerie: nur schon freigegebene Fotos bleiben frei
        if (Array.isArray(body.gallery)) {
          const frei = new Set(((profil.gallery ?? []) as { path: string; frei?: boolean }[]).filter((g) => g.frei).map((g) => g.path));
          body.gallery = (body.gallery as { path: string }[]).map((g) => ({ ...g, frei: frei.has(g.path) }));
        }
        profil = { ...profil, ...body };
        return json(einzeln ? profil : [profil]);
      }
      const ids = url.searchParams.get('id')?.match(/^in\.\((.*)\)$/)?.[1].split(',');
      if (ids) return json([profil, ...(o.personen ?? [])].filter((p) => ids.includes(String(p.id))));
      // eigenes Profil (id=eq.u1, auch per maybeSingle als Liste), sonst die Liste für die Freigaben
      if (o.freigaben && url.searchParams.get('id') !== 'eq.u1') {
        // Profilbilder nur für den internen Bereich (ohne öffentliches Profil) kommen mit eigener Abfrage
        const nurIntern = (z: Record<string, unknown>) => z.public_listing === false;
        if (url.searchParams.get('or')?.includes('public_listing.eq.false')) return json(o.freigaben.filter((z) => nurIntern(z) && z.photo_pending));
        return json(o.freigaben.filter((z) => !nurIntern(z)));
      }
      return json(einzeln ? profil : [profil]);
    }
    if (url.pathname === '/rest/v1/profil_privat') {
      if (privat === undefined) return json({ message: 'Could not find the table public.profil_privat in the schema cache', code: 'PGRST205' }, 404);
      if (req.method() === 'POST') {
        const body = req.postDataJSON() as Record<string, unknown>;
        m.privatGespeichert.push(body);
        privat = { ...privat, ...body };
        return route.fulfill({ status: 201, headers: cors, body: '' });
      }
      return json(privat ? [privat] : []);
    }
    if (url.pathname === '/rest/v1/rpc/galerie_freigabe') {
      const body = req.postDataJSON() as Record<string, unknown>;
      m.galerieFreigaben.push(body);
      return json(body.ok ? [] : body.pfad ? [body.pfad] : []);
    }
    if (url.pathname === '/rest/v1/news_posts') {
      const alle = [...(zeile ? [zeile] : []), ...(o.andere ?? [])];
      if (req.method() === 'HEAD') return route.fulfill({ status: 200, headers: { ...cors, 'Content-Range': `0-0/${alle.length}` } });
      if (req.method() === 'GET') return json(einzeln ? (zeile ?? null) : alle);
      if (req.method() === 'DELETE') return json([]);
      const body = req.postDataJSON();
      m.gespeichert.push(body);
      zeile = { id: 'n1', updated_at: '2026-10-15T10:00:00Z', newsletter: false, ...zeile, ...body };
      return json(zeile);
    }
    if (url.pathname === '/rest/v1/news_medien') {
      if (o.ohneMediathek) return json({ message: 'relation "public.news_medien" does not exist', code: '42P01' }, 404);
      if (req.method() === 'HEAD') return route.fulfill({ status: 200, headers: { ...cors, 'Content-Range': `0-0/${m.medien.size}` } });
      if (req.method() === 'GET') {
        const nur = url.searchParams.get('datei')?.match(/^in\.\((.*)\)$/)?.[1].split(',').map((x) => x.replace(/^"|"$/g, ''));
        return json([...m.medien.values()].filter((r) => !nur || nur.includes(String(r.datei))));
      }
      if (req.method() === 'DELETE') {
        m.medien.delete(url.searchParams.get('datei')!.replace(/^eq\./, ''));
        return json([]);
      }
      const body = req.postDataJSON();
      const nurNeu = req.headers()['prefer']?.includes('ignore-duplicates');
      for (const r of Array.isArray(body) ? body : [body]) {
        const alt = m.medien.get(r.datei);
        if (alt && nurNeu) continue;
        m.medien.set(r.datei, { alt: '', alt_en: '', credit: '', focus: null, ...alt, ...r });
      }
      return json([], 201);
    }
    let t: RegExpMatchArray | null;
    if ((t = url.pathname.match(/^\/storage\/v1\/object\/list\/newsbilder$/))) {
      const prefix = (req.postDataJSON()?.prefix ?? '') as string;
      const namen = [...dateien.keys()];
      if (!prefix) return json([...new Set(namen.map((n) => n.split('/')[0]))].map((name) => ({ name, id: null })));
      return json(namen.filter((n) => n.startsWith(`${prefix}/`)).map((n) => ({ name: n.slice(prefix.length + 1), id: n, created_at: '2026-10-15T10:00:00Z' })));
    }
    if ((t = url.pathname.match(/^\/storage\/v1\/object\/sign\/feedback\/(.+)$/))) return json({ signedURL: `/object/sign/feedback/${t[1]}?token=test` });
    if ((t = url.pathname.match(/^\/storage\/v1\/object\/(newsbilder|profilbilder|keepup|feedback)\/(.+)$/)) && req.method() === 'POST') {
      const pfad = decodeURIComponent(t[2]);
      // supabase-js schickt das Foto als Formular; ausgeliefert wird einfach ein echtes Foto
      dateien.set(pfad, readFileSync(FOTOS[m.hochgeladen.length % FOTOS.length]));
      m.hochgeladen.push(pfad);
      m.hochgeladenDaten.push(req.postDataBuffer() ?? Buffer.alloc(0));
      return json({ Key: `newsbilder/${pfad}` });
    }
    if (/^\/storage\/v1\/object\/(newsbilder|profilbilder|feedback)$/.test(url.pathname) && req.method() === 'DELETE') {
      m.geloescht.push(req.postDataJSON().prefixes);
      return json([]);
    }
    if ((t = url.pathname.match(/^\/storage\/v1\/object\/public\/(newsbilder|profilbilder|keepup)\/(.+)$/))) {
      const pfad = decodeURIComponent(t[2]);
      const inhalt = dateien.get(pfad) ?? (/^(vorhanden|u1|m1)\//.test(pfad) ? readFileSync(FOTOS[0]) : undefined);
      if (!inhalt) return route.fulfill({ status: 404, headers: cors });
      return route.fulfill({ status: 200, contentType: 'image/jpeg', body: inhalt, headers: cors });
    }
    if (url.pathname === '/functions/v1/inhalte') {
      m.neubau++;
      return json({ ok: true });
    }
    if (url.pathname === '/rest/v1/mitgliedschaften') {
      if (o.mitgliedschaft === undefined && !o.mitgliedschaften) return json({ message: 'relation "public.mitgliedschaften" does not exist', code: '42P01' }, 404);
      if (req.method() === 'GET') {
        const nur = url.searchParams.get('person')?.replace(/^eq\./, '');
        const zeilen = [...mitglieder.values()].filter((z) => !nur || z.person === nur);
        return json(einzeln ? (zeilen[0] ?? null) : zeilen);
      }
      const body = req.postDataJSON() as Record<string, unknown>;
      m.mitgliedschaftGespeichert.push(body);
      const neu = { pruefcode: '6f1c2b3a-0000-4000-8000-000000000001', ...mitglieder.get(String(body.person)), ...body, nummer: body.nummer ?? 'TNDD-2026-001' };
      mitglieder.set(String(body.person), neu);
      return json(einzeln ? neu : [neu], 201);
    }
    if (url.pathname === '/rest/v1/rpc/ausweis_pruefen') {
      const code = (req.postDataJSON() as { code: string }).code;
      const z = [...mitglieder.values()].find((x) => x.pruefcode === code);
      return json(z ? [{ name: profil.display_name, nummer: z.nummer, art: z.art, status: Number(z.bezahlt_bis) >= new Date().getFullYear() ? 'aktiv' : 'offen', gueltig_bis: `${z.bezahlt_bis}-12-31` }] : []);
    }
    if (url.pathname === '/rest/v1/mitgliedsantraege') {
      if (!o.antraege) return json({ message: 'relation "public.mitgliedsantraege" does not exist', code: '42P01' }, 404);
      if (req.method() === 'HEAD') return route.fulfill({ status: 200, headers: { ...cors, 'Content-Range': `0-0/${o.antraege.length}` } });
      if (req.method() === 'DELETE') o.antraege = o.antraege.filter((z) => `eq.${z.id}` !== url.searchParams.get('id'));
      return json(req.method() === 'GET' ? o.antraege : []);
    }
    if (url.pathname === '/rest/v1/rpc/member_directory') return json(o.verzeichnis ?? []);
    if (url.pathname === '/rest/v1/rpc/keepup_ich') return o.keepup ? json(o.keepupIch ?? null) : json({ message: 'function keepup_ich does not exist', code: 'PGRST202' }, 404);
    if (url.pathname === '/rest/v1/rpc/keepup_kontakte') return json(o.keepupKontakte ?? []);
    if (url.pathname === '/rest/v1/kalender_termine') {
      if (!o.kalender) return json({ message: 'relation "public.kalender_termine" does not exist', code: '42P01' }, 404);
      const id = url.searchParams.get('id')?.replace(/^eq\./, '');
      const body = ['POST', 'PATCH'].includes(req.method()) ? (req.postDataJSON() as Record<string, unknown>) : null;
      if (req.method() !== 'GET') m.kalenderAenderungen.push({ methode: req.method(), body });
      if (req.method() === 'GET') return json(m.kalender.filter((z) => !id || z.id === id));
      if (req.method() === 'DELETE') {
        m.kalender = m.kalender.filter((z) => z.id !== id);
        return json([]);
      }
      if (req.method() === 'POST') {
        const neu = { id: `t${m.kalender.length + 1}`, titel_en: '', zeit_text: '', kurz_en: '', text: '', link: '', format: '', personen: [], news: '', sichtbar: true, ...body };
        m.kalender.push(neu);
        return json(einzeln ? neu : [neu], 201);
      }
      m.kalender = m.kalender.map((z) => (z.id === id ? { ...z, ...body } : z));
      const neu = m.kalender.find((z) => z.id === id);
      return json(einzeln ? neu : [neu]);
    }
    if (url.pathname === '/rest/v1/public_keepup') return json(m.keepup.filter((z) => z.art === 'training'));
    if (url.pathname === '/rest/v1/rpc/training_anmelden') {
      if (!o.anmeldungen) return json({ message: 'function training_anmelden does not exist', code: 'PGRST202' }, 404);
      if (o.trainingVoll) return json({ message: 'Dieses Training ist voll.', code: 'P0001', hint: 'voll', details: null }, 400);
      const b = req.postDataJSON() as { p_datum: string };
      m.anmeldungen.push({ id: `a${m.anmeldungen.length + 1}`, datum: b.p_datum, person: 'u1', name: profil.display_name, email: '' });
      return json('00000000-0000-4000-8000-000000000001');
    }
    if (url.pathname === '/rest/v1/training_anmeldungen') {
      if (!o.anmeldungen) return json({ message: 'relation "public.training_anmeldungen" does not exist', code: '42P01' }, 404);
      const passt = (z: Record<string, unknown>) => ['id', 'datum', 'person'].every((k) => {
        const f = url.searchParams.get(k);
        return !f?.startsWith('eq.') || String(z[k]) === f.slice(3);
      });
      if (req.method() === 'DELETE') m.anmeldungen = m.anmeldungen.filter((z) => !passt(z));
      if (req.method() === 'PATCH') m.anmeldungen = m.anmeldungen.map((z) => (passt(z) ? { ...z, ...req.postDataJSON() } : z));
      return json(req.method() === 'GET' ? m.anmeldungen.filter(passt) : []);
    }
    if (url.pathname === '/rest/v1/keepup_termine') {
      if (!o.keepup) return json({ message: 'relation "public.keepup_termine" does not exist', code: '42P01' }, 404);
      // einfache PostgREST-Filter: id=eq./neq./in.(…), dozent=eq.
      const filter = (z: Record<string, unknown>) => [...url.searchParams].every(([k, v]) => {
        if (!['id', 'dozent'].includes(k)) return true;
        const [op, wert] = [v.slice(0, v.indexOf('.')), v.slice(v.indexOf('.') + 1)];
        if (op === 'eq') return String(z[k]) === wert;
        if (op === 'neq') return String(z[k]) !== wert;
        if (op === 'in') return wert.replace(/^\(|\)$/g, '').split(',').map((x) => x.replace(/^"|"$/g, '')).includes(String(z[k]));
        return true;
      });
      const body = ['POST', 'PATCH'].includes(req.method()) ? (req.postDataJSON() as Record<string, unknown>) : null;
      if (req.method() !== 'GET') m.keepupAenderungen.push({ methode: req.method(), body });
      if (req.method() === 'GET') {
        const zeilen = m.keepup.filter(filter);
        return json(einzeln ? (zeilen[0] ?? null) : zeilen);
      }
      if (req.method() === 'DELETE') {
        m.keepup = m.keepup.filter((z) => !filter(z));
        return json([]);
      }
      // wie der Trigger keepup_before_write: Veröffentlichen übernimmt den gespeicherten Text
      const schreiben = (alt: Record<string, unknown>) => {
        const neu = { ...alt, ...body };
        if (body && 'veroeffentlicht' in body) {
          if (body.veroeffentlicht === null) neu.veroeffentlicht = null;
          else {
            if (!String(neu.titel ?? '').trim() || !String(neu.kurz ?? '').trim()) throw new Error('Zum Veröffentlichen braucht es einen Titel und eine Kurzbeschreibung.');
            neu.veroeffentlicht = Object.fromEntries(INHALT.map((k) => [k, neu[k]]));
          }
        }
        return neu;
      };
      try {
        if (req.method() === 'POST') {
          const neu = schreiben(keepupZeile({}));
          m.keepup.push(neu);
          return json(einzeln ? neu : [neu], 201);
        }
        const neu = m.keepup.filter(filter).map(schreiben);
        m.keepup = m.keepup.map((z) => neu.find((n) => n.id === z.id) ?? z);
        return json(einzeln ? (neu[0] ?? null) : neu);
      } catch (e) {
        return json({ message: (e as Error).message, code: 'P0001' }, 400);
      }
    }
    if (url.pathname === '/functions/v1/einladen') {
      if (!o.einladungen) return route.fulfill({ status: 404, contentType: 'text/plain', body: 'Function not found', headers: cors });
      const body = req.postDataJSON() as Record<string, unknown>;
      m.einladen.push(body);
      if (body.aktion === 'offen') return json({ offen: o.einladungen });
      if (body.aktion === 'einladen') {
        if (body.email === 'lea@example.org') return json({ fehler: 'Für diese Adresse gibt es schon einen Zugang.' }, 409);
        o.einladungen.unshift({ id: 'neu1', email: body.email, name: body.name, eingeladen_am: new Date().toISOString() });
        return json({ id: 'neu1', email: body.email });
      }
      if (body.aktion === 'zuruecknehmen') o.einladungen.splice(o.einladungen.findIndex((x) => x.id === body.id), 1);
      return json({ ok: true });
    }
    if (['/rest/v1/open_calls', '/rest/v1/open_call_stand', '/rest/v1/open_call_netz'].includes(url.pathname)) {
      const tabelle = url.pathname.slice('/rest/v1/'.length);
      if (!o.openCalls) return json({ message: `relation "public.${tabelle}" does not exist`, code: '42P01' }, 404);
      const zeilen = { open_calls: m.openCalls, open_call_stand: m.ocStand, open_call_netz: m.ocNetz }[tabelle]!;
      // einfache PostgREST-Filter: spalte=eq.wert
      const filter = (z: Record<string, unknown>) => [...url.searchParams].every(([k, v]) => !v.startsWith('eq.') || ['select', 'on_conflict'].includes(k) || String(z[k]) === v.slice(3));
      const body = ['POST', 'PATCH'].includes(req.method()) ? (req.postDataJSON() as Record<string, unknown>) : null;
      if (!['GET', 'HEAD'].includes(req.method())) m.ocAenderungen.push({ tabelle, methode: req.method(), body, query: url.search });
      if (req.method() === 'HEAD') {
        const heute = url.searchParams.get('frist')?.replace(/^gte\./, '') ?? '';
        const n = zeilen.filter((z) => filter(z) && String(z.frist) >= heute).length;
        return route.fulfill({ status: 200, headers: { ...cors, 'Content-Range': `0-0/${n}` } });
      }
      if (req.method() === 'GET') return json(zeilen.filter(filter));
      if (req.method() === 'DELETE') {
        const weg = zeilen.filter(filter);
        weg.forEach((z) => zeilen.splice(zeilen.indexOf(z), 1));
        return json([]);
      }
      if (tabelle === 'open_calls') {
        if (req.method() === 'POST') {
          // wie der Trigger: Mitglieder melden nur zur Prüfung
          const redaktion = ['presse', 'vorstand', 'admin'].includes(String(profil.role));
          const neu = openCallZeile({ ...body, created_at: '2026-10-26T11:00:00Z', ...(redaktion ? {} : { status: 'pruefung', gemeldet_von: 'u1', hinweis: '', gemeinsam: false, vom_netzwerk: false }) });
          if (neu.status === 'frei') neu.geprueft_am = '2026-10-26';
          zeilen.push(neu);
          return json(einzeln ? neu : [neu], 201);
        }
        const z = zeilen.find(filter);
        if (z) Object.assign(z, body, body?.status === 'frei' ? { geprueft_am: z.geprueft_am ?? '2026-10-26' } : {});
        return json(einzeln ? (z ?? null) : z ? [z] : []);
      }
      // open_call_stand (upsert) und open_call_netz (insert)
      const schluessel = tabelle === 'open_call_stand' ? ['person', 'call_id'] : ['call_id', 'person', 'art'];
      const alt = zeilen.find((z) => schluessel.every((k) => z[k] === body?.[k]));
      if (alt) Object.assign(alt, body);
      else zeilen.push({ erinnert: [], ...body });
      return json(einzeln ? body : [body], 201);
    }
    if (url.pathname === '/rest/v1/feedback') {
      if (!o.feedback) return json({ message: 'relation "public.feedback" does not exist', code: '42P01' }, 404);
      // einfache PostgREST-Filter: spalte=eq.wert, spalte=in.(…); Mitglieder sehen nur ihre eigenen (wie die Regeln)
      const redaktion = ['presse', 'vorstand', 'admin'].includes(String(profil.role));
      const filter = (z: Record<string, unknown>) => (redaktion || z.person === 'u1') && [...url.searchParams].every(([k, v]) => {
        if (['select', 'order', 'limit'].includes(k)) return true;
        if (v.startsWith('eq.')) return String(z[k]) === v.slice(3);
        if (v.startsWith('in.')) return v.slice(3).replace(/^\(|\)$/g, '').split(',').map((x) => x.replace(/^"|"$/g, '')).includes(String(z[k]));
        return true;
      });
      const body = ['POST', 'PATCH'].includes(req.method()) ? (req.postDataJSON() as Record<string, unknown>) : null;
      if (!['GET', 'HEAD'].includes(req.method())) m.feedbackAenderungen.push({ methode: req.method(), body, query: url.search });
      if (req.method() === 'HEAD') return route.fulfill({ status: 200, headers: { ...cors, 'Content-Range': `0-0/${m.feedback.filter(filter).length}` } });
      if (req.method() === 'GET') return json(m.feedback.filter(filter).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))));
      if (req.method() === 'DELETE') {
        m.feedback = m.feedback.filter((z) => !filter(z));
        return json([]);
      }
      if (req.method() === 'POST') {
        // wie der Trigger feedback_before_write: immer „neu“ ohne Antwort
        const neu = feedbackZeile({ ...body, status: 'neu', antwort: '', created_at: '2026-12-08T09:00:00Z' });
        m.feedback.push(neu);
        return json(einzeln ? neu : [neu], 201);
      }
      if (!redaktion) return json([]);
      m.feedback = m.feedback.map((z) => (filter(z) ? { ...z, ...body, beantwortet_am: body?.antwort ? '2026-12-08T10:00:00Z' : null } : z));
      return json(m.feedback.filter(filter));
    }
    if (url.pathname === '/functions/v1/ausweis') {
      m.wallet++;
      return json({ url: 'https://pay.google.com/gp/v/save/test-jwt' });
    }
    if (url.pathname === '/functions/v1/ausweis-apple') return json({ url: `${url.origin}/functions/v1/ausweis-apple?c=x` });
    if (url.pathname === '/rest/v1/rpc/offene_freigaben' || url.pathname === '/rest/v1/profiles_pending') return json([]);
    return json({ message: 'nicht nachgebaut' }, 404);
  });
  return m;
}

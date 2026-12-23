/**
 * Supabase Edge Function „register“ – Verbindung zwischen Website und TNDD Mitgliederregister (Google-Tabelle).
 *
 * Führend ist das Register: Dort entstehen Anmelde- und Mitgliedsnummern, dort hakt der Verein Zahlungen ab und
 * nimmt auf. Die Daten laufen deshalb so:
 *   - hin:    neue Anträge von „Mitglied werden“ (Tabelle mitgliedsantraege). Steht ein Antrag im Register, werden
 *             Anschrift und Telefon hier gestrichen.
 *   - zurück: Nummer, Art, Eintritt, bezahlt bis und Austritt für alle, die ein Konto im internen Bereich haben
 *             (Tabelle mitgliedschaften), dazu der Stand der übergebenen Anträge. Gefragt wird nur nach den
 *             E-Mail-Adressen der Konten; wer im Register nicht steht, bleibt unverändert.
 *
 * Aufrufe (POST):
 *   { aktion: "antraege" }   nur Anträge übergeben (Datenbank, gleich nach dem Absenden)
 *   { aktion: "abgleich" }   beides (täglicher Lauf und der Knopf unter Intern → Mitglieder)
 * Erlaubt mit dem Service-Schlüssel (Datenbank, Cron) oder mit der Anmeldung von Vorstand und Admin.
 *
 * Gegenstück: google/mitgliederregister/77_Register_Website.gs (Web-App der Tabelle, geschützt mit einem Dienstschlüssel).
 * Secrets: REGISTER_URL (Adresse der Web-App, …/exec), REGISTER_SCHLUESSEL (Dienstschlüssel aus dem Menü der Tabelle).
 * Einrichtung: docs/mitgliederregister.md.
 *
 * Bewusst eine einzige Datei ohne Importe (wie „inhalte“, „einladen“, „ausweis“): lässt sich im Dashboard hineinkopieren.
 */

export interface Env {
  supabaseUrl: string;
  anonKey: string;
  serviceKey: string;
  registerUrl: string;
  registerSchluessel: string;
}

interface Antrag {
  id: string;
  email: string;
  created_at: string;
  angaben: Record<string, unknown>;
  register_nr: string | null;
  register_status: string | null;
}
interface Mitglied {
  email: string;
  nummer: string;
  beitragsart: string;
  /** Eintritt und Austritt als JJJJ-MM-TT, sonst leer */
  seit: string;
  austritt: string;
  /** letztes bezahltes Jahr, leer = noch keins; beitragsfrei: laufendes Jahr */
  bis: number | '';
}
interface Zeile {
  person: string;
  nummer: string | null;
  art: string;
  seit: string | null;
  bezahlt_bis: number | null;
  ende: string | null;
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8' } });

class Fehler extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** So viele Anträge gehen je Aufruf ans Register (jeder verschickt dort eine Mail) */
const STAPEL = 10;
/** Stände, bei denen sich im Register noch etwas tut */
const LAUFEND = ['offen', 'bezahlt', 'prüfen'];
const ARTEN: Record<string, string> = { regulär: 'Ordentliches Mitglied', fördernd: 'Fördermitglied', ehrenmitglied: 'Ehrenmitglied' };

/** Zeile in „mitgliedschaften“ nach dem Stand im Register; null = nichts zu ändern */
export function neueZeile(m: Mitglied, person: string, alt: Zeile | undefined): Zeile | null {
  const art = ARTEN[m.beitragsart] ?? alt?.art ?? 'Ordentliches Mitglied';
  const neu: Zeile = {
    person,
    nummer: m.nummer,
    // Zusatz des Vorstands behalten („Ordentliches Mitglied · Tanzschaffende“)
    art: alt?.art.startsWith(art) ? alt.art : art,
    seit: m.seit || alt?.seit || null,
    // Das Register beginnt mit 2027: frühere Zahlungen kennt nur die Website
    bezahlt_bis: m.bis === '' ? (alt?.bezahlt_bis ?? null) : Number(m.bis),
    ende: m.austritt || null,
  };
  return alt && (Object.keys(neu) as (keyof Zeile)[]).every((k) => neu[k] === alt[k]) ? null : neu;
}

/** Rolle, die ein Schlüssel angibt; ungeprüft, nur um Personen und Dienst zu unterscheiden */
function rolleImSchluessel(schluessel: string): string {
  try {
    return (JSON.parse(atob(schluessel.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))) as { role?: string }).role ?? '';
  } catch {
    return '';
  }
}

export async function handle(req: Request, env: Env, f: typeof fetch = fetch): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ fehler: 'Nur POST.' }, 405);
  const h = { apikey: env.serviceKey, Authorization: `Bearer ${env.serviceKey}`, 'Content-Type': 'application/json' };

  /** Datenbank mit dem Service-Schlüssel */
  const db = async (pfad: string, init: RequestInit = {}) => {
    const r = await f(`${env.supabaseUrl}/rest/v1/${pfad}`, { ...init, headers: { ...h, Prefer: 'return=minimal', ...(init.headers as Record<string, string>) } });
    if (!r.ok) throw new Fehler(502, 'Die Datenbank hat nicht geantwortet.');
    return r;
  };
  const register = async <T>(body: Record<string, unknown>): Promise<T> => {
    let j: ({ ok: boolean; fehler?: string } & T) | null = null;
    try {
      // Google antwortet über eine Weiterleitung; fetch folgt ihr von selbst
      const r = await f(env.registerUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, k: env.registerSchluessel }) });
      j = await r.json();
    } catch {
      /* keine Verbindung oder eine Anmeldeseite statt Daten */
    }
    if (!j) throw new Fehler(502, 'Das Mitgliederregister antwortet nicht. Ist die Web-App bereitgestellt (Zugriff: Jeder)?');
    if (!j.ok) throw new Fehler(502, `Das Mitgliederregister lehnt ab: ${j.fehler ?? 'unbekannter Fehler'}`);
    return j;
  };

  /** Offene Anträge ans Register geben. Mehrfach ist harmlos: Das Register erkennt einen Antrag an seiner Kennung. */
  async function antraege() {
    const offen = (await (await db(`mitgliedsantraege?select=id,email,created_at,angaben&register_nr=is.null&erledigt_am=is.null&angaben=neq.%7B%7D&order=created_at&limit=${STAPEL}`)).json()) as Antrag[];
    if (!offen.length) return 0;
    try {
      const { ergebnis } = await register<{ ergebnis: { id: string; nr: string; status: string }[] }>({
        dienst: 'antraege',
        antraege: offen.map((a) => ({ ...a.angaben, id: a.id, email: a.email, zeit: a.created_at })),
      });
      for (const e of ergebnis) {
        const a = offen.find((x) => x.id === e.id);
        if (!a) continue;
        const { strasse: _s, plz: _p, ort: _o, telefon: _t, ...rest } = a.angaben;
        await db(`mitgliedsantraege?id=eq.${a.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ register_nr: e.nr, register_status: e.status, register_am: new Date().toISOString(), register_fehler: null, angaben: rest }),
        });
      }
      return ergebnis.length;
    } catch (e) {
      const text = e instanceof Fehler ? e.message : 'Übergabe abgebrochen.';
      await db(`mitgliedsantraege?id=in.(${offen.map((a) => a.id).join(',')})&register_nr=is.null`, { method: 'PATCH', body: JSON.stringify({ register_fehler: text }) });
      throw e;
    }
  }

  /** Stand aus dem Register holen: Mitgliedschaften der Konten und laufende Anträge */
  async function stand() {
    // E-Mail-Adressen der Konten, seitenweise
    const konten = new Map<string, string>();
    for (let seite = 1; ; seite++) {
      const r = await f(`${env.supabaseUrl}/auth/v1/admin/users?page=${seite}&per_page=1000`, { headers: h });
      if (!r.ok) throw new Fehler(502, 'Die Liste der Zugänge ließ sich nicht laden.');
      const { users } = (await r.json()) as { users: { id: string; email?: string }[] };
      users.forEach((u) => u.email && konten.set(u.email.toLowerCase(), u.id));
      if (users.length < 1000) break;
    }
    const antraege = (await (await db(`mitgliedsantraege?select=id,register_nr,register_status&register_status=in.(${LAUFEND.join(',')})`)).json()) as Antrag[];
    const zeilen = (await (await db('mitgliedschaften?select=person,nummer,art,seit,bezahlt_bis,ende')).json()) as Zeile[];
    const s = await register<{ mitglieder: Mitglied[]; anmeldungen: Record<string, string> }>({
      dienst: 'stand', emails: [...konten.keys()], anmeldungen: antraege.map((a) => a.register_nr),
    });

    let geaendert = 0;
    const fehler: string[] = [];
    for (const m of s.mitglieder) {
      const person = konten.get(m.email);
      const neu = person && neueZeile(m, person, zeilen.find((z) => z.person === person));
      if (!neu) continue;
      try {
        await db('mitgliedschaften?on_conflict=person', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(neu) });
        geaendert++;
      } catch {
        fehler.push(m.nummer);   // z. B. Nummer hier von Hand bei jemand anderem eingetragen
      }
    }
    for (const a of antraege) {
      const neu = s.anmeldungen[a.register_nr ?? ''];
      if (neu && neu !== a.register_status) await db(`mitgliedsantraege?id=eq.${a.id}`, { method: 'PATCH', body: JSON.stringify({ register_status: neu }) });
    }
    return { gefunden: s.mitglieder.length, geaendert, nichtGespeichert: fehler };
  }

  /**
   * Täglicher Lauf und Trigger schicken den service_role-Schlüssel aus dem Vault. Er muss nicht Zeichen für Zeichen der
   * sein, den Supabase der Funktion mitgibt (neue Schlüsselarten, neu ausgestellt): Dann prüft ihn Supabase selbst, denn
   * die Liste der Konten öffnet nur ein gültiger Service-Schlüssel dieses Projekts.
   */
  async function vomDienst(auth: string): Promise<boolean> {
    const schluessel = auth.replace(/^Bearer /, '');
    if (rolleImSchluessel(schluessel) !== 'service_role') return false;
    const r = await f(`${env.supabaseUrl}/auth/v1/admin/users?page=1&per_page=1`, { headers: { apikey: schluessel, Authorization: `Bearer ${schluessel}` } });
    if (!r.ok) throw new Fehler(401, 'Der Schlüssel „service_role_key“ im Vault gilt nicht für dieses Projekt.');
    return true;
  }

  try {
    if (!env.serviceKey) throw new Fehler(503, 'Die Verbindung zum Mitgliederregister ist noch nicht eingerichtet.');
    const auth = req.headers.get('Authorization') ?? '';
    if (auth !== `Bearer ${env.serviceKey}` && !(await vomDienst(auth))) {
      // Vorstand oder Admin, geprüft mit der eigenen Anmeldung
      const eigene = { apikey: env.anonKey, Authorization: auth };
      const u = await f(`${env.supabaseUrl}/auth/v1/user`, { headers: eigene });
      if (!u.ok) throw new Fehler(401, 'Bitte melde dich neu an.');
      const { id } = (await u.json()) as { id: string };
      const p = await f(`${env.supabaseUrl}/rest/v1/profiles?select=role&id=eq.${encodeURIComponent(id)}`, { headers: eigene });
      const [profil] = p.ok ? ((await p.json()) as { role: string }[]) : [];
      if (!profil || !['vorstand', 'admin'].includes(profil.role)) throw new Fehler(403, 'Abgleichen darf nur der Vorstand.');
    }
    if (!env.registerUrl || !env.registerSchluessel) {
      throw new Fehler(503, 'Die Verbindung zum Mitgliederregister ist noch nicht eingerichtet (docs/mitgliederregister.md).');
    }
    const { aktion } = (await req.json().catch(() => ({}))) as { aktion?: string };
    if (aktion !== 'antraege' && aktion !== 'abgleich') throw new Fehler(400, 'Unbekannte Aktion.');
    const uebergeben = await antraege();
    return json({ uebergeben, ...(aktion === 'abgleich' ? await stand() : {}) });
  } catch (e) {
    return json({ fehler: e instanceof Fehler ? e.message : 'Das hat nicht geklappt.' }, e instanceof Fehler ? e.status : 500);
  }
}

// Nur in Supabase (Deno) starten, nicht in den Tests
declare const Deno: { env: { get(k: string): string | undefined }; serve(h: (r: Request) => Response | Promise<Response>): void } | undefined;
if (typeof Deno !== 'undefined') {
  const e = (k: string) => Deno!.env.get(k) ?? '';
  Deno.serve((req) =>
    handle(req, {
      supabaseUrl: e('SUPABASE_URL'),
      anonKey: e('SUPABASE_ANON_KEY'),
      serviceKey: e('SUPABASE_SERVICE_ROLE_KEY'),
      registerUrl: e('REGISTER_URL'),
      registerSchluessel: e('REGISTER_SCHLUESSEL'),
    }),
  );
}

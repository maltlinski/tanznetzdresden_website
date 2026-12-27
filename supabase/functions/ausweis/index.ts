/**
 * Supabase Edge Function „ausweis“ – Mitgliedsausweis fürs Handy (Intern → Mein Status).
 *
 * Google Wallet: Aussteller der Karten ist allein die Google-Tabelle „TNDD Vereinsausweise“ (Apps Script). Sie legt die
 * Karten an, sperrt sie und gleicht sie jede Nacht mit der Mitgliederliste ab. Diese Funktion ist nur der Eingang für
 * angemeldete Mitglieder: Sie prüft Anmeldung und Beitrag und holt dort mit Mitgliedsnummer und E-Mail-Adresse des
 * Kontos den persönlichen Link „Zu Google Wallet hinzufügen“. Passen Nummer und Adresse nicht zusammen, gibt es keinen
 * Link: Die Nummern der alten Liste und des Registers können sich überschneiden.
 *
 * Bewusst eine einzige Datei ohne Importe (wie „inhalte“): lässt sich im Dashboard hineinkopieren.
 *
 * Aufruf: POST { sprache?: "de" | "en" } mit der Anmeldung der Person → { url }, sonst { fehler }.
 *
 * Gegenstück: google/vereinsausweise/55_Ausweise_Dienst.gs (Dienst „link“). Einrichtung: docs/intern.md („Google Wallet“).
 * Secrets: AUSWEISE_URL (Adresse der Web-App, …/exec), AUSWEISE_SCHLUESSEL (Dienstschlüssel aus dem Menü der Tabelle).
 * SUPABASE_URL und SUPABASE_ANON_KEY setzt Supabase selbst.
 */

export interface Env {
  supabaseUrl: string;
  anonKey: string;
  ausweiseUrl: string;
  ausweiseSchluessel: string;
}

interface Mitgliedschaft {
  nummer: string | null;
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

/** Status, deutscher und englischer Satz (die Seite gibt es unter /intern/ und /en/intern/) */
const FEHLER = {
  anmelden: [401, 'Bitte melde dich neu an.', 'Please log in again.'],
  leer: [404, 'Für dich sind noch keine Mitgliedsdaten eingetragen.', 'Your membership details have not been entered yet.'],
  beitrag: [409, 'Der Ausweis gilt erst mit bezahltem Beitrag.', 'The card is only valid once your fee is paid.'],
  einrichten: [503, 'Google Wallet ist noch nicht eingerichtet.', 'Google Wallet has not been set up yet.'],
  dienst: [502, 'Das hat gerade nicht geklappt. Bitte versuch es in ein paar Minuten noch einmal.', 'That did not work. Please try again in a few minutes.'],
  // Gründe aus der Ausweistabelle (waDienstLink_)
  gestoert: [502, 'Die Mitgliederliste antwortet gerade nicht. Bitte versuch es später noch einmal.', 'The member list is not responding right now. Please try again later.'],
  unbekannt: [409, 'Für deine Mitgliedsnummer gibt es noch keine Karte. Bitte schreib dem Vorstand.', 'There is no card for your membership number yet. Please write to the board.'],
  email: [409, 'In der Mitgliederliste steht eine andere E-Mail-Adresse als in deinem Konto. Bitte schreib dem Vorstand.', 'The member list has a different email address than your account. Please write to the board.'],
  test: [409, 'Die Karte für Google Wallet testen wir gerade noch. Bald gibt es sie für alle.', 'We are still testing the Google Wallet card. It will be available to everyone soon.'],
  ohne: [409, 'Für dich ist eingetragen, dass du keine Karte möchtest. Bitte schreib dem Vorstand, wenn sich das geändert hat.', 'You asked us not to issue a card. Please write to the board if you have changed your mind.'],
  ungueltig: [409, 'In der Mitgliederliste ist deine Karte noch nicht freigeschaltet. Ist dein Beitrag bezahlt? Dann schreib bitte dem Vorstand.', 'Your card is not active in the member list yet. If your fee is paid, please write to the board.'],
  gesperrt: [409, 'Deine Karte ist gesperrt. Eine neue bekommst du vom Vorstand.', 'Your card is blocked. The board can issue you a new one.'],
} as const satisfies Record<string, readonly [number, string, string]>;

class Fehler extends Error {
  constructor(public art: keyof typeof FEHLER) {
    super(art);
  }
}

type Stand = Pick<Mitgliedschaft, 'bezahlt_bis' | 'ende'>;
/** Beitrag für das laufende Jahr bezahlt oder bis 31. März für das Vorjahr (Regel wie in src/lib/mitgliedschaft.ts) */
export const aktiv = (m: Stand, jetzt = new Date()) => {
  const tag = jetzt.toISOString().slice(0, 10);
  const jahr = jetzt.getUTCFullYear();
  if ((m.ende && m.ende < tag) || m.bezahlt_bis == null) return false;
  return m.bezahlt_bis >= jahr || (m.bezahlt_bis === jahr - 1 && tag <= `${jahr}-03-31`);
};

/** Konto und Mitgliedschaft der angemeldeten Person, gelesen mit ihrer eigenen Anmeldung (Row Level Security) */
async function laden(req: Request, env: Env, f: typeof fetch) {
  const auth = req.headers.get('Authorization') ?? '';
  if (!/^Bearer\s+\S+/.test(auth)) throw new Fehler('anmelden');
  const h = { apikey: env.anonKey, Authorization: auth };
  const u = await f(`${env.supabaseUrl}/auth/v1/user`, { headers: h });
  if (!u.ok) throw new Fehler('anmelden');
  const { id, email } = (await u.json()) as { id: string; email?: string };
  const r = await f(`${env.supabaseUrl}/rest/v1/mitgliedschaften?select=nummer,bezahlt_bis,ende&person=eq.${encodeURIComponent(id)}`, { headers: h });
  if (!r.ok) throw new Fehler('dienst');
  const [ms] = (await r.json()) as Mitgliedschaft[];
  if (!ms) throw new Fehler('leer');
  return { email: email ?? '', ms };
}

async function googleLink(env: Env, nummer: string, email: string, f: typeof fetch): Promise<string> {
  let antwort: { ok?: boolean; url?: string; grund?: string; fehler?: string };
  try {
    const r = await f(env.ausweiseUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dienst: 'link', k: env.ausweiseSchluessel, mitglied: nummer, email }),
      signal: AbortSignal.timeout(60_000),
    });
    // Ohne neue Bereitstellung oder mit falscher Adresse antwortet Google mit einer HTML-Seite
    antwort = await r.json();
  } catch (e) {
    console.error('Ausweistabelle antwortet nicht:', e);
    throw new Fehler('dienst');
  }
  if (antwort.grund) throw new Fehler(Object.hasOwn(FEHLER, antwort.grund) ? (antwort.grund as keyof typeof FEHLER) : 'dienst');
  if (!antwort.ok || !antwort.url?.startsWith('https://pay.google.com/gp/v/save/')) {
    console.error('Ausweistabelle lehnt ab:', antwort.fehler ?? 'kein Link');
    throw new Fehler('dienst');
  }
  return antwort.url;
}

export async function handle(req: Request, env: Env, f: typeof fetch = fetch): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ fehler: 'Nur POST.' }, 405);
  const { sprache } = ((await req.json().catch(() => null)) ?? {}) as { sprache?: string };
  try {
    if (!env.ausweiseUrl || !env.ausweiseSchluessel) throw new Fehler('einrichten');
    const { email, ms } = await laden(req, env, f);
    if (!aktiv(ms)) throw new Fehler('beitrag');
    // Nummern aus der Zeit vor dem Register (TNDD-2026-001) kennt die Ausweistabelle nicht
    if (!ms.nummer || !/^M-\d+$/.test(ms.nummer)) throw new Fehler('unbekannt');
    return json({ url: await googleLink(env, ms.nummer, email, f) });
  } catch (e) {
    if (!(e instanceof Fehler)) console.error(e);
    const [status, de, en] = FEHLER[e instanceof Fehler ? e.art : 'dienst'];
    return json({ fehler: sprache === 'en' ? en : de }, status);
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
      ausweiseUrl: e('AUSWEISE_URL'),
      ausweiseSchluessel: e('AUSWEISE_SCHLUESSEL'),
    }),
  );
}

/**
 * Supabase Edge Function „ausweis-apple“ – Mitgliedsausweis für Apple Wallet (Intern → Mein Status).
 *
 * Baut aus den Angaben der Prüfseite (Datenbankfunktion ausweis_pruefen: Name, Nummer, Art, gültig bis) eine
 * Karte als .pkpass: ein ZIP aus pass.json, Bildern und einer Signatur mit dem Zertifikat des Apple-Entwicklerkontos.
 * Die Karte läuft mit dem Beitrag ab („gültig bis“); danach holt sich das Mitglied hier die nächste, sie ersetzt die alte.
 * Bewusst ohne Push-Dienst: Ob die Mitgliedschaft gerade gilt, zeigt immer der QR-Code (/mitglied/pruefen/).
 *
 * Aufrufe:
 *   POST  mit der Anmeldung der Person, { sprache?: "de" | "en" } → { url } (Adresse der Karte, fünf Minuten gültig)
 *   GET   ?c=…&bis=…&s=…  → die Karte. iPhones öffnen sie nur von einer echten Adresse, und die kann keine Anmeldung
 *         mitschicken. Deshalb ist die Adresse unterschrieben, und in Supabase muss „Verify JWT“ für diese Funktion aus sein.
 *
 * Secrets: SITE_URL (Adresse der Website mit Unterpfad), APPLE_PASS_TYPE_ID (pass.de.…), APPLE_TEAM_ID, APPLE_ZERTIFIKAT,
 * APPLE_SCHLUESSEL (privater Schlüssel, „BEGIN PRIVATE KEY“) und APPLE_WWDR (Zwischenzertifikat von Apple), alle drei als PEM.
 * Einrichtung: docs/intern.md („Apple Wallet“).
 *
 * Bewusst eine einzige Datei ohne Importe (wie „inhalte“): lässt sich im Dashboard hineinkopieren. Signatur (CMS) und ZIP
 * sind deshalb von Hand gebaut; tests/intern.spec.ts prüft sie mit openssl und unzip.
 */

export interface Env {
  supabaseUrl: string;
  anonKey: string;
  siteUrl: string;
  passTypeId: string;
  teamId: string;
  zertifikat: string;
  schluessel: string;
  wwdr: string;
}

interface Ausweis {
  name: string;
  nummer: string | null;
  art: string;
  status: string;
  gueltig_bis: string;
}

type Bytes = Uint8Array<ArrayBuffer>;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8' } });

/** Status, deutscher und englischer Satz (die Seite gibt es unter /intern/ und /en/intern/) */
const FEHLER = {
  anmelden: [401, 'Bitte melde dich neu an.', 'Please log in again.'],
  leer: [404, 'Für dich sind noch keine Mitgliedsdaten eingetragen.', 'Your membership details have not been entered yet.'],
  beitrag: [409, 'Der Ausweis gilt erst mit bezahltem Beitrag.', 'The card is only valid once your fee is paid.'],
  link: [403, 'Dieser Link ist abgelaufen. Bitte hol dir die Karte noch einmal unter „Mein Status“.', 'This link has expired. Please get the card again under “My status”.'],
  einrichten: [503, 'Apple Wallet ist noch nicht eingerichtet.', 'Apple Wallet has not been set up yet.'],
  dienst: [502, 'Das hat gerade nicht geklappt. Bitte versuch es in ein paar Minuten noch einmal.', 'That did not work. Please try again in a few minutes.'],
} as const satisfies Record<string, readonly [number, string, string]>;

class Fehler extends Error {
  constructor(public art: keyof typeof FEHLER) {
    super(art);
  }
}

const utf8 = (s: string): Bytes => new TextEncoder().encode(s);
const verbinden = (...teile: Uint8Array[]): Bytes => {
  const alles = new Uint8Array(teile.reduce((n, t) => n + t.length, 0));
  let i = 0;
  for (const t of teile) {
    alles.set(t, i);
    i += t.length;
  }
  return alles;
};
const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
/** PEM → DER; in Secrets stehen Zeilenumbrüche manchmal als „\n“ */
const ausPem = (pem: string): Bytes =>
  Uint8Array.from(atob(pem.replace(/\\n/g, '\n').replace(/-----[^-]+-----/g, '').replace(/\s+/g, '')), (c) => c.charCodeAt(0));

// ---------- Signatur: CMS SignedData (RFC 5652), abgesetzt, RSA mit SHA-256 ----------

/** ASN.1-Baustein (DER): Kennung, Länge, Inhalt */
function der(tag: number, ...inhalt: Uint8Array[]): Bytes {
  const v = verbinden(...inhalt);
  const n: number[] = [];
  for (let l = v.length; l > 0; l >>>= 8) n.unshift(l & 255);
  return verbinden(Uint8Array.from(v.length < 128 ? [tag, v.length] : [tag, 128 + n.length, ...n]), v);
}
/** Baustein an Stelle `i` lesen: wo der Inhalt beginnt und wo der Baustein endet */
function lesen(b: Uint8Array, i: number) {
  if (b[i + 1] < 128) return { inhalt: i + 2, ende: i + 2 + b[i + 1] };
  const n = b[i + 1] & 127;
  let laenge = 0;
  for (let k = 0; k < n; k++) laenge = laenge * 256 + b[i + 2 + k];
  return { inhalt: i + 2 + n, ende: i + 2 + n + laenge };
}
/** Aussteller und Seriennummer eines Zertifikats: daran erkennt der Empfänger, wer unterschrieben hat */
function ausstellerUndNummer(zertifikat: Bytes): Bytes {
  let i = lesen(zertifikat, lesen(zertifikat, 0).inhalt).inhalt;
  if (zertifikat[i] === 0xa0) i = lesen(zertifikat, i).ende; // Version
  const nummer = lesen(zertifikat, i).ende;
  const verfahren = lesen(zertifikat, nummer).ende;
  return der(0x30, zertifikat.slice(verfahren, lesen(zertifikat, verfahren).ende), zertifikat.slice(i, nummer));
}
const oid = (h: string) => der(0x06, Uint8Array.from(h.match(/../g)!, (x) => parseInt(x, 16)));
const OID = {
  daten: oid('2a864886f70d010701'),
  signiert: oid('2a864886f70d010702'),
  attrArt: oid('2a864886f70d010903'),
  attrPruefsumme: oid('2a864886f70d010904'),
  attrZeit: oid('2a864886f70d010905'),
  rsa: oid('2a864886f70d010101'),
  sha256: oid('608648016503040201'),
};
const NULL = der(0x05);
const EINS = der(0x02, Uint8Array.of(1));

export async function signieren(daten: Bytes, env: Pick<Env, 'zertifikat' | 'schluessel' | 'wwdr'>, jetzt = new Date()): Promise<Bytes> {
  const zertifikat = ausPem(env.zertifikat);
  const schluessel = await crypto.subtle.importKey('pkcs8', ausPem(env.schluessel), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const pruefsumme = new Uint8Array(await crypto.subtle.digest('SHA-256', daten));
  const zeit = `${jetzt.toISOString().slice(2, 19).replace(/[-T:]/g, '')}Z`;
  const attribute = verbinden(
    // In DER steht eine Menge nach Größe sortiert; diese Reihenfolge ist es (24, 28 und 47 Byte Inhalt)
    der(0x30, OID.attrArt, der(0x31, OID.daten)),
    der(0x30, OID.attrZeit, der(0x31, der(0x17, utf8(zeit)))),
    der(0x30, OID.attrPruefsumme, der(0x31, der(0x04, pruefsumme))),
  );
  // Unterschrieben wird die Menge als SET (0x31), in der Datei steht sie als [0] (0xa0)
  const unterschrift = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', schluessel, der(0x31, attribute)));
  const sha256 = der(0x30, OID.sha256, NULL);
  const unterzeichner = der(0x30, EINS, ausstellerUndNummer(zertifikat), sha256, der(0xa0, attribute), der(0x30, OID.rsa, NULL), der(0x04, unterschrift));
  const signiert = der(0x30, EINS, der(0x31, sha256), der(0x30, OID.daten), der(0xa0, zertifikat, ausPem(env.wwdr)), der(0x31, unterzeichner));
  return der(0x30, OID.signiert, der(0xa0, signiert));
}

// ---------- ZIP ohne Kompression ----------

function crc32(b: Uint8Array): number {
  let c = ~0;
  for (const x of b) {
    c ^= x;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
  }
  return ~c >>> 0;
}
const zahlen = (...felder: [wert: number, bytes: 2 | 4][]) =>
  Uint8Array.from(felder.flatMap(([w, n]) => Array.from({ length: n }, (_, i) => (w >>> (8 * i)) & 255)));

export function zip(dateien: Record<string, Bytes>): Bytes {
  const koerper: Uint8Array[] = [];
  const verzeichnis: Uint8Array[] = [];
  let ort = 0;
  for (const [name, inhalt] of Object.entries(dateien)) {
    const n = utf8(name);
    // Version 2.0, keine Kompression, Datum 1.1.1980
    const angaben = zahlen([20, 2], [0, 2], [0, 2], [0, 2], [0x21, 2], [crc32(inhalt), 4], [inhalt.length, 4], [inhalt.length, 4], [n.length, 2], [0, 2]);
    const eintrag = verbinden(zahlen([0x04034b50, 4]), angaben, n, inhalt);
    koerper.push(eintrag);
    verzeichnis.push(verbinden(zahlen([0x02014b50, 4], [20, 2]), angaben, zahlen([0, 2], [0, 2], [0, 2], [0, 4], [ort, 4]), n));
    ort += eintrag.length;
  }
  const v = verbinden(...verzeichnis);
  return verbinden(...koerper, v, zahlen([0x06054b50, 4], [0, 2], [0, 2], [verzeichnis.length, 2], [verzeichnis.length, 2], [v.length, 4], [ort, 4], [0, 2]));
}

// ---------- Karte ----------

/** Inhalt der Karte (Apple: „generic pass“) */
export function pass(env: Env, a: Ausweis, code: string) {
  const site = env.siteUrl.replace(/\/?$/, '/');
  const [jahr, monat, tag] = a.gueltig_bis.split('-');
  const pruefen = `${site}mitglied/pruefen/?c=${code}`;
  return {
    formatVersion: 1,
    passTypeIdentifier: env.passTypeId,
    teamIdentifier: env.teamId,
    // gleiche Nummer = dieselbe Karte: Die neue ersetzt im nächsten Jahr die alte
    serialNumber: code,
    organizationName: 'TanzNetzDresden e.V.',
    description: 'Mitgliedsausweis TanzNetzDresden e.V.',
    logoText: 'TanzNetzDresden e.V.',
    // --purple, Weiß und --cyan aus dem Designsystem
    backgroundColor: 'rgb(46, 26, 77)',
    foregroundColor: 'rgb(255, 255, 255)',
    labelColor: 'rgb(72, 198, 215)',
    // Ende des Tages in Deutschland; im Sommer eine Stunde zu lang, das schadet nicht
    expirationDate: `${a.gueltig_bis}T23:59:59+01:00`,
    sharingProhibited: true,
    generic: {
      primaryFields: [{ key: 'name', label: 'Mitglied', value: a.name }],
      secondaryFields: [
        { key: 'nummer', label: 'Mitgliedsnr.', value: a.nummer ?? '–' },
        { key: 'gueltig', label: 'Gültig bis', value: `${tag}.${monat}.${jahr}` },
      ],
      auxiliaryFields: [{ key: 'art', label: 'Art', value: a.art }],
      backFields: [
        { key: 'hinweis', label: 'Hinweis', value: 'Persönlich und nicht übertragbar. Ob der Ausweis gilt, zeigt der QR-Code.' },
        { key: 'website', label: 'Website', value: site },
      ],
    },
    barcodes: [{ format: 'PKBarcodeFormatQR', message: pruefen, messageEncoding: 'iso-8859-1', altText: a.nummer ?? '' }],
  };
}

async function karte(env: Env, a: Ausweis, code: string, f: typeof fetch): Promise<Bytes> {
  const bild = async (name: string): Promise<Bytes> => {
    const r = await f(`${env.siteUrl.replace(/\/?$/, '/')}${name}`);
    if (!r.ok) throw new Error(`${name}: ${r.status}`);
    return new Uint8Array(await r.arrayBuffer());
  };
  const [klein, gross] = await Promise.all([bild('icon-180.png'), bild('icon-192.png')]);
  const dateien: Record<string, Bytes> = {
    'pass.json': utf8(JSON.stringify(pass(env, a, code))),
    'icon.png': klein, 'icon@2x.png': klein, 'icon@3x.png': klein,
    'logo.png': gross, 'logo@2x.png': gross,
  };
  const summen: Record<string, string> = {};
  // SHA-1 schreibt Apple für das Verzeichnis so vor; unterschrieben wird mit SHA-256
  for (const [name, inhalt] of Object.entries(dateien)) summen[name] = hex(new Uint8Array(await crypto.subtle.digest('SHA-1', inhalt)));
  const manifest = utf8(JSON.stringify(summen));
  return zip({ ...dateien, 'manifest.json': manifest, signature: await signieren(manifest, env) });
}

async function pruefen(env: Env, code: string, f: typeof fetch): Promise<Ausweis> {
  const r = await f(`${env.supabaseUrl}/rest/v1/rpc/ausweis_pruefen`, {
    method: 'POST',
    headers: { apikey: env.anonKey, Authorization: `Bearer ${env.anonKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ code }),
  });
  if (!r.ok) throw new Error(`ausweis_pruefen: ${r.status}`);
  const [a] = (await r.json()) as Ausweis[];
  if (!a) throw new Fehler('leer');
  if (a.status !== 'aktiv') throw new Fehler('beitrag');
  return a;
}

/** Unterschrift unter die Adresse der Karte (HMAC, Geheimnis ist der private Schlüssel) */
const hmacKey = (env: Env) => crypto.subtle.importKey('raw', utf8(env.schluessel), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
const LINK_GILT_MS = 5 * 60_000;

async function link(req: Request, env: Env, f: typeof fetch): Promise<string> {
  const auth = req.headers.get('Authorization') ?? '';
  if (!/^Bearer\s+\S+/.test(auth)) throw new Fehler('anmelden');
  const h = { apikey: env.anonKey, Authorization: auth };
  const u = await f(`${env.supabaseUrl}/auth/v1/user`, { headers: h });
  if (!u.ok) throw new Fehler('anmelden');
  const { id } = (await u.json()) as { id: string };
  const r = await f(`${env.supabaseUrl}/rest/v1/mitgliedschaften?select=pruefcode&person=eq.${encodeURIComponent(id)}`, { headers: h });
  if (!r.ok) throw new Error(`mitgliedschaften: ${r.status}`);
  const [ms] = (await r.json()) as { pruefcode: string }[];
  if (!ms) throw new Fehler('leer');
  await pruefen(env, ms.pruefcode, f);
  const bis = String(Date.now() + LINK_GILT_MS);
  const s = hex(new Uint8Array(await crypto.subtle.sign('HMAC', await hmacKey(env), utf8(`${ms.pruefcode}|${bis}`))));
  return `${env.supabaseUrl}/functions/v1/ausweis-apple?${new URLSearchParams({ c: ms.pruefcode, bis, s })}`;
}

async function holen(req: Request, env: Env, f: typeof fetch): Promise<Response> {
  const q = new URL(req.url).searchParams;
  const [c, bis, s] = ['c', 'bis', 's'].map((k) => q.get(k) ?? '');
  const unterschrift = Uint8Array.from(s.match(/[0-9a-f]{2}/g) ?? [], (x) => parseInt(x, 16));
  const echt = await crypto.subtle.verify('HMAC', await hmacKey(env), unterschrift, utf8(`${c}|${bis}`));
  if (!echt || Number(bis) < Date.now()) throw new Fehler('link');
  const inhalt = await karte(env, await pruefen(env, c, f), c, f);
  return new Response(inhalt, {
    headers: { 'Content-Type': 'application/vnd.apple.pkpass', 'Content-Disposition': 'attachment; filename="Mitgliedsausweis.pkpass"', 'Cache-Control': 'no-store' },
  });
}

export async function handle(req: Request, env: Env, f: typeof fetch = fetch): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST' && req.method !== 'GET') return json({ fehler: 'Nur GET und POST.' }, 405);
  const sprache = req.method === 'POST' ? ((await req.json().catch(() => null)) as { sprache?: string } | null)?.sprache : undefined;
  try {
    if (Object.values(env).some((w) => !w)) throw new Fehler('einrichten');
    return req.method === 'POST' ? json({ url: await link(req, env, f) }) : await holen(req, env, f);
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
      siteUrl: e('SITE_URL'),
      passTypeId: e('APPLE_PASS_TYPE_ID'),
      teamId: e('APPLE_TEAM_ID'),
      zertifikat: e('APPLE_ZERTIFIKAT'),
      schluessel: e('APPLE_SCHLUESSEL'),
      wwdr: e('APPLE_WWDR'),
    }),
  );
}

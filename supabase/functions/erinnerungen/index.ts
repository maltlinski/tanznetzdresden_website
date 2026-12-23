/**
 * Supabase Edge Function „erinnerungen“ – Mails zu den Fristen der Open Calls (Intern → Open Calls,
 * docs/open-calls.md) und zur Anmeldung zum Training (docs/keep-up.md).
 *
 * Läuft einmal am Tag (Cron im Supabase-Dashboard). Wer bei einem Call „Erinnere mich“ eingeschaltet hat und noch
 * nicht eingereicht hat (Stand „gemerkt“ oder „in Arbeit“), bekommt 7 Tage und 1 Tag vor der Frist eine Mail.
 * Jede Erinnerung geht nur einmal raus (open_call_stand.erinnert).
 *
 * Training: Wer sich ohne Konto mit E-Mail anmeldet, bekommt gleich eine Bestätigung (die Datenbank ruft dafür mit
 * { anmeldung: <id> } auf) und am Vortag eine Erinnerung (täglicher Lauf). Beide mit Link zum Abmelden. Der Name aus
 * dem Formular steht nicht in der Mail: Sie geht an eine ungeprüfte Adresse und darf keinen fremden Text tragen.
 *
 * Verschickt wird über den eigenen Mailserver des Vereins (derselbe wie für die Login-Mails, SMTP mit SSL/TLS auf
 * Port 465 – Supabase sperrt die Ports 25 und 587). Kein weiterer Dienst.
 *
 * Aufruf nur mit dem Service-Schlüssel (Cron). Secrets: SITE_URL, SMTP_HOST, SMTP_PORT (Standard 465), SMTP_USER,
 * SMTP_PASS, SMTP_FROM (Absender-Adresse). SUPABASE_URL und SUPABASE_SERVICE_ROLE_KEY setzt Supabase selbst.
 *
 * Bewusst eine einzige Datei ohne Importe (wie „inhalte“, „einladen“, „ausweis“): lässt sich im Dashboard hineinkopieren.
 */

export interface Env {
  siteUrl: string;
  supabaseUrl: string;
  serviceKey: string;
  smtp: { host: string; port: number; user: string; pass: string; from: string };
}

/** Verbindung zum Mailserver (in Supabase: Deno.connectTls, in den Tests nachgebaut) */
export interface Leitung {
  lesen(): Promise<string>;
  schreiben(text: string): Promise<void>;
  schliessen(): void;
}
export type Verbinden = (host: string, port: number) => Promise<Leitung>;

export interface Mail {
  an: string;
  betreff: string;
  text: string;
}

interface Zeile {
  person: string;
  call_id: string;
  stand: string | null;
  sprache: string;
  erinnert: string[];
  open_calls: { titel: string; anbieter: string; frist: string; uhrzeit: string; link: string; status: string } | null;
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8' } });

export const heuteDresden = (d = new Date()) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(d);
const tageBis = (frist: string, heute: string) => Math.round((Date.parse(`${frist}T00:00:00Z`) - Date.parse(`${heute}T00:00:00Z`)) / 86400000);

/** Montag der Woche (JJJJ-MM-TT) */
const montag = (d: string) => {
  const x = new Date(`${d}T00:00:00Z`);
  x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7));
  return x.toISOString().slice(0, 10);
};

const MONATE = {
  de: ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
};

/** Welche Erinnerung ist heute fällig? '7' (bis 7 Tage vorher), '1' (am Tag davor oder am Tag selbst) oder keine */
export function faellig(z: Pick<Zeile, 'stand' | 'erinnert'> & { frist: string }, heute: string): '7' | '1' | null {
  if (!['gemerkt', 'arbeit'].includes(z.stand ?? '')) return null;
  const n = tageBis(z.frist, heute);
  if (n < 0) return null;
  if (n <= 1) return z.erinnert.includes('1') ? null : '1';
  if (n <= 7) return z.erinnert.includes('7') ? null : '7';
  return null;
}

export function mailText(c: NonNullable<Zeile['open_calls']>, o: { name: string; sprache: string; seite: string; heute: string }): Omit<Mail, 'an'> {
  const n = tageBis(c.frist, o.heute);
  const [y, m, d] = c.frist.split('-').map(Number);
  const zeit = c.uhrzeit.slice(0, 5);
  if (o.sprache === 'en') {
    const wann = n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`;
    return {
      betreff: `${n <= 1 ? (n === 0 ? 'Ends today' : 'Ends tomorrow') : `${n} days left`}: ${c.titel}`,
      text: [
        `Hello ${o.name || 'there'},`, '',
        `the deadline for "${c.titel}" (${c.anbieter}) ends ${wann}: ${d} ${MONATE.en[m - 1]} ${y}, ${zeit}.`, '',
        ...(c.link ? [`Call: ${c.link}`] : []),
        `Your status and documents: ${o.seite}`, '',
        'You switched this reminder on in the members area under Open Calls. You can switch it off there as well.', '',
        'TanzNetzDresden e.V.',
      ].join('\n'),
    };
  }
  const wann = n === 0 ? 'heute' : n === 1 ? 'morgen' : `in ${n} Tagen`;
  return {
    betreff: `${n <= 1 ? (n === 0 ? 'Endet heute' : 'Endet morgen') : `Noch ${n} Tage`}: ${c.titel}`,
    text: [
      `Hallo ${o.name || ''},`.replace(' ,', ','), '',
      `die Frist für „${c.titel}“ (${c.anbieter}) endet ${wann}: am ${d}. ${MONATE.de[m - 1]} ${y} um ${zeit} Uhr.`, '',
      ...(c.link ? [`Zur Ausschreibung: ${c.link}`] : []),
      `Dein Stand und deine Unterlagen: ${o.seite}`, '',
      'Diese Erinnerung hast du im internen Bereich unter Open Calls eingeschaltet. Dort kannst du sie auch wieder ausschalten.', '',
      'TanzNetzDresden e.V.',
    ].join('\n'),
  };
}

// ---------- Anmeldung zum Training ----------
export interface Anmeldung {
  id: string;
  datum: string;
  email: string;
  schluessel: string;
  sprache: string;
  created_at: string;
  bestaetigt_am: string | null;
  erinnert_am: string | null;
}
interface Termin {
  woche: string;
  tage: number[];
  zeit: string;
  ort: string;
}

/** Welche Mail ist dran? Bestätigung bis einen Tag nach der Anmeldung, Erinnerung am Vortag (oder am Tag selbst) */
export function trainingFaellig(a: Anmeldung, jetzt: Date): 'bestaetigung' | 'erinnerung' | null {
  const heute = heuteDresden(jetzt);
  if (a.datum < heute) return null;
  if (!a.bestaetigt_am && jetzt.getTime() - Date.parse(a.created_at) < 86400000) return 'bestaetigung';
  // wer sich erst heute angemeldet hat, braucht heute keine Erinnerung
  return !a.erinnert_am && tageBis(a.datum, heute) <= 1 && heuteDresden(new Date(a.created_at)) < heute ? 'erinnerung' : null;
}

export function trainingMail(a: Anmeldung, termine: Termin[], art: 'bestaetigung' | 'erinnerung', o: { site: string; heute: string }): Omit<Mail, 'an'> {
  const en = a.sprache === 'en';
  const [y, m, d] = a.datum.split('-').map(Number);
  const tag = en ? `${d} ${MONATE.en[m - 1]} ${y}` : `${d}. ${MONATE.de[m - 1]} ${y}`;
  const seite = `${o.site}${en ? 'en/training/' : 'profitraining/'}`;
  const wann = termine.map((t) => [en ? t.zeit : `${t.zeit} Uhr`, t.ort].filter(Boolean).join(', ')).join(' / ');
  const heute = a.datum === o.heute;
  const ab = `${seite}#abmelden=${a.datum}_${a.schluessel}`;
  if (en) {
    return {
      betreff: art === 'bestaetigung' ? `You are signed up: training on ${tag}` : `${heute ? 'Today' : 'Tomorrow'}: professional training`,
      text: [
        'Hello,', '',
        art === 'bestaetigung' ? 'you are signed up for our professional training:' : `${heute ? 'today' : 'tomorrow'} is the training you signed up for:`,
        `${tag}, ${wann}`, '',
        'You pay the fee in cash on site.',
        `Teacher and address: ${seite}`, '',
        `Can't make it? Cancel here: ${ab}`, '',
        'If you did not sign up, you can ignore this email.', '',
        'TanzNetzDresden e.V.',
      ].join('\n'),
    };
  }
  return {
    betreff: art === 'bestaetigung' ? `Du bist angemeldet: Training am ${tag}` : `${heute ? 'Heute' : 'Morgen'}: Profitraining`,
    text: [
      'Hallo,', '',
      art === 'bestaetigung' ? 'du bist zu unserem Profitraining angemeldet:' : `${heute ? 'heute' : 'morgen'} ist das Training, zu dem du dich angemeldet hast:`,
      `${tag}, ${wann}`, '',
      'Den Beitrag zahlst du bar vor Ort.',
      `Dozent:in und Adresse: ${seite}`, '',
      `Du kannst doch nicht? Hier meldest du dich ab: ${ab}`, '',
      'Falls du dich nicht angemeldet hast, kannst du diese Mail ignorieren.', '',
      'TanzNetzDresden e.V.',
    ].join('\n'),
  };
}

// ---------- SMTP (RFC 5321), nur das Nötigste: EHLO, AUTH PLAIN, MAIL, RCPT, DATA ----------
const utf8 = new TextEncoder();
const base64 = (s: string) => {
  let bin = '';
  for (const b of utf8.encode(s)) bin += String.fromCharCode(b);
  return btoa(bin);
};
/** Kopfzeile mit Umlauten (RFC 2047) */
const kopf = (s: string) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${base64(s)}?=`);

export function nachricht(m: Mail, from: string, jetzt = new Date()): string {
  const body = base64(m.text.replace(/\r?\n/g, '\r\n')).replace(/.{1,76}/g, '$&\r\n').trimEnd();
  return [
    `From: ${kopf('TanzNetzDresden')} <${from}>`,
    `To: <${m.an}>`,
    `Subject: ${kopf(m.betreff)}`,
    `Date: ${jetzt.toUTCString().replace('GMT', '+0000')}`,
    `Message-ID: <${crypto.randomUUID()}@${from.split('@')[1] ?? 'tanznetzdresden.de'}>`,
    'Auto-Submitted: auto-generated',
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=utf-8',
    'Content-Transfer-Encoding: base64',
    '',
    body,
  ].join('\r\n');
}

/** Der Mailserver lehnt einen Befehl ab (Verbindung steht noch) */
class Abgelehnt extends Error {}

/**
 * Schickt die Mails nacheinander. `gesendet` läuft direkt nach jeder angenommenen Mail (dort vermerken,
 * damit ein späterer Abbruch keine Mail doppelt schickt). Lehnt der Server eine Adresse ab, geht es mit
 * der nächsten weiter; zurück kommt die Zahl der abgelehnten Mails. Bricht die Verbindung ab, wirft die Funktion.
 */
export async function smtpSenden(l: Leitung, smtp: Env['smtp'], mails: Mail[], gesendet?: (m: Mail, i: number) => Promise<void>): Promise<number> {
  let puffer = '';
  let abgelehnt = 0;
  const antwort = async (erwartet: number) => {
    // letzte Zeile einer Antwort: „250 …“ (mehrzeilig davor „250-…“)
    while (!/(?:^|\r\n)\d{3} [^\r\n]*\r\n$/.test(puffer)) {
      const teil = await l.lesen();
      if (!teil) throw new Error('Der Mailserver hat die Verbindung beendet.');
      puffer += teil;
    }
    const code = Number(/(?:^|\r\n)(\d{3}) [^\r\n]*\r\n$/.exec(puffer)![1]);
    const text = puffer.trim();
    puffer = '';
    if (Math.floor(code / 100) !== Math.floor(erwartet / 100)) throw new Abgelehnt(`Mailserver: ${text}`);
  };
  const befehl = async (zeile: string, erwartet: number) => {
    await l.schreiben(`${zeile}\r\n`);
    await antwort(erwartet);
  };
  try {
    await antwort(220);
    await befehl(`EHLO ${smtp.from.split('@')[1] ?? 'localhost'}`, 250);
    await befehl(`AUTH PLAIN ${base64(`\0${smtp.user}\0${smtp.pass}`)}`, 235);
    for (const [i, m] of mails.entries()) {
      try {
        await befehl(`MAIL FROM:<${smtp.from}>`, 250);
        await befehl(`RCPT TO:<${m.an}>`, 250);
        await befehl('DATA', 354);
        // Punkt am Zeilenanfang verdoppeln (RFC 5321 §4.5.2)
        await befehl(`${nachricht(m, smtp.from).replace(/\r\n\./g, '\r\n..')}\r\n.`, 250);
      } catch (e) {
        if (!(e instanceof Abgelehnt)) throw e;
        abgelehnt++;
        await befehl('RSET', 250);
        continue;
      }
      await gesendet?.(m, i);
    }
    await befehl('QUIT', 221);
    return abgelehnt;
  } finally {
    l.schliessen();
  }
}

export async function handle(req: Request, env: Env, f: typeof fetch = fetch, verbinden?: Verbinden, jetzt = new Date()): Promise<Response> {
  if (req.method !== 'POST') return json({ fehler: 'Nur POST.' }, 405);
  if (!env.serviceKey || req.headers.get('Authorization') !== `Bearer ${env.serviceKey}`) return json({ fehler: 'Nur für den täglichen Aufruf (Cron).' }, 401);
  if (!env.siteUrl || !env.smtp.host || !env.smtp.user || !env.smtp.pass || !env.smtp.from || !verbinden) {
    return json({ fehler: 'Erinnerungen sind noch nicht eingerichtet (docs/open-calls.md, „Erinnerungen per Mail“).' }, 503);
  }
  const h = { apikey: env.serviceKey, Authorization: `Bearer ${env.serviceKey}`, 'Content-Type': 'application/json' };
  const rest = `${env.supabaseUrl}/rest/v1`;
  const heute = heuteDresden(jetzt);

  const site = env.siteUrl.replace(/\/?$/, '/');

  // { anmeldung: <id> }: nur die Bestätigung dieser einen Anmeldung, sonst der tägliche Lauf mit allem
  const eine = ((await req.json().catch(() => null)) as { anmeldung?: unknown } | null)?.anmeldung;
  if (eine !== undefined && !/^[0-9a-f-]{36}$/.test(String(eine))) return json({ fehler: 'Unbekannte Anmeldung.' }, 400);
  const training = await trainingPosten(f, h, rest, { site, jetzt, id: eine === undefined ? undefined : String(eine) });
  const calls = eine === undefined ? await callPosten(f, h, env.supabaseUrl, { site, heute }) : [];
  if (typeof calls === 'string') return json({ fehler: calls }, 502);
  const posten = [...calls, ...training];
  if (!posten.length) return json({ verschickt: 0 });

  // gleich nach jeder Mail vermerken. Klappt das nicht, bricht der Versand ab – sonst ginge die Mail morgen noch einmal raus.
  let verschickt = 0;
  const vermerken = async (_: Mail, i: number) => {
    const { pfad, stand } = posten[i];
    const res = await f(`${rest}/${pfad}`, { method: 'PATCH', headers: h, body: JSON.stringify(stand) });
    if (!res.ok) throw new Error(`Mail ließ sich nicht vermerken (HTTP ${res.status}).`);
    verschickt++;
  };
  try {
    const abgelehnt = await smtpSenden(await verbinden(env.smtp.host, env.smtp.port), env.smtp, posten.map((p) => p.mail), vermerken);
    return json(abgelehnt ? { verschickt, abgelehnt } : { verschickt });
  } catch (e) {
    console.error(e);
    return json({ fehler: `Versand abgebrochen: ${e instanceof Error ? e.message : String(e)}`, verschickt }, 502);
  }
}

/** Eine Mail und was danach in der Datenbank vermerkt wird */
interface Posten {
  mail: Mail;
  pfad: string;
  stand: Record<string, unknown>;
}

/** Fällige Erinnerungen der Open Calls; bei einem Fehler die Meldung */
async function callPosten(f: typeof fetch, h: Record<string, string>, supabaseUrl: string, o: { site: string; heute: string }): Promise<Posten[] | string> {
  const { heute, site } = o;
  const rest = `${supabaseUrl}/rest/v1`;
  const r = await f(`${rest}/open_call_stand?select=person,call_id,stand,sprache,erinnert,open_calls(titel,anbieter,frist,uhrzeit,link,status)&erinnerung=eq.true&stand=in.(gemerkt,arbeit)`, { headers: h });
  if (!r.ok) return 'Die Erinnerungen ließen sich nicht laden.';
  const zeilen = ((await r.json()) as Zeile[]).flatMap((z) => {
    const c = z.open_calls;
    const welche = c && c.status === 'frei' ? faellig({ ...z, frist: c.frist }, heute) : null;
    return welche && c ? [{ z, c, welche }] : [];
  });
  if (!zeilen.length) return [];

  // Adressen und Namen nur der Personen mit fälliger Erinnerung
  const personen = [...new Set(zeilen.map((x) => x.z.person))];
  const nutzer = await f(`${supabaseUrl}/auth/v1/admin/users?page=1&per_page=1000`, { headers: h });
  if (!nutzer.ok) return 'Die Adressen ließen sich nicht laden.';
  const nj = (await nutzer.json()) as { users?: { id: string; email?: string }[] };
  const email = new Map((nj.users ?? []).map((u) => [u.id, u.email ?? '']));
  const p = await f(`${rest}/profiles?select=id,display_name&id=in.(${personen.join(',')})`, { headers: h });
  const namen = new Map(p.ok ? ((await p.json()) as { id: string; display_name: string }[]).map((x) => [x.id, x.display_name]) : []);

  return zeilen.filter((x) => email.get(x.z.person)).map(({ z, c, welche }) => ({
    mail: {
      an: email.get(z.person)!,
      ...mailText(c, { name: namen.get(z.person) ?? '', sprache: z.sprache, heute, seite: `${site}${z.sprache === 'en' ? 'en/' : ''}intern/open-calls/#call-${z.call_id}` }),
    },
    pfad: `open_call_stand?person=eq.${z.person}&call_id=eq.${z.call_id}`,
    // '1' schließt '7' ein: wer erst am Vortag einschaltet, bekommt nur eine Mail
    stand: { erinnert: [...new Set([...z.erinnert, welche, ...(welche === '1' ? ['7'] : [])])] },
  }));
}

/** Fällige Mails zum Training (alle oder nur die Bestätigung einer Anmeldung). Fehlt die Migration, gibt es keine. */
async function trainingPosten(f: typeof fetch, h: Record<string, string>, rest: string, o: { site: string; jetzt: Date; id?: string }): Promise<Posten[]> {
  const heute = heuteDresden(o.jetzt);
  const r = await f(`${rest}/training_anmeldungen?select=id,datum,email,schluessel,sprache,created_at,bestaetigt_am,erinnert_am&person=is.null&email=neq.&datum=gte.${heute}${o.id ? `&id=eq.${o.id}` : ''}`, { headers: h });
  if (!r.ok) {
    console.error(`Anmeldungen zum Training nicht geladen (HTTP ${r.status}), Migration 20261224000000 eingespielt?`);
    return [];
  }
  const dran = ((await r.json()) as Anmeldung[]).flatMap((a) => {
    const art = trainingFaellig(a, o.jetzt);
    return art && (!o.id || art === 'bestaetigung') ? [{ a, art }] : [];
  });
  if (!dran.length) return [];
  const t = await f(`${rest}/keepup_termine?select=woche,tage,zeit,ort&art=eq.training&woche=in.(${[...new Set(dran.map((x) => montag(x.a.datum)))].join(',')})`, { headers: h });
  if (!t.ok) {
    console.error(`Trainings nicht geladen (HTTP ${t.status}).`);
    return [];
  }
  const termine = (await t.json()) as Termin[];
  return dran.flatMap(({ a, art }) => {
    const tag = termine.filter((x) => x.woche === montag(a.datum) && x.tage.includes(tageBis(a.datum, x.woche) + 1));
    // Training inzwischen gestrichen: keine Mail, die das Gegenteil behauptet
    if (!tag.length) return [];
    const am = o.jetzt.toISOString();
    return [{
      mail: { an: a.email, ...trainingMail(a, tag, art, { site: o.site, heute }) },
      pfad: `training_anmeldungen?id=eq.${a.id}`,
      stand: art === 'bestaetigung' ? { bestaetigt_am: am } : { erinnert_am: am },
    }];
  });
}

// Nur in Supabase (Deno) starten, nicht in den Tests
declare const Deno: {
  env: { get(k: string): string | undefined };
  serve(h: (r: Request) => Response | Promise<Response>): void;
  connectTls(o: { hostname: string; port: number }): Promise<{ read(p: Uint8Array): Promise<number | null>; write(p: Uint8Array): Promise<number>; close(): void }>;
} | undefined;
if (typeof Deno !== 'undefined') {
  const e = (k: string) => Deno!.env.get(k) ?? '';
  const verbinden: Verbinden = async (hostname, port) => {
    const c = await Deno!.connectTls({ hostname, port });
    const dec = new TextDecoder();
    const buf = new Uint8Array(4096);
    return {
      async lesen() {
        const n = await c.read(buf);
        return n ? dec.decode(buf.subarray(0, n)) : '';
      },
      async schreiben(text) {
        const daten = utf8.encode(text);
        for (let i = 0; i < daten.length; ) i += await c.write(daten.subarray(i));
      },
      schliessen: () => c.close(),
    };
  };
  Deno.serve((req) =>
    handle(req, {
      siteUrl: e('SITE_URL'),
      supabaseUrl: e('SUPABASE_URL'),
      serviceKey: e('SUPABASE_SERVICE_ROLE_KEY'),
      smtp: { host: e('SMTP_HOST'), port: Number(e('SMTP_PORT') || 465), user: e('SMTP_USER'), pass: e('SMTP_PASS'), from: e('SMTP_FROM') },
    }, fetch, verbinden),
  );
}

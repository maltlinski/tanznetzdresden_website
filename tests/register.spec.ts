/**
 * Mitgliedsantrag und Mitgliederregister (docs/mitgliederregister.md): das Formular auf „Mitglied werden“, die Anträge
 * unter Intern → Mitglieder, die Supabase-Funktion „register“ und der Dienst im Skript der Google-Tabelle.
 */
import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { redaktion } from './redaktion-mock';
import { handle, neueZeile, type Env } from '../supabase/functions/register/index';

const antragSeite = async (page: Page, pfad: string, status = 204) => {
  await page.addInitScript(() => localStorage.setItem('tndd-consent', JSON.stringify({ v: 1, date: '2026-10-15T00:00:00Z', categories: { notwendig: true } })));
  const gesendet: { antrag: Record<string, unknown> }[] = [];
  await page.route('**/rest/v1/rpc/mitgliedsantrag_stellen', (r) => {
    gesendet.push(r.request().postDataJSON());
    return r.fulfill({ status, body: '' });
  });
  await page.goto(pfad);
  return gesendet;
};

test('Mitglied werden: Formular prüft die Angaben und schickt den Antrag ab', async ({ page }) => {
  const gesendet = await antragSeite(page, '/mitglied-werden/');
  // Platzhalter aus den Vereinsdaten („[BITTE ERGÄNZEN …]“) erscheinen nicht auf der Seite
  await expect(page.locator('main')).not.toContainText('[');
  await expect(page.locator('main')).toContainText('ab 40 € im Jahr');

  const form = page.locator('[data-antrag]');
  const senden = form.getByRole('button', { name: 'Antrag senden' });
  const meldung = form.getByRole('alert');
  await senden.click();
  await expect(meldung).toHaveText('Bitte prüf das Feld „Vorname“.');
  await expect(form.getByLabel('Vorname')).toBeFocused();
  await form.getByLabel('Vorname').fill('Ada');
  await form.getByLabel('Nachname').fill('Beispiel');
  await form.getByLabel('E-Mail', { exact: true }).fill('ada');
  await senden.click();
  await expect(meldung).toHaveText('Bitte gib eine gültige E-Mail-Adresse an.');
  await form.getByLabel('E-Mail', { exact: true }).fill('ada@example.org');
  await form.getByLabel('Straße und Hausnummer').fill('Beispielweg 1');
  await form.getByLabel('Postleitzahl').fill('1099');
  await form.getByLabel('Ort', { exact: true }).fill('Dresden');
  await senden.click();
  await expect(meldung).toContainText('Postleitzahl mit fünf Ziffern');
  await form.getByLabel('Postleitzahl').fill('01099');
  await form.getByText('Fördermitgliedschaft, ab 40 €').click();
  await senden.click();
  await expect(meldung).toHaveText('Bitte bestätige Satzung, Datenschutzhinweise und dein Alter.');
  await expect(form.getByRole('link', { name: 'Satzung' })).toHaveAttribute('href', /\/downloads\/satzung\.pdf$/);
  expect(gesendet).toEqual([]);

  const axe = await new AxeBuilder({ page }).include('[data-antrag]').withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);

  for (const name of ['satzung', 'datenschutz', 'volljaehrig', 'newsletter']) await form.locator(`[name="${name}"] + .ma__box`).click();
  // Schutz vor Bots: in den ersten drei Sekunden wird nichts abgeschickt
  await page.waitForTimeout(3100);
  await senden.click();
  await expect(page.getByRole('status').filter({ hasText: 'Du bekommst in Kürze eine E-Mail mit Beitrag' })).toBeVisible();
  await expect(form).toBeHidden();
  expect(gesendet).toEqual([{
    antrag: {
      sprache: 'de', art: 'neu', beitragsart: 'fördernd', vorname: 'Ada', nachname: 'Beispiel', email: 'ada@example.org',
      strasse: 'Beispielweg 1', plz: '01099', ort: 'Dresden', satzung: true, datenschutz: true, volljaehrig: true, newsletter: true,
    },
  }]);
});

test('Mitglied werden: Felder nur für bisherige Mitglieder und Organisationen, englische Fassung', async ({ page }) => {
  const gesendet = await antragSeite(page, '/en/membership/');
  const form = page.locator('[data-antrag]');
  await expect(form.getByLabel('Current membership number (optional)')).toBeHidden();
  await expect(form.getByText('Honorary membership')).toBeHidden();
  await form.getByText('Yes, I am signing up').click();
  await form.getByLabel('Member since (year, optional)').fill('2011');
  await form.getByText('Honorary membership').click();
  // zurück auf „neu“: Ehrenmitgliedschaft ist keine Auswahl mehr, die reguläre gilt wieder
  await form.getByText('No, I would like to join').click();
  await expect(form.locator('[value="regulär"]')).toBeChecked();
  await expect(form.getByLabel('Name of the organisation')).toBeHidden();
  await form.getByText('Association, company or institution').click();
  await form.getByLabel('Name of the organisation').fill('Tanzhaus e.V.');
  for (const [k, v] of Object.entries({ 'First name': 'Ada', 'Last name': 'Beispiel', Email: 'ada@example.org', 'Street and house number': 'Weg 1', Postcode: 'AT-1010', Town: 'Wien' })) {
    await form.getByLabel(k, { exact: true }).fill(v);
  }
  for (const name of ['satzung', 'datenschutz', 'volljaehrig']) await form.locator(`[name="${name}"] + .ma__box`).click();
  await page.waitForTimeout(3100);
  await form.getByRole('button', { name: 'Send application' }).click();
  await expect(form).toBeHidden();
  expect(gesendet[0].antrag).toMatchObject({ sprache: 'en', art: 'neu', beitragsart: 'juristisch', organisation: 'Tanzhaus e.V.', plz: 'AT-1010' });
  expect(gesendet[0].antrag).not.toHaveProperty('seit');
});

test('Intern: Antrag zeigt Anschrift und Stand im Register', async ({ page }) => {
  await redaktion(page, { profil: { display_name: 'Vera Vorstand', role: 'vorstand' }, mitgliedschaften: [], verzeichnis: [], einladungen: [] });
  const basis = { email: 'ada@example.org', art: 'Ordentliches Mitglied', nachricht: '', sprache: 'de', created_at: '2026-12-23T10:00:00Z' };
  await page.route('**/rest/v1/mitgliedsantraege?**', (r) => r.fulfill({ json: [
    { ...basis, id: '1', name: 'Ada Beispiel', angaben: { art: 'neu', newsletter: true }, register_nr: 'AN-2027-0001', register_status: 'offen' },
    { ...basis, id: '2', name: 'Bo Beispiel', angaben: { art: 'bisher', seit: '2011', strasse: 'Weg 1', plz: '01099', ort: 'Dresden' }, register_fehler: 'Das Mitgliederregister antwortet nicht.' },
    { ...basis, id: '3', name: 'Alter Antrag', nachricht: 'Ich tanze.' },
  ] }));
  await page.goto('/intern/mitglieder/');
  const zeilen = page.locator('[data-at-liste] .ei-offen__z');
  await expect(zeilen).toHaveCount(3);
  await expect(zeilen.nth(0)).toContainText('Im Register: AN-2027-0001, wartet auf Zahlung');
  await expect(zeilen.nth(0)).toContainText('Fotos: nein · Newsletter: ja');
  await expect(zeilen.nth(1)).toContainText('schon Mitglied, seit 2011');
  await expect(zeilen.nth(1)).toContainText('Weg 1, 01099 Dresden');
  await expect(zeilen.nth(1)).toContainText('Noch nicht im Register: Das Mitgliederregister antwortet nicht.');
  await expect(zeilen.nth(2)).toContainText('Ich tanze.');
});

test.describe('ohne Browser', () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== 'desktop', 'einmal reicht'));
  const env: Env = { supabaseUrl: 'https://sb.test', anonKey: 'anon', serviceKey: 'service', registerUrl: 'https://reg.test/exec', registerSchluessel: 'geheim' };
  const antrag = { id: 'a1', email: 'ada@example.org', created_at: '2026-12-23T10:00:00Z', angaben: { vorname: 'Ada', strasse: 'Weg 1', plz: '01099', ort: 'Dresden', telefon: '0351', newsletter: true } };

  /** Schlüssel mit Rollenangabe wie von Supabase; nur „echt“ unterschriebene nimmt der Nachbau an */
  const schluessel = (rolle: string, unterschrift = 'echt') => `kopf.${btoa(JSON.stringify({ role: rolle })).replace(/=/g, '')}.${unterschrift}`;

  type Aufruf = { pfad: string; methode: string; body: any };
  const nachbau = (register: unknown, rolle = 'vorstand', nummerVergeben = false) => {
    const aufrufe: Aufruf[] = [];
    const f = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const u = new URL(String(input));
      const methode = init?.method ?? 'GET';
      aufrufe.push({ pfad: u.host + u.pathname + u.search, methode, body: init?.body ? JSON.parse(String(init.body)) : null });
      if (u.host === 'reg.test') return typeof register === 'string' ? new Response(register) : Response.json(register);
      if (u.pathname === '/auth/v1/user') return Response.json({ id: 'v' });
      if (u.pathname === '/rest/v1/profiles') return Response.json([{ role: rolle }]);
      if (u.pathname === '/auth/v1/admin/users' && !['service', schluessel('service_role')].includes(new Headers(init?.headers).get('apikey')!)) return new Response('{}', { status: 401 });
      if (u.pathname === '/auth/v1/admin/users') return Response.json({ users: [{ id: 'p1', email: 'Ada@Example.org' }, { id: 'p2', email: 'bo@example.org' }] });
      if (methode !== 'GET') return new Response(null, { status: nummerVergeben && u.pathname === '/rest/v1/mitgliedschaften' ? 409 : 204 });
      if (u.pathname === '/rest/v1/mitgliedsantraege') return Response.json(u.searchParams.get('register_nr') === 'is.null' ? [antrag] : [{ id: 'a0', register_nr: 'AN-1', register_status: 'offen' }]);
      return Response.json([{ person: 'p1', nummer: 'TNDD-2026-001', art: 'Ordentliches Mitglied · Tanzschaffende', seit: null, bezahlt_bis: 2026, ende: null }]);
    }) as typeof fetch;
    return { f, aufrufe };
  };
  const ruf = async (n: ReturnType<typeof nachbau>, aktion: string, auth = 'Bearer service', e = env) => {
    const r = await handle(new Request('https://fn.test', { method: 'POST', headers: { Authorization: auth }, body: JSON.stringify({ aktion }) }), e, n.f);
    return { status: r.status, body: await r.json() };
  };
  const mitglied = { email: 'ada@example.org', nummer: 'M-0001', beitragsart: 'regulär', seit: '2027-01-02', austritt: '', bis: 2027 as const };

  test('gibt Anträge weiter und streicht danach Anschrift und Telefon', async () => {
    const n = nachbau({ ok: true, ergebnis: [{ id: 'a1', nr: 'AN-2027-0001', status: 'offen' }] });
    expect(await ruf(n, 'antraege')).toEqual({ status: 200, body: { uebergeben: 1 } });
    expect(n.aufrufe.find((a) => a.pfad.startsWith('reg.test'))!.body).toEqual({
      dienst: 'antraege', k: 'geheim', antraege: [{ ...antrag.angaben, id: 'a1', email: 'ada@example.org', zeit: antrag.created_at }],
    });
    expect(n.aufrufe.at(-1)).toMatchObject({ methode: 'PATCH', body: { register_nr: 'AN-2027-0001', register_status: 'offen', register_fehler: null, angaben: { vorname: 'Ada', newsletter: true } } });
    expect(n.aufrufe.at(-1)!.body.angaben).toEqual({ vorname: 'Ada', newsletter: true });
  });

  test('Register antwortet nicht oder lehnt ab: Antrag bleibt vollständig, Grund steht dabei', async () => {
    for (const [antwort, text] of [['<html>Anmelden</html>', 'antwortet nicht'], [{ ok: false, fehler: 'nicht berechtigt' }, 'lehnt ab: nicht berechtigt']] as const) {
      const n = nachbau(antwort);
      const r = await ruf(n, 'antraege');
      expect(r.status).toBe(502);
      expect(r.body.fehler).toContain(text);
      expect(Object.keys(n.aufrufe.at(-1)!.body)).toEqual(['register_fehler']);
    }
  });

  test('Abgleich: Nummer und Beitrag kommen aus dem Register, nur geänderte Zeilen werden geschrieben', async () => {
    const antwort = { ok: true, ergebnis: [], mitglieder: [mitglied], anmeldungen: { 'AN-1': 'freigegeben' } };
    const n = nachbau(antwort);
    expect(await ruf(n, 'abgleich')).toEqual({ status: 200, body: { uebergeben: 0, gefunden: 1, geaendert: 1, nichtGespeichert: [] } });
    expect(n.aufrufe.filter((a) => a.pfad.startsWith('reg.test')).at(-1)!.body).toMatchObject({ dienst: 'stand', emails: ['ada@example.org', 'bo@example.org'], anmeldungen: ['AN-1'] });
    expect(n.aufrufe.find((a) => a.pfad.includes('/mitgliedschaften?on_conflict'))!.body).toEqual({
      person: 'p1', nummer: 'M-0001', art: 'Ordentliches Mitglied · Tanzschaffende', seit: '2027-01-02', bezahlt_bis: 2027, ende: null,
    });
    expect(n.aufrufe.at(-1)).toMatchObject({ methode: 'PATCH', body: { register_status: 'freigegeben' } });
    expect((await ruf(nachbau(antwort, 'vorstand', true), 'abgleich')).body.nichtGespeichert).toEqual(['M-0001']);

    const alt = { person: 'p1', nummer: 'M-0001', art: 'Fördermitglied', seit: '2020-01-01', bezahlt_bis: 2026, ende: null };
    // noch nichts im Register bezahlt: der Beitrag aus der Zeit davor bleibt stehen
    expect(neueZeile({ ...mitglied, beitragsart: 'fördernd', seit: '2020-01-01', bis: '' }, 'p1', alt)).toBeNull();
    expect(neueZeile({ ...mitglied, austritt: '2027-12-31' }, 'p1', alt)).toMatchObject({ art: 'Ordentliches Mitglied', ende: '2027-12-31' });
  });

  test('nur Datenbank, Vorstand und Admin; ohne Secrets ein klarer Hinweis', async () => {
    const leer = { ok: true, ergebnis: [], mitglieder: [], anmeldungen: {} };
    expect((await ruf(nachbau(leer, 'vorstand'), 'abgleich', 'Bearer person')).status).toBe(200);
    for (const rolle of ['mitglied', 'presse']) {
      const n = nachbau(leer, rolle);
      expect((await ruf(n, 'abgleich', 'Bearer person')).status).toBe(403);
      expect(n.aufrufe.some((a) => a.pfad.startsWith('reg.test'))).toBe(false);
    }
    // Der Service-Schlüssel im Vault darf ein anderer sein als der, den Supabase der Funktion mitgibt; gefälschte nicht
    expect((await ruf(nachbau(leer, 'mitglied'), 'abgleich', `Bearer ${schluessel('service_role')}`)).status).toBe(200);
    const falsch = nachbau(leer, 'mitglied');
    expect(await ruf(falsch, 'abgleich', `Bearer ${schluessel('service_role', 'falsch')}`)).toMatchObject({ status: 401, body: { fehler: expect.stringContaining('im Vault') } });
    expect(falsch.aufrufe).toHaveLength(1);
    expect((await ruf(nachbau(leer, 'mitglied'), 'abgleich', `Bearer ${schluessel('authenticated')}`)).status).toBe(403);
    expect((await ruf(nachbau(leer), 'abgleich', 'Bearer service', { ...env, registerSchluessel: '' })).status).toBe(503);
    expect((await ruf(nachbau(leer), 'loeschen')).status).toBe(400);
  });

  test('Dienst im Register: nur mit Schlüssel, jeder Antrag einmal, keine Anschrift in der Antwort', () => {
    // Das Register selbst (Dateien 70–75) liegt nur in der Tabelle; hier stehen seine Bausteine vereinfacht
    const angelegt: any[] = [];
    const spalten = { nr: 0, status: 1, schluessel: 2 };
    const ctx = vm.createContext({
      MR_BLATT: { anmeldungen: 'an', mitglieder: 'mg', eingang: 'buch' }, MR_KOPF_ANMELDUNGEN: [], MR_KOPF_MITGLIEDER: [], MR_KOPF_EINGANG: [],
      MR_AN: spalten, MR_MG: { id: 0, email: 1, beitragsart: 2, eintritt: 3, austritt: 4, strasse: 5 },
      PropertiesService: { getScriptProperties: () => ({ getProperty: () => 'geheim' }) },
      ContentService: { MimeType: {}, createTextOutput: (t: string) => ({ t, setMimeType() { return this; } }) },
      Utilities: { formatDate: (d: string) => d }, console,
      mrNeuerLauf_() {}, mrLog_() {}, mrMenueAufbauen() {}, mrZeitUebrig_: () => 1e6, mrKonfigProbleme_: () => [], mrMitSperre_: (fn: () => unknown) => fn(),
      mrZeilen_: (blatt: string) => blatt === 'an' ? [...angelegt] : blatt === 'mg' ? [['M-0001', 'ada@example.org', 'regulär', '2027-01-02', '', 'Weg 1'], ['M-0002', 'bo@example.org', 'regulär', '', '', 'Weg 2']] : [],
      mrEingangsbuch_: () => ({ bekannt: {}, nummern: [] }), mrBezahlteJahre_: () => ({ 'M-0001': { 2026: true, 2027: true } }), mrHeute_: () => new Date(),
      mrAnmeldungAnlegen_: (a: any, schluessel: string) => { const zeile = Object.assign([`AN-${angelegt.length + 1}`, 'offen', schluessel], { a }); angelegt.push(zeile); return { zeile }; },
      mrSauber_: (s: unknown) => String(s ?? '').trim(), mrMitgliedsIdNorm_: (s: string) => s, mrBeitragsart_: (s: string) => ['regulär', 'fördernd'].includes(s),
      mrKennungMg_: () => '', mrAusgetreten_: () => false, mrBeitragsfrei_: () => false, mrDatum_: (d: string) => d, mrZeitzone_: () => '',
    });
    for (const datei of ['76_Register_Einstieg', '77_Register_Website']) vm.runInContext(readFileSync(`google/mitgliederregister/${datei}.gs`, 'utf8'), ctx);
    const post = (body: unknown) => JSON.parse((ctx as any).doPost({ postData: { contents: JSON.stringify(body) } }).t);

    for (const k of [undefined, '', 'geheiM', 'geheim2']) expect(post({ dienst: 'stand', k }).ok).toBe(false);
    const id = '00000000-0000-4000-8000-000000000001';
    const auftrag = { dienst: 'antraege', k: 'geheim', antraege: [{ id, ...antrag.angaben, email: 'ADA@example.org', beitragsart: 'regulär', satzung: true, zeit: antrag.created_at }] };
    expect(post(auftrag)).toEqual({ ok: true, ergebnis: [{ id, nr: 'AN-1', status: 'offen' }] });
    expect(post(auftrag).ergebnis[0].nr).toBe('AN-1');
    expect(angelegt).toHaveLength(1);
    expect(angelegt[0].a).toMatchObject({ art: 'neu', vorname: 'Ada', email: 'ada@example.org', plz: '01099', satzung: true, volljaehrig: false, newsletter: true, fotos: false });
    expect(post({ dienst: 'stand', k: 'geheim', emails: ['ada@example.org'], anmeldungen: ['AN-1', 'AN-9'] })).toEqual({
      ok: true, anmeldungen: { 'AN-1': 'offen', 'AN-9': 'gelöscht' },
      mitglieder: [{ email: 'ada@example.org', nummer: 'M-0001', beitragsart: 'regulär', seit: '2027-01-02', austritt: '', bis: 2027 }],
    });
  });

  test('Seitenleiste „Aufgaben“ im Register: Suche mit Verwendungszweck, Texte aus der Tabelle nie als HTML', async ({ page }) => {
    const ctx = vm.createContext({});
    vm.runInContext(readFileSync('google/mitgliederregister/78_Register_Ansicht.gs', 'utf8'), ctx);
    const zeile = { was: 'Anmeldung', offen: 20, soll: '40,00 €', ist: '20,00 €', seit: '01.12.2026', spaet: true };
    const daten = {
      zahlungen: [{ ...zeile, nr: 'AN-2027-0042', name: '<img src=x onerror=alert(1)>' }, { ...zeile, nr: 'AN-2027-0043', name: 'Bo Beispiel' }],
      klaeren: [], aufnehmen: [], mitglieder: [], nachtragen: 0, mehr: 0, erinnern: 0, heute: '2026-12-23',
    };
    const rufe: unknown[] = [];
    await page.exposeFunction('ruf', (name: string, werte: unknown[]) => { rufe.push([name, ...werte]); return name === 'mrAufgabenDaten' ? daten : { meldung: '✓ bezahlt', daten: { ...daten, zahlungen: [] } }; });
    await page.addInitScript(() => {
      const lauf = (ok: (a: unknown) => void): unknown => new Proxy({}, { get: (_, k) => k === 'withSuccessHandler' ? lauf : k === 'withFailureHandler' ? () => lauf(ok) : (...a: unknown[]) => (window as any).ruf(k, a).then(ok) });
      (window as any).google = { script: { run: lauf(() => {}) } };
    });
    await page.route('**/leiste', (r) => r.fulfill({ contentType: 'text/html', body: (ctx as any).MR_AUFGABEN_HTML }));
    await page.goto('leiste');
    await expect(page.getByText('<img src=x')).toBeVisible();
    await expect(page.locator('img')).toHaveCount(0);
    await page.getByRole('searchbox').fill('AN20270043 Beispiel');
    await expect(page.locator('.name')).toHaveText(['Bo Beispiel']);
    await page.getByRole('button', { name: 'Zahlung ist da' }).click();
    await expect(page.getByLabel('Eingegangen in €')).toHaveValue('20,00');
    await page.getByRole('button', { name: 'Speichern' }).click();
    await expect(page.getByRole('status')).toHaveText('✓ bezahlt');
    expect(rufe.at(-1)).toEqual(['mrAufgabeZahlung', 'AN-2027-0043', '20,00', '2026-12-23']);
  });

  test('Mails des Registers: Kopfbild hängt an, Verwendungszweck und Mitgliedsnummer im Feld, Angaben nie als HTML', async ({ page }) => {
    const ctx: any = vm.createContext({
      mrK_: (k: string, sonst: string) => ({ 'verein.website': 'https://tanznetzdresden.de', 'verein.datenschutz_url': 'javascript:alert(1)' })[k] ?? sonst,
      mrHtml_: (s: unknown) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'), mrHeute_: () => '',
      Utilities: { base64Decode: (s: string) => Buffer.from(s, 'base64'), newBlob: (daten: Buffer, typ: string) => ({ daten, typ }) },
    });
    vm.runInContext(readFileSync('google/mitgliederregister/79_Register_Mails.gs', 'utf8'), ctx);
    const bild = ctx.mrLogoBlob_();
    expect([bild.typ, bild.daten.subarray(1, 4).toString()]).toEqual(['image/png', 'PNG']);

    ctx.mrMailtextBestaetigung_ = () => ctx.mrMailBauen_('Deine Anmeldung · AN-2027-0001', 'Deine Anmeldung ist da', ['Hallo Ada,', 'danke!', 'Deine Mitgliedsnummer: M-0012'],
      [['Beitrag 2027', '40,00 € (mindestens – gern auch mehr)'], ['IBAN', 'DE89 3704 0044 0532 0130 00'], ['Verwendungszweck', 'AN-2027-0001 Beispiel'], ['Bitte bis', '10.01.2027']],
      ['Fragen?'], [['Name', '<img src=x onerror=alert(1)>']]);
    const mail = ctx.mrMailtextErinnerungAnmeldung_([]);
    expect(mail.betreff).toBe('Erinnerung: Deine Anmeldung · AN-2027-0001');
    expect(mail.text).toContain('Verwendungszweck: AN-2027-0001 Beispiel\nBitte bis: 10.01.2027\n\nFragen?');

    await page.setViewportSize({ width: 360, height: 700 });
    await page.setContent(mail.html.replace('cid:tnddlogo', `data:image/png;base64,${bild.daten.toString('base64')}`));
    await expect(page.locator('img')).toHaveCount(1);
    for (const text of ['Kleine Erinnerung', '40,00 €', '10.01.2027', 'AN-2027-0001 Beispiel', '<img src=x']) await expect(page.getByText(text).last()).toBeVisible();
    await expect(page.getByText('M-0012', { exact: true })).toBeVisible();
    await expect(page.getByRole('link')).toHaveText(['tanznetzdresden.de']);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  });
});

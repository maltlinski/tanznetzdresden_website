/**
 * Anmeldung zum Profitraining: Formular neben dem Kalender der Seite Profitraining (ohne Konto und angemeldet) und
 * Intern → Training (eigene Anmeldung, Liste für Dozent:in und Redaktion). Supabase ist nachgebaut
 * (tests/redaktion-mock.ts); die Regeln der Datenbank prüft supabase/pruefen.sql.
 */
import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { redaktion, menue, SB } from './redaktion-mock';
import { istVorbei, montag, plusTage } from '../src/lib/keep-up-plan';
import { text } from './texte';
import { handle, trainingFaellig, type Env, type Leitung } from '../supabase/functions/erinnerungen/index';

const heute = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date());
const naechste = plusTage(montag(heute), 7);
const SCHLUESSEL = '00000000-0000-4000-8000-00000000000a';

/** Kalenderdaten der fertigen Seite: am nächsten Trainingstag (tag) ist die Anmeldung offen, danach nicht */
async function mitAnmeldung(page: Page, pfad = '/profitraining/', hash = (_tag: string) => '') {
  const o = { tag: '' };
  // früh am Tag: nach dem Ende des Trainings wäre die Anmeldung für heute zu
  await page.clock.setFixedTime(new Date(`${heute}T07:00:00+01:00`));
  await page.route(`**${pfad}`, async (route) => {
    const res = await route.fetch();
    const html = (await res.text()).replace(/(<script type="application\/json" data-kcal-data>)([\s\S]*?)(<\/script>)/, (_, a: string, json: string, c: string) => {
      const d = JSON.parse(json) as { days: Record<string, Record<string, unknown>[]> };
      o.tag = Object.keys(d.days).sort().find((k) => k >= heute)!;
      d.days[o.tag][0].anmeldung = true;
      return a + JSON.stringify(d).replace(/</g, '\\u003c') + c;
    });
    await route.fulfill({ response: res, body: html });
  });
  await page.goto(pfad);
  if (hash(o.tag)) {
    await page.goto('about:blank');
    await page.goto(pfad + hash(o.tag));
  }
  return o;
}
const schwer = async (page: Page) => {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  return r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`);
};

test('Ohne Konto: anmelden, nach dem Neuladen noch angemeldet, wieder abmelden', async ({ page }) => {
  const rufe: { name: string; body: unknown }[] = [];
  await page.route(`${SB}/rest/v1/rpc/*`, async (route) => {
    rufe.push({ name: route.request().url().split('/').pop()!, body: route.request().postDataJSON() });
    await route.fulfill({ status: 200, contentType: 'application/json', body: rufe.length === 1 ? JSON.stringify(SCHLUESSEL) : '' });
  });
  const o = await mitAnmeldung(page);
  const ta = page.locator('[data-ta]');
  await expect(ta).toBeVisible();
  expect(await schwer(page)).toEqual([]);

  // ohne Namen und mit kaputter Adresse wird nichts geschickt
  await ta.getByRole('button', { name: 'Anmelden' }).click();
  await expect(ta.getByRole('status')).toHaveText(text('profitraining', 'anmeldung', 'fehlerName'));
  await expect(ta.getByLabel('Dein Name')).toBeFocused();
  await ta.getByLabel('Dein Name').fill('Gast Beispiel');
  await ta.getByLabel('E-Mail (freiwillig)').fill('gast@');
  await ta.getByRole('button', { name: 'Anmelden' }).click();
  await expect(ta.getByRole('status')).toHaveText(text('profitraining', 'anmeldung', 'fehlerEmail'));
  expect(rufe).toEqual([]);

  await ta.getByLabel('E-Mail (freiwillig)').fill('');
  await ta.getByRole('button', { name: 'Anmelden' }).click();
  await expect(ta.getByRole('status')).toHaveText(text('profitraining', 'anmeldung', 'dabei'));
  expect(rufe).toEqual([{ name: 'training_anmelden', body: { p_datum: o.tag, p_name: 'Gast Beispiel', p_email: '' } }]);
  await expect(ta.getByLabel('Dein Name')).toBeHidden();

  // an einem Tag ohne Anmeldung verschwindet der Kasten
  await page.locator('.kcal__panel').getByRole('button', { name: 'Nächster Termin' }).click();
  await expect(ta).toBeHidden();

  await page.reload();
  await expect(ta.getByRole('status')).toHaveText(text('profitraining', 'anmeldung', 'dabei'));
  await ta.getByRole('button', { name: text('profitraining', 'anmeldung', 'abmelden') }).click();
  await expect(ta.getByRole('status')).toHaveText(text('profitraining', 'anmeldung', 'abgemeldet'));
  expect(rufe[1]).toEqual({ name: 'training_abmelden', body: { p_schluessel: SCHLUESSEL } });
  await expect(ta.getByLabel('Dein Name')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('tndd-training'))).toBeNull();
});

test('Ohne Konto: Fehler der Datenbank wird verständlich gemeldet; ohne geplantes Training kein Formular', async ({ page }) => {
  await page.route(`${SB}/rest/v1/rpc/*`, (route) => route.fulfill({ status: 404, contentType: 'application/json', body: '{}' }));
  await page.goto('/profitraining/');
  await expect(page.locator('.kcal__day[aria-pressed="true"]')).toHaveCount(1);
  await expect(page.locator('[data-ta]')).toBeHidden();

  await mitAnmeldung(page, '/en/training/');
  const ta = page.locator('[data-ta]');
  await ta.getByLabel('Your name').fill('Guest');
  await ta.getByRole('button', { name: 'Sign up' }).click();
  await expect(ta.getByRole('status')).toHaveText('That did not work. You can also just come to class.');
  await expect(ta.getByRole('button', { name: 'Sign up' })).toBeEnabled();
});

test('Angemeldet auf der Website: ein Tipp genügt', async ({ page }) => {
  const m = await redaktion(page, { profil: { display_name: 'Lea Sommer', role: 'mitglied' }, anmeldungen: [] });
  const o = await mitAnmeldung(page);
  const ta = page.locator('[data-ta]');
  await expect(ta).toContainText('Du bist eingeloggt, ein Tipp genügt.');
  await expect(ta.getByLabel('Dein Name')).toBeHidden();
  await ta.getByRole('button', { name: 'Anmelden' }).click();
  await expect(ta.getByRole('status')).toHaveText(text('profitraining', 'anmeldung', 'dabei'));
  expect(m.anmeldungen).toMatchObject([{ datum: o.tag, person: 'u1' }]);
  await ta.getByRole('button', { name: text('profitraining', 'anmeldung', 'abmelden') }).click();
  await expect(ta.getByRole('status')).toHaveText(text('profitraining', 'anmeldung', 'abgemeldet'));
  expect(m.anmeldungen).toEqual([]);
});

const plan = [
  { id: 'k1', dozent: 'aurora-fradella', woche: naechste, tage: [1, 2], ort: 'TENZA' },
  { id: 'k2', dozent: 'laura-gary', woche: plusTage(naechste, 7), tage: [3] },
  { id: 'k3', dozent: 'laura-gary', woche: naechste, tage: [6], art: 'workshop' },
];
const gast = { id: 'g1', datum: naechste, person: null, name: 'Gast Beispiel', email: 'gast@example.org' };

test('Intern → Training: Mitglied meldet sich an und ab, sieht keine Listen', async ({ page }) => {
  const m = await redaktion(page, { profil: { display_name: 'Lea Sommer', role: 'mitglied' }, keepup: plan, keepupIch: null, anmeldungen: [] });
  await page.goto('/intern/training/');
  await menue(page);
  await expect(page.getByRole('navigation', { name: 'Interner Bereich' }).getByRole('link', { name: 'Training', exact: true })).toHaveAttribute('aria-current', 'page');
  const tage = page.locator('.tr-tag');
  await expect(tage).toHaveCount(3);
  await expect(tage.first()).toContainText('Aurora Fradella · TENZA');
  await expect(page.locator('.tr-namen-k')).toHaveCount(0);
  await tage.first().getByRole('button', { name: /^Anmelden/ }).click();
  await expect(tage.first()).toContainText('Du bist angemeldet');
  expect(m.anmeldungen).toMatchObject([{ datum: naechste, person: 'u1' }]);
  await expect(tage.first().getByRole('button', { name: /^Abmelden/ })).toBeFocused();
  await tage.first().getByRole('button', { name: /^Abmelden/ }).click();
  await expect(tage.first()).not.toContainText('Du bist angemeldet');
  expect(m.anmeldungen).toEqual([]);
});

test('Intern → Training: Dozent:in sieht nur die eigenen Tage, Vorstand alles und kann entfernen', async ({ page }) => {
  await redaktion(page, { profil: { display_name: 'Aurora Fradella', role: 'mitglied', slug: 'aurora-fradella', verified: true }, keepup: plan, keepupIch: 'aurora-fradella', anmeldungen: [gast] });
  await page.goto('/intern/training/');
  const tage = page.locator('.tr-tag');
  await expect(tage.first()).toContainText('1 angemeldet');
  await expect(tage.first()).toContainText('Gast Beispiel');
  await expect(tage.first().getByRole('button', { name: /Entfernen/ })).toHaveCount(0);
  await expect(page.locator('.tr-namen-k')).toHaveCount(2);

  await page.unrouteAll({ behavior: 'ignoreErrors' });
  const entfallen = { ...gast, id: 'g2', datum: plusTage(naechste, 3), name: 'Gast Zwei' };
  const m = await redaktion(page, { profil: { display_name: 'Vera Vorstand', role: 'vorstand' }, keepup: plan, keepupIch: null, anmeldungen: [gast, entfallen] });
  await page.goto('/intern/training/');
  await expect(page.locator('.tr-namen-k')).toHaveCount(4);
  await expect(page.locator(`[data-tag="${entfallen.datum}"]`)).toContainText('kein Training mehr geplant');
  await expect(page.locator(`[data-tag="${entfallen.datum}"] .tr-knopf`)).toHaveCount(0);
  await expect(tage.first().getByRole('link', { name: 'gast@example.org' })).toHaveAttribute('href', 'mailto:gast@example.org');
  expect(await schwer(page)).toEqual([]);
  await tage.first().getByRole('button', { name: 'Entfernen: Gast Beispiel' }).click();
  expect(m.anmeldungen).toHaveLength(2);
  await tage.first().getByRole('button', { name: 'Wirklich entfernen? Gast Beispiel' }).click();
  await expect(tage.first()).toContainText('Noch niemand angemeldet');
  expect(m.anmeldungen).toMatchObject([{ id: 'g2' }]);
});

test('Intern → Training: ohne Migration ein verständlicher Hinweis, englische Seite', async ({ page }) => {
  await redaktion(page, { profil: { display_name: 'Lea Sommer', role: 'mitglied' }, keepup: plan });
  await page.goto('/intern/training/');
  await expect(page.locator('[data-tr-msg]')).toHaveText('Die Anmeldung zum Training ist noch nicht eingerichtet. Bitte gib dem Vorstand Bescheid.');

  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await redaktion(page, { profil: { display_name: 'Lea Sommer', role: 'mitglied' }, keepup: plan, keepupIch: null, anmeldungen: [] });
  await page.goto('/en/intern/training/');
  await expect(page.locator('.tr-tag').first().getByRole('button', { name: /^Sign up/ })).toBeVisible();
});

test('Voll: verständliche Meldung auf der Website und intern', async ({ page }) => {
  await page.route(`${SB}/rest/v1/rpc/*`, (route) => route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ code: 'P0001', message: 'Dieses Training ist voll.', hint: 'voll' }) }));
  await mitAnmeldung(page);
  const ta = page.locator('[data-ta]');
  await ta.getByLabel('Dein Name').fill('Gast Beispiel');
  await ta.getByRole('button', { name: 'Anmelden' }).click();
  await expect(ta.getByRole('status')).toHaveText(text('profitraining', 'anmeldung', 'fehlerVoll'));

  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await redaktion(page, { profil: { display_name: 'Lea Sommer', role: 'mitglied' }, keepup: plan, keepupIch: null, anmeldungen: [], trainingVoll: true });
  await page.goto('/intern/training/');
  await page.locator('.tr-tag').first().getByRole('button', { name: /^Anmelden/ }).click();
  await expect(page.locator('[data-tr-msg]')).toHaveText('Dieses Training ist leider schon voll.');
});

test('Link „abmelden“ aus der Mail: richtiger Tag, abmelden, Adresse danach sauber', async ({ page }) => {
  const rufe: unknown[] = [];
  await page.route(`${SB}/rest/v1/rpc/*`, async (route) => {
    rufe.push(route.request().postDataJSON());
    await route.fulfill({ status: 200, contentType: 'application/json', body: '' });
  });
  await mitAnmeldung(page, '/profitraining/', (tag) => `#abmelden=${tag}_${SCHLUESSEL}`);
  const ta = page.locator('[data-ta]');
  await expect(ta.getByRole('status')).toHaveText(text('profitraining', 'anmeldung', 'dabei'));
  await expect(ta).toBeInViewport();
  await ta.getByRole('button', { name: text('profitraining', 'anmeldung', 'abmelden') }).click();
  await expect(ta.getByRole('status')).toHaveText(text('profitraining', 'anmeldung', 'abgemeldet'));
  expect(rufe).toEqual([{ p_schluessel: SCHLUESSEL }]);
  expect(new URL(page.url()).hash).toBe('');
});

test('Intern → Training: Dozent:in hakt heute und an vergangenen Tagen ab, wer da war', async ({ page }) => {
  const gestern = plusTage(heute, -1);
  const tagNr = (d: string) => ((new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7) + 1;
  const eigene = [heute, gestern].map((d, i) => ({ id: `e${i}`, dozent: 'aurora-fradella', woche: montag(d), tage: [tagNr(d)], ort: 'TENZA' }));
  const m = await redaktion(page, {
    profil: { display_name: 'Aurora Fradella', role: 'mitglied', slug: 'aurora-fradella', verified: true }, keepup: [...eigene, ...plan], keepupIch: 'aurora-fradella',
    anmeldungen: [{ ...gast, id: 'h1', datum: heute }, { ...gast, id: 'v1', datum: gestern, name: 'Gast Gestern' }, gast],
  });
  await page.goto('/intern/training/');
  const hake = page.locator(`[data-tag="${heute}"]`).getByRole('checkbox', { name: 'Gast Beispiel war da' });
  await hake.check();
  await expect(page.locator(`[data-tag="${heute}"]`)).toContainText('1 angemeldet · 1 da');
  await expect(hake).toBeChecked();
  await expect(hake).toBeFocused();
  expect(m.anmeldungen.find((z) => z.id === 'h1')).toMatchObject({ anwesend: true });
  // kommende Tage ohne Häkchen, vergangene in eigener Liste und ohne Anmeldeknopf
  await expect(page.locator(`[data-tag="${naechste}"]`).getByRole('checkbox')).toHaveCount(0);
  const vorbei = page.locator('[data-tr-vorbei]');
  await expect(vorbei.locator('.tr-knopf')).toHaveCount(0);
  await vorbei.getByRole('checkbox', { name: 'Gast Gestern war da' }).check();
  await expect(vorbei).toContainText('1 da');
  expect(await schwer(page)).toEqual([]);
});

test('Intern → Training: nach dem Ende des Trainings keine Anmeldung mehr', async ({ page }) => {
  // Sommer- und Winterzeit, unklare Uhrzeit gilt bis Mitternacht
  expect(istVorbei('2027-01-11', '10:00–11:30', new Date('2027-01-11T10:29:00Z'))).toBe(false);
  expect(istVorbei('2027-01-11', '10:00–11:30', new Date('2027-01-11T10:30:00Z'))).toBe(true);
  expect(istVorbei('2027-07-12', '9:00 - 10:30', new Date('2027-07-12T08:30:00Z'))).toBe(true);
  expect(istVorbei('2027-01-11', 'abends', new Date('2027-01-11T22:00:00Z'))).toBe(false);

  await page.clock.install({ time: new Date('2027-01-11T11:00:00+01:00') }); // Montag, mitten im Training
  const o = { profil: { display_name: 'Lea Sommer', role: 'mitglied' }, keepup: [{ id: 'k1', dozent: 'aurora-fradella', woche: '2027-01-11', tage: [1, 2] }], keepupIch: null, anmeldungen: [] };
  await redaktion(page, o);
  await page.goto('/intern/training/');
  await expect(page.locator('.tr-tag').getByRole('button', { name: /^Anmelden/ })).toHaveCount(2);
  await page.clock.setFixedTime(new Date('2027-01-11T18:00:00+01:00'));
  await page.reload();
  await expect(page.locator('.tr-tag')).toHaveCount(2);
  await expect(page.locator('[data-tag="2027-01-11"]')).toContainText('vorbei');
  await expect(page.locator('[data-tag="2027-01-11"] .tr-knopf')).toHaveCount(0);
  await expect(page.locator('[data-tag="2027-01-12"] .tr-knopf')).toHaveCount(1);
});

test.describe('Mails zur Anmeldung (Funktion „erinnerungen“)', () => {
  const JETZT = new Date('2027-01-11T08:00:00+01:00'); // Montag
  const zeile = (id: string, o: Record<string, unknown> = {}) => ({
    id: `${id}0000000-0000-4000-8000-000000000000`, datum: '2027-01-12', email: `${id}@example.org`, schluessel: SCHLUESSEL, sprache: 'de',
    created_at: '2027-01-09T10:00:00Z', bestaetigt_am: '2027-01-09T10:00:05Z', erinnert_am: null, ...o,
  });
  const env: Env = { siteUrl: 'https://tanznetzdresden.de', supabaseUrl: 'https://sb.test', serviceKey: 'service', smtp: { host: 'mail', port: 465, user: 'u', pass: 'p', from: 'post@tanznetzdresden.de' } };

  async function lauf(zeilen: ReturnType<typeof zeile>[], body?: unknown) {
    const aufrufe: { url: string; body: unknown }[] = [];
    const f = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const u = new URL(String(input));
      if (init?.method === 'PATCH') aufrufe.push({ url: u.pathname + u.search, body: JSON.parse(String(init.body)) });
      const id = u.searchParams.get('id')?.replace('eq.', '');
      const j = (b: unknown) => new Response(JSON.stringify(b), { headers: { 'Content-Type': 'application/json' } });
      if (u.pathname.endsWith('/training_anmeldungen') && !init?.method) return j(zeilen.filter((z) => !id || z.id === id));
      if (u.pathname.endsWith('/keepup_termine')) return j([{ woche: '2027-01-11', tage: [1, 2], zeit: '10:00–11:30', ort: 'TENZA' }]);
      return j([]);
    }) as typeof fetch;
    const geschrieben: string[] = [];
    let naechste = '220 bereit\r\n';
    const leitung: Leitung = {
      lesen: async () => naechste,
      schreiben: async (z) => {
        geschrieben.push(z);
        naechste = z.startsWith('AUTH') ? '235 ok\r\n' : z === 'DATA\r\n' ? '354 los\r\n' : z === 'QUIT\r\n' ? '221 tschüss\r\n' : '250 ok\r\n';
      },
      schliessen: () => {},
    };
    const res = await handle(new Request('https://fn.test/', { method: 'POST', headers: { Authorization: 'Bearer service' }, body: body ? JSON.stringify(body) : undefined }), env, f, async () => leitung, JETZT);
    const mails = geschrieben.filter((b) => b.includes('Content-Transfer-Encoding')).map((d) => Buffer.from(d.split('\r\n\r\n')[1].replace(/\r\n\.\r\n$/, '').replace(/\r\n/g, ''), 'base64').toString('utf8'));
    return { status: res.status, antwort: await res.json(), mails, an: geschrieben.filter((z) => z.startsWith('RCPT')).map((z) => z.slice(9, -3)), aufrufe };
  }

  test('Bestätigung nur für die eine Anmeldung, mit Link zum Abmelden, ohne den eingetippten Namen', async () => {
    const neu = { bestaetigt_am: null, created_at: '2027-01-11T06:59:00Z' };
    const a = zeile('a', neu);
    const r = await lauf([a, zeile('b', neu), zeile('c')], { anmeldung: a.id });
    expect(r.antwort).toEqual({ verschickt: 1 });
    expect(r.an).toEqual(['a@example.org']);
    expect(r.mails[0]).toContain('12. Januar 2027, 10:00–11:30 Uhr, TENZA');
    expect(r.mails[0]).toContain(`https://tanznetzdresden.de/profitraining/#abmelden=2027-01-12_${SCHLUESSEL}`);
    expect(r.aufrufe).toEqual([{ url: `/rest/v1/training_anmeldungen?id=eq.${a.id}`, body: { bestaetigt_am: JETZT.toISOString() } }]);
    // schon bestätigt oder keine gültige Kennung: nichts
    expect((await lauf([zeile('c')], { anmeldung: zeile('c').id })).antwort).toEqual({ verschickt: 0 });
    expect((await lauf([a], { anmeldung: 'x&person=not.is.null' })).status).toBe(400);
  });

  test('Täglicher Lauf: Erinnerung am Vortag, einmal, in der Sprache der Seite, nicht für gestrichene Trainings', async () => {
    const r = await lauf([zeile('a'), zeile('b', { sprache: 'en' }), zeile('c', { erinnert_am: '2027-01-11T06:00:00Z' }), zeile('d', { datum: '2027-01-13' }), zeile('e', { datum: '2027-01-20', bestaetigt_am: null, created_at: '2027-01-11T06:00:00Z' })]);
    expect(r.an).toEqual(['a@example.org', 'b@example.org']);
    expect(r.mails[0]).toContain('morgen ist das Training, zu dem du dich angemeldet hast:');
    expect(r.mails[1]).toContain('tomorrow is the training you signed up for:');
    expect(r.mails[1]).toContain('https://tanznetzdresden.de/en/training/#abmelden=2027-01-12_');
    expect(r.aufrufe.map((x) => x.body)).toEqual([{ erinnert_am: JETZT.toISOString() }, { erinnert_am: JETZT.toISOString() }]);
    // heute erst angemeldet: Bestätigung reicht; alte unbestätigte nicht mehr bestätigen
    expect(trainingFaellig(zeile('f', { created_at: '2027-01-11T06:00:00Z' }), JETZT)).toBe(null);
    expect(trainingFaellig(zeile('g', { datum: '2027-01-20', bestaetigt_am: null }), JETZT)).toBe(null);
    expect(trainingFaellig(zeile('h', { datum: '2027-01-10' }), JETZT)).toBe(null);
  });
});

/**
 * Anmeldung zum Profitraining: Formular neben dem Kalender der Seite Profitraining (ohne Konto und angemeldet) und
 * Intern → Training (eigene Anmeldung, Liste für Dozent:in und Redaktion). Supabase ist nachgebaut
 * (tests/redaktion-mock.ts); die Regeln der Datenbank prüft supabase/pruefen.sql.
 */
import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { redaktion, menue, SB } from './redaktion-mock';
import { montag, plusTage } from '../src/lib/keep-up-plan';
import { text } from './texte';

const heute = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date());
const naechste = plusTage(montag(heute), 7);
const SCHLUESSEL = '00000000-0000-4000-8000-00000000000a';

/** Kalenderdaten der fertigen Seite: am nächsten Trainingstag (tag) ist die Anmeldung offen, danach nicht */
async function mitAnmeldung(page: Page, pfad = '/profitraining/') {
  const o = { tag: '' };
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

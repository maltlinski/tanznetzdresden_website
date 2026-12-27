/**
 * Adminpanel → Funktionen (src/pages/intern/funktionen/, src/scripts/intern/funktionen.ts) mit nachgebautem Supabase:
 * wer es sieht, was „läuft“, „klappt nicht“, „einrichten“ und „aus“ heißt, und dass die Prüfungen nichts verändern.
 */
import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readdirSync, readFileSync } from 'node:fs';
import { montag } from '../src/lib/keep-up-plan';
import { menue, redaktion, SB } from './redaktion-mock';

const heute = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date());
const lauf = (name: string, mehr: object = {}) => ({ name, aktiv: true, zuletzt: { start: new Date().toISOString(), status: 'succeeded', meldung: '1 row' }, antwort: null, ...mehr });
const DATENBANK = {
  ausweis_frist: true, kleine_fotos: true, absichern: true, ansichten: [], ohne_regeln: [], ordner: ['feedback', 'intern', 'keepup', 'newsbilder', 'profilbilder'],
  pg_net: true, vault: ['register_url', 'service_role_key'], laeufe: [lauf('mitgliederregister'), lauf('training-anmeldungen-loeschen')],
};

interface Aufbau {
  rolle?: string;
  /** Antwort von funktionspruefung(); null = Migration fehlt */
  datenbank?: object | null;
  /** abweichende Antworten je Pfad: [Status, Inhalt] */
  antworten?: Record<string, [number, unknown]>;
}

/** Alles eingerichtet; Rückgabe: jede schreibende Anfrage außer den bekannten, harmlosen Proben */
async function aufbauen(page: Page, o: Aufbau = {}) {
  const m = await redaktion(page, {
    profil: { role: o.rolle ?? 'vorstand' }, mitgliedschaft: null, privat: null, einladungen: [], openCalls: [], feedback: [], kalender: [], anmeldungen: [], antraege: [],
    keepup: [{ dozent: 'pia', woche: montag(heute()), tage: [1, 2, 3, 4, 5, 6, 7] }],
  });
  const geschrieben: string[] = [];
  const abgelehnt = { code: 'P0001', message: 'Bitte prüfe deine Angaben.' };
  const antworten: Record<string, [number, unknown]> = {
    '/auth/v1/settings': [200, { disable_signup: true, external: { email: true } }],
    '/storage/v1/object/list/intern': [200, []],
    '/rest/v1/aenderungen': [200, []],
    '/rest/v1/rpc/mitgliedsantrag_stellen': [400, abgelehnt],
    '/rest/v1/rpc/training_anmelden': [400, abgelehnt],
    '/rest/v1/rpc/funktionspruefung': o.datenbank === null ? [404, { code: 'PGRST202', message: 'Could not find the function' }] : [200, { ...DATENBANK, ...o.datenbank }],
    '/functions/v1/inhalte': [200, { website: { status: 'completed', ergebnis: 'success', zeit: new Date().toISOString(), url: 'https://github.com/x', commit: 'x' }, verlauf: [], eintraege: [], mehr: false }],
    '/functions/v1/register': [400, { fehler: 'Unbekannte Aktion.' }],
    '/functions/v1/ausweis': [401, { fehler: 'Bitte melde dich neu an.' }],
    '/functions/v1/ausweis-apple': [404, { code: 'NOT_FOUND', message: 'Requested function was not found' }],
    ...o.antworten,
  };
  await page.route(`${SB}/**`, async (route) => {
    const r = route.request();
    const pfad = new URL(r.url()).pathname;
    if (pfad.startsWith('/rest/v1/') && !pfad.includes('/rpc/') && !['GET', 'HEAD', 'OPTIONS'].includes(r.method())) geschrieben.push(`${r.method()} ${pfad}`);
    const a = antworten[pfad];
    if (!a || r.method() === 'OPTIONS') return route.fallback();
    return route.fulfill({ status: a[0], contentType: 'application/json', body: JSON.stringify(a[1]), headers: { 'Access-Control-Allow-Origin': '*' } });
  });
  return { m, geschrieben };
}
const oeffnen = async (page: Page) => {
  await page.goto('/intern/funktionen/');
  await expect(page.getByRole('button', { name: 'Erneut prüfen' })).toBeEnabled();
};
const zeile = (page: Page, id: string) => page.locator(`#fp-${id}`);

test('Alles eingerichtet: nichts klappt nicht, Ausgeschaltetes steht als „Aus“, und die Prüfung verändert nichts', async ({ page }) => {
  const { m, geschrieben } = await aufbauen(page);
  await oeffnen(page);
  await expect(page.locator('[data-fazit-h]')).toHaveText('Alles läuft.');
  await expect(page.locator('.fp-zeile:not([data-zustand="ok"]):not([data-zustand="aus"])')).toHaveCount(0);
  for (const id of ['google', 'apple', 'mails-calls', 'mails-training']) await expect(zeile(page, id)).toContainText('Absichtlich aus');
  await expect(zeile(page, 'google')).toContainText('Die Zugangsdaten sind eingetragen.');
  await expect(zeile(page, 'training')).toContainText('eingeplant');
  expect(geschrieben).toEqual([]);
  expect(m.einladen.every((x) => x.aktion === 'offen')).toBe(true);

  // Filter: nur Ausgeschaltetes, Gruppen ohne Treffer verschwinden
  await page.getByRole('button', { name: 'Aus 4' }).click();
  await expect(page.locator('.fp-zeile:visible')).toHaveCount(4);
  await expect(page.getByRole('heading', { name: 'Datenbank', exact: true })).toBeHidden();
  await page.getByRole('button', { name: /^Alle/ }).click();
  await expect(page.getByRole('heading', { name: 'Datenbank', exact: true })).toBeVisible();
});

test('Fehler stehen oben und sagen, was zu tun ist', async ({ page }) => {
  await aufbauen(page, {
    datenbank: {
      ohne_regeln: ['geheim'],
      laeufe: [lauf('mitgliederregister', { antwort: { status: 401, fehler: null } }), lauf('training-anmeldungen-loeschen', { zuletzt: { start: '2026-01-01T03:30:00Z', status: 'succeeded', meldung: '' } })],
    },
    antworten: {
      '/functions/v1/einladen': [503, { fehler: 'Einladen ist noch nicht eingerichtet.' }],
      '/functions/v1/inhalte': [200, { website: { status: 'completed', ergebnis: 'failure', zeit: '2026-12-01T03:30:00Z', url: 'https://github.com/lauf', commit: 'x' }, verlauf: [], eintraege: [] }],
      '/auth/v1/settings': [200, { disable_signup: false, external: { email: true } }],
      '/rest/v1/rpc/mitgliedsantrag_stellen': [404, { code: 'PGRST202', message: 'weg' }],
    },
  });
  await oeffnen(page);
  await expect(page.locator('[data-fazit-h]')).toContainText('5 Funktionen klappen nicht.');
  await expect(page.locator('[data-fazit-liste]').getByRole('link', { name: 'Schutz der Daten' })).toHaveAttribute('href', '#fp-schutz');
  await expect(zeile(page, 'schutz')).toContainText('Tabellen ohne Zugriffsregeln: geheim');
  await expect(zeile(page, 'register')).toContainText('401');
  await expect(zeile(page, 'laeufe')).toContainText('zuletzt am 1. Januar');
  await expect(zeile(page, 'veroeffentlichung')).toContainText('https://github.com/lauf');
  await expect(zeile(page, 'antrag')).toContainText('nimmt gerade keine Anträge an');
  await expect(zeile(page, 'einladen')).toHaveAttribute('data-zustand', 'einrichten');
  await expect(zeile(page, 'einladen')).toContainText('SITE_URL');
  await expect(zeile(page, 'anmelden')).toHaveAttribute('data-zustand', 'hinweis');
});

test('Fehlende Migrationen: neueste der Reihe nach, ältere nicht einfach nachholen', async ({ page }) => {
  // Datenbankfunktion fehlt noch: ab der ersten, die sich nicht prüfen lässt
  await aufbauen(page, { datenbank: null });
  await oeffnen(page);
  await expect(zeile(page, 'datenbankstand')).toContainText('20261225000000_ausweis_frist.sql, 20261226000000_antrag_register.sql, 20261227000000_funktionspruefung.sql');
  await expect(zeile(page, 'schutz')).toHaveAttribute('data-zustand', 'unklar');
  await expect(zeile(page, 'ausweis')).toHaveAttribute('data-zustand', 'unklar');

  // Übergangsfrist fehlt: beim Ausweis steht, was das bedeutet
  const zwei = await page.context().newPage();
  await aufbauen(zwei, { datenbank: { ausweis_frist: false } });
  await oeffnen(zwei);
  await expect(zeile(zwei, 'ausweis')).toContainText('Ab 1. Januar meldet der QR-Code');
  await expect(zeile(zwei, 'datenbankstand')).toHaveAttribute('data-zustand', 'einrichten');

  // Tabelle aus einer alten Migration fehlt, jüngere sind da
  const drei = await page.context().newPage();
  await aufbauen(drei, { antworten: { '/rest/v1/open_calls': [404, { code: 'PGRST205', message: 'Could not find the table' }] } });
  await oeffnen(drei);
  await expect(zeile(drei, 'opencalls')).toHaveAttribute('data-zustand', 'einrichten');
  await expect(zeile(drei, 'datenbankstand')).toContainText('bitte nicht einfach nachholen');
});

test('Register: „Jetzt abgleichen“ macht den nächtlichen Lauf und zeigt das Ergebnis', async ({ page }) => {
  await aufbauen(page);
  await oeffnen(page);
  const aktionen: unknown[] = [];
  await page.route(`${SB}/functions/v1/register`, async (route) => {
    if (route.request().method() === 'OPTIONS') return route.fallback();
    aktionen.push(route.request().postDataJSON());
    return route.fulfill({ json: { uebergeben: 0, gefunden: 3, geaendert: 1, nichtGespeichert: [] }, headers: { 'Access-Control-Allow-Origin': '*' } });
  });
  await page.getByRole('button', { name: 'Jetzt abgleichen' }).click();
  await expect(zeile(page, 'register')).toContainText('Die Google-Tabelle antwortet: 3 Konten gefunden, 1 Karte geändert, 0 Anträge übergeben.');
  expect(aktionen).toEqual([{ aktion: 'abgleich' }]);
});

test('Nur Vorstand und Admin sehen das Adminpanel', async ({ page }) => {
  await aufbauen(page, { rolle: 'presse' });
  await page.goto('/intern/funktionen/');
  await expect(page.getByText('Das Adminpanel ist für den Vorstand und den Admin.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Erneut prüfen' })).toBeHidden();
  await menue(page);
  await expect(page.locator('#rd-nav').getByRole('link', { name: 'Funktionen' })).toBeHidden();

  const v = await page.context().newPage();
  await aufbauen(v);
  await oeffnen(v);
  await menue(v);
  await expect(v.locator('#rd-nav').getByRole('link', { name: 'Funktionen' })).toHaveAttribute('aria-current', 'page');
});

test('Funktionen: barrierearm (axe) und ohne seitliches Scrollen', async ({ page }) => {
  await aufbauen(page, { datenbank: { ohne_regeln: ['geheim'], ausweis_frist: false } });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await oeffnen(page);
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test('Jede neue Migration steht in der Liste des Datenbankstands', () => {
  // Hinterlassen von außen keine Spur (Funktionen, Prüfregeln, Rechte)
  const ohneSpur = ['20261010000000_rollen_im_dashboard.sql', '20261108000000_links_pruefen.sql', '20261109000000_portraet_ordner.sql', '20261223100000_advisor.sql'];
  const quelle = readFileSync('src/scripts/intern/funktionen.ts', 'utf8');
  expect(readdirSync('supabase/migrations').filter((d) => !ohneSpur.includes(d) && !quelle.includes(`'${d}': `))).toEqual([]);
});

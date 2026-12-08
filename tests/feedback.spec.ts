/**
 * Intern → Feedback (src/views/intern/FeedbackView.astro, src/scripts/intern/feedback.ts) und der Knopf
 * „Feedback zu dieser Seite“ auf der Website (src/components/BearbeitenKnopf.astro). Die Zugriffsregeln selbst
 * prüft supabase/pruefen.sql gegen die echte Datenbank.
 */
import { test, expect } from '@playwright/test';
import { supabase } from '../src/settings/supabase';
import { FOTOS, menue, redaktion } from './redaktion-mock';

test.skip(!supabase.url || !supabase.anonKey, 'Supabase nicht eingetragen');

const mitglied = { role: 'mitglied', display_name: 'Mia Mitglied' };

test('Mitglied: Rückmeldung mit Bildschirmfoto schicken, sehen und zurückziehen', async ({ page }) => {
  const m = await redaktion(page, { profil: mitglied, feedback: [] });
  await page.goto('/intern/');
  await menue(page);
  await page.locator('.rd-nav').getByRole('link', { name: 'Feedback' }).click();
  await expect(page).toHaveURL(/\/intern\/feedback\/$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Feedback' })).toBeVisible();
  await expect(page.getByText('Du hast noch keine Rückmeldung geschickt.')).toBeVisible();
  // alle Rückmeldungen sehen nur Presse, Vorstand und Admin
  await expect(page.getByRole('heading', { name: 'Alle Rückmeldungen' })).toBeHidden();

  // ohne Text geht nichts raus
  await page.getByRole('button', { name: 'Abschicken' }).click();
  await expect(page.locator('[data-fb-msg]')).toHaveText('Bitte schreib ein paar Worte dazu.');
  expect(m.feedbackAenderungen).toHaveLength(0);

  await page.locator('.fb-chip', { hasText: 'Idee' }).click();
  await page.getByLabel('Welche Seite?').selectOption({ label: 'Tanzkalender und Termine' });
  await page.getByLabel('Deine Rückmeldung').fill('Ein Filter nach Stadtteil wäre toll.');
  await page.locator('[data-fb-foto]').setInputFiles(FOTOS[0]);
  await expect(page.locator('[data-fb-foto-name]')).toHaveText('solo-blau.jpg');
  await page.getByRole('button', { name: 'Abschicken' }).click();
  await expect(page.locator('[data-fb-msg]')).toContainText('Danke!');

  const [neu] = m.feedbackAenderungen;
  expect(neu.methode).toBe('POST');
  expect(neu.body).toMatchObject({ person: 'u1', art: 'idee', seite: 'termine/', text: 'Ein Filter nach Stadtteil wäre toll.' });
  expect(String(neu.body?.foto)).toMatch(/^u1\/\d+\.jpg$/);
  expect(m.hochgeladen).toContain(neu.body?.foto);

  const karte = page.locator('[data-fb-meine] .fb-eintrag');
  await expect(karte).toHaveCount(1);
  await expect(karte.locator('.fb-eintrag__art')).toHaveText('Idee');
  await expect(karte.locator('.fb-eintrag__seite')).toHaveText('Tanzkalender und Termine');
  await expect(karte.locator('.fb-eintrag__status')).toHaveText('Neu');
  await expect(karte.locator('time')).toHaveAttribute('datetime', /^2026-12-08/);
  // Formular ist wieder leer
  await expect(page.getByLabel('Deine Rückmeldung')).toHaveValue('');

  page.once('dialog', (d) => d.accept());
  await karte.getByRole('button', { name: 'Zurückziehen' }).click();
  await expect(karte).toHaveCount(0);
  expect(m.geloescht.flat()).toContain(neu.body?.foto);
});

test('Mitglied: Antwort der Redaktion, erledigte Rückmeldungen lassen sich nicht zurückziehen', async ({ page }) => {
  await redaktion(page, {
    profil: mitglied,
    feedback: [
      { art: 'fehler', seite: 'spenden/', text: 'Das Konto fehlt.', status: 'erledigt', antwort: 'Danke, ist eingetragen.', beantwortet_am: '2026-12-03T12:00:00Z' },
      { person: 'u9', text: 'Fremde Rückmeldung' },
    ],
  });
  await page.goto('/intern/feedback/');
  const karte = page.locator('[data-fb-meine] .fb-eintrag');
  await expect(karte).toHaveCount(1);
  await expect(karte.locator('.fb-eintrag__status')).toHaveText('Erledigt');
  await expect(karte.locator('.fb-eintrag__antwort')).toContainText('Danke, ist eingetragen.');
  await expect(karte.locator('.fb-eintrag__antwort time')).toHaveAttribute('datetime', '2026-12-03T12:00:00Z');
  await expect(karte.getByRole('button', { name: 'Zurückziehen' })).toHaveCount(0);
  await expect(page.getByText('Fremde Rückmeldung')).toHaveCount(0);
});

test('Redaktion: alle offenen Rückmeldungen mit Namen, Status und Antwort setzen, Zahl in der Seitenleiste', async ({ page }) => {
  const m = await redaktion(page, {
    personen: [{ id: 'u7', display_name: 'Lea Lorenz' }],
    feedback: [
      { id: 'f1', person: 'u7', art: 'frage', seite: 'netzwerk/', text: 'Wie komme ich ins Netzwerk?' },
      { id: 'f2', person: 'u7', art: 'lob', text: 'Schöne Seite!', status: 'erledigt', created_at: '2026-11-20T10:00:00Z' },
    ],
  });
  await page.goto('/intern/feedback/');
  await menue(page);
  await expect(page.locator('[data-nav-n="feedback"]')).toHaveText('1');
  const alle = page.locator('[data-fb-alle] .fb-eintrag');
  // Standard: nur offene (neu und in Arbeit)
  await expect(alle).toHaveCount(1);
  await expect(alle.locator('.fb-eintrag__wer')).toHaveText('Lea Lorenz');
  await page.getByLabel('Status', { exact: true }).first().selectOption({ label: 'Alle' });
  await expect(alle).toHaveCount(2);
  await page.getByLabel('Status', { exact: true }).first().selectOption({ label: 'Offen (neu und in Arbeit)' });
  await expect(alle).toHaveCount(1);

  const karte = alle.first();
  await karte.getByLabel('Status').selectOption({ label: 'Erledigt' });
  await karte.getByLabel('Antwort an die Person').fill('Schreib uns eine Mail, wir laden dich ein.');
  await karte.getByRole('button', { name: 'Speichern' }).click();
  await expect(karte.locator('.i-msg')).toContainText('Gespeichert.');
  await expect(karte.locator('.fb-eintrag__status')).toHaveText('Erledigt');
  const patch = m.feedbackAenderungen.find((a) => a.methode === 'PATCH')!;
  expect(patch.body).toEqual({ status: 'erledigt', antwort: 'Schreib uns eine Mail, wir laden dich ein.' });
  expect(patch.query).toContain('id=eq.f1');
});

test('Ohne Migration: verständlicher Hinweis statt Formular', async ({ page }) => {
  await redaktion(page, { profil: mitglied });
  await page.goto('/intern/feedback/');
  await expect(page.locator('[data-fb-fehlt]')).toHaveText('Feedback ist noch nicht eingerichtet. Bis dahin schreib uns gern eine E-Mail.');
  await expect(page.getByRole('button', { name: 'Abschicken' })).toBeHidden();
});

test('Website: „Feedback zu dieser Seite“ nur für Angemeldete, Seite ist vorausgewählt (auch englisch)', async ({ page }) => {
  await page.goto('/kooperationen/');
  await expect(page.locator('h1')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Feedback zu dieser Seite' })).toHaveCount(0);

  await redaktion(page, { profil: mitglied, feedback: [] });
  await page.goto('/kooperationen/');
  // Mitglied ohne Redaktionsrechte: nur Feedback, kein „Seite bearbeiten“
  await expect(page.getByRole('link', { name: 'Seite bearbeiten' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Feedback zu dieser Seite' }).click();
  await expect(page).toHaveURL(/\/intern\/feedback\/\?seite=kooperationen%2F$/);
  await expect(page.getByLabel('Welche Seite?').locator('option:checked')).toHaveText('Kooperationen');

  // Seite ohne eigenen Eintrag im Seitenplan: kommt als „Diese Seite“ dazu
  await page.goto('/intern/feedback/?seite=news%2Fbeispiel%2F');
  await expect(page.getByLabel('Welche Seite?').locator('option:checked')).toHaveText('Diese Seite: /news/beispiel/');

  await page.goto('/en/');
  await page.getByRole('link', { name: 'Feedback on this page' }).click();
  await expect(page).toHaveURL(/\/en\/intern\/feedback\/\?seite=en%2F$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Feedback' })).toBeVisible();
  await expect(page.getByLabel('Your feedback')).toBeVisible();
});

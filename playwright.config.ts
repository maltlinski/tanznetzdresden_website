import { defineConfig, devices } from '@playwright/test';

// Lokal kann ein vorinstalliertes Chromium genutzt werden: PW_CHROMIUM=/pfad/zu/chrome
const executablePath = process.env.PW_CHROMIUM || undefined;

export default defineConfig({
  testDir: 'tests',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // GitHub gibt öffentlichen Repos 4 Kerne, Playwright nähme sonst nur die Hälfte
  workers: process.env.CI ? 4 : undefined,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: 'http://localhost:4321',
    locale: 'de-DE',
    launchOptions: { executablePath },
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    // Einmal laufen: Dateien nur mit Rechenregeln (ohne Seite) und die Redaktion (arbeitet am Computer; auf dem
    // Handy wiederholten diese Tests nur denselben Ablauf). Mitgliederseiten und Website laufen auf beiden Geräten,
    // redaktion-app.spec.ts prüft die Redaktion auf dem Handy auf Barrieren und seitliches Scrollen.
    {
      name: 'mobile',
      use: { ...devices['Pixel 7'] },
      testIgnore: [
        'redaktion-funktion.spec.ts', 'sichtbar.spec.ts', 'sicherheit.spec.ts',
        'redaktion.spec.ts', 'news-editor.spec.ts', 'kalender.spec.ts', 'bearbeiten-einstieg.spec.ts', 'foto-speicher.spec.ts',
      ],
    },
  ],
  webServer: {
    // --ignore-lock: im Vordergrund bleiben (Astro startet die Vorschau sonst in manchen Umgebungen im Hintergrund)
    command: 'npx astro preview --port 4321 --ignore-lock',
    url: 'http://localhost:4321',
    reuseExistingServer: !process.env.CI,
  },
});

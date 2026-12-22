import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { marked } from 'marked';
import AxeBuilder from '@axe-core/playwright';
import { ohneTags } from '../src/lib/eigenes-html';
import { formatIban, giroCodeSvg, isValidIban } from '../src/lib/girocode';
import { text } from './texte';
import { supabase } from '../src/settings/supabase';
import { suchmaschinen } from '../src/settings/suchmaschinen';
import { galerie, newsDateien, veroeffentlicht } from './news-daten';
import { dozentin, kcalTage, monatLabel, plusTage, profileMitTerminen, tagLabel, trainingstage } from './kalender-daten';

// Beiträge aus der alten Website: neuester, eine Ausschreibung, einer mit englischer Fassung (tests/news-daten.ts)
const neuester = veroeffentlicht()[0];
const ausschreibung = veroeffentlicht().find((p) => p.deadline) ?? neuester;
const englisch = newsDateien('en').find((e) => veroeffentlicht().some((p) => p.id === e.id))!;

// Jede Seite einmal: lädt ohne Fehler und ist barrierearm. Interne Seiten ohne Anmeldung leiten nur zur Anmeldung
// (die prüfen intern.spec.ts, news-editor.spec.ts, redaktion.spec.ts mit Anmeldung); Englisch nutzt dieselben
// Bausteine wie Deutsch, darum nur eine Seite je Art.
const pages = [
  '/', '/termine/', '/termine/2026-10-15-studio-round-9/', '/profitraining/', '/news/', `/news/${neuester.id}/`, `/news/${ausschreibung.id}/`, '/netzwerk/', '/netzwerk/alina-lucifero/', '/verein/', '/mitglied-werden/', '/kontakt/',
  '/kooperationen/', '/transparenz/', '/spenden/', '/spenden/nachweis/', '/barrierefreiheit/', '/leichte-sprache/', '/impressum/', '/datenschutz/', '/mitglied/pruefen/', '/intern/',
  '/en/', '/en/events/', '/en/training/', `/en/news/${englisch.id}/`, '/en/network/alina-lucifero/',
];

/** Externe Anfragen sperren: die Seite selbst darf ohne Einwilligung nichts nachladen. */
async function trackExternal(page: Page) {
  const external: string[] = [];
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== 'localhost') {
      external.push(url.href);
      return route.abort();
    }
    return route.continue();
  });
  return external;
}

/** Ohne Statistik erscheint kein Hinweis von selbst; externe Inhalte fragen dort, wo sie stehen */
async function keinHinweis(page: Page) {
  await expect(page.locator('[data-consent-banner]')).toBeHidden();
}

for (const path of pages) {
  test(`${path} lädt ohne Fehler und ohne externe Anfragen`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    const external = await trackExternal(page);
    const res = await page.goto(path);
    expect(res?.status()).toBe(200);
    await expect(page.locator('h1:visible').first()).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(errors).toEqual([]);
    expect(external).toEqual([]);
    // nichts ragt seitlich über den Bildschirm hinaus
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  });

  test(`${path} ist barrierearm (axe)`, async ({ page, isMobile }) => {
    // Kontraste, Beschriftungen und Aufbau sind auf dem Handy gleich; dort nur die Startseite (aufklappbares Menü)
    test.skip(isMobile && path !== '/', 'axe auf dem Handy nur für die Startseite');
    // ohne Einblend-Animationen messen, sonst zählt halbe Deckkraft als Kontrastfehler
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(path);
    await keinHinweis(page);
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
    const serious = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    expect(serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`)).toEqual([]);
  });
}

test('Einwilligung: kein Hinweis beim ersten Besuch, Auswahl über „Cookie-Einstellungen“ wird gespeichert', async ({ page }) => {
  await page.goto('/');
  const banner = page.getByRole('dialog', { name: 'Deine Privatsphäre' });
  await page.waitForLoadState('load');
  await expect(banner).toBeHidden();
  await page.getByRole('button', { name: 'Cookie-Einstellungen' }).click();
  await expect(banner).toBeVisible();
  // beide Hauptknöpfe gleich gewichtet (gleiche Farben)
  const farbe = (name: string) => banner.getByRole('button', { name }).evaluate((b) => `${getComputedStyle(b).backgroundColor} ${getComputedStyle(b).color}`);
  expect(await farbe('Alle akzeptieren')).toBe(await farbe('Nur notwendige'));
  // das Kästchen ist gestaltet (consent__box), geklickt wird die Beschriftung
  await banner.locator('label', { hasText: 'Externe Medien' }).click();
  await banner.getByRole('button', { name: 'Auswahl speichern' }).click();
  await expect(banner).toBeHidden();
  await page.reload();
  await page.waitForLoadState('load');
  await expect(banner).toBeHidden();
  await page.getByRole('button', { name: 'Cookie-Einstellungen' }).click();
  await expect(banner.getByRole('checkbox', { name: /Externe Medien/ })).toBeChecked();
  await banner.getByRole('button', { name: 'Nur notwendige' }).click();
  await expect(banner).toBeHidden();
  await page.getByRole('button', { name: 'Cookie-Einstellungen' }).click();
  await expect(banner.getByRole('checkbox', { name: /Externe Medien/ })).not.toBeChecked();
});

test('Karte lädt erst nach Zustimmung', async ({ page }) => {
  await page.route('https://www.openstreetmap.org/**', (r) => r.fulfill({ body: '<html></html>', contentType: 'text/html' }));
  await page.goto('/kontakt/');
  await keinHinweis(page);
  await expect(page.locator('iframe')).toHaveCount(0);
  await page.getByRole('button', { name: 'Einmal laden' }).click();
  await expect(page.locator('iframe[title^="Karte"]')).toHaveCount(1);
});

test('E-Mail-Adresse steht nicht im HTML und lässt sich per Klick anzeigen', async ({ page, request }) => {
  const html = await (await request.get('/kontakt/')).text();
  expect(html).not.toMatch(/(kontakt|vorstand)@tanznetzdresden\.de/);
  await page.goto('/kontakt/');
  await keinHinweis(page);
  await page.locator('#vorstand').getByRole('button', { name: /E-Mail an den Vorstand/ }).click();
  await expect(page.locator('#vorstand a[href^="mailto:"]')).toHaveText(/@/, { timeout: 15_000 });
});

test('Terminfilter zeigt nur die gewählte Kategorie', async ({ page }) => {
  await page.goto('/');
  await keinHinweis(page);
  const visible = page.locator('#home-events .event:visible');
  const filter = page.getByRole('group', { name: /Termine/ });
  // Kategorien ohne Termine bietet der Filter nicht an; gibt es nur eine, fehlt er ganz
  if (!(await filter.count())) {
    expect(new Set(await page.locator('#home-events .event .badge').allTextContents()).size).toBeLessThanOrEqual(1);
    return;
  }
  await expect(filter.getByRole('button', { name: /\(0 / })).toHaveCount(0);
  await filter.getByRole('button').nth(1).click();
  const gewaehlt = (await filter.getByRole('button').nth(1).textContent())!.replace(/\(.*$/, '').trim().toLowerCase();
  await expect(visible.first()).toBeVisible();
  // ausgeblendete Termine gleiten kurz heraus (GSAP Flip), danach steht nur noch die gewählte Kategorie da
  await expect.poll(async () => [...new Set((await visible.locator('.badge').allTextContents()).map((b) => b.trim().toLowerCase()))]).toEqual([gewaehlt]);
});

test('Kalender-Feed ist gültiges iCalendar', async ({ request }) => {
  const res = await request.get('/termine.ics');
  expect(res.headers()['content-type']).toContain('text/calendar');
  const body = await res.text();
  expect(body.startsWith('BEGIN:VCALENDAR')).toBe(true);
  expect(body).toContain('BEGIN:VEVENT');
  expect(body.trimEnd().endsWith('END:VCALENDAR')).toBe(true);
  // wie der Tanzkalender: auch die Trainingstage von KEEP UP
  expect(body).toMatch(/UID:keep-up-2026-10-12-1000@/);
  expect(body).toContain('SUMMARY:KEEP UP · Profitraining mit Leon Börgens');
  // Kommas und Strichpunkte sind maskiert (RFC 5545)
  expect(body).not.toMatch(/^(SUMMARY|DESCRIPTION|LOCATION):.*[^\\][,;]/m);

  // nur KEEP UP, z. B. für Google Kalender
  const ku = await (await request.get('/profitraining.ics')).text();
  expect(ku).toContain('X-WR-CALNAME:TanzNetzDresden · KEEP UP · Profitraining');
  expect(ku).toContain('SUMMARY:KEEP UP · Profitraining mit Leon Börgens');
  expect(ku).toContain('/termine/2026-11-14-keep-up-workshop/');
  expect(ku).not.toContain('Studio Round');
});

test('Geschützte interne Seiten leiten ohne Anmeldung zum Login', async ({ page }) => {
  test.skip(!supabase.url || !supabase.anonKey, 'Supabase nicht eingetragen');
  await page.goto('/intern/news/');
  await expect(page).toHaveURL(/\/intern\/\?weiter=/);
  await expect(page.getByRole('heading', { name: 'Anmelden', exact: true })).toBeVisible();
});

test('Mobiles Menü nach dem Herunterscrollen: füllt den Bildschirm, Links lassen sich antippen, danach geht es weiter', async ({ page, isMobile }) => {
  // Fehler 2026-12: weiter unten geöffnet stand das Menü oben am Seitenanfang (außerhalb des Bildschirms), die Seite
  // ließ sich nicht mehr scrollen – auf dem Handy ging nichts mehr
  test.skip(!isMobile, 'nur mobil');
  const toggle = page.getByRole('button', { name: 'Menü' });
  // wie ein Finger auf die Stelle tippen (ohne dass der Test vorher selbst scrollt)
  const tippen = async () => {
    const b = (await toggle.boundingBox())!;
    await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
  };
  for (const pfad of ['/', '/news/', `/news/${neuester.id}/`, '/netzwerk/']) {
    await page.goto(pfad);
    if (pfad === '/') await keinHinweis(page);
    await page.evaluate(() => scrollTo(0, 1500));
    await expect.poll(() => page.evaluate(() => scrollY), pfad).toBeGreaterThan(1000);
    // warten, bis die Seite ruht (Nachladen und weiches Scrollen verschieben sonst die Position)
    let ruhig = -1;
    await expect.poll(async () => { const y = await page.evaluate(() => scrollY); const gleich = y === ruhig; ruhig = y; return gleich; }, { intervals: [250] }).toBe(true);
    const vorher = await page.evaluate(() => scrollY);
    await tippen();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByRole('navigation', { name: 'Hauptnavigation' }), pfad).toBeInViewport();
    const kopf = (await page.locator('[data-header]').boundingBox())!;
    expect(kopf.y, pfad).toBe(0);
    expect(Math.round(kopf.height), pfad).toBe(page.viewportSize()!.height);
    // schließen: die Seite steht wieder an derselben Stelle
    await tippen();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(Math.abs((await page.evaluate(() => scrollY)) - vorher), pfad).toBeLessThan(5);
  }
  // Esc schließt
  await tippen();
  await page.keyboard.press('Escape');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  // ein Link im Menü führt weiter, danach ist das Menü zu
  await tippen();
  await page.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('link', { name: 'Kalender' }).click();
  await expect(page).toHaveURL(/\/termine\/$/);
  await expect(page.locator('html')).not.toHaveClass(/menu-offen/);
});

test('Menü auf dem Handy: Unterstrich sitzt dicht unter dem aktiven Punkt und ist so breit wie das Wort', async ({ page, isMobile }) => {
  // Feedback 2026-11-01 (Menü mobil)
  test.skip(!isMobile, 'nur mobil');
  for (const [i, pfad] of ['/formate/', '/profitraining/', '/en/news/'].entries()) {
    await page.goto(pfad);
    if (i === 0) await keinHinweis(page);
    await page.getByRole('button', { name: /^(Menü|Menu)$/ }).click();
    const m = await page.locator('.site-nav a[aria-current]').evaluate((a) => {
      const r = document.createRange();
      r.selectNodeContents(a);
      const text = r.getBoundingClientRect();
      const box = a.getBoundingClientRect();
      const strich = parseFloat(getComputedStyle(a).borderBottomWidth);
      return { abstand: box.bottom - strich - text.bottom, breite: box.width - text.width, farbe: getComputedStyle(a).borderBottomColor };
    });
    expect(m.farbe, pfad).not.toBe('rgba(0, 0, 0, 0)');
    expect(m.abstand, pfad).toBeLessThanOrEqual(3);
    expect(Math.abs(m.breite), pfad).toBeLessThanOrEqual(2);
  }
});

test('Sprachumschalter führt zur passenden Seite in der anderen Sprache', async ({ page, isMobile }) => {
  await page.goto('/termine/');
  await keinHinweis(page);
  if (isMobile) await page.getByRole('button', { name: 'Menü' }).click();
  await page.getByRole('link', { name: 'English', exact: true }).click();
  await expect(page).toHaveURL(/\/en\/events\/$/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Dance in Dresden');
  if (isMobile) await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('link', { name: 'Deutsch', exact: true }).click();
  await expect(page).toHaveURL(/\/termine\/$/);
});

test('hreflang verweist auf beide Sprachfassungen', async ({ request }) => {
  const html = await (await request.get('/verein/')).text();
  expect(html).toMatch(/hreflang="de" href="[^"]*\/verein\/"/);
  expect(html).toMatch(/hreflang="en" href="[^"]*\/en\/about\/"/);
});

test('Über uns: Vorstand mit Porträt oder Initialen, dazu die Pressestelle mit eigener E-Mail', async ({ page }) => {
  const verein = JSON.parse(readFileSync('src/settings/verein.json', 'utf8'));
  const vorstand = [...readFileSync('src/content/personen.yaml', 'utf8').matchAll(/^  name: "([^"]+)"\n(?:  .*\n)*?  vorstand: /gm)].map((m) => m[1]);
  expect(vorstand.length).toBeGreaterThan(0);
  for (const [pfad, label, mail] of [['/verein/', 'Pressestelle', 'E-Mail an die Pressestelle'], ['/en/about/', 'Press office', 'Email the press office']]) {
    await page.goto(pfad);
    const karten = page.locator('#vorstand .board__card');
    await expect(karten, pfad).toHaveCount(vorstand.length + 1);
    // jede Karte: Porträt oben (oder Initialen auf Lila), darunter Name
    for (let i = 0; i < vorstand.length; i++) {
      await expect(karten.nth(i).locator('.pp'), pfad).toHaveCount(1);
      await expect(karten.nth(i).locator('.board__name'), pfad).toHaveText(vorstand[i]);
    }
    const presse = page.locator('[data-presse]');
    await expect(presse.locator('.pp')).toHaveCount(1);
    await expect(presse.locator('.board__label')).toHaveText(label);
    await expect(presse.locator('.board__name')).toHaveText(verein.press.contact);
    await expect(presse.getByRole('button', { name: mail })).toBeVisible();
    // Porträt steht über dem Namen
    const foto = (await presse.locator('.pp').boundingBox())!;
    const name = (await presse.locator('.board__name').boundingBox())!;
    if (page.viewportSize()!.width >= 600) expect(foto.y + foto.height).toBeLessThanOrEqual(name.y);
    else expect(foto.x + foto.width).toBeLessThanOrEqual(name.x);
  }
});

test('Förderhinweis steht auf jeder Seite', async ({ page }) => {
  for (const path of ['/', '/en/', '/kontakt/']) {
    await page.goto(path);
    await expect(page.locator('#funding-h')).toHaveText(/Gefördert durch|Funded by/);
  }
  // alle vier Förderer mit Logo, Alternativtext und Link (NEUSTART KULTUR lief 2020–2023 aus)
  await page.goto('/');
  const logos = page.locator('.funding__list img');
  await expect(logos).toHaveCount(4);
  for (const alt of ['Landeshauptstadt Dresden', 'Kulturstiftung des Freistaates Sachsen', 'Kultur und Medien', 'Dachverband Tanz']) {
    await expect(page.locator(`.funding__list a:has(img[alt*="${alt}"])`)).toHaveAttribute('href', /^https:\/\//);
  }
  await expect(page.locator('.funding__notices')).toContainText('Sächsischen Landtag');
  await expect(page.locator('.funding__list img[alt*="NEUSTART"]')).toHaveCount(0);
});

test('Netzwerk: Suche und Filter, Profil mit Terminen', async ({ page }) => {
  await page.goto('/netzwerk/');
  await keinHinweis(page);
  await page.getByLabel('Suchen').fill('justine');
  await expect(page.locator('[data-net-list] .card:visible')).toHaveCount(1);
  await page.locator('[data-net-list] .card:visible a').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Justine Rouquart');
  // Profil mit kommenden Terminen: welches, hängt vom Tag des Builds ab (tests/kalender-daten.ts)
  const slug = profileMitTerminen()[0];
  test.skip(!slug, 'beim Build hat kein Profil kommende Termine');
  await page.goto(`/netzwerk/${slug}/`);
  await expect(page.getByRole('heading', { name: 'Nächste Termine' })).toBeVisible();
  const titel = readFileSync(`dist/netzwerk/${slug}/index.html`, 'utf8').match(/class="event__title"[^>]*>([^<]+)</)![1];
  await expect(page.locator('.event').first()).toContainText(titel.replace(/&amp;/g, '&'));
});

test('Netzwerk: Statements im Kopf, Leiste oben halbdurchsichtig, Blättern und Pause', async ({ page, isMobile }) => {
  // Statements aus der Datei (sichtbare); Zitat steht im Bild, die Beschreibung trägt es für Screenreader
  const statements = [...readFileSync('src/content/netzwerk/statements.yaml', 'utf8').matchAll(/^- id: (\S+)[\s\S]*?zitat: "([^"]+)"/gm)].map((m) => ({ id: m[1], zitat: m[2] }));
  await page.goto('/netzwerk/');
  await keinHinweis(page);
  const dias = page.locator('[data-nk-dia]');
  await expect(dias).toHaveCount(statements.length);
  await expect(page.locator('[data-nk-dia].is-aktiv')).toHaveCount(1);
  const alts = await dias.locator('img').evaluateAll((els) => els.map((e) => e.getAttribute('alt') ?? ''));
  for (const s of statements) expect(alts.some((a) => a.includes(s.zitat.slice(0, 40)))).toBe(true);
  // Bilder liegen auf der eigenen Website, nicht mehr auf der alten
  await expect(dias.first().locator('img')).toHaveAttribute('src', /\/_astro\/statement-.+\.webp/);
  // Kopf beginnt unter der lila Kopfleiste (nicht durchsichtig), Foto über die ganze Breite ganz oben im Kopf
  const kopf = (await page.locator('[data-nk]').boundingBox())!;
  const leiste = (await page.locator('[data-header]').boundingBox())!;
  expect(Math.round(kopf.y)).toBe(Math.round(leiste.y + leiste.height));
  const buehne = (await page.locator('[data-nk-buehne]').boundingBox())!;
  expect([Math.round(buehne.y), Math.round(buehne.width)]).toEqual([Math.round(kopf.y), Math.round(kopf.width)]);
  // Querformat: das Foto reicht unter die halbdurchsichtige Leiste, der Ausschnitt darunter bleibt mittig wie ohne
  // Verlängerung (Mitte des Fotos = Mitte des Bereichs zwischen Leiste und Band); beim Scrollen wird die Leiste lila
  const lila = 'rgb(46, 26, 77)';
  if (!isMobile) {
    await expect(page.locator('[data-header]')).not.toHaveCSS('background-color', lila);
    const bild = (await page.locator('[data-nk-dia].is-aktiv img').boundingBox())!;
    expect(bild.y).toBeLessThanOrEqual(0);
    expect(Math.abs(bild.y + bild.height / 2 - (buehne.y + buehne.height / 2))).toBeLessThan(2);
    await page.evaluate(() => scrollTo(0, 300));
    await expect(page.locator('[data-header]')).toHaveCSS('background-color', lila);
    await page.evaluate(() => scrollTo(0, 0));
  } else {
    await expect(page.locator('[data-header]')).toHaveCSS('background-color', lila);
  }
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Wer im Netz');
  // Fotonachweis des gezeigten Statements im Band
  const foto = await page.locator('[data-nk-dia].is-aktiv').getAttribute('data-foto');
  if (foto) await expect(page.locator('[data-nk-foto-zeile]')).toContainText(foto);
  else await expect(page.locator('[data-nk-foto-zeile]')).toBeHidden();

  // Blättern: Zähler und aktives Statement wechseln; Pause hält an
  const nr = page.locator('[data-nk-nr]');
  const vorher = Number(await nr.textContent());
  await page.getByRole('button', { name: 'Nächstes Statement' }).click();
  await expect(nr).toHaveText(String((vorher % statements.length) + 1).padStart(2, '0'));
  await page.getByRole('button', { name: 'Vorheriges Statement' }).click();
  await expect(nr).toHaveText(String(vorher).padStart(2, '0'));
  await expect(page.locator('[data-nk-dia]:not([aria-hidden])')).toHaveCount(1);
  const pause = page.getByRole('button', { name: 'Diashow anhalten' });
  await pause.click();
  await expect(page.getByRole('button', { name: 'Diashow fortsetzen' })).toHaveAttribute('aria-pressed', 'true');
});

test('News: Galerie mit Großansicht, Archivbilder in zwei Größen', async ({ page }) => {
  const p = veroeffentlicht().find((x) => galerie(x));
  test.skip(!p, 'kein Beitrag mit Galerie (Import ohne Bilder?)');
  const g = galerie(p!)!;
  await page.goto(`/news/${p!.id}/`);
  await keinHinweis(page);
  const fig = page.locator('figure.nb--galerie').first();
  await expect(fig.locator('img')).toHaveCount(g.n);
  // Bilder der alten Website liegen fertig verkleinert vor (800 px und 1600 px), neue werden beim Build optimiert
  await expect(fig.locator('img').first()).toHaveAttribute('srcset', /-800\.webp \d+w, .+\.webp \d+w|\/_astro\/.+\.webp/);
  await expect(fig.locator('img').first()).toHaveAttribute('width', /^\d+$/);
  if (g.yaml.foto) await expect(fig.locator('figcaption')).toContainText(`Fotos · ${g.yaml.foto}`);
  // Großansicht: alle Fotos des Beitrags in einer Reihe, mit Nummer, Bezeichnung und Vorschaubildern
  const alle = await page.locator('[data-article] a[data-lightbox]').count();
  const zweites = fig.locator('a').nth(1);
  const k = await zweites.getAttribute('data-k');
  const pos = await zweites.evaluate((el) => [...document.querySelectorAll('[data-article] a[data-lightbox]')].indexOf(el));
  await zweites.click();
  const lb = page.getByRole('dialog', { name: 'Bildansicht' });
  await expect(lb).toBeVisible();
  const pad = (n: number) => String(n).padStart(2, '0');
  await expect(lb.locator('.lb__n')).toHaveText(`${pad(pos + 1)} / ${pad(alle)}`);
  await expect(lb.locator('.lb__k')).toHaveText(k!);
  await expect(lb.locator('.lb__daumen button')).toHaveCount(alle);
  await page.keyboard.press('ArrowRight');
  await expect(lb.locator('.lb__n')).toHaveText(`${pad(((pos + 1) % alle) + 1)} / ${pad(alle)}`);
  await page.keyboard.press('Escape');
  await expect(lb).toBeHidden();
});

test('News: Kopf mit Titelbild, Großansicht ab dem Titelbild, Zeile zum Teilen und Fuß', async ({ page }) => {
  const p = veroeffentlicht().find((x) => x.image)!;
  await page.goto(`/news/${p.id}/`);
  await keinHinweis(page);
  const kopf = page.locator('.ak');
  await expect(kopf).toHaveClass(/ak--(vollbild|hochkant|split|typo)/);
  await expect(kopf.getByRole('heading', { level: 1 })).toHaveText(p.title);
  await expect(page.locator('.ab__zeile')).toContainText(p.author);
  await expect(page.locator('.ab__zeile').getByRole('button', { name: 'Link kopieren' })).toBeVisible();
  await expect(page.locator('.ab__fuss')).toContainText('Veröffentlicht');
  // das Titelbild ist das erste Foto der Großansicht
  const zoom = page.locator('.ak__zoom');
  const box = (await zoom.boundingBox())!;
  // Vollbild (Entwurf v5): Kopf füllt den Bildschirm, Foto reicht bis unter die oben durchsichtige Kopfleiste.
  // Handy hochkant: Foto quer in seinem Seitenverhältnis direkt unter der Kopfleiste, Titel darunter
  if (await page.locator('.ak--vollbild').count()) {
    const leiste = page.locator('[data-header]');
    const kopfBox = (await kopf.boundingBox())!;
    const vp = page.viewportSize()!;
    expect(Math.round(kopfBox.y)).toBe(0);
    await expect(leiste).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    if (vp.width <= 760 && vp.height > vp.width) {
      const leisteBox = (await leiste.boundingBox())!;
      expect(Math.abs(box.y - leisteBox.height)).toBeLessThanOrEqual(2);
      expect(box.width / box.height).toBeGreaterThanOrEqual(1.19);
    } else {
      expect(Math.round(box.y)).toBe(0);
      expect(kopfBox.height).toBeGreaterThanOrEqual(Math.min(940, vp.height) - 1);
    }
    await page.mouse.wheel(0, 200);
    await expect(leiste).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await page.mouse.wheel(0, -600);
    await expect(leiste).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  }
  await zoom.click({ position: { x: box.width * 0.8, y: box.height * 0.6 } });
  const lb = page.getByRole('dialog', { name: 'Bildansicht' });
  await expect(lb.locator('.lb__n')).toHaveText(/^01 \/ \d{2}$/);
  await expect(lb.locator('.lb__k')).toHaveText('Titelbild');
  await page.keyboard.press('Escape');
  await expect(lb).toBeHidden();
});

test('News: Beitrag ohne Titelbild hat den Netz-Kopf mit Knoten', async ({ page }) => {
  // alle Beiträge der alten Website haben ein Titelbild; ohne geht es nur im Editor (tests/news-editor.spec.ts)
  const p = veroeffentlicht().find((x) => !x.image);
  test.skip(!p, 'kein Beitrag ohne Titelbild');
  await page.goto(`/news/${p!.id}/`);
  const kopf = page.locator('.ak--netz');
  await expect(kopf.getByRole('heading', { level: 1 })).toHaveText(p!.title);
  await expect(kopf.locator('canvas.ak__netz')).toHaveCount(1);
  // der Knoten erscheint, sobald das Netz steht
  await expect.poll(() => kopf.locator('[data-knoten]').evaluate((el) => getComputedStyle(el).opacity), { timeout: 6000 }).toBe('1');
  if (p!.deadline) await expect(page.locator('.ak__knoten')).toContainText('Bewerbungsfrist');
});

test('News: Förderhinweis als Kasten, E-Mail-Adressen geschützt, Video als Link', async ({ page }) => {
  const hinweis = veroeffentlicht().find((x) => /^::: hinweis$/m.test(x.body))!;
  await page.goto(`/news/${hinweis.id}/`);
  await expect(page.locator('.ab__text .nh')).toBeVisible();

  const mail = veroeffentlicht().find((x) => /\(mailto:/.test(x.body))!;
  const adresse = /\(mailto:([^)]+)\)/.exec(mail.body)![1];
  await page.goto(`/news/${mail.id}/`);
  // die Adresse steht nicht im HTML, erst der Klick zeigt sie
  expect(await page.content()).not.toContain(adresse);
  const knopf = page.locator('.ab__text [data-protected-email] button').first();
  await knopf.click();
  await expect(page.locator('.ab__text a[href^="mailto:"]').first()).toBeVisible({ timeout: 15000 });

  const video = veroeffentlicht().find((x) => /\[Video auf (YouTube|Vimeo) ansehen ↗\]/.test(x.body))!;
  const external: string[] = [];
  page.on('request', (r) => !r.url().startsWith('http://localhost') && external.push(r.url()));
  await page.goto(`/news/${video.id}/`);
  await expect(page.getByRole('link', { name: /^Video auf (YouTube|Vimeo) ansehen ↗$/ }).first()).toHaveAttribute('target', '_blank');
  expect(external).toEqual([]);
});

test('News: übernommene Beiträge ohne Sternchen auf der Seite, Adressen als Linktext und Sätze als Zwischentitel', () => {
  // aufgeräumt mit scripts/wordpress-import/aufraeumen.mjs; Sternchen, die zum Text gehören (Geburtsjahr, Fußnote,
  // Gendern, Namen), stehen einzeln – doppelte nie
  const fehler: string[] = [];
  for (const lang of ['de', 'en'] as const) {
    for (const p of newsDateien(lang)) {
      const md = p.body.replace(/^::: ?\w+[\s\S]*?\n:::[ \t]*$/gm, '');
      const text = ohneTags((marked.parse(md) as string).replace(/<br\s*\/?>|<\/(p|li|h\d)>/g, '\n'));
      for (const z of text.split('\n')) if (/\*\*/.test(z)) fehler.push(`${lang}/${p.id}: Sternchen „${z.trim().slice(0, 80)}“`);
      for (const [, t, ziel] of md.matchAll(/(?<!!)\[([^\]\n]+)\]\(([^)\s]+)\)/g)) {
        const roh = t.replace(/\\(.)/g, '$1');
        if (/^(https?:\/\/|www\.)?tanznetzdresden\.de\//.test(roh) && ziel.startsWith('/')) fehler.push(`${lang}/${p.id}: Adresse als Linktext „${roh}“`);
        else if (/^(https?:\/\/|www\.)\S{40,}$/.test(roh)) fehler.push(`${lang}/${p.id}: lange Adresse als Linktext „${roh.slice(0, 60)}“`);
      }
      for (const [, h] of md.matchAll(/^#{2,6} (.+)$/gm)) {
        const t = h.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*_\\]/g, '');
        if (/\]\(/.test(h) || (t.length > 120 && !t.endsWith('?'))) fehler.push(`${lang}/${p.id}: Satz als Zwischentitel „${t.slice(0, 60)}“`);
      }
    }
  }
  expect(fehler).toEqual([]);
});

test('Suchmaschinen: bis zum Livegang trägt jede Seite „noindex“, robots.txt bleibt offen', async ({ request }) => {
  // Schalter src/settings/suchmaschinen.ts (docs/livegang.md)
  for (const pfad of ['/', '/formate/', '/en/']) {
    const html = await (await request.get(pfad)).text();
    if (suchmaschinen) expect(html).not.toContain('name="robots"');
    else expect(html).toContain('<meta name="robots" content="noindex, nofollow">');
  }
  const robots = await (await request.get('/robots.txt')).text();
  expect(robots).not.toMatch(/^Disallow:\s*\/\s*$/m);
});

test('Alte Adressen der WordPress-Website leiten auf die neuen weiter', async ({ page, request }) => {
  const weiter = JSON.parse(readFileSync('src/content/news/weiterleitungen.json', 'utf8')) as Record<string, string>;
  const [alt, ziel] = Object.entries(weiter).find(([, z]) => z.startsWith('news/'))!;
  const res = await request.get(`/${alt}/`);
  expect(res.status()).toBe(200);
  expect(await res.text()).toContain('<meta name="robots" content="noindex">');
  await page.goto(`/${alt}/`);
  await expect(page).toHaveURL(new RegExp(`/${ziel}$`));
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  // Weiterleitungen stehen nicht in der Sitemap
  const sitemap = await (await request.get('/sitemap-0.xml')).text();
  expect(sitemap).not.toContain(`/${alt}/<`);
  expect(sitemap).toContain(`/${ziel}<`);
});

/** Kalender der Profitrainings-Seite mit festem Datum (Platzhalter-Termine Okt.–Dez. 2026) */
async function openKalender(page: Page, path = '/profitraining/') {
  await page.clock.install({ time: new Date('2026-10-12T08:00:00+02:00') });
  await page.goto(path);
  await keinHinweis(page);
  return page.locator('#kalender');
}

test('Demo-Ansicht: Beispielinhalte nur mit Schalter, Echtes bleibt', async ({ page }) => {
  await page.goto('/netzwerk/alina-lucifero/');
  await keinHinweis(page);
  await expect(page.getByText('Dieses Profil wird gerade aufgebaut.')).toBeVisible();
  await expect(page.getByText(/^Beispieltext/)).toBeHidden();
  await expect(page.getByRole('note')).toBeHidden();

  await page.goto('/netzwerk/alina-lucifero/?demo=1');
  await expect(page.getByText(/^Beispieltext/)).toBeVisible();
  await expect(page.getByText('Dieses Profil wird gerade aufgebaut.')).toBeHidden();
  await expect(page.getByRole('note')).toContainText('Demo-Ansicht');
  // gilt weiter auf anderen Seiten, bis sie ausgeschaltet wird
  await page.goto('/netzwerk/');
  await expect(page.locator('.card__bio.demo-an').first()).toBeVisible();
  await page.getByRole('note').getByRole('button', { name: 'Ausschalten' }).click();
  await expect(page.locator('.card__bio.demo-an').first()).toBeHidden();
  await page.reload();
  await expect(page.getByRole('note')).toBeHidden();
});

test('Spendenseite: Bankverbindung mit GiroCode; Formate, andere Wege, Fragen', async ({ page }) => {
  await page.goto('/spenden/');
  await keinHinweis(page);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Tanz braucht\s*Rückhalt\./);
  // Bankverbindung aus verein.json; ohne gültige IBAN stünde dort nur der Kontaktweg
  const verein = JSON.parse(readFileSync('src/settings/verein.json', 'utf8'));
  await expect(page.locator('#spende')).toContainText(formatIban(verein.donation.iban));
  await expect(page.locator('.konto__code svg')).toBeVisible();
  await expect(page.locator('#spende').getByRole('button', { name: 'IBAN kopieren' })).toBeVisible();
  await expect(page.locator('#spende').getByRole('button', { name: /Bankverbindung anfragen/ })).toHaveCount(0);
  await expect(page.locator('.bw__t')).toHaveText(['KEEP UP', 'Studio Round', 'Welttanztag']);
  await expect(page.getByRole('link', { name: 'Mehr zu KEEP UP →' })).toHaveAttribute('href', /\/profitraining\/$/);
  await expect(page.getByRole('link', { name: 'Zum Mitgliedsantrag →' })).toHaveAttribute('href', /\/mitglied-werden\/$/);
  // Platzhalter des Freistellungsbescheids stehen nicht öffentlich auf der Seite
  await expect(page.getByText('BITTE ERGÄNZEN')).toHaveCount(0);
  // Fragen klappen auf und zu, die erste ist offen
  const fragen = page.locator('.faq__el');
  await expect(fragen.first()).toHaveAttribute('open', '');
  await fragen.nth(1).locator('summary').click();
  await expect(fragen.nth(1).getByText(/„Spende KEEP UP“/)).toBeVisible();
  await page.getByRole('link', { name: /Spendennachweis öffnen/ }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Vereinfachter Spendennachweis');
});

test('GiroCode: IBAN-Prüfung und QR-Erzeugung', async () => {
  expect(isValidIban('DE89 3704 0044 0532 0130 00')).toBe(true);
  expect(isValidIban('DE89 3704 0044 0532 0130 01')).toBe(false);
  expect(isValidIban('')).toBe(false);
  const svg = await giroCodeSvg({ name: 'TanzNetzDresden e.V.', iban: 'DE89370400440532013000', amount: 50, text: 'Spende' });
  expect(svg).toContain('<svg');
});

test('Kooperationen: Orte in Datei-Reihenfolge, Karte erst nach Klick', async ({ page }) => {
  const tiles: string[] = [];
  await page.route('https://tile.openstreetmap.org/**', (r) => {
    tiles.push(r.request().url());
    return r.fulfill({ status: 204 });
  });
  await page.goto('/kooperationen/');
  await keinHinweis(page);
  await expect(page.locator('.venue__name').first()).toHaveText('TENZA');
  await expect(page.locator('.venue.is-seed')).toHaveCount(1);
  await expect(page.locator('.group')).toHaveCount(8);
  await page.waitForTimeout(500);
  expect(tiles).toEqual([]);
  await page.getByRole('button', { name: 'Stadtkarte einblenden' }).click();
  await expect(page.locator('[data-netmap]')).toHaveClass(/has-tiles/);
  await expect.poll(() => tiles.length).toBeGreaterThan(0);
  // Liste und Netz sind gekoppelt
  await page.locator('.venue').nth(2).hover();
  await expect(page.locator('.venue').nth(2)).toHaveClass(/is-hot/);
});

test('News: Startseite zeigt Titelthema und offene Ausschreibungen, Links führen zum Beitrag', async ({ page }) => {
  const heute = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date());
  const lead = veroeffentlicht().find((p) => p.image) ?? neuester;
  await page.goto('/');
  const news = page.locator('#news');
  await expect(news.getByRole('heading', { name: text('startseite', 'termine', 'newsTitel') })).toBeVisible();
  await expect(news.locator(`a[href$="/news/${lead.id}/"]`).first()).toBeVisible();
  // offene Ausschreibungen (Frist noch nicht vorbei) stehen mit Frist darunter
  const offen = veroeffentlicht().filter((p) => p.id !== lead.id && p.deadline && p.deadline >= heute);
  if (offen.length) await expect(news.getByText(/Frist \d+\./).first()).toBeVisible();
  await news.getByRole('link', { name: 'Alle Beiträge →' }).click();
  await expect(page).toHaveURL(/\/news\/$/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText(text('news', 'uebersicht', 'titel').split('\n')[0]);
});

test('News: Chronik als Archiv mit Rubriken, Jahren, Suche, Sortierung, Ansicht und „Weitere laden“', async ({ page }) => {
  const lead = veroeffentlicht().find((p) => p.image) ?? neuester;
  const alle = veroeffentlicht().filter((p) => p.id !== lead.id);
  await page.goto('/news/');
  await keinHinweis(page);
  const chronik = page.locator('#journal');
  const posts = chronik.locator('[data-liste] [data-post]');
  const ergebnis = chronik.locator('[data-ergebnis]');
  // ohne Filter: Titelthema nicht in der Liste, erst 24 Beiträge, dann nachladen
  await expect(ergebnis).toHaveText(`${alle.length} Beiträge`);
  await expect(posts).toHaveCount(Math.min(24, alle.length));
  await expect(chronik.locator(`[data-liste] a[href$="/news/${lead.id}/"]`)).toHaveCount(0);
  if (alle.length > 24) {
    await expect(chronik.locator('[data-mehr-text]')).toHaveText(`24 von ${alle.length} Beiträgen`);
    await chronik.getByRole('button', { name: /^Weitere \d+ laden$/ }).click();
    await expect(posts).toHaveCount(Math.min(48, alle.length));
  }
  await expect(chronik.locator('.jjahr__zahl').first()).toHaveText(alle[0].date.slice(0, 4));

  // Rubrik: die Zahl stimmt mit den Treffern überein (mit Filter gehört das Titelthema dazu); noch einmal klicken: wieder alle
  const verein = veroeffentlicht().filter((p) => p.category === 'Verein');
  const chip = chronik.getByRole('button', { name: `Verein ${verein.length}`, exact: true });
  await chip.click();
  await expect(chip).toHaveAttribute('aria-pressed', 'true');
  await expect(posts).toHaveCount(Math.min(24, verein.length));
  await expect(ergebnis).toHaveText(`${verein.length} ${verein.length === 1 ? 'Beitrag' : 'Beiträge'} · Verein`);
  await chip.click();
  await expect(chronik.getByRole('group', { name: 'Nach Kategorie filtern' }).getByRole('button', { name: /^Alle/ })).toHaveAttribute('aria-pressed', 'true');

  // Jahr: nur Beiträge dieses Jahres (mit Filter gehört das Titelthema wieder dazu)
  const jahr = alle.at(-1)!.date.slice(0, 4);
  const imJahr = veroeffentlicht().filter((p) => p.date.startsWith(jahr));
  await chronik.getByRole('group', { name: 'Jahr' }).getByRole('button', { name: new RegExp(`^${jahr}`) }).click();
  await expect(ergebnis).toHaveText(`${imJahr.length} ${imJahr.length === 1 ? 'Beitrag' : 'Beiträge'} · ${jahr}`);
  expect((await posts.evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.date!))).every((d) => d.startsWith(jahr))).toBe(true);

  // Suche findet einen Beitrag über seinen Titel; nichts gefunden → zurücksetzen
  await chronik.getByRole('button', { name: 'Filter zurücksetzen' }).click();
  const gesucht = alle.find((p) => p.category === 'Training') ?? alle[0];
  await chronik.getByRole('searchbox', { name: 'Beiträge durchsuchen' }).fill(gesucht.title.toLowerCase());
  await expect(chronik.locator(`[data-liste] a.post[href$="/news/${gesucht.id}/"]`)).toBeVisible();
  await chronik.getByRole('searchbox', { name: 'Beiträge durchsuchen' }).fill('xyzxyz kein beitrag');
  await expect(chronik.getByText('Nichts gefunden.')).toBeVisible();
  await expect(posts).toHaveCount(0);
  await chronik.getByRole('button', { name: 'Filter zurücksetzen' }).click();
  await expect(chronik.getByRole('searchbox', { name: 'Beiträge durchsuchen' })).toHaveValue('');
  await expect(ergebnis).toHaveText(`${alle.length} Beiträge`);

  // A–Z: ohne Jahre, Titel in alphabetischer Reihenfolge
  await chronik.getByRole('button', { name: 'A–Z' }).click();
  await expect(chronik.locator('.jjahr__zahl')).toHaveCount(0);
  const titel = await posts.evaluateAll((els) => els.slice(0, 8).map((e) => (e as HTMLElement).dataset.titel!.replace(/^[^\p{L}\p{N}]+/u, '')));
  expect(titel).toEqual([...titel].sort((x, y) => x.localeCompare(y, 'de')));

  // Kompakt: Zeilen statt Karten, bis zu 60 auf einmal
  await chronik.getByRole('button', { name: 'Neueste' }).click();
  await chronik.getByRole('button', { name: 'Kompakt' }).click();
  await expect(posts).toHaveCount(Math.min(60, alle.length));
  await expect(posts.first().locator('.zeile')).toBeVisible();
  await expect(posts.first().locator('.post')).toBeHidden();
  await expect(posts.first().locator('.zeile__rechts')).toHaveText(/\d+ Min|Frist · noch \d+ Tag/);
});

test('News: englische Seite nutzt die Übersetzung und weist auf fehlende Übersetzungen hin', async ({ page }) => {
  await page.goto(`/en/news/${englisch.id}/`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(englisch.title);
  await expect(page.getByText('This post is only available in German so far.')).toHaveCount(0);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  // Sprachumschalter führt zum selben Beitrag
  await expect(page.locator('.site-header__lang')).toHaveAttribute('href', new RegExp(`/news/${englisch.id}/$`));
  // ohne englische Fassung: deutscher Text mit Hinweis
  const nurDeutsch = veroeffentlicht().find((p) => !newsDateien('en').some((e) => e.id === p.id) && / und /.test(p.body))!;
  await page.goto(`/en/news/${nurDeutsch.id}/`);
  await expect(page.getByText('This post is only available in German so far.')).toBeVisible();
});

test('News: RSS-Feeds sind gültig und verlinken die Beiträge', async ({ request }) => {
  for (const [path, link] of [['/news.xml', `/news/${neuester.id}/`], ['/en/news.xml', `/en/news/${neuester.id}/`]]) {
    const res = await request.get(path);
    expect(res.status()).toBe(200);
    const xml = await res.text();
    expect(xml).toContain('<rss version="2.0"');
    expect(xml).toContain(link);
  }
});

test('Header: TNDD-Zeichen führt zur Startseite, News und Über uns im Menü', async ({ page, isMobile }) => {
  const nav = page.getByRole('navigation', { name: 'Hauptnavigation' });
  // Profile gehören zu „Über uns“
  await page.goto('/netzwerk/alina-lucifero/');
  await keinHinweis(page);
  if (isMobile) await page.getByRole('button', { name: 'Menü' }).click();
  await expect(nav.getByRole('link')).toHaveText(['Kalender', 'News', 'Über uns', 'Formate', 'Training', 'Spenden']);
  // „Kalender“ führt zum ganzen Tanzkalender, nicht zum Ausschnitt auf der Startseite
  await expect(nav.getByRole('link', { name: 'Kalender' })).toHaveAttribute('href', /\/termine\/$/);
  await expect(nav.getByRole('link', { name: 'Über uns' })).toHaveAttribute('aria-current', 'page');
  // auch beim zweiten Klick bleibt man im Kalender, der Menüpunkt ist markiert
  for (let i = 0; i < 2; i++) {
    await nav.getByRole('link', { name: 'Kalender' }).click();
    await expect(page).toHaveURL(/\/termine\/$/);
    if (isMobile) await page.getByRole('button', { name: 'Menü' }).click();
    await expect(nav.getByRole('link', { name: 'Kalender' })).toHaveAttribute('aria-current', 'page');
  }
  await page.goto('/news/');
  if (isMobile) await page.getByRole('button', { name: 'Menü' }).click();
  await expect(nav.getByRole('link', { name: 'News' })).toHaveAttribute('aria-current', 'page');
  await page.locator('[data-header]').getByRole('link', { name: 'TanzNetzDresden – zur Startseite' }).click();
  await expect(page).toHaveURL(/\/$/);
});

test('Header: Unterstreichung gleitet beim Wechsel im Menü zum neuen Punkt', async ({ page, isMobile }) => {
  test.skip(isMobile, 'im aufklappbaren Menü bleibt die einfache Unterstreichung');
  // Animationen des Strichs mitschreiben
  await page.addInitScript(() => {
    const orig = Element.prototype.animate;
    (window as any).__strich = [];
    Element.prototype.animate = function (k: any, o: any) {
      if (this instanceof HTMLElement && this.matches('[data-nav-strich]')) (window as any).__strich.push(k);
      return orig.call(this, k, o);
    };
  });
  const nav = page.getByRole('navigation', { name: 'Hauptnavigation' });
  const strich = nav.locator('[data-nav-strich]');
  const lage = (name: string) => nav.getByRole('link', { name }).evaluate((a: HTMLElement) => ({ x: a.offsetLeft, w: a.offsetWidth }));
  await page.goto('/termine/');
  await keinHinweis(page);
  // der Strich ersetzt die Unterstreichung des aktiven Punkts
  await expect(strich).toHaveCSS('opacity', '1');
  await expect(nav.getByRole('link', { name: 'Kalender' })).toHaveCSS('border-bottom-color', 'rgba(0, 0, 0, 0)');
  const kalender = await lage('Kalender');
  await expect.poll(() => strich.evaluate((e: HTMLElement) => e.offsetWidth)).toBe(kalender.w);

  await nav.getByRole('link', { name: 'Training' }).click();
  await expect(page).toHaveURL(/\/profitraining\/$/);
  const training = await lage('Training');
  // startet unter „Kalender“ und endet unter „Training“
  await expect.poll(() => page.evaluate(() => (window as any).__strich.length)).toBe(1);
  const [von, bis] = await page.evaluate(() => (window as any).__strich[0]);
  expect(von).toMatchObject({ transform: `translateX(${kalender.x}px)`, width: `${kalender.w}px` });
  expect(bis).toMatchObject({ transform: `translateX(${training.x}px)`, width: `${training.w}px` });
  await expect.poll(() => strich.evaluate((e: HTMLElement) => [e.offsetLeft + new DOMMatrix(getComputedStyle(e).transform).m41, e.offsetWidth])).toEqual([training.x, training.w]);
});

test('Lila Kopf der Unterseiten ist so hoch wie auf der Startseite', async ({ page, isMobile }) => {
  test.skip(isMobile, 'auf dem Handy stehen Spalten untereinander, inhaltsreiche Köpfe werden länger');
  await page.setViewportSize({ width: 1440, height: 900 });
  const hoehe = async (pfad: string) => {
    await page.goto(pfad);
    return page.locator('main section, main header').first().evaluate((el) => Math.round(el.getBoundingClientRect().height));
  };
  const start = await hoehe('/');
  for (const pfad of ['/verein/', '/termine/', '/kontakt/', '/mitglied-werden/', '/netzwerk/', '/kooperationen/', '/profitraining/', '/spenden/', '/news/', '/en/news/']) {
    expect(await hoehe(pfad), pfad).toBe(start);
  }
  // Rechtstexte bleiben kompakt
  expect(await hoehe('/impressum/')).toBeLessThan(start / 2);
});

test('Startseite: Überschrift und Claim sind ohne Animation sofort lesbar', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Tanz für Dresden, alle, Professionals');
  await expect(page.locator('[data-claim-word]')).toHaveText('Dresden');
  await page.locator('#netz').scrollIntoViewIfNeeded();
  await expect(page.locator('#netz-h')).toHaveText(/Eine Stadt\.\s*Ein Netz\./);
  // ohne Bewegung keine Aufteilung in Wörter
  await expect(page.locator('#netz-h .word, #termine-h div')).toHaveCount(0);
  await expect.poll(() => page.locator('.netz__namen [data-name]').first().evaluate((el) => getComputedStyle(el).opacity)).toBe('1');
});

test('Startseite: Namen bei „Wer im Netz tanzt“ blenden beim Scrollen ein', async ({ page }) => {
  await page.goto('/');
  await keinHinweis(page);
  const erster = page.locator('.netz__namen [data-name]').first();
  // vor dem Scrollen noch ausgeblendet
  await expect.poll(() => erster.evaluate((el) => getComputedStyle(el).opacity)).toBe('0');
  await page.locator('.netz__namen').scrollIntoViewIfNeeded();
  const letzter = page.locator('.netz__namen [data-name]').last();
  await expect.poll(() => letzter.evaluate((el) => getComputedStyle(el).opacity)).toBe('1');
  await expect.poll(() => letzter.evaluate((el) => el.style.transform)).toBe('');
  await expect(page.locator('.netz__punkt').last()).toBeVisible();
});

test('Startseite: Einstiege im Hero, Netz mit Profilen, Formate zum Blättern', async ({ page }) => {
  await page.goto('/');
  await keinHinweis(page);
  const wege = page.getByRole('navigation', { name: 'Einstiege' });
  await expect(wege.getByRole('link')).toHaveCount(3);
  // Texte ändert die Redaktion (texte.json): gesucht wird nach der großen Zeile
  const gross = (t: string) => t.split('\n').at(-1)!;
  await expect(wege.getByRole('link', { name: gross(text('startseite', 'kopf', 'trainieren')) })).toHaveAttribute('href', /\/profitraining\/$/);
  await expect(wege.getByRole('link', { name: gross(text('startseite', 'kopf', 'mitmachen')) })).toHaveAttribute('href', /#mitglied$/);

  const netz = page.locator('#netz');
  await expect(netz.getByText('70+ Tanzschaffende')).toBeVisible();
  await expect(netz.locator('.netz__namen a')).toHaveCount(16);
  await expect(netz.getByRole('link', { name: 'Alina Lucifero' })).toHaveAttribute('href', /\/netzwerk\/alina-lucifero\/$/);
  await expect(netz.getByRole('link', { name: 'Alle 70+ Profile →' })).toHaveAttribute('href', /\/netzwerk\/$/);

  const streifen = page.locator('#formate-streifen');
  await streifen.scrollIntoViewIfNeeded();
  await expect(page.getByRole('button', { name: 'Vorherige Formate' })).toBeDisabled();
  const vorher = await streifen.evaluate((el) => el.scrollLeft);
  await page.getByRole('button', { name: 'Weitere Formate' }).click();
  await expect.poll(() => streifen.evaluate((el) => el.scrollLeft)).toBeGreaterThan(vorher);
  await expect(page.getByRole('button', { name: 'Vorherige Formate' })).toBeEnabled();
});

test('Startseite: Fortschrittsbalken läuft erst nach dem Hero', async ({ page }) => {
  await page.goto('/');
  const balken = page.locator('[data-fortschritt]');
  await expect(balken).toHaveCSS('transform', /matrix\(0, /);
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  await expect.poll(() => balken.evaluate((el) => getComputedStyle(el).transform)).toMatch(/^matrix\(1, /);
  // nur auf der Startseite
  await page.goto('/verein/');
  await expect(page.locator('[data-fortschritt]')).toHaveCount(0);
});

test('Hero: zeigt den nächsten Termin und verlinkt ihn', async ({ page }) => {
  await page.goto('/');
  const up = page.locator('[data-hero-up]:visible');
  await expect(up).toHaveCount(1);
  await expect(up).toContainText('Demnächst');
  await up.click();
  await expect(page).toHaveURL(/\/termine\/\d{4}-\d{2}-\d{2}-[a-z0-9-]+\/$/);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
});

test('Startseite: Termine und News führen auf ihre eigene Seite', async ({ page }) => {
  await page.goto('/');
  await keinHinweis(page);
  const ev = page.locator('#home-events a').first();
  const evTitle = (await ev.locator('h3').textContent())!.trim();
  await ev.click();
  await expect(page).toHaveURL(/\/termine\/[^/#]+\/$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(evTitle);
  await expect(page.getByRole('link', { name: 'In meinen Kalender', exact: true })).toHaveAttribute('href', /\/termine\/[^/]+\.ics$/);

  await page.goto('/');
  const lead = page.locator('#news .jl');
  const newsTitle = (await lead.locator('h3').textContent())!.trim();
  await lead.click();
  await expect(page).toHaveURL(/\/news\/[^/#]+\/$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(newsTitle);
});

test('Terminseite: Englisch und Kalenderdatei', async ({ page, request }) => {
  await page.goto('/en/events/2026-10-15-studio-round-9/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Studio Round #9');
  const ics = await request.get('/termine/2026-10-15-studio-round-9.ics');
  expect(ics.status()).toBe(200);
  const body = await ics.text();
  expect(body.match(/BEGIN:VEVENT/g)).toHaveLength(1);
  expect(body).toContain('SUMMARY:Studio Round #9');
});

test('Über uns: Haltung & Wirkung mit Partnern', async ({ page }) => {
  await page.goto('/verein/');
  const s = page.locator('#haltung');
  await expect(s.getByRole('heading', { level: 2 })).toHaveText(/Tanz gehört\s*in die Stadt\./);
  // Säulen + Auszeichnungen, so viele wie sichtbar in haltung.json (die Redaktion ändert sie)
  const h = JSON.parse(readFileSync('src/settings/haltung.json', 'utf8')).de as Record<'saeulen' | 'auszeichnungen', unknown[]>;
  const sichtbar = (l: unknown[]) => l.filter((x) => typeof x === 'string' || (x as { sichtbar?: boolean }).sichtbar !== false).length;
  await expect(s.getByRole('listitem')).toHaveCount(sichtbar(h.saeulen) + sichtbar(h.auszeichnungen));
  await expect(s.getByRole('link', { name: 'Alle Partner →' })).toHaveAttribute('href', /\/kooperationen\/$/);
});

test('Weiches Scrollen: Lenis aktiv, Sprungmarke landet unter dem Header; aus bei „Bewegung reduzieren“', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Touch scrollt nativ');
  await page.goto('/');
  await keinHinweis(page);
  await expect(page.locator('html')).toHaveClass(/\blenis\b/);
  const link = page.locator('[data-hero-floor] a[href$="#termine"]').first();
  await link.scrollIntoViewIfNeeded();
  await page.waitForTimeout(1200);
  await link.click();
  await expect(page).toHaveURL(/#termine$/);
  await expect.poll(() => page.evaluate(() => Math.round(document.getElementById('termine')!.getBoundingClientRect().top))).toBe(70);
  await expect(page.locator('#termine')).toBeFocused();

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await expect(page.locator('html')).not.toHaveClass(/\blenis\b/);
});

/**
 * Trainingstage der gebauten Seite (tests/kalender-daten.ts): Der Kalender zeigt nur Monate ab dem Build, deshalb
 * stellen die Tests die Uhr auf den ersten Trainingstag im Plan statt auf ein festes Datum.
 */
const TAGE = trainingstage();
const ERSTER = TAGE[0];

/** Profitraining-Seite, Uhr auf dem ersten Trainingstag im Plan (Uhr läuft weiter, wegen der Animationen) */
async function openTraining(page: Page, path = '/profitraining/') {
  const tag = ERSTER?.datum ?? new Date().toISOString().slice(0, 10);
  await page.clock.install({ time: new Date(`${tag}T08:00:00+01:00`) });
  await page.goto(path);
  await keinHinweis(page);
}
const ohneTraining = () => test.skip(!ERSTER, 'kein Trainingstag im Plan ab dem Build-Monat (Platzhalter-Plan abgelaufen?)');
const tagKnopf = (page: Page, datum: string) => page.locator(`#kalender [data-date="${datum}"]`);

test('Profitraining: Kalender mit Tagesansicht, Monaten und Filter nach Dozent:in', async ({ page }) => {
  ohneTraining();
  await openTraining(page);
  const cal = page.locator('#kalender');
  await expect(cal.locator('[data-kcal-label]')).toHaveText(monatLabel(ERSTER.datum));
  // nächster Trainingstag ist vorgewählt
  await expect(tagKnopf(page, ERSTER.datum)).toHaveAttribute('aria-pressed', 'true');
  await expect(cal.locator('[data-kcal-items]')).toContainText(dozentin(ERSTER));

  // Tag wählen: ein Trainingstag desselben Monats mit einer anderen Dozent:in
  const anderer = TAGE.find((t) => t.datum.slice(0, 7) === ERSTER.datum.slice(0, 7) && t.keys[0] !== ERSTER.keys[0]);
  if (anderer) {
    await tagKnopf(page, anderer.datum).click();
    await expect(cal.locator('[data-kcal-date]')).toHaveText(tagLabel(anderer.datum));
    await expect(cal.locator('[data-kcal-items]')).toContainText(dozentin(anderer));
  }

  // Monat weiter
  const spaeter = TAGE.find((t) => t.datum.slice(0, 7) > ERSTER.datum.slice(0, 7));
  if (spaeter) {
    await cal.getByRole('button', { name: 'Nächster Monat' }).click();
    await expect(cal.locator('[data-kcal-label]')).toHaveText(monatLabel(plusTage(`${ERSTER.datum.slice(0, 7)}-28`, 7)));
  }

  // Filter: nur eine Dozent:in – andere Tage sind gesperrt, die Auswahl springt auf einen Tag dieser Dozent:in
  const key = TAGE.find((t) => t.keys[0] !== ERSTER.keys[0])?.keys[0] ?? ERSTER.keys[0];
  const name = dozentin(TAGE.find((t) => t.keys[0] === key)!);
  await cal.getByRole('button', { name, exact: true }).click();
  await expect(cal.getByRole('button', { name, exact: true })).toHaveAttribute('aria-pressed', 'true');
  const gewaehlt = cal.locator('.kcal__month:not([hidden]) .kcal__day[aria-pressed="true"]');
  await expect(gewaehlt).toHaveAttribute('data-keys', new RegExp(`\\b${key}\\b`));
  const fremd = cal.locator(`.kcal__month:not([hidden]) .kcal__day:not([data-keys~="${key}"])`).first();
  if (await fremd.count()) await expect(fremd).toBeDisabled();
});

test('Profitraining: eigenes Farbschema und Dozent:in der Woche im Kopf, kein Monatsplan darunter', async ({ page }) => {
  await openTraining(page);
  // Verlaufsfeld nur auf dieser Seite, auch in der Kopfleiste (Höhe wie überall)
  const leiste = async () => page.locator('.site-header').evaluate((e) => [getComputedStyle(e).backgroundImage, Math.round(e.getBoundingClientRect().height)] as const);
  const [bildKu, hoeheKu] = await leiste();
  expect(bildKu).toContain('radial-gradient');
  await expect(page.locator('.ku-hero')).toHaveClass(/kopf/);
  // auf Wunsch entfernt: der Kasten mit Wochenplan und nächster Einheit unter dem Kopf
  await expect(page.locator('.ku-plan, [data-next-unit]')).toHaveCount(0);
  await page.goto('/verein/');
  const [bildAndere, hoeheAndere] = await leiste();
  expect(bildAndere).toBe('none');
  expect(hoeheKu).toBe(hoeheAndere);
  ohneTraining();
  await page.goto('/profitraining/');
  await expect(page.locator('.ku-hero__monat')).toBeVisible();
  // auf dem Kopffoto: Dozent:in der laufenden oder nächsten Woche
  await expect(page.locator('.ku-hero__woche-name')).not.toBeEmpty();
});

test('Köpfe mit eigenem Inhalt so hoch wie auf den anderen Seiten, auch auf dem Handy', async ({ page }) => {
  // Profitraining, News, Formate, Tanzkalender-Archiv: Foto, Netz oder Plakate füllen den Platz unter dem Text;
  // Spenden und Kooperationen: Konto bzw. Stadtkarte stehen auf dem Handy unter dem Kopf, am Bildschirm rechts darin
  const seiten = ['/profitraining/', '/news/', '/formate/', '/formate/tanzkalender/', '/spenden/', '/kooperationen/'];
  const hoehe = async (pfad: string) => {
    await page.goto(pfad);
    return page.locator('.kopf').first().evaluate((e) => Math.round(e.getBoundingClientRect().height));
  };
  for (const viewport of [{ width: 390, height: 844 }, { width: 768, height: 1024 }, { width: 1440, height: 900 }]) {
    await page.setViewportSize(viewport);
    const soll = await hoehe('/verein/');
    for (const pfad of seiten) expect(await hoehe(pfad), `${pfad} bei ${viewport.width} px`).toBe(soll);
    await page.goto('/profitraining/');
    // Foto bleibt im Kopf sichtbar (mindestens so hoch, dass Dozent:in der Woche darauf Platz hat)
    expect((await page.locator('.ku-hero__photo').boundingBox())!.height).toBeGreaterThanOrEqual(140);
    // Spendenkonto und Stadtkarte: am Bildschirm im Kopf, sonst direkt darunter
    for (const [pfad, teil] of [['/spenden/', '#spende'], ['/kooperationen/', '.netmap']]) {
      await page.goto(pfad);
      const kopf = (await page.locator('.kopf').first().boundingBox())!;
      const box = (await page.locator(teil).boundingBox())!;
      if (viewport.width >= 1000) expect(box.y + box.height, `${teil} im Kopf`).toBeLessThanOrEqual(kopf.y + kopf.height + 1);
      else expect(box.y, `${teil} unter dem Kopf`).toBeGreaterThanOrEqual(kopf.y + kopf.height);
    }
  }
});

test('Profitraining: Workshop im Kalender führt zur Terminseite', async ({ page }) => {
  const ws = kcalTage().find((t) => /Workshop/.test(t.label));
  test.skip(!ws, 'kein Workshop im Plan ab dem Build-Monat');
  await openTraining(page);
  const cal = page.locator('#kalender');
  for (let i = 0; i < 12 && (await cal.locator('[data-kcal-label]').textContent()) !== monatLabel(ws!.datum); i++) {
    await cal.getByRole('button', { name: 'Nächster Monat' }).click();
  }
  await tagKnopf(page, ws!.datum).click();
  await expect(cal.locator('[data-kcal-items] a', { hasText: 'Zum Workshop' })).toHaveAttribute('href', new RegExp(`/termine/${ws!.datum}-[^/]+/$`));
});

test('Profitraining: Pfeiltasten wandern durch die Trainingstage', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Tastatur');
  // ein Trainingstag, an dem der nächste Tag und derselbe Wochentag eine Woche später auch Training haben
  const hat = (d: string) => TAGE.some((t) => t.datum === d);
  const start = TAGE.find((t) => hat(plusTage(t.datum, 1)) && hat(plusTage(t.datum, 8)) && plusTage(t.datum, 8).slice(0, 7) === t.datum.slice(0, 7));
  test.skip(!start, 'keine passende Trainingswoche im Plan');
  await openTraining(page);
  for (let i = 0; i < 12 && (await page.locator('#kalender [data-kcal-label]').textContent()) !== monatLabel(start!.datum); i++) {
    await page.locator('#kalender').getByRole('button', { name: 'Nächster Monat' }).click();
  }
  await tagKnopf(page, start!.datum).focus();
  await page.keyboard.press('ArrowRight');
  await expect(tagKnopf(page, plusTage(start!.datum, 1))).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(tagKnopf(page, plusTage(start!.datum, 8))).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#kalender [data-kcal-date]')).toHaveText(tagLabel(plusTage(start!.datum, 8)));
});

test('Profitraining: Dozent:innen-Mosaik läuft, hält an und führt in den Kalender', async ({ page }) => {
  await openTraining(page);
  const mosaik = page.locator('[data-mosaik]');
  await expect(mosaik).toHaveClass(/is-laufend/);
  await expect(mosaik.locator('.mosaik__teil:not(.mosaik__teil--kopie) .kachel')).toHaveCount(6);
  // die Kopien sind nur für die Endlosschleife da: für Screenreader und Tastatur verborgen …
  const kopien = mosaik.locator('.mosaik__teil--kopie');
  for (const k of await kopien.all()) {
    await expect(k).toHaveAttribute('aria-hidden', 'true');
    await expect(k).not.toHaveAttribute('inert', /.*/);
  }
  await expect(kopien.locator('.kachel').first()).toHaveAttribute('tabindex', '-1');
  const spur = mosaik.locator('[data-mosaik-spur]');
  // … und füllen immer den ganzen Bildschirm (Feedback 2026-11-01: rechts verschwanden die Bilder)
  for (let i = 0; i < 4; i++) {
    const [m, sp] = await Promise.all([mosaik.boundingBox(), spur.boundingBox()]);
    expect(sp!.x).toBeLessThanOrEqual(m!.x + 1);
    expect(sp!.x + sp!.width).toBeGreaterThanOrEqual(m!.x + m!.width - 1);
    await page.waitForTimeout(400);
  }
  const lage = () => spur.evaluate((e) => getComputedStyle(e).transform);

  // läuft …
  const a = await lage();
  await expect.poll(lage).not.toBe(a);
  // … auch unter der Maus weiter …
  // (die Kacheln laufen, daher die Maus einfach in die Mitte des Mosaiks)
  const box = (await mosaik.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForTimeout(700);
  const h = await lage();
  await expect.poll(lage).not.toBe(h);
  // … und hält auf Knopfdruck an
  const pause = page.locator('[data-mosaik-pause]');
  await expect(pause).toHaveText('Anhalten');
  await pause.click();
  await expect(pause).toHaveAttribute('aria-pressed', 'true');
  await expect(pause).toHaveText('Weiterlaufen');
  await page.waitForTimeout(700);
  const b = await lage();
  await page.waitForTimeout(500);
  expect(await lage()).toBe(b);

  // Kachel: Kalender auf diese Dozent:in filtern (eine, die im Plan ab dem Build-Monat unterrichtet)
  if (!ERSTER) return;
  const key = ERSTER.keys[0];
  const kachel = page.locator(`#dozentin-${key}`);
  const name = dozentin(ERSTER);
  // das Mosaik steht: die Kachel dieser Dozent:in anklicken, die gerade im Bild ist (Original oder Kopie)
  const alle = mosaik.locator(`[data-kachel="${key}"]`);
  const sichtbar = await alle.evaluateAll((els, m) => {
    const anteil = els.map((e) => { const r = e.getBoundingClientRect(); return Math.max(0, Math.min(r.right, m.r) - Math.max(r.left, m.l)); });
    return anteil.indexOf(Math.max(...anteil));
  }, { l: box.x, r: box.x + box.width });
  // auf dem Handy steht die Kachel womöglich nur halb im Bild: in ihre sichtbare Hälfte klicken
  const kb = (await alle.nth(sichtbar).boundingBox())!;
  const links = Math.max(kb.x, box.x), rechts = Math.min(kb.x + kb.width, box.x + box.width);
  await alle.nth(sichtbar).click({ position: { x: (links + rechts) / 2 - kb.x, y: kb.height / 3 } });
  await expect(page).toHaveURL(/#kalender$/);
  await expect(page.locator('#kalender').getByRole('button', { name, exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#kalender [data-kcal-items]')).toContainText(name);

  // „Zur Dozent:in →“ im Kalender hebt die Kachel hervor
  await page.locator('#kalender [data-kcal-items] a', { hasText: 'Zur Dozent:in' }).click();
  await expect(kachel).toHaveClass(/is-hl/);
  await expect(kachel).toBeFocused();
  await expect(kachel).toBeInViewport();
});

test('Profitraining: auf breiten Bildschirmen ist das Mosaik voll und jede Kachel anklickbar', async ({ page, isMobile }) => {
  test.skip(isMobile, 'breiter Bildschirm');
  await page.setViewportSize({ width: 1920, height: 1000 });
  await openTraining(page);
  const mosaik = page.locator('[data-mosaik]');
  await mosaik.scrollIntoViewIfNeeded();
  await page.locator('[data-mosaik-pause]').click();
  await page.waitForTimeout(700);
  const [m, sp] = await Promise.all([mosaik.boundingBox(), mosaik.locator('[data-mosaik-spur]').boundingBox()]);
  expect(sp!.x + sp!.width).toBeGreaterThanOrEqual(m!.x + m!.width - 1);
  // eine Kachel aus einer Kopie, die gerade ganz zu sehen ist
  const kachel = await mosaik.locator('.mosaik__teil--kopie .kachel').evaluateAll((els, rand) => {
    const i = els.findIndex((e) => { const r = e.getBoundingClientRect(); return r.left >= rand.l && r.right <= rand.r && r.top >= 0 && r.bottom <= innerHeight; });
    return i < 0 ? null : { i, name: els[i].getAttribute('aria-label')!.split(',')[0] };
  }, { l: m!.x, r: m!.x + m!.width });
  expect(kachel).not.toBeNull();
  await mosaik.locator('.mosaik__teil--kopie .kachel').nth(kachel!.i).click();
  await expect(page).toHaveURL(/#kalender$/);
  await expect(page.locator('#kalender').getByRole('button', { name: kachel!.name, exact: true })).toHaveAttribute('aria-pressed', 'true');
});

test('Profitraining: ohne JavaScript und bei „Bewegung reduzieren“ ist das Mosaik ein Streifen zum Wischen', async ({ browser, page, isMobile }) => {
  const ctx = await browser.newContext({ javaScriptEnabled: false });
  const nojs = await ctx.newPage();
  await nojs.goto('/profitraining/');
  await expect(nojs.locator('.mosaik__teil--kopie')).toBeHidden();
  await expect(nojs.locator('.mosaik__teil:not(.mosaik__teil--kopie) .kachel')).toHaveCount(6);
  await ctx.close();

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openTraining(page);
  await expect(page.locator('#ku-h1')).toHaveText(/KEEP UP\s*Training\./);
  await expect(page.locator('[data-mosaik]')).not.toHaveClass(/is-laufend/);
  await expect(page.getByRole('button', { name: 'Anhalten' })).toBeHidden();
  // auf dem Handy breiter als der Bildschirm: zum Wischen
  if (isMobile) expect(await page.locator('[data-mosaik]').evaluate((e) => e.scrollWidth > e.clientWidth)).toBe(true);
  await page.locator('#dozentin-aurora-fradella').click();
  await expect(page.locator('#kalender').getByRole('button', { name: 'Aurora Fradella', exact: true })).toHaveAttribute('aria-pressed', 'true');
});

test('Profitraining: englische Fassung und Verlinkung aus Menü und Formaten', async ({ page, isMobile }) => {
  await openTraining(page, '/en/training/');
  if (ERSTER) await expect(page.locator('#kalender [data-kcal-label]')).toHaveText(monatLabel(ERSTER.datum, 'en-GB'));
  await expect(page.getByRole('heading', { name: 'Who teaches' })).toBeVisible();

  await page.goto('/');
  if (!isMobile) await expect(page.locator('.site-nav').getByRole('link', { name: 'Training' })).toHaveAttribute('href', /\/profitraining\/$/);
  await expect(page.locator('#formate a[data-format="keep-up"]')).toHaveAttribute('href', /\/profitraining\/$/);
  // Formate ohne eigene Seite führen zur Formate-Seite
  await expect(page.locator('#formate a[data-format="studio-round"]')).toHaveAttribute('href', /\/formate\/#studio-round$/);
});

test('Gestaltung: Name im Fuß, im Impressum und in den Metadaten', async ({ page }) => {
  for (const [start, impressum, label, h] of [
    ['/', '/impressum/', 'Gestaltung: Malte Leonard Herz', 'Gestaltung'],
    ['/en/', '/en/legal-notice/', 'Design: Malte Leonard Herz', 'Design'],
  ] as const) {
    await page.goto(start);
    await expect(page.locator('meta[name="designer"]')).toHaveAttribute('content', 'Malte Leonard Herz');
    const link = page.locator('.site-footer__legal').getByRole('link', { name: label });
    await expect(link).toBeVisible();
    await link.click();
    await expect(page).toHaveURL(new RegExp(`${impressum}#gestaltung$`));
    await expect(page.getByRole('heading', { level: 2, name: h, exact: true })).toBeVisible();
    await expect(page.locator('#gestaltung + p')).toContainText('© 2026 Malte Leonard Herz');
  }
});

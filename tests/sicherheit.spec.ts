/**
 * Sicherheit der gebauten Seiten: Daten im <script> der Seite (ld+json, Startdaten) gehen immer über jsonImHtml()
 * (src/lib/json-im-html.ts). Sonst könnte ein Profiltext mit „</script>“ das Skript beenden und eigenen Code auf
 * die Website bringen. Die Zugriffsregeln der Datenbank prüft supabase/pruefen.sql (im SQL-Editor, docs/intern.md).
 */
import { test, expect } from '@playwright/test';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { jsonImHtml } from '../src/lib/json-im-html';
import { hatEigenesHtml, ohneTags } from '../src/lib/eigenes-html';
import { sichereAdresse } from '../src/lib/sichere-adresse';
import { formatHtml, formatPruefen, ohneFormat } from '../src/lib/text-format';
import { textPruefen } from '../supabase/functions/inhalte/index';

const dateien = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? dateien(p) : /\.(astro|ts)$/.test(n) ? [p] : [];
  });

test('jsonImHtml: „</script>“ beendet das Skript nicht, die Daten bleiben gleich', () => {
  const daten = { name: 'Eve</script><script>alert(1)</script>', text: 'a < b <!-- c -->', n: 3 };
  const s = jsonImHtml(daten);
  expect(s).not.toContain('<');
  expect(JSON.parse(s)).toEqual(daten);
});

test('Quelltext: Daten in der Seite nur über jsonImHtml', () => {
  const treffer = dateien('src')
    .filter((p) => !p.endsWith('json-im-html.ts'))
    .flatMap((p) => {
      const t = readFileSync(p, 'utf8');
      return [/set:html=\{JSON\.stringify\(/, /\.replace\(\/<\/g, '\\\\u003c'\)/].some((r) => r.test(t)) ? [p] : [];
    });
  expect(treffer, 'Bitte jsonImHtml() aus src/lib/json-im-html.ts nehmen').toEqual([]);
});

test('Gebaute Seiten: jeder Datenblock für Suchmaschinen ist gültiges JSON', async ({ page }) => {
  const termin = readdirSync('src/content/termine').find((n) => n.endsWith('.md'))!.replace(/\.md$/, '');
  for (const pfad of ['/', '/netzwerk/alba-t-alvarez/', `/termine/${termin}/`, '/news/15-jahre-tanznetzdresden-der-rueckblick-von-rico-stehfest/']) {
    await page.goto(pfad);
    const bloecke = await page.locator('script[type="application/ld+json"]').allTextContents();
    expect(bloecke.length, pfad).toBeGreaterThan(0);
    for (const b of bloecke) expect(() => JSON.parse(b), pfad).not.toThrow();
  }
});

test('Formatierte Fließtexte (texte.json): nur Fett, Kursiv und sichere Links, alles andere maskiert', () => {
  const link = (a: string) => `/basis${a}`;
  expect(formatHtml('Wir **tanzen** *gern* in [Dresden](/termine/).', link)).toBe(
    'Wir <strong>tanzen</strong> <em>gern</em> in <a class="text-link" href="/basis/termine/">Dresden</a>.',
  );
  expect(formatHtml('[Mehr](https://example.org/a?b=1&c=2)', link)).toBe('<a class="text-link" href="https://example.org/a?b=1&amp;c=2" rel="noopener">Mehr</a>');
  // eigenes HTML und gefährliche Adressen kommen nie als HTML auf die Seite
  expect(formatHtml('<script>alert(1)</script> **<img src=x onerror=alert(1)>**', link)).toBe('&lt;script&gt;alert(1)&lt;/script&gt; <strong>&lt;img src=x onerror=alert(1)&gt;</strong>');
  expect(formatHtml('[Klick](javascript:alert(1))', link)).not.toContain('href');
  expect(formatHtml('[Klick](//fremd.example/)', link)).not.toContain('href');
  expect(formatHtml('[x](/a"onmouseover="alert(1))', link)).not.toContain('onmouseover="');
  expect(formatPruefen('[Klick](javascript:alert(1))')).toContain('Klick');
  expect(formatPruefen('Text mit [Link](/kontakt/)')).toBeNull();
  // auf der Seite zu lesen (Suche im Editor, Zeichen zählen)
  expect(ohneFormat('Wir **tanzen** in [Dresden](/termine/).')).toBe('Wir tanzen in Dresden.');
});

test('Eigenes HTML in Texten: Formular und Funktion „inhalte“ lehnen auch versteckte Tags und Links ab', () => {
  const html = [
    '<script>alert(1)</script>',
    '<svg/onload=alert(1)>',
    '<div onmouseover=alert(1)\n',
    // der Browser beendet diese Kommentare früher, als es aussieht
    '<!--><script>alert(1)</script> -->',
    '<!---><script>alert(1)</script> -->',
    '<!-- a --!><img src=x onerror=alert(1)> -->',
    '<!-- ohne Ende',
    // nach dem Entfernen der Notiz bliebe ein neues Tag übrig
    '<scr<!-- a -->ipt>alert(1)</script>',
  ];
  for (const t of html) {
    expect(hatEigenesHtml(t), t).toBe(true);
    expect(textPruefen('a.md', t), t).toContain('Eigenes HTML');
  }
  for (const t of ['a < b und <3', 'Text\n<!-- Notiz mit <b>Tag</b> -->\nmehr', 'x <- y', '[Mehr](https://example.org/?a=1&b=2)']) {
    expect(hatEigenesHtml(t), t).toBe(false);
    expect(textPruefen('a.md', t), t).toBeNull();
  }
  for (const t of ['[x](javascript:alert(1))', '[x](java&#115;cript:alert(1))', '[x](java&#x73;cript&colon;alert(1))', '[x](javascript\\:alert(1))', '[x](<java&Tab;script:alert(1)>)']) {
    expect(textPruefen('a.md', t), t).toContain('nicht erlaubt');
  }
});

test('ohneTags und sichereAdresse', () => {
  expect(ohneTags('<b>Tanz</b> & <i>Netz</i>')).toBe('Tanz & Netz');
  expect(ohneTags('<b<i>>x')).not.toContain('<');
  for (const a of ['/termine/', '/profitraining/#kalender', 'https://example.org/a?b=1&c=2', 'mailto:a@example.org', 'blob:https://example.org/1']) expect(sichereAdresse(a)).toBe(a);
  for (const a of ['javascript:alert(1)', ' java\nscript:alert(1)', 'data:text/html,x', 'https://']) expect(sichereAdresse(a), a).toBe('#');
  expect(sichereAdresse('/a"onmouseover="x')).toBe('/a%22onmouseover=%22x');
});

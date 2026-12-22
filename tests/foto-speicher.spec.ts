import { test, expect } from '@playwright/test';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import fotoSpeicher from '../scripts/foto-speicher.mjs';

// Jeder Build hat früher alle Fotos mehrfach von Supabase geladen (Limit „Cached Egress“ im Free Plan)
test('Fotos aus Supabase: je Foto einmal laden, zwischen Builds behalten, Gelöschtes entfernen', async () => {
  const ordner = await mkdtemp(join(tmpdir(), 'fotos-'));
  const echt = globalThis.fetch;
  const geladen: string[] = [];
  const foto = (n: string) => `https://test.supabase.co/storage/v1/object/public/profilbilder/${n}`;
  const build = async (seiten: () => Promise<void>) => {
    const { hooks } = fotoSpeicher(ordner);
    (hooks['astro:build:start'] as () => void)();
    await seiten();
    await (hooks['astro:build:done'] as (o: unknown) => Promise<void>)({ logger: { info() {} } });
  };
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const r = new Request(input, init);
    geladen.push(`${r.method} ${r.url.split('/').pop()}`);
    return r.url.endsWith('fehlt.jpg') ? new Response(null, { status: 404 }) : new Response(r.url);
  }) as typeof fetch;

  try {
    await build(async () => {
      const antworten = await Promise.all([fetch(foto('a.jpg')), fetch(new Request(foto('a.jpg'))), fetch(foto('b.jpg'))]);
      expect(await Promise.all(antworten.map((a) => a.text()))).toEqual([foto('a.jpg'), foto('a.jpg'), foto('b.jpg')]);
      expect(antworten[0].url, 'Astro prüft die Adresse der Antwort').toBe(foto('a.jpg'));
      expect((await fetch(foto('fehlt.jpg'))).status).toBe(404);
      await fetch(foto('a.jpg'), { method: 'HEAD' });
      await fetch('https://test.supabase.co/rest/v1/public_news');
    });
    expect(geladen.sort()).toEqual(['GET a.jpg', 'GET b.jpg', 'GET fehlt.jpg', 'GET public_news', 'HEAD a.jpg']);

    geladen.length = 0;
    await build(async () => expect(await (await fetch(foto('a.jpg'))).text()).toBe(foto('a.jpg')));
    expect(geladen, 'zweiter Build lädt nichts neu').toEqual([]);
    expect(await readdir(ordner), 'b.jpg wird nicht mehr gebraucht').toHaveLength(1);
  } finally {
    globalThis.fetch = echt;
    await rm(ordner, { recursive: true });
  }
});

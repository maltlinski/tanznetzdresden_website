// @ts-check
/**
 * Zwischenspeicher für Fotos aus Supabase beim Bauen der Website (Astro-Integration, astro.config.mjs).
 *
 * Astro lädt ein Foto für jede Seite, auf der es steht, noch einmal (Maße lesen) und danach zum Verkleinern –
 * bei jedem Build. Das zählt bei Supabase als „Cached Egress“ (Free Plan: 5 GB im Monat). Hier wird jedes Foto nur
 * einmal geladen und liegt danach in .cache/supabase-fotos/; die Workflows heben den Ordner zwischen den Builds auf
 * (docs/deployment.md#fotos-aus-supabase).
 *
 * Geht nur, weil ein Foto im Speicher nie überschrieben wird: jeder Upload bekommt einen neuen Dateinamen.
 * Was ein Build nicht mehr braucht (Foto gelöscht oder ersetzt), fliegt am Ende aus dem Ordner.
 */
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const FOTO = /^https:\/\/[a-z0-9-]+\.supabase\.co\/storage\/v1\/object\/public\//;

/** @returns {import('astro').AstroIntegration} */
export default function fotoSpeicher(ordner = fileURLToPath(new URL('../.cache/supabase-fotos/', import.meta.url))) {
  const original = globalThis.fetch;
  /** @type {Map<string, Promise<Buffer | Response>>} je Adresse: das Foto oder die Fehlerantwort */
  const fotos = new Map();
  let geladen = 0;

  const name = (/** @type {string} */ url) => createHash('sha256').update(url).digest('hex');

  /** @param {string} url */
  async function holen(url) {
    const datei = `${ordner}/${name(url)}`;
    const da = await readFile(datei).catch(() => null);
    if (da) return da;
    const res = await original(url);
    if (!res.ok) return res;
    const daten = Buffer.from(await res.arrayBuffer());
    geladen++;
    // erst fertig schreiben, dann umbenennen: ein abgebrochener Build hinterlässt kein halbes Foto
    await mkdir(ordner, { recursive: true });
    await writeFile(`${datei}.neu`, daten);
    await rename(`${datei}.neu`, datei);
    return daten;
  }

  return {
    name: 'foto-speicher',
    hooks: {
      'astro:build:start': () => {
        globalThis.fetch = async (input, init) => {
          const url = input instanceof Request ? input.url : String(input);
          const methode = init?.method ?? (input instanceof Request ? input.method : 'GET');
          if (methode !== 'GET' || !FOTO.test(url)) return original(input, init);
          if (!fotos.has(url)) fotos.set(url, holen(url));
          const foto = await /** @type {Promise<Buffer | Response>} */ (fotos.get(url)).catch((err) => {
            fotos.delete(url);
            throw err;
          });
          if (foto instanceof Response) return foto.clone();
          const antwort = new Response(new Uint8Array(foto));
          // Astro prüft die Adresse der Antwort gegen image.remotePatterns
          Object.defineProperty(antwort, 'url', { value: url });
          return antwort;
        };
      },
      'astro:build:done': async ({ logger }) => {
        globalThis.fetch = original;
        const gebraucht = new Set([...fotos.keys()].map(name));
        for (const datei of await readdir(ordner).catch(() => [])) if (!gebraucht.has(datei)) await rm(`${ordner}/${datei}`);
        if (fotos.size) logger.info(`${fotos.size} Fotos aus Supabase, davon ${geladen} neu geladen`);
      },
    },
  };
}

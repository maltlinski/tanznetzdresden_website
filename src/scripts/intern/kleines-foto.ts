/**
 * Kleine Fassung der Porträts (Mitgliederliste, Seitenleiste, Ausweis, Open Calls): statt 2–3 MB rund 40 KB.
 * Sie liegt neben dem Original als „…-klein.jpg“ und bleibt 30 Tage im Browser. Ohne sie wäre der Free Plan von
 * Supabase („Cached Egress“, 5 GB im Monat) schon mit ein paar Dutzend aktiven Mitgliedern erschöpft.
 *
 * Anlegen darf sie nur die Redaktion (Migration 20261223000000_kleine_fotos.sql): bei der Freigabe und, falls sie
 * fehlt, beim Ansehen. So zeigt sie immer das freigegebene Foto. Fehlt sie, erscheint das Original.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { photoUrl } from '../../lib/supabase';
import { verkleinern } from './foto-datei';

const BUCKET = 'profilbilder';
const KANTE = 480;

const kleinPfad = (pfad: string) => pfad.replace(/\.\w+$/, '-klein.jpg');

/** Fotos löschen: Original und kleine Fassung */
export const fotosLoeschen = (sb: SupabaseClient, pfade: string[]) =>
  sb.storage.from(BUCKET).remove(pfade.flatMap((p) => [p, kleinPfad(p)]));

/** Kleine Fassung eines freigegebenen Porträts anlegen. Klappt es nicht, bleibt es beim Original. */
export async function kleinAnlegen(sb: SupabaseClient, pfad: string) {
  try {
    const res = await fetch(photoUrl(pfad)!);
    if (!res.ok) return;
    const klein = await verkleinern(await res.blob(), 0, KANTE);
    await sb.storage.from(BUCKET).upload(kleinPfad(pfad), klein, { contentType: klein.type, cacheControl: '2592000', upsert: false });
  } catch {
    /* nächster Versuch beim nächsten Ansehen */
  }
}

/** Porträt klein in ein <img> setzen; `redaktion`: fehlende kleine Fassung gleich anlegen */
export function kleinZeigen<T extends HTMLImageElement>(img: T, pfad: string, redaktion?: SupabaseClient): T {
  img.addEventListener('error', () => {
    img.src = photoUrl(pfad)!;
    if (redaktion) void kleinAnlegen(redaktion, pfad);
  }, { once: true });
  img.src = photoUrl(kleinPfad(pfad))!;
  return img;
}

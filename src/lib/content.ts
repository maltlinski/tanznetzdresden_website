import { getCollection, type CollectionEntry } from 'astro:content';
import { sortKey } from './dates';
import { SUPABASE_ANON_KEY, SUPABASE_URL, datenAusSupabase, supabaseFehlt } from './supabase-config';
import { alsTerminDaten, type OeffentlicherKalenderTermin } from './kalender-intern';
import personenRaw from '../content/personen.yaml?raw';
import orteRaw from '../content/kooperation/orte.yaml?raw';
import gruppenRaw from '../content/kooperation/gruppen.yaml?raw';
import statementsRaw from '../content/netzwerk/statements.yaml?raw';
import { istSichtbar, nurSichtbare } from './sichtbar';
import { testlauf } from './testlauf';
import { testTermine } from './testtermine';

/**
 * Sammlungen aus einer YAML-Datei kommen alphabetisch nach id zurück.
 * Für die Anzeige gilt aber die Reihenfolge in der Datei – so, wie man sie dort sieht.
 */
export function inFileOrder<T extends { id: string }>(entries: T[], raw: string): T[] {
  const order = [...raw.matchAll(/^-\s+id:\s*["']?([^"'\s#]+)/gm)].map((m) => m[1]);
  const pos = (id: string) => {
    const i = order.indexOf(id);
    return i === -1 ? order.length : i;
  };
  return [...entries].sort((a, b) => pos(a.id) - pos(b.id));
}

// Ausgeblendetes (sichtbar: false) liefern die Lader gar nicht erst aus (src/lib/sichtbar.ts)
export const getPersonen = async () =>
  inFileOrder(await getCollection('personen', istSichtbar), personenRaw).map((p) => ({
    ...p,
    data: { ...p.data, gallery: nurSichtbare(p.data.gallery), works: nurSichtbare(p.data.works) },
  }));
export const getOrte = async () => {
  const orte = inFileOrder(await getCollection('orte', istSichtbar), orteRaw);
  const da = new Set(orte.map((o) => o.id));
  // Linien zu ausgeblendeten Orten entfallen
  return orte.map((o) => ({ ...o, data: { ...o.data, verbunden: o.data.verbunden.filter((v) => da.has(v)) } }));
};
/** Partnergruppen mit sichtbaren Partnern; Gruppen ohne sichtbare Partner entfallen */
export const getPartnergruppen = async () =>
  inFileOrder(await getCollection('partnergruppen', istSichtbar), gruppenRaw)
    .map((g) => ({ ...g, data: { ...g.data, partner: nurSichtbare(g.data.partner) } }))
    .filter((g) => g.data.partner.length > 0);

/** Statements im Kopf der Netzwerk-Seite, in der Reihenfolge der Datei */
export const getStatements = async () => inFileOrder(await getCollection('statements', istSichtbar), statementsRaw);

export type Termin = CollectionEntry<'termine'>;

export const badgeVariant = { Bühne: 'magenta', Training: 'cyan', Diskurs: 'purple' } as const;
export const eventCategories = ['Bühne', 'Training', 'Diskurs'] as const;
export type EventCategory = (typeof eventCategories)[number];
/** Anzeigenamen der Kategorien je Sprache (der Wert in den Dateien bleibt deutsch). */
export const categoryLabel: Record<'de' | 'en', Record<EventCategory | 'Alle', string>> = {
  de: { Alle: 'Alle', Bühne: 'Bühne', Training: 'Training', Diskurs: 'Diskurs' },
  en: { Alle: 'All', Bühne: 'Stage', Training: 'Training', Diskurs: 'Discourse' },
};

let kalenderCache: Promise<OeffentlicherKalenderTermin[]> | undefined;
/** Termine aus Intern → Kalender (leer, wenn Supabase fehlt oder die Migration 20261026 noch nicht eingespielt ist) */
function fetchKalender(): Promise<OeffentlicherKalenderTermin[]> {
  kalenderCache ??= (async () => {
    if (!datenAusSupabase) return [];
    try {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/public_kalender?select=*&order=datum`, {
        headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` },
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return (await res.json()) as OeffentlicherKalenderTermin[];
    } catch (err) {
      return supabaseFehlt('[termine] Termine aus dem internen Kalender nicht geladen', err, 'nur Dateien werden verwendet');
    }
  })();
  return kalenderCache;
}

/** Termine aus den Dateien in src/content/termine/ (ohne Entwürfe) */
export const getDateiTermine = () => getCollection('termine', ({ data }) => !data.draft);

/**
 * Alle veröffentlichten Termine, chronologisch: Dateien und Termine aus Intern → Kalender.
 * Hat ein Termin aus dem Kalender dieselbe Adresse wie eine Datei, gilt der aus dem Kalender.
 * Im Testlauf auf GitHub kommt ein Testtermin in der Zukunft dazu (src/lib/testtermine.ts).
 */
export async function getTermine(): Promise<Termin[]> {
  const [dateien, kalender] = await Promise.all([getDateiTermine(), fetchKalender()]);
  const aus = kalender.map((r) => ({ id: r.slug, collection: 'termine', data: alsTerminDaten(r), body: r.text }) as Termin);
  const ids = new Set(aus.map((t) => t.id));
  const alle = [...dateien.filter((t) => !ids.has(t.id)), ...aus];
  // Testlauf auf GitHub: ein Termin, der immer in der Zukunft liegt (src/lib/testtermine.ts)
  if (testlauf) alle.push(...testTermine(dateien));
  return alle.sort((a, b) => sortKey(a.data.start) - sortKey(b.data.start));
}

/** Kommende Termine ab Build-Zeitpunkt (der Browser blendet danach Vergangenes zusätzlich aus). */
export async function getUpcoming(limit?: number): Promise<Termin[]> {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const today = Number(`${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}0000`);
  const list = (await getTermine()).filter((t) => sortKey(t.data.end ?? t.data.start) >= today);
  return limit ? list.slice(0, limit) : list;
}

export async function getFormate() {
  return (await getCollection('formate', istSichtbar)).sort((a, b) => a.data.order - b.data.order);
}

/** Termine, an denen eine Person mitwirkt (Feld `people` im Termin). */
export async function getTermineFor(personId: string) {
  return (await getUpcoming()).filter((t) => t.data.people.includes(personId));
}

/**
 * Fotos frei formatieren („Website bearbeiten“ → Fotos frei formatieren): Ausschnitt, Zoom und „ganz zeigen“ je Foto
 * und Seite, gespeichert in src/settings/bilder.json:
 *
 *   { "formate/": { "duo-silhouette-stage": { "x": 40, "y": 25, "zoom": 1.3, "ganz": false } } }
 *
 * Seite wie im Seitenplan ("" = Startseite, beide Sprachen gleich), Foto = Dateiname ohne Endung. Base.astro schreibt
 * daraus CSS in den Kopf der Seite, der Editor dasselbe live (src/scripts/intern/redaktion/seite-fotos.ts).
 * Die Datei schreibt die Redaktion: ins CSS kommen nur geprüfte Zahlen und Dateinamen aus sicheren Zeichen.
 *
 * Fotorahmen: An einigen Stellen trägt der Rahmen um ein Foto data-sb-rahmen="<name>" (Über uns, Köpfe von Profitraining
 * und Spenden, Kapitel der Formate). Dort lassen sich zusätzlich Format, Breite, Lage und – mit data-sb-rahmen-tausch –
 * der Platz mit dem Text daneben ändern; gespeichert unter "#<name>" bei der Seite:
 *
 *   { "verein/": { "#haltung": { "format": "1/1", "breite": 80, "lage": "rechts", "tausch": true } } }
 *
 * Breite, Lage und Tausch gelten ab RAHMEN_AB (auf dem Handy steht das Foto in voller Breite), das Format überall.
 */
export interface BildStil {
  /** Ausschnitt waagrecht/senkrecht in Prozent (wie object-position), Standard 50 */
  x?: number;
  y?: number;
  /** Vergrößerung 1–4, Standard 1 */
  zoom?: number;
  /** ganzes Foto zeigen (Ränder bleiben frei) statt die Fläche zu füllen */
  ganz?: boolean;
  /** nur Fotorahmen („#name“): Seitenverhältnis aus FORMATE */
  format?: string;
  /** nur Fotorahmen: Breite in Prozent des Platzes, 30–100 */
  breite?: number;
  /** nur Fotorahmen: Lage im Platz */
  lage?: 'links' | 'mitte' | 'rechts';
  /** nur Fotorahmen mit data-sb-rahmen-tausch: Foto und Text tauschen die Plätze */
  tausch?: boolean;
}

/** Seitenverhältnisse, die ein Fotorahmen haben kann (Breite/Höhe) */
export const FORMATE: { wert: string; name: string }[] = [
  { wert: '2/3', name: 'Hochformat 2:3' },
  { wert: '4/5', name: 'Hochformat 4:5' },
  { wert: '1/1', name: 'Quadrat 1:1' },
  { wert: '4/3', name: 'Querformat 4:3' },
  { wert: '3/2', name: 'Querformat 3:2' },
  { wert: '16/9', name: 'Breit 16:9' },
  { wert: '21/9', name: 'Panorama 21:9' },
];
export const formatZahl = (f: string) => {
  const [a, b] = f.split('/').map(Number);
  return a / b;
};
/** ab dieser Breite gelten Breite, Lage und Tausch eines Fotorahmens */
export const RAHMEN_AB = 760;
export const LAGEN = ['links', 'mitte', 'rechts'] as const;
export type BildStile = Record<string, Record<string, BildStil>>;

const NAME = /^[a-z0-9][a-z0-9_-]{0,120}$/i;
const zahl = (v: unknown, min: number, max: number, std: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(Math.min(max, Math.max(min, v)) * 100) / 100 : std);

/**
 * Seite zu einer Adresse, wie in bilder.json: ohne Basis-Pfad, englische Seiten unter ihrer deutschen Adresse
 * (zuDeutsch: pfadIn(p, 'de') aus src/lib/i18n.ts; hier ohne Import, damit die Regeln ohne Astro prüfbar sind)
 */
export function seitenPfad(pathname: string, base: string, zuDeutsch: (p: string) => string): string {
  const rest = decodeURIComponent(pathname).slice(base.replace(/\/?$/, '/').length).replace(/index\.html$/, '');
  return /^en(\/|$)/.test(rest) ? zuDeutsch(rest.replace(/^en\/?/, '')) : rest;
}

/** Dateiname ohne Endung aus der Adresse eines Bilds (Astro hängt beim Bauen eine Prüfsumme an: name.abc123.webp) */
export const bildStamm = (src: string) => decodeURIComponent(src.split(/[?#]/)[0]).split('/').pop()!.split('.')[0];

/** geprüfte Werte (Standardwerte fallen weg) – null, wenn nichts vom Standard abweicht */
export function bildStilPruefen(s: BildStil | undefined): BildStil | null {
  if (!s) return null;
  const x = zahl(s.x, 0, 100, 50);
  const y = zahl(s.y, 0, 100, 50);
  const zoom = zahl(s.zoom, 1, 4, 1);
  const breite = zahl(s.breite, 30, 100, 100);
  const out: BildStil = {
    ...(x !== 50 && { x }),
    ...(y !== 50 && { y }),
    ...(zoom !== 1 && { zoom }),
    ...(s.ganz === true && { ganz: true }),
    ...(FORMATE.some((f) => f.wert === s.format) && { format: s.format }),
    ...(breite !== 100 && { breite }),
    ...(LAGEN.includes(s.lage as never) && { lage: s.lage }),
    ...(s.tausch === true && { tausch: true }),
  };
  return Object.keys(out).length ? out : null;
}

/** CSS für einen Fotorahmen (Name ohne „#“) */
function rahmenCss(n: string, s: BildStil): string {
  const sel = `[data-sb-rahmen="${n}"]`;
  const immer = s.format ? `${sel}{aspect-ratio:${s.format.replace('/', ' / ')} !important;max-height:none !important;height:auto !important}` : '';
  const rand = { links: 'margin-left:0 !important;margin-right:auto !important;justify-self:start !important', mitte: 'margin-left:auto !important;margin-right:auto !important;justify-self:center !important', rechts: 'margin-left:auto !important;margin-right:0 !important;justify-self:end !important' };
  const gross = [s.breite ? `width:${s.breite}% !important;max-width:none !important` : '', s.lage ? rand[s.lage] : '', s.tausch ? 'order:2 !important' : ''].filter(Boolean);
  return immer + (gross.length ? `@media (min-width:${RAHMEN_AB}px){${sel}{${gross.join(';')}}}` : '');
}

/** CSS für die Fotos einer Seite (und ihre Fotorahmen, Schlüssel „#name“) */
export function bildStilCss(stile: Record<string, BildStil> | undefined): string {
  return Object.entries(stile ?? {})
    .filter(([n]) => NAME.test(n.replace(/^#/, '')))
    .map(([n, roh]) => {
      const s = bildStilPruefen(roh);
      if (!s) return '';
      if (n.startsWith('#')) return rahmenCss(n.slice(1), s);
      const x = s.x ?? 50;
      const y = s.y ?? 50;
      const zoom = s.zoom ?? 1;
      const sel = `img[src*="/${n}."]`;
      const regeln = [`object-position:${x}% ${y}% !important`, zoom > 1 ? `scale:${zoom} !important;transform-origin:${x}% ${y}%` : '', s.ganz ? 'object-fit:contain !important' : ''];
      // vergrößert: der Rahmen um das Foto schneidet ab
      return `${sel}{${regeln.filter(Boolean).join(';')}}${zoom > 1 ? `:has(> ${sel}),:has(> picture > ${sel}){overflow:hidden}` : ''}`;
    })
    .join('');
}

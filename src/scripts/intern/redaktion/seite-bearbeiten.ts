/**
 * Website-Inhalte → Seiten → „Auf der Seite bearbeiten“: die echte Seite der Website im Vollbild, ihre festen
 * Texte (src/settings/texte.json: Überschriften, Einleitungen, Knöpfe, Fuß) tippt man direkt auf der Seite.
 *
 * So funktioniert es: Die Seite wird in einem Rahmen geladen (gleiche Adresse). Danach sucht dieses Skript zu jedem
 * Text der Seite (und „Auf jeder Seite“) das Element, das genau diesen Text zeigt, und macht es beschreibbar.
 * Gefunden wird auch ein Text innerhalb eines längeren („Gestaltung: Name“), ein gleicher Text an mehreren Stellen
 * nach Teil der Seite (Kopfleiste, Fuß, Inhalt) und ein mehrzeiliger Text Zeile für Zeile. Was nicht sichtbar auf der
 * Seite steht (Platzhalter in Feldern, Betreff von E-Mails, Meldungen, Texte mit {zahl}, Titel für Suchmaschinen,
 * Ausgeblendetes), steht oben unter „Weitere Texte“ – so ist jeder Text der Seite hier bearbeitbar. Über dem Text mit dem Cursor steht eine
 * kleine Leiste: wo der Text steht, Zeichen, Zurücksetzen, Ausblenden (wo erlaubt).
 *
 * Navigieren geht wie auf der Website (Menü, Links, Sprache): Die Leiste stellt sich auf die neue Seite um, und
 * ungespeicherte Änderungen bleiben erhalten – gespeichert wird alles zusammen. Texte in Links (Menü, Knöpfe als
 * Link): Klick folgt dem Link, Doppelklick bearbeitet den Text (wie in gängigen Website-Editoren). Externe Links
 * öffnen in einem neuen Tab.
 *
 * Gespeichert wird wie unter Texte (src/lib/texte-regeln.ts: prüfen, übernehmen, Datei schreiben) über die Funktion
 * „inhalte“; die Website zeigt die Änderung nach 2–3 Minuten. Inhalte aus Listen und Fotos (Formate, Personen,
 * Partner, Vereinsdaten …) öffnen per Klick ihr Formular in einer Seitenleiste (seite-inhalte.ts).
 */
import { pfadIn, routes } from '../../../lib/i18n';
import { abschnitteUebernehmen, alleTexte, dateiText, fuellen, platzhalter, textId, textPruefen, uebernehmen, type TextEintrag, type TextSeite } from '../../../lib/texte-regeln';
import { ApiFehler, blobSha, type WebsiteStatus } from './api';
import { keineOps, type ListenOps } from './seite-listen';
import type { Redaktion } from './seite';
import { meldung, websiteUrl, zielName, zielUrl } from './seite';
import { inhalte } from './seite-inhalte';
import { bereich } from './bereiche';
import type { Eintrag } from './daten';
import { fotosFormatieren, type Fotos } from './seite-fotos';
import { vormerker, type Vormerker } from './vormerken';
import { bildStilPruefen, type BildStil, type BildStile } from '../../../lib/bild-stil';
import { sichereAdresse } from '../../../lib/sichere-adresse';
import { adresseOk, formatHtml, ohneFormat } from '../../../lib/text-format';

const PFAD = 'src/settings/texte.json';
/** Fotos frei formatiert (src/lib/bild-stil.ts) */
const BILDER = 'src/settings/bilder.json';
type Sprache = 'de' | 'en';
interface Wert {
  de: string;
  en: string;
  aus?: boolean;
}
interface Treffer {
  id: string;
  e: TextEintrag;
  els: HTMLElement[];
  /** nur eine Zeile eines mehrzeiligen Texts (Zeilen in getrennten Elementen, z. B. Karten, Fragen und Antworten) */
  zeile?: number;
  /** Text mit Platzhaltern („{zahl} Formate“): was die Website dafür einsetzt; beim Bearbeiten steht die Vorlage da */
  werte?: Record<string, string>;
}
/**
 * Wo ein Text gesucht wird: zuerst im bevorzugten Teil der Seite, sonst wo erlaubt. So gehört ein gleicher Text an
 * mehreren Stellen zum passenden Eintrag (Menü oder Fuß, Einwilligung oder Newsletter, Seite oder „Auf jeder Seite“).
 */
interface Ort {
  bevorzugt: (el: Element) => boolean;
  erlaubt: (el: Element) => boolean;
}
const KOPF = '.site-header, .login-blende';
const FUSS = '.site-footer';
const EINWILLIGUNG = '[data-consent-banner]';
const ueberall = () => true;
function ortFuer(seite: string, abschnitt: string): Ort {
  const in_ = (sel: string) => (el: Element) => !!el.closest(sel);
  const nicht = (sel: string) => (el: Element) => !el.closest(sel);
  if (seite !== 'allgemein') return { bevorzugt: nicht(`${KOPF}, ${FUSS}, ${EINWILLIGUNG}`), erlaubt: nicht(`${KOPF}, ${FUSS}`) };
  if (abschnitt === 'kopf') return { bevorzugt: in_('.site-header'), erlaubt: nicht(`${FUSS}, ${EINWILLIGUNG}`) };
  if (abschnitt === 'fuss') return { bevorzugt: in_(FUSS), erlaubt: nicht(`${KOPF}, ${EINWILLIGUNG}`) };
  if (abschnitt === 'einwilligung') return { bevorzugt: in_(EINWILLIGUNG), erlaubt: in_(EINWILLIGUNG) };
  if (abschnitt === 'newsletter') return { bevorzugt: in_('.newsletter, #newsletter'), erlaubt: nicht(EINWILLIGUNG) };
  return { bevorzugt: ueberall, erlaubt: ueberall };
}
/** Texte hierin sind nicht sichtbar oder gehören nicht zur Seite */
const UNSICHTBAR = 'script, style, template, noscript, textarea, svg, .sb-leiste';

const norm = (s: string) => s.replace(/\s+/g, '');
/** Vorlage mit Platzhaltern als Suchmuster: „{zahl} Formate.“ findet „Acht Formate.“ und merkt sich „Acht“ */
const muster = (vorlage: string) =>
  new RegExp(`^${vorlage.trim().split(/(\{[a-z]+\})/i).map((s, i) => (i % 2 ? '([\\s\\S]+?)' : s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s*'))).join('')}$`, 'i');
/** Zeilen als Knoten (Zeilenumbruch als <br>) */
const zeilenKnoten = (d: Document, text: string) => text.split('\n').flatMap((z, i) => (i ? [d.createElement('br'), d.createTextNode(z)] : [d.createTextNode(z)]));
/**
 * Text eines beschreibbaren Elements, wie er gespeichert wird: aus dem Inhalt (nicht innerText, das die
 * Großschreibung aus dem CSS übernähme); Zeilen an <br> und Blöcken (zweizeilige Überschriften).
 */
function lesen(el: HTMLElement, mehrzeilig: boolean): string {
  const teile: string[] = [];
  const gehen = (n: Node) => {
    for (const k of n.childNodes) {
      if (k.nodeType === Node.TEXT_NODE) teile.push(k.textContent ?? '');
      else if (k.nodeType === Node.ELEMENT_NODE) {
        // Element aus dem Rahmen: eigene Klassen und eigenes Fenster (kein instanceof, kein getComputedStyle von hier)
        const e = k as Element;
        if (e.tagName === 'BR') teile.push('\n');
        else {
          const block = /^(block|flex|grid|list-item|table)/.test(e.ownerDocument.defaultView?.getComputedStyle(e).display ?? 'inline');
          if (block) teile.push('\n');
          gehen(e);
          if (block) teile.push('\n');
        }
      }
    }
  };
  gehen(el);
  const text = teile.join('');
  return mehrzeilig
    ? text.split('\n').map((z) => z.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n')
    : text.replace(/\s+/g, ' ').trim();
}
/** Adresse eines Links im Text, wie gespeichert: Seiten der Website ohne den Unterpfad („/termine/“) */
function linkAdresse(a: Element, basis: string): string {
  const h = a.getAttribute('href') ?? '';
  return basis !== '/' && h.startsWith(basis) ? `/${h.slice(basis.length)}` : h;
}
/**
 * Fließtext mit Formatierung (texte.json `format: true`): Fett, Kursiv und Links aus dem Inhalt als **…**, *…* und
 * [Text](Adresse), wie src/lib/text-format.ts sie liest. `basis`: Anfang der Adressen der Website (Unterpfad).
 */
function lesenFormat(el: HTMLElement, basis: string): string {
  const teile: string[] = [];
  const flach = (n: Node) => (n.textContent ?? '').replace(/\s+/g, ' ');
  /** Leerzeichen am Rand gehören vor bzw. hinter die Zeichen („**Tanz** schaffende“) */
  const um = (text: string, auf: string, zu = auf) => {
    const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(text)!;
    return m[2] ? `${m[1]}${auf}${m[2]}${zu}${m[3]}` : text;
  };
  const gehen = (n: Node) => {
    for (const k of n.childNodes) {
      if (k.nodeType === Node.TEXT_NODE) teile.push(k.textContent ?? '');
      else if (k.nodeType === Node.ELEMENT_NODE) {
        const e = k as Element;
        if (e.tagName === 'BR') teile.push(' ');
        else if (e.tagName === 'A' && e.getAttribute('href')) teile.push(um(flach(e), '[', `](${linkAdresse(e, basis)})`));
        else if (/^(STRONG|B)$/.test(e.tagName)) teile.push(um(flach(e), '**'));
        else if (/^(EM|I)$/.test(e.tagName)) teile.push(um(flach(e), '*'));
        else gehen(e);
      }
    }
  };
  gehen(el);
  return teile.join('').replace(/\s+/g, ' ').trim();
}

const STIL = `
  [data-sb-text] { cursor: text; outline-offset: 4px; }
  [data-sb-text]:hover { outline: 1.5px dashed var(--cyan) !important; }
  [data-sb-text]:focus { outline: 2px solid var(--magenta) !important; }
  [data-sb-text].sb-geaendert:not(:focus) { outline: 2px dotted var(--magenta) !important; }
  [data-sb-aus], [data-vs-aus] { opacity: 0.4; outline: 2px dashed var(--magenta) !important; }
  [data-sb-feld], [data-sb-foto] { cursor: pointer; }
  [data-sb-inhalt].sb-ueber, [data-sb-extern].sb-ueber { outline: 2px dashed var(--cyan) !important; outline-offset: 3px; }
  html[data-sb-alles] [data-sb-feld], html[data-sb-alles] [data-sb-foto] { outline: 1.5px dashed color-mix(in srgb, var(--cyan) 80%, transparent); outline-offset: 2px; }
  .sb-werkzeug { position: absolute; z-index: 2147483001; display: flex; flex-wrap: wrap; max-width: calc(100vw - 16px); }
  .sb-werkzeug[hidden] { display: none; }
  .sb-chip { padding: 5px 9px; border: 0; border-radius: 0; background: var(--cyan); color: var(--purple); cursor: pointer;
    font: 600 11px/1.4 var(--font-mono); letter-spacing: 0.08em; text-transform: uppercase; white-space: nowrap; }
  .sb-chip--klein { background: var(--purple); color: #fff; border-left: 1px solid rgba(255, 255, 255, 0.3); }
  .sb-chip:hover, .sb-chip:focus-visible { background: #fff; color: var(--purple); outline: 2px solid var(--purple); outline-offset: -2px; }
  .sb-chip--griff { background: var(--magenta); color: #fff; cursor: grab; touch-action: none; font-size: 13px; letter-spacing: 0; }
  html.sb-ziehen, html.sb-ziehen * { cursor: grabbing !important; user-select: none !important; }
  .sb-zieht { opacity: 0.35 !important; outline: 2px dashed var(--cyan) !important; outline-offset: -2px; }
  .sb-einfuegen { position: absolute; z-index: 2147483002; background: var(--magenta); pointer-events: none; }
  .sb-einfuegen[hidden] { display: none; }
  .sb-zieh-marke { position: absolute; z-index: 2147483003; padding: 4px 8px; background: var(--magenta); color: #fff; pointer-events: none; white-space: nowrap;
    font: 600 11px/1.3 var(--font-mono); letter-spacing: 0.08em; text-transform: uppercase; }
  [data-sb-e='aus'] { opacity: 0.4; outline: 2px dashed var(--magenta) !important; outline-offset: 2px; }
  [data-sb-e='weg'] { opacity: 0.25; filter: grayscale(1); outline: 2px solid var(--magenta) !important; outline-offset: 2px; }
  [data-sb-abschnitt-aus] { opacity: 0.35; outline: 3px dashed var(--magenta) !important; outline-offset: -3px; }
  html[data-sb-alles] [data-sb-text]:not(:focus):not(.sb-geaendert) { outline: 1.5px dashed color-mix(in srgb, var(--magenta) 70%, transparent); }
  .sb-leiste { position: absolute; z-index: 2147483000; display: flex; flex-wrap: wrap; align-items: center; gap: 2px 8px; max-width: calc(100vw - 16px);
    padding: 4px 6px; background: var(--purple); color: #fff; font: 600 11px/1.4 var(--font-mono); letter-spacing: 0.08em; text-transform: uppercase; }
  .sb-leiste[hidden] { display: none; }
  .sb-leiste__wo { color: var(--cyan); }
  .sb-leiste__zahl[data-zu-lang] { color: var(--magenta); }
  .sb-leiste button { padding: 5px 8px; border: 0; background: transparent; color: #fff; font: inherit; letter-spacing: inherit; text-transform: inherit; cursor: pointer; }
  .sb-leiste button:hover { background: rgba(255, 255, 255, 0.14); }
  .sb-leiste button:focus-visible { outline: 2px solid var(--cyan); outline-offset: -2px; }
  .sb-leiste button[aria-pressed='true'] { background: #fff; color: var(--purple); }
  .sb-leiste__f { font-family: var(--font-body) !important; font-size: 14px !important; letter-spacing: 0 !important; text-transform: none !important; }
  .sb-leiste input { min-width: 240px; padding: 4px 6px; border: 0; border-radius: 0; background: #fff; color: var(--ink, #1a1033); font: 500 13px/1.3 var(--font-mono); letter-spacing: 0; text-transform: none; }
  .sb-leiste__fehler { color: var(--magenta); text-transform: none; letter-spacing: 0.02em; }
`;

export function seiteBearbeiten(r: Redaktion) {
  const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(sel);
  const root = $('[data-sb]')!;
  // Formulare der Seitenleiste merken nur vor (vormerken.ts); auch der Editor liest den vorgemerkten Stand und
  // speichert alles zusammen über die echte Verbindung
  const vm = vormerker();
  (window as unknown as { sbVormerken: Vormerker }).sbVormerken = vm;
  const roh = r.a;
  r.a = vm.api(roh);
  r.stand = vm.standUeber(r.stand);
  vm.beiAenderung(() => stand());
  const frame = root.querySelector<HTMLIFrameElement>('.sb__buehne iframe')!;
  const inh = inhalte(r, {
    meldung: (text, art) => meldung(text, art, $('[data-sb-meldung]')),
    aenderung: () => {
      merken(true);
      stand();
    },
    stand: () => stand(),
    commit: (c) => beobachten(c),
    gesperrt: () => root.dataset.gesperrt === 'true',
    erweitert: () => erweitert,
  });
  const buehne = frame.parentElement as HTMLElement;
  const params = new URLSearchParams(location.search);
  let seite = params.get('s') ?? 'startseite';
  let pfad = params.get('pfad');
  let lang: Sprache = 'de';
  let geraet: 'computer' | 'handy' = 'computer';
  let datei: Record<string, unknown> = {};
  let sha: string | null = null;
  /** ungespeicherte Änderungen: id → beide Sprachen (und Ausblenden) */
  let neu = new Map<string, Wert>();
  let treffer: Treffer[] = [];
  const zurueckL: string[] = [];
  const vorL: string[] = [];
  let tippTimer = 0;
  /** Fotos frei formatiert: gespeicherter Stand und Arbeitsstand (Seite → Foto → Stil) */
  let bilderGespeichert: BildStile = {};
  let bilderSha: string | null = null;
  let bilderNeu: BildStile = {};
  let fotos: Fotos | null = null;
  let fotoModus = false;
  /**
   * Erweiterter Modus (Schalter oben, gemerkt in diesem Browser): ein Modus für alles – Texte mit Formatleiste, Fotos
   * per Klick formatieren, Einträge am Griff ⠿ ziehen. Einfach: wie bisher mit „Markieren“ und „Fotos formatieren“.
   */
  let erweitert = false;
  try {
    erweitert = localStorage.getItem('sb-modus') === 'erweitert';
  } catch {
    // ohne Speicher im Browser: einfacher Modus
  }
  /** ganze Abschnitte aus- oder einblenden: „seite.abschnitt“ → aus */
  let abschnitteNeu = new Map<string, boolean>();
  /**
   * gespeichert, aber die Website zeigt noch den vorigen Stand (sie baut 2–3 Minuten): id → was sie gerade zeigt.
   * So findet der Editor den Text auch nach dem Weiternavigieren und zeigt die neue Fassung.
   */
  const aufWebsite = new Map<string, { de: string; en: string }[]>();
  /** Verlauf: Texte, Abschnitte, Fotos und Einträge (Verschieben, Ausblenden, Löschen) zusammen */
  const schnappschuss = () => JSON.stringify({ t: [...neu], a: [...abschnitteNeu], f: bilderNeu, o: inh.ops() });
  const ohneAenderung = () => JSON.stringify({ t: [], a: [], f: bilderGespeichert, o: keineOps() });
  let letzter = '';

  const seiteVon = (id: string) => datei[id] as TextSeite | undefined;
  const wahl = $<HTMLSelectElement>('[data-sb-seite]')!;
  const eintraege = () => alleTexte(datei).filter((x) => x.seite === seite || x.seite === 'allgemein');
  const wert = (id: string, e: TextEintrag): Wert => neu.get(id) ?? { de: e.de, en: e.en, aus: !!e.aus };
  const geaendert = (id: string, e: TextEintrag) => {
    const w = neu.get(id);
    return !!w && (w.de !== e.de || w.en !== e.en || !!w.aus !== !!e.aus);
  };
  /** alle ungespeicherten Änderungen, auch auf Seiten, die man inzwischen verlassen hat */
  const offen = () => alleTexte(datei).filter((x) => geaendert(textId(x.seite, x.abschnitt, x.key), x.e));
  /** Abschnitte: [„seite.abschnitt“, Abschnitt, aus] – nur geänderte */
  const abschnitte = () =>
    (Object.entries(datei) as [string, TextSeite][])
      .filter(([k, x]) => !k.startsWith('_') && x?.abschnitte)
      .flatMap(([k, x]) => Object.entries(x.abschnitte).filter(([, a]) => a.ausblendbar).map(([id, a]) => [`${k}.${id}`, a] as const));
  const abschnittAus = (id: string, a: { aus?: boolean }) => abschnitteNeu.get(id) ?? !!a.aus;
  const abschnittAenderungen = () => abschnitte().filter(([id, a]) => abschnitteNeu.has(id) && abschnitteNeu.get(id) !== !!a.aus);
  /** geänderte Fotos: [Seite, Foto] */
  const fotoAenderungen = () =>
    [...new Set([...Object.keys(bilderNeu), ...Object.keys(bilderGespeichert)])].flatMap((p) =>
      [...new Set([...Object.keys(bilderNeu[p] ?? {}), ...Object.keys(bilderGespeichert[p] ?? {})])]
        .filter((f) => JSON.stringify(bilderNeu[p]?.[f] ?? null) !== JSON.stringify(bilderGespeichert[p]?.[f] ?? null))
        .map((f) => [p, f] as const),
    );
  const pfadJetzt = () => pfad ?? seiteVon(seite)?.pfad ?? '';
  const basis = import.meta.env.BASE_URL.replace(/\/?$/, '/');
  /** Seite im Seitenplan zu einer Adresse: genau diese, sonst die mit dem längsten passenden Anfang (Profil unter netzwerk/) */
  const seiteFuer = (p: string): string | null => {
    const liste = (Object.entries(datei) as [string, TextSeite][]).filter(([k, s]) => !k.startsWith('_') && k !== 'allgemein' && s?.pfad !== undefined && s.pfad !== '404.html');
    const genau = liste.find(([, s]) => s.pfad === p);
    if (genau) return genau[0];
    // Seite ohne eigenen Eintrag im Plan (Datenschutz, Transparenz, Spendennachweis): die mit dem gleichnamigen Abschnitt
    const name = p.replace(/\/$/, '').replace(/[/-]/g, '').toLowerCase();
    const abschnitt = name && liste.find(([, s]) => Object.keys(s.abschnitte ?? {}).some((a) => a.toLowerCase() === name));
    if (abschnitt) return abschnitt[0];
    const teil = liste.filter(([, s]) => s.pfad && p.startsWith(s.pfad)).sort((a, b) => b[1].pfad.length - a[1].pfad.length)[0];
    if (teil) return liste.filter(([, s]) => s.pfad === teil[1].pfad).at(-1)?.[0] ?? null;
    // Textseite (Leichte Sprache): die Seite, deren Bereich diese Seite hat
    const id = p.replace(/\/$/, '').split('/').pop() ?? '';
    const bereichSeite = liste.find(([, s]) =>
      Object.values(s.abschnitte ?? {}).some((a) => (a.auch ?? []).some((z) => z.ziel.startsWith('redaktion:') && bereich(z.ziel.slice(10))?.seite?.({ id, data: {} } as Eintrag) === p)),
    );
    return bereichSeite?.[0] ?? liste.find(([, s]) => s.pfad === '')?.[0] ?? null;
  };
  let linkTimer = 0;
  /** Link folgen: Seite der Website im Rahmen, alles andere in einem neuen Tab */
  const folgen = (url: URL, imRahmen: boolean) => {
    if (imRahmen) frame.contentWindow!.location.href = url.href;
    else if (/^https?:$/.test(url.protocol)) window.open(url.href, '_blank', 'noopener');
  };
  /** führt ein Link auf eine Seite der Website (dann im Rahmen öffnen)? */
  const websiteLink = (url: URL) =>
    url.origin === location.origin && url.pathname.startsWith(basis) && !/^(en\/)?intern\//.test(url.pathname.slice(basis.length)) && !/\.[a-z0-9]{2,4}$/i.test(url.pathname);

  // ---------- Leiste oben ----------
  /** Aktualisierung der Website nach dem Speichern: läuft, fertig oder fehlgeschlagen */
  let website: 'laeuft' | 'ok' | 'fehler' | null = null;
  function stand() {
    const n = offen().length + fotoAenderungen().length + abschnittAenderungen().length + inh.opsZahl() + vm.zahl();
    const form = inh.offen();
    const seiten = new Set([...offen().map((x) => seiteVon(x.seite)?.pfad ?? x.seite), ...fotoAenderungen().map(([p]) => p)]).size;
    const standEl = $('[data-sb-stand]')!;
    const teile = [n ? `${n} ${n === 1 ? 'Änderung' : 'Änderungen'}${seiten > 1 ? ` auf ${seiten} Seiten` : ''}` : '', form ? 'Formular nicht übernommen' : ''].filter(Boolean);
    standEl.textContent = teile.length
      ? teile.join(' · ')
      : website === 'laeuft'
        ? 'Gespeichert · Website wird aktualisiert …'
        : website === 'fehler'
          ? 'Gespeichert · Aktualisierung fehlgeschlagen'
          : website === 'ok'
            ? 'Gespeichert · Website ist aktuell'
            : 'Alles gespeichert';
    standEl.title = teile.length
      ? 'Noch nicht gespeichert'
      : website === 'laeuft'
        ? 'Die Website zeigt Gespeichertes nach 2–3 Minuten. Bis dahin zeigt der Editor es schon hier.'
        : website === 'fehler'
          ? 'Die Website zeigt noch den vorherigen Stand. Bitte gib dem Vorstand oder Admin Bescheid.'
          : '';
    standEl.dataset.zustand = teile.length ? 'offen' : (website ?? '');
    $<HTMLButtonElement>('[data-sb-speichern]')!.disabled = !n && !form;
    $<HTMLButtonElement>('[data-sb-verwerfen]')!.disabled = !n;
    $<HTMLButtonElement>('[data-sb-zurueck]')!.disabled = !zurueckL.length;
    $<HTMLButtonElement>('[data-sb-vor]')!.disabled = !vorL.length;
  }
  /** Verlauf: Tippen kurz sammeln, dann ein Schritt */
  function merken(sofort = false) {
    window.clearTimeout(tippTimer);
    const tun = () => {
      const s = schnappschuss();
      if (s === letzter) return;
      zurueckL.push(letzter);
      letzter = s;
      vorL.length = 0;
      stand();
    };
    if (sofort) tun();
    else tippTimer = window.setTimeout(tun, 600);
  }
  function wiederherstellen(s: string) {
    const x = JSON.parse(s) as { t: [string, Wert][]; a: [string, boolean][]; f: BildStile; o: ListenOps };
    neu = new Map(x.t);
    abschnitteNeu = new Map(x.a);
    bilderNeu = x.f;
    letzter = s;
    inh.opsSetzen(x.o);
    fotos?.zeichnen();
    for (const t of treffer) zeigen(t);
    abschnitteZeigen();
    weitere();
    stand();
  }

  // ---------- Weitere Texte: was nicht sichtbar auf der Seite steht ----------
  let zuletztGefunden = new Set<string>();
  function weitere(gefunden = zuletztGefunden) {
    zuletztGefunden = gefunden;
    const box = $('[data-sb-weitere]');
    if (!box) return;
    const liste = eintraege().filter((x) => !gefunden.has(textId(x.seite, x.abschnitt, x.key)));
    const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') => {
      const x = document.createElement(tag);
      if (cls) x.className = cls;
      if (text) x.textContent = text;
      return x;
    };
    const gesperrt = root.dataset.gesperrt === 'true';
    const eintrag = (x: (typeof liste)[number]) => {
      const id = textId(x.seite, x.abschnitt, x.key);
      const w = wert(id, x.e);
      const wertJetzt = lang === 'en' ? w.en : w.de;
      const zeile = el('div', 'sb-w');
      zeile.classList.toggle('is-geaendert', geaendert(id, x.e));
      const fid = `sb-w-${id.replace(/\W/g, '-')}`;
      const label = el('label', 'sb-w__wo', `${x.e.wo}${lang === 'en' ? ' · Englisch' : ''}`);
      label.htmlFor = fid;
      const hinweise = [platzhalter(x.e.de).length ? `${platzhalter(x.e.de).map((p) => `{${p}}`).join(', ')} bleibt stehen (wird auf der Website ersetzt)` : '', w.aus ? 'ausgeblendet' : ''].filter(Boolean);
      const lang_ = wertJetzt.includes('\n') || wertJetzt.length > 70 || (x.e.zeilen ?? 1) > 1;
      const feld = lang_ ? el('textarea') : el('input');
      feld.id = fid;
      feld.value = wertJetzt;
      feld.disabled = gesperrt;
      if (feld instanceof HTMLTextAreaElement) feld.rows = Math.min(6, Math.max(2, wertJetzt.split('\n').length, Math.ceil(wertJetzt.length / 60)));
      if (lang === 'en') feld.placeholder = x.e.de;
      const zahl = el('span', 'sb-w__zahl', x.e.max ? `${wertJetzt.length} / ${x.e.max}` : '');
      feld.addEventListener('input', () => {
        const w2 = wert(id, x.e);
        neu.set(id, lang === 'en' ? { ...w2, en: feld.value } : { ...w2, de: feld.value });
        if (x.e.max) zahl.textContent = `${feld.value.length} / ${x.e.max}`;
        zeile.classList.toggle('is-geaendert', geaendert(id, x.e));
        merken();
        stand();
      });
      zeile.append(label, feld);
      if (hinweise.length || x.e.max) zeile.append(el('span', 'sb-w__hinweis', hinweise.join(' · ')), zahl);
      if (x.e.ausblendbar) {
        const box2 = el('input');
        box2.type = 'checkbox';
        box2.checked = !w.aus;
        box2.disabled = gesperrt;
        box2.addEventListener('change', () => {
          neu.set(id, { ...wert(id, x.e), aus: !box2.checked });
          merken(true);
          stand();
          weitere();
        });
        const l = el('label', 'sb-w__an');
        l.append(box2, document.createTextNode(' Auf der Website anzeigen'));
        zeile.append(l);
      }
      return zeile;
    };
    const gruppen: [string, typeof liste][] = [
      ['Diese Seite', liste.filter((x) => x.seite === seite)],
      ['Auf jeder Seite (Menü, Fuß, Hinweise)', liste.filter((x) => x.seite !== seite)],
    ];
    // ganze Abschnitte dieser Seite, die sich ausblenden lassen (ausgeblendete stehen nicht auf der Seite)
    const absch = abschnitte().filter(([id]) => id.startsWith(`${seite}.`));
    const abschnittZeile = ([id, a]: (typeof absch)[number]) => {
      const zeile = el('div', 'sb-w');
      zeile.classList.toggle('is-geaendert', abschnitteNeu.has(id) && abschnitteNeu.get(id) !== !!a.aus);
      const box2 = el('input');
      box2.type = 'checkbox';
      box2.checked = !abschnittAus(id, a);
      box2.disabled = gesperrt;
      box2.addEventListener('change', () => abschnittSetzen(id, !box2.checked));
      const l = el('label', 'sb-w__an');
      l.append(box2, document.createTextNode(` ${a.titel}: auf der Website anzeigen`));
      zeile.append(l);
      return zeile;
    };
    $('[data-sb-weitere-zahl]')!.textContent = String(liste.length + absch.length);
    box.replaceChildren(
      el('p', 'sb-w__info', 'Texte, die nicht sichtbar auf der Seite stehen: Platzhalter in Feldern, Betreff von E-Mails, Meldungen, Texte mit Zahlen, Titel für Suchmaschinen, Ausgeblendetes.'),
      ...(absch.length ? [el('h3', 'sb-w__h', 'Ganze Abschnitte'), ...absch.map(abschnittZeile)] : []),
      ...gruppen.filter(([, xs]) => xs.length).flatMap(([titel, xs]) => [el('h3', 'sb-w__h', titel), ...xs.map(eintrag)]),
    );
  }

  /** Abschnitt aus- oder einblenden (vorgemerkt, gespeichert mit den Texten) */
  function abschnittSetzen(id: string, aus: boolean) {
    const a = abschnitte().find(([x]) => x === id)?.[1];
    if (!a) return;
    if (aus === !!a.aus) abschnitteNeu.delete(id);
    else abschnitteNeu.set(id, aus);
    merken(true);
    abschnitteZeigen();
    weitere();
    stand();
  }
  /** Element eines Abschnitts auf der Seite: der Block um seine Texte (section, sonst das gemeinsame Elternelement) */
  function abschnittElement(id: string): HTMLElement | null {
    const els = treffer.filter((t) => t.id.startsWith(`${id}.`)).flatMap((t) => t.els).filter((e) => e.isConnected);
    if (!els.length) return null;
    const sec = els[0].closest<HTMLElement>('section, aside, footer, header');
    if (sec && els.every((e) => sec.contains(e)) && sec.tagName === 'SECTION') return sec;
    let p: HTMLElement | null = els[0].parentElement;
    while (p && !els.every((e) => p!.contains(e))) p = p.parentElement;
    return p && !/^(MAIN|BODY|HTML)$/.test(p.tagName) ? p : null;
  }
  function abschnitteZeigen() {
    const d = frame.contentDocument;
    if (!d?.body) return;
    d.querySelectorAll('[data-sb-abschnitt-aus]').forEach((x) => x.removeAttribute('data-sb-abschnitt-aus'));
    for (const [id, a] of abschnitte()) if (abschnittAus(id, a)) abschnittElement(id)?.setAttribute('data-sb-abschnitt-aus', '');
  }

  function inhalteListe() {
    const ul = $('[data-sb-inhalte]')!;
    const s = seiteVon(seite);
    const ziele = s ? Object.entries(s.abschnitte).flatMap(([aid, a]) => (a.auch ?? []).map((z) => ({ ...z, von: `${seite}.${aid}` }))) : [];
    const li = (text: string, href: string, daneben = false) => {
      const a = Object.assign(document.createElement('a'), { href, textContent: text }, daneben ? {} : { target: '_blank', rel: 'noopener' });
      // Listen der Redaktion in der Seitenleiste (die Seite zeigt die Änderungen gleich), Kalender und News im neuen Tab
      if (daneben) {
        a.addEventListener('click', (ev) => {
          ev.preventDefault();
          a.closest('details')?.removeAttribute('open');
          const u = new URL(href, location.href);
          u.searchParams.set('eingebettet', '1');
          inh.liste(u.href);
        });
      }
      const l = document.createElement('li');
      l.append(a);
      return l;
    };
    ul.replaceChildren(
      ...ziele.map((z) => (z.ziel.startsWith('redaktion:') ? li(`${z.text} · ${zielName(z.ziel)}`, zielUrl(z.ziel, z.von), true) : li(`${z.text} · ${zielName(z.ziel)} ↗`, zielUrl(z.ziel, z.von)))),
      li('Alle Texte dieser Seite (auch Platzhalter, Ausgeblendetes) ↗', `${location.pathname.replace(/seite-bearbeiten\/?$/, 'texte/')}?seite=${seite}`),
    );
  }

  // ---------- Rahmen ----------
  function groesse() {
    const platz = buehne.clientWidth - (geraet === 'handy' ? 24 : 0);
    const breite = geraet === 'handy' ? 390 : Math.max(1280, platz);
    const s = Math.min(1, platz / breite);
    frame.style.width = `${breite}px`;
    frame.style.height = `${Math.max(200, (buehne.clientHeight - (geraet === 'handy' ? 24 : 0)) / s)}px`;
    frame.style.transform = s < 1 ? `scale(${s})` : '';
    buehne.dataset.geraet = geraet;
  }
  new ResizeObserver(groesse).observe(buehne);

  function laden() {
    const s = seiteVon(seite);
    const p = pfad ?? s?.pfad ?? '';
    treffer = [];
    // Seiten nur auf Deutsch (Leichte Sprache): bleibt deutsch
    const nurDeutsch = (Object.values(routes) as { de: string | null; en: string | null }[]).some((x) => x.en === null && x.de && p.startsWith(x.de));
    const nurDe = lang === 'en' && nurDeutsch;
    if (nurDe) {
      lang = 'de';
      root.querySelectorAll('[data-sb-sprache]').forEach((x) => x.setAttribute('aria-pressed', String((x as HTMLElement).dataset.sbSprache === 'de')));
    }
    // englische Seiten haben eigene Adressen (formate/ → en/formats/)
    frame.src = websiteUrl(lang === 'en' ? `en/${pfadIn(p, 'en')}` : p);
    $('[data-sb-titel]')!.textContent = s?.titel ?? 'Seite';
    const nurVorstand = !!s?.nurVorstand && !r.vorstand;
    meldung(nurVorstand ? 'Diese Seite ändert nur der Vorstand.' : nurDe ? 'Diese Seite gibt es nur auf Deutsch.' : '', 'error', $('[data-sb-meldung]'));
    root.dataset.gesperrt = String(nurVorstand);
    inhalteListe();
    groesse();
  }

  // ---------- Texte auf der Seite finden und beschreibbar machen ----------
  /** Text im Element zeigen (aus den Änderungen oder dem gespeicherten Stand) */
  /** aktueller Text eines Treffers (bei einer Zeile nur diese) */
  const textVon = (t: Treffer) => {
    const w = wert(t.id, t.e);
    const ganz = (lang === 'en' && w.en) || w.de;
    return t.zeile === undefined ? ganz : (ganz.split('\n')[t.zeile] ?? '');
  };
  /** wie das Element ursprünglich aussah (mit eigener Auszeichnung, z. B. zweite Zeile in Cyan) */
  const urform = new WeakMap<HTMLElement, { text: string; knoten: Node[] }>();
  function zeigen(t: Treffer) {
    const w = wert(t.id, t.e);
    const text = t.werte ? fuellen(textVon(t), t.werte) : textVon(t);
    const anders = geaendert(t.id, t.e);
    // Fließtext mit Formatierung: Fett, Kursiv und Links wie auf der Website
    const html = t.e.format && t.zeile === undefined ? formatHtml(text, (a) => basis + a.replace(/^\//, '')) : null;
    for (const el of t.els) {
      const d = el.ownerDocument;
      if (html !== null) {
        if (d.activeElement !== el && el.innerHTML !== html) el.innerHTML = html;
      } else if (d.activeElement !== el && lesen(el, true) !== text) {
        // gleicher Text wie vorher: ursprüngliche Auszeichnung zurück; sonst Zeilen als <br> (Auszeichnung erst nach dem Speichern wieder)
        const u = urform.get(el);
        el.replaceChildren(...(u && u.text === text ? u.knoten.map((k) => k.cloneNode(true)) : zeilenKnoten(d, text)));
      }
      el.classList.toggle('sb-geaendert', anders);
      if (w.aus) el.setAttribute('data-sb-aus', '');
      else el.removeAttribute('data-sb-aus');
    }
  }

  function einrichten(d: Document) {
    // Rahmen ist inzwischen auf einer anderen Seite (Sprache gewechselt, schnell weiternavigiert)
    if (!d.body || !d.defaultView || frame.contentDocument !== d) return;
    const stil = d.createElement('style');
    stil.textContent = STIL;
    d.head.append(stil);
    markierenAn();
    // Fotos formatieren (Ausschnitt, Zoom, Fotorahmen): Stile dieser Seite aus dem Arbeitsstand
    const fp = pfadJetzt();
    fotos = fotosFormatieren(d, {
      lesen: () => bilderNeu[fp] ?? {},
      setzen: (stamm: string, st: BildStil | null, fertig: boolean) => {
        const seiteF = { ...(bilderNeu[fp] ?? {}) };
        if (st) seiteF[stamm] = st;
        else delete seiteF[stamm];
        bilderNeu = { ...bilderNeu, [fp]: seiteF };
        if (!Object.keys(seiteF).length) delete bilderNeu[fp];
        if (fertig) merken(true);
        stand();
      },
      tauschen: (img) => {
        const feld = img.closest<HTMLElement>('[data-sb-foto]');
        if (feld) inh.oeffnen(feld);
      },
    });
    modusZeigen();
    // Navigieren geht wie auf der Website; ein Klick in einen Text bearbeitet ihn (öffnen: „Link öffnen“ in der Leiste).
    // Externe Links, Dateien und der interne Bereich öffnen in einem neuen Tab.
    d.addEventListener('click', (ev) => {
      const t = ev.target as Element;
      if (t.closest('.sb-leiste, .sb-werkzeug, .sb-griff')) return;
      const text = t.closest<HTMLElement>('[data-sb-text]');
      // Text wird gerade bearbeitet (auch ein Linktext nach dem Doppelklick): nicht folgen
      if (text?.isContentEditable) return ev.preventDefault();
      // Inhalt aus einer Liste oder Foto: Formular in der Seitenleiste; in einer Karte oder einem Block des Eintrags auch
      // ein Text ohne eigenes Feld (Datum, Nummer, Initialen), nicht aber Knöpfe und Felder der Seite
      const eigenerText = [...t.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim());
      const bedienung = t.closest('button, input, select, textarea, label, summary, [role="button"], [role="tab"]');
      const inhalt = text ? null : (t.closest<HTMLElement>('[data-sb-feld], [data-sb-foto]') ?? (eigenerText && !bedienung ? t.closest<HTMLElement>('[data-sb-inhalt]') : null));
      const a = t.closest<HTMLAnchorElement>('a[href]');
      if (!a || (a.getAttribute('href') ?? '').startsWith('#')) {
        // Sprungmarke in einem Block (Inhaltsverzeichnis): springen; ein Feld darin öffnet das Formular
        if (inhalt && (!a || inhalt.hasAttribute('data-sb-feld') || inhalt.hasAttribute('data-sb-foto'))) {
          if (!t.closest('summary')) ev.preventDefault();
          inh.oeffnen(inhalt);
          return;
        }
        return text ? ev.preventDefault() : undefined;
      }
      const url = new URL(a.href, d.baseURI);
      const imRahmen = websiteLink(url) && a.target !== '_blank' && !a.hasAttribute('download');
      // Text oder Inhalt in einem Link: kurz warten, ob ein Doppelklick (Bearbeiten) folgt
      if (text || inhalt) {
        ev.preventDefault();
        window.clearTimeout(linkTimer);
        if (ev.detail < 2) linkTimer = window.setTimeout(() => folgen(url, imRahmen), 280);
        else if (inhalt) inh.oeffnen(inhalt);
        return;
      }
      if (imRahmen) return;
      ev.preventDefault();
      folgen(url, false);
    }, true);
    d.addEventListener('submit', (ev) => ev.preventDefault(), true);

    // Elemente nach Text (ohne Leerraum), nur sichtbare Inhalte
    const index = new Map<string, HTMLElement[]>();
    for (const el of d.body.querySelectorAll<HTMLElement>('*')) {
      if (/^(SCRIPT|STYLE|SVG|CANVAS|NOSCRIPT|TEMPLATE|IFRAME|IMG|TEXTAREA)$/i.test(el.tagName) || el.closest('svg')) continue;
      const k = norm(el.textContent ?? '');
      if (!k || k.length > 600) continue;
      const liste = index.get(k);
      if (liste) liste.push(el);
      else index.set(k, [el]);
    }
    const leiste = d.createElement('div');
    leiste.className = 'sb-leiste';
    leiste.hidden = true;
    d.body.append(leiste);
    const frei = (n: Node) => !(n.nodeType === Node.ELEMENT_NODE ? (n as Element) : n.parentElement)?.closest(`[data-sb-text], ${UNSICHTBAR}`);
    /** Textstück in einem Textknoten als eigenes Element (damit es beschreibbar wird) */
    const umhuellen = (n: Text, von: number, bis: number) => {
      const span = d.createElement('span');
      span.className = 'sb-teil';
      const r = d.createRange();
      r.setStart(n, von);
      r.setEnd(n, bis);
      r.surroundContents(span);
      return span;
    };
    const textknoten = () => {
      const out: Text[] = [];
      const w = d.createTreeWalker(d.body, NodeFilter.SHOW_TEXT);
      for (let n = w.nextNode() as Text | null; n; n = w.nextNode() as Text | null) if (n.data.trim() && frei(n)) out.push(n);
      return out;
    };
    /** im bevorzugten Teil der Seite, sonst wo erlaubt */
    const passend = <T extends Node>(liste: T[], ort: Ort) => {
      const el = (x: T) => (x.nodeType === Node.ELEMENT_NODE ? (x as unknown as Element) : x.parentElement!);
      const hier = liste.filter((x) => ort.bevorzugt(el(x)));
      return hier.length ? hier : liste.filter((x) => ort.erlaubt(el(x)));
    };
    const BUCHSTABE = /[\p{L}\p{N}]/u;
    /**
     * Stellen, die genau diesen Text zeigen: 1. ein Element mit genau diesem Text, 2. ein Textknoten mit genau diesem
     * Text (z. B. vor einem Link), 3. der Text als abgegrenztes Stück eines kurzen Textknotens („Gestaltung: Name“).
     */
    const finden = (text: string, b: Ort): HTMLElement[] => {
      const k = norm(text);
      if (!k) return [];
      const gefunden = (index.get(k) ?? []).filter(frei);
      const els = gefunden.filter((el) => !gefunden.some((o) => o !== el && el.contains(o)));
      let knoten: Text[] | null = null;
      const genau = () => (knoten ??= textknoten()).filter((n) => norm(n.data) === k);
      // erst im bevorzugten Teil (Element, sonst Textknoten), dann wo erlaubt: „E-Mail schreiben“ im Fuß vor einer
      // gleichlautenden Zwischenüberschrift im Inhalt
      for (const ok of [b.bevorzugt, b.erlaubt]) {
        const e = els.filter(ok);
        if (e.length) return e;
        const g = genau().filter((n) => ok(n.parentElement!));
        if (g.length) {
          return g.map((n) => {
            const anfang = n.data.length - n.data.trimStart().length;
            return umhuellen(n, anfang, anfang + n.data.trim().length);
          });
        }
      }
      if (text.trim().length < 3) return [];
      const t = text.trim();
      knoten ??= textknoten();
      // nur im bevorzugten Teil der Seite (sonst fände „E-Mail“ aus dem Newsletter das „E-Mail schreiben“ im Fuß)
      const teil = knoten.filter((n) => {
        const i = n.data.indexOf(t);
        if (i < 0 || n.data.indexOf(t, i + 1) >= 0 || n.data.length > t.length + 60 || !b.bevorzugt(n.parentElement!)) return false;
        return !BUCHSTABE.test(n.data[i - 1] ?? '') && !BUCHSTABE.test(n.data[i + t.length] ?? '');
      });
      return teil.map((n) => {
        const i = n.data.indexOf(t);
        return umhuellen(n, i, i + t.length);
      });
    };

    /** Text mit Platzhaltern: Elemente, deren ganzer Text zur Vorlage passt, je mit den eingesetzten Werten */
    const findenMuster = (vorlage: string, b: Ort): { els: HTMLElement[]; werte: Record<string, string> }[] => {
      const namen = [...vorlage.matchAll(/\{([a-z]+)\}/gi)].map((m) => m[1]);
      const fest = norm(vorlage.split(/\{[a-z]+\}/i).sort((x, y) => norm(y).length - norm(x).length)[0] ?? '');
      if (fest.length < 3) return [];
      const re = muster(vorlage);
      const els: { el: HTMLElement; m: RegExpExecArray }[] = [];
      for (const [k, liste] of index) {
        if (!k.includes(fest)) continue;
        for (const el of liste) {
          const m = frei(el) ? re.exec(lesen(el, true)) : null;
          if (m) els.push({ el, m });
        }
      }
      const innen = els.filter((x) => !els.some((o) => o !== x && x.el.contains(o.el)));
      const hier = new Set(passend(innen.map((x) => x.el), b));
      const gruppen = new Map<string, { els: HTMLElement[]; werte: Record<string, string> }>();
      for (const { el, m } of innen.filter((x) => hier.has(x.el))) {
        const werte = Object.fromEntries(namen.map((n, i) => [n, m[i + 1].trim()]));
        const key = JSON.stringify(werte);
        if (!gruppen.has(key)) gruppen.set(key, { els: [], werte });
        gruppen.get(key)!.els.push(el);
      }
      return [...gruppen.values()];
    };

    treffer = [];
    const gefundenIds = new Set<string>();
    // zuerst die Texte dieser Seite, dann „Auf jeder Seite“ (Menü, Fuß, Hinweise)
    const reihe = [...eintraege().filter((x) => x.seite !== 'allgemein'), ...eintraege().filter((x) => x.seite === 'allgemein')];
    for (const { seite: s, abschnitt, key, e } of reihe) {
      // nur für Browser-Tab und Suchmaschinen (steht er auch als Zeile auf der Seite, z. B. Kicker: doch suchen)
      if (e.aus || (/Browser-Tab|Suchmaschinen/.test(e.wo) && !/Zeile|Überschrift/.test(e.wo))) continue;
      const id = textId(s, abschnitt, key);
      const b = ortFuer(s, abschnitt);
      const mehrzeilig = (e.zeilen ?? 1) > 1 || e.de.includes('\n');
      // formatierter Fließtext: auf der Seite steht er ohne Sternchen und Adressen
      const sichtbar = (v: string | undefined) => (v && e.format ? ohneFormat(v) : v);
      if (platzhalter(e.de).length) {
        // gespeicherter Stand, sonst (fester Testlauf) die ursprüngliche Fassung
        const vorlagen = lang === 'en' ? [e.en || e.de, ...(aufWebsite.get(id) ?? []).map((v) => v.en || v.de), e.ursprung?.en || e.ursprung?.de] : [e.de, ...(aufWebsite.get(id) ?? []).map((v) => v.de), e.ursprung?.de];
        let gruppen: ReturnType<typeof findenMuster> = [];
        for (const v of vorlagen.map(sichtbar)) if (v && !gruppen.length) gruppen = findenMuster(v, b);
        for (const g of gruppen) {
          const t: Treffer = { id, e, els: g.els, werte: g.werte };
          treffer.push(t);
          for (const el of t.els) beschreibbar(el, t, mehrzeilig, leiste);
          zeigen(t);
        }
        if (gruppen.length) gefundenIds.add(id);
        continue;
      }
      // wie die Website den Text gerade zeigt: gespeicherter Stand, der Stand vor dem Speichern (die Website baut noch)
      // oder (fester Testlauf) die ursprüngliche Fassung
      const kandidaten = lang === 'en' ? [e.en || e.de, ...(aufWebsite.get(id) ?? []).map((v) => v.en || v.de), e.ursprung?.en || e.ursprung?.de] : [e.de, ...(aufWebsite.get(id) ?? []).map((v) => v.de), e.ursprung?.de];
      const neueTreffer: Treffer[] = [];
      for (const k of kandidaten.map(sichtbar)) {
        if (!k) continue;
        const els = finden(k, b);
        if (els.length) {
          neueTreffer.push({ id, e, els });
          break;
        }
        // mehrzeilig, Zeilen in getrennten Elementen: jede Zeile für sich
        const zeilen = k.split('\n');
        if (zeilen.length > 1) {
          const je = zeilen.map((z) => finden(z, b));
          if (je.every((x) => x.length)) {
            je.forEach((x, i) => neueTreffer.push({ id, e, els: x, zeile: i }));
            break;
          }
        }
      }
      for (const t of neueTreffer) {
        treffer.push(t);
        for (const el of t.els) beschreibbar(el, t, mehrzeilig && t.zeile === undefined, leiste);
        zeigen(t);
      }
      if (neueTreffer.length) gefundenIds.add(id);
    }
    weitere(gefundenIds);
    abschnitteZeigen();
    const zahl = $('[data-sb-zahl]')!;
    zahl.textContent = `${gefundenIds.size} Texte direkt auf der Seite`;
    // Inhalte aus Listen und Fotos (Formate, Personen, Partner …): Klick öffnet das Formular
    void inh.seite(d, [seiteVon(seite), seiteVon('allgemein')], pfad ?? seiteVon(seite)?.pfad ?? '').then((n) => {
      if (n) zahl.textContent = `${gefundenIds.size} Texte und ${n} ${n === 1 ? 'Inhalt' : 'Inhalte'} direkt auf der Seite`;
    });
  }

  function beschreibbar(el: HTMLElement, t: Treffer, mehrzeilig: boolean, leiste: HTMLElement) {
    if (root.dataset.gesperrt === 'true') return;
    if (!urform.has(el)) urform.set(el, { text: lesen(el, true), knoten: [...el.childNodes].map((k) => k.cloneNode(true)) });
    // Fließtext mit Formatierung (Fett, Kursiv, Link): nicht nur reiner Text
    const format = !!t.e.format && t.zeile === undefined;
    const inhalt = () => (format ? lesenFormat(el, basis) : lesen(el, mehrzeilig));
    /** Adresse eingeben (Link): solange bleibt die Leiste offen, obwohl der Text den Fokus abgibt */
    let linkOffen = false;
    const an = () => {
      try {
        el.contentEditable = mehrzeilig || format ? 'true' : 'plaintext-only';
      } catch {
        el.contentEditable = 'true';
      }
    };
    const d = el.ownerDocument;
    // Text in einem Link: Klick folgt dem Link, Doppelklick bearbeitet
    const imLink = !!el.closest('a[href]:not([href^="#"])');
    if (imLink) {
      el.addEventListener('dblclick', (ev) => {
        ev.preventDefault();
        window.clearTimeout(linkTimer);
        an();
        el.focus();
        const sel = d.getSelection();
        sel?.selectAllChildren(el);
        sel?.collapseToEnd();
        leisteZeigen();
      });
    } else an();
    el.setAttribute('data-sb-text', t.id);
    el.spellcheck = true;
    el.title = imLink ? `${t.e.wo}: Doppelklick zum Bearbeiten, Klick folgt dem Link` : `${t.e.wo}: zum Bearbeiten klicken`;
    const knopf = (txt: string, fn: () => void, label?: string) => {
      const b = d.createElement('button');
      b.type = 'button';
      b.textContent = txt;
      if (label) {
        b.setAttribute('aria-label', label);
        b.title = label;
      }
      b.addEventListener('mousedown', (ev) => ev.preventDefault());
      b.addEventListener('click', fn);
      return b;
    };
    /** Auswahl im Text (für Fett, Kursiv, Link) */
    const auswahl = () => {
      const sel = d.getSelection();
      const r = sel?.rangeCount ? sel.getRangeAt(0) : null;
      return r && el.contains(r.commonAncestorContainer) ? r : null;
    };
    const linkAn = (r: Range | null) => {
      const n = r?.startContainer;
      const a = (n?.nodeType === Node.ELEMENT_NODE ? (n as Element) : n?.parentElement)?.closest('a');
      return a && el.contains(a) ? a : null;
    };
    /** Fett oder Kursiv für die Auswahl (wie Strg+B / Strg+I) */
    const auszeichnen = (art: 'bold' | 'italic') => {
      if (!auswahl()) return;
      d.execCommand(art);
      leisteZeigen();
    };
    /** Link setzen, ändern oder entfernen: Adresse in der Leiste eingeben */
    const linkBearbeiten = () => {
      const r = auswahl()?.cloneRange() ?? null;
      const a = linkAn(r);
      if (!r || (r.collapsed && !a)) {
        hinweis.textContent = 'Erst die Wörter markieren, dann Link.';
        return;
      }
      linkOffen = true;
      const feld = d.createElement('input');
      feld.type = 'text';
      feld.value = a ? linkAdresse(a, basis) : '';
      feld.placeholder = 'https://… oder /termine/';
      feld.setAttribute('aria-label', 'Adresse des Links');
      const fehler = d.createElement('span');
      fehler.className = 'sb-leiste__fehler';
      feld.addEventListener('input', () => {
        fehler.textContent = '';
      });
      const zurueck = () => {
        linkOffen = false;
        el.focus();
        const sel = d.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(r);
      };
      const fertig = () => {
        zurueck();
        el.dispatchEvent(new Event('input', { bubbles: true }));
        leisteZeigen();
      };
      const uebernehmenLink = () => {
        const adresse = feld.value.trim();
        if (!adresseOk(adresse)) {
          fehler.textContent = 'Bitte mit https:// beginnen oder eine Seite der Website wie /termine/ angeben.';
          return;
        }
        zurueck();
        if (a) a.setAttribute('href', sichereAdresse(adresse));
        else d.execCommand('createLink', false, adresse);
        fertig();
      };
      const entfernen = () => {
        zurueck();
        if (a) {
          const sel = d.getSelection();
          const ra = d.createRange();
          ra.selectNodeContents(a);
          sel?.removeAllRanges();
          sel?.addRange(ra);
          d.execCommand('unlink');
        }
        fertig();
      };
      feld.addEventListener('keydown', (ev) => {
        ev.stopPropagation();
        if (ev.key === 'Enter') {
          ev.preventDefault();
          uebernehmenLink();
        } else if (ev.key === 'Escape') {
          ev.preventDefault();
          zurueck();
          leisteZeigen();
        }
      });
      // woanders hingeklickt: Link nicht gesetzt, Leiste zu
      feld.addEventListener('blur', (ev) => {
        if (!linkOffen || leiste.contains(ev.relatedTarget as Node | null)) return;
        linkOffen = false;
        leiste.hidden = true;
        if (imLink) el.removeAttribute('contenteditable');
        zeigen(t);
      });
      const l = d.createElement('label');
      l.append('Adresse ', feld);
      leiste.replaceChildren(l, knopf('Übernehmen', uebernehmenLink), ...(a ? [knopf('Link entfernen', entfernen)] : []), knopf('Abbrechen', () => {
        zurueck();
        leisteZeigen();
      }), fehler);
      platzieren();
      feld.focus();
    };
    const hinweis = d.createElement('span');
    hinweis.className = 'sb-leiste__fehler';
    const platzieren = () => {
      leiste.hidden = false;
      const rect = el.getBoundingClientRect();
      // über dem Text, wenn oben Platz ist, sonst darunter (nie über dem Text selbst)
      const y = d.defaultView?.scrollY ?? 0;
      const oben = rect.top - leiste.offsetHeight - 8;
      leiste.style.top = `${y + (oben >= 4 ? oben : rect.bottom + 8)}px`;
      leiste.style.left = `${Math.max(8, Math.min(rect.left + (d.defaultView?.scrollX ?? 0), (d.defaultView?.innerWidth ?? 800) - leiste.offsetWidth - 8))}px`;
    };
    const leisteZeigen = () => {
      if (linkOffen) return;
      const w = wert(t.id, t.e);
      const text = inhalt();
      const laenge = format ? ohneFormat(text).length : text.length;
      const zahl = d.createElement('span');
      zahl.className = 'sb-leiste__zahl';
      zahl.textContent = t.e.max ? `${laenge} / ${t.e.max}` : `${laenge} Zeichen`;
      if (t.e.max && laenge > t.e.max) zahl.setAttribute('data-zu-lang', '');
      const wo = d.createElement('span');
      wo.className = 'sb-leiste__wo';
      wo.textContent = `${t.e.wo}${lang === 'en' ? ' · Englisch' : ''}`;
      leiste.replaceChildren(wo);
      if (format) {
        const r = auswahl();
        const gedrueckt = (b: HTMLButtonElement, an_: boolean) => (b.setAttribute('aria-pressed', String(an_)), b);
        const fett = gedrueckt(knopf('F', () => auszeichnen('bold'), 'Fett (Strg+B)'), !!r && d.queryCommandState('bold'));
        const kursiv = gedrueckt(knopf('K', () => auszeichnen('italic'), 'Kursiv (Strg+I)'), !!r && d.queryCommandState('italic'));
        fett.classList.add('sb-leiste__f');
        fett.style.fontWeight = '800';
        kursiv.classList.add('sb-leiste__f');
        kursiv.style.fontStyle = 'italic';
        const link = gedrueckt(knopf('Link', linkBearbeiten, 'Link setzen oder ändern (Strg+K)'), !!linkAn(r));
        hinweis.textContent = '';
        leiste.append(fett, kursiv, link);
      }
      leiste.append(zahl);
      const link = el.closest<HTMLAnchorElement>('a[href]');
      if (link && !(link.getAttribute('href') ?? '').startsWith('#')) {
        leiste.append(knopf('Link öffnen →', () => {
          const url = new URL(link.href, d.baseURI);
          el.blur();
          if (websiteLink(url)) frame.contentWindow!.location.href = url.href;
          else window.open(url.href, '_blank', 'noopener');
        }));
      }
      if (geaendert(t.id, t.e)) {
        leiste.append(knopf('↺ Zurücksetzen', () => {
          neu.delete(t.id);
          el.blur();
          zeigen(t);
          merken(true);
          stand();
        }));
      }
      if (t.e.ausblendbar) {
        leiste.append(knopf(w.aus ? 'Wieder anzeigen' : 'Ausblenden', () => {
          neu.set(t.id, { ...w, de: w.de, en: w.en, aus: !w.aus });
          zeigen(t);
          merken(true);
          stand();
          leisteZeigen();
        }));
      }
      // ganzer Abschnitt (nur wo die Website ohne ihn sauber aussieht)
      const aid = t.id.split('.').slice(0, 2).join('.');
      const ab = abschnitte().find(([x]) => x === aid)?.[1];
      if (ab) {
        const aus = abschnittAus(aid, ab);
        leiste.append(knopf(aus ? 'Abschnitt wieder anzeigen' : 'Abschnitt ausblenden', () => {
          el.blur();
          abschnittSetzen(aid, !aus);
        }));
      }
      if (format) leiste.append(hinweis);
      platzieren();
    };
    // Leiste nur beim Bearbeiten (ein Link bekommt den Fokus auch beim Anklicken – dort erst nach dem Doppelklick)
    el.addEventListener('focus', () => {
      if (!el.isContentEditable) return;
      // Text mit Platzhaltern: zum Bearbeiten die Vorlage zeigen („{zahl} Formate“), Cursor ans Ende
      // (formatiert: Fett, Kursiv und Links bleiben sichtbar, nicht als Zeichen)
      if (t.werte && (format ? inhalt() : lesen(el, true)) !== textVon(t)) {
        if (format) el.innerHTML = formatHtml(textVon(t), (a) => basis + a.replace(/^\//, ''));
        else el.replaceChildren(...zeilenKnoten(d, textVon(t)));
        const sel = d.getSelection();
        sel?.selectAllChildren(el);
        sel?.collapseToEnd();
      }
      leisteZeigen();
    });
    el.addEventListener('blur', (ev) => {
      // zur Leiste (Adresse für einen Link): Text bleibt in Bearbeitung
      if (linkOffen || leiste.contains(ev.relatedTarget as Node | null)) return;
      leiste.hidden = true;
      if (imLink) el.removeAttribute('contenteditable');
      zeigen(t);
    });
    el.addEventListener('input', () => {
      const w = wert(t.id, t.e);
      const eigen = inhalt();
      // eine Zeile eines mehrzeiligen Texts: nur diese Zeile ersetzen
      let text = eigen;
      if (t.zeile !== undefined) {
        const zeilen = ((lang === 'en' && w.en) || w.de).split('\n');
        zeilen[t.zeile] = eigen;
        text = zeilen.join('\n');
      }
      neu.set(t.id, lang === 'en' ? { ...w, en: text } : { ...w, de: text });
      // dieselbe Stelle anderswo auf der Seite mitziehen (das Element mit dem Cursor bleibt, wie es ist)
      for (const o of treffer) if (o.id === t.id) zeigen(o);
      el.classList.toggle('sb-geaendert', geaendert(t.id, t.e));
      merken();
      stand();
      leisteZeigen();
    });
    el.addEventListener('keydown', (ev) => {
      // Leerzeichen in einem Knopf (Text auf einem Button): sonst „drückt“ der Browser den Knopf statt zu tippen
      if (ev.key === ' ' && el.closest('button, summary, [role="button"]')) {
        ev.preventDefault();
        d.execCommand('insertText', false, ' ');
      } else if (ev.key === 'Escape') el.blur();
      else if (ev.key === 'Enter') {
        ev.preventDefault();
        if (mehrzeilig && !ev.shiftKey) d.execCommand('insertLineBreak');
        else if (!mehrzeilig) el.blur();
      } else if ((ev.ctrlKey || ev.metaKey) && /^[biuk]$/i.test(ev.key)) {
        // Auszeichnung nur in Fließtexten mit Formatierung: Fett, Kursiv, Link (kein Unterstreichen)
        ev.preventDefault();
        const k = ev.key.toLowerCase();
        if (format && k === 'b') auszeichnen('bold');
        else if (format && k === 'i') auszeichnen('italic');
        else if (format && k === 'k') linkBearbeiten();
      }
    });
    // Auswahl geändert (Maus, Pfeiltasten): F, K und Link zeigen, was an der Stelle gilt
    if (format) {
      el.addEventListener('mouseup', () => d.activeElement === el && leisteZeigen());
      el.addEventListener('keyup', (ev) => d.activeElement === el && /^(Arrow|Home|End)/.test(ev.key) && leisteZeigen());
    }
    el.addEventListener('paste', (ev) => {
      ev.preventDefault();
      const text = ev.clipboardData?.getData('text/plain') ?? '';
      d.execCommand('insertText', false, mehrzeilig ? text : text.replace(/\s*\n\s*/g, ' '));
    });
  }

  /** nach dem Laden oder Navigieren im Rahmen: Seite, Sprache und Adresse aus dem Rahmen übernehmen */
  function angekommen() {
    const ort = frame.contentWindow?.location;
    if (!ort || !ort.pathname.startsWith(basis)) return;
    let p = decodeURIComponent(ort.pathname.slice(basis.length));
    lang = p.startsWith('en/') || p === 'en' ? 'en' : 'de';
    p = p.replace(/^en(\/|$)/, '');
    // Seiten und Texte stehen unter der deutschen Adresse
    if (lang === 'en') p = pfadIn(p, 'de');
    root.querySelectorAll('[data-sb-sprache]').forEach((x) => x.setAttribute('aria-pressed', String((x as HTMLElement).dataset.sbSprache === lang)));
    const id = seiteFuer(p) ?? seite;
    if (id !== seite) {
      seite = id;
      wahl.value = id;
      const s = seiteVon(id);
      $('[data-sb-titel]')!.textContent = s?.titel ?? 'Seite';
      const nurVorstand = !!s?.nurVorstand && !r.vorstand;
      meldung(nurVorstand ? 'Diese Seite ändert nur der Vorstand.' : '', 'error', $('[data-sb-meldung]'));
      root.dataset.gesperrt = String(nurVorstand);
      inhalteListe();
    }
    pfad = p;
    history.replaceState(null, '', `?s=${seite}${p !== seiteVon(seite)?.pfad ? `&pfad=${encodeURIComponent(p)}` : ''}`);
    // ein Beitrag: im News-Editor bearbeiten
    const beitrag = $<HTMLAnchorElement>('[data-sb-beitrag]');
    if (beitrag) {
      const b = /^news\/([^/]+)\/?$/.exec(p);
      beitrag.hidden = !b;
      if (b) beitrag.href = `${location.pathname.replace(/seite-bearbeiten\/?$/, 'bearbeiten/')}?seite=${encodeURIComponent(p)}`;
    }
  }

  frame.addEventListener('load', () => {
    const d = frame.contentDocument;
    if (!d) return;
    treffer = [];
    angekommen();
    // Rückgängig/Wiederholen auch im Rahmen (Strg+Z außerhalb eines Textes)
    d.addEventListener('keydown', tasten);
    // warten, bis der Auftritt der Köpfe die Wörter der Headline wieder zusammengesetzt hat
    const start = Date.now();
    // (geteilte Wörter: .kopf-wort; schon geteilte Headlines behalten data-kopf-wort, dort läuft noch die Deckkraft)
    const warten = () => (d.querySelector('.kopf-wort, [data-kopf-wort][style*="opacity"]') && Date.now() - start < 4000 ? window.setTimeout(warten, 150) : einrichten(d));
    window.setTimeout(warten, 300);
  });

  // ---------- Knöpfe ----------
  const zurueck = () => {
    merken(true);
    if (!zurueckL.length) return;
    vorL.push(letzter);
    wiederherstellen(zurueckL.pop()!);
  };
  const vor = () => {
    merken(true);
    if (!vorL.length) return;
    zurueckL.push(letzter);
    wiederherstellen(vorL.pop()!);
  };
  function tasten(ev: KeyboardEvent) {
    if (!(ev.ctrlKey || ev.metaKey)) return;
    const k = ev.key.toLowerCase();
    if (k !== 'z' && k !== 'y') return;
    ev.preventDefault();
    (ev.target as HTMLElement | null)?.blur?.();
    if (k === 'y' || ev.shiftKey) vor();
    else zurueck();
  }
  document.addEventListener('keydown', (ev) => {
    if (!(ev.target as Element).closest('input, textarea, select')) tasten(ev);
  });
  // Bearbeitbares zeigen: alles umranden, was sich anklicken lässt (bleibt beim Navigieren an)
  const markieren = $<HTMLButtonElement>('[data-sb-markieren]')!;
  const markierenAn = () => frame.contentDocument?.documentElement.toggleAttribute('data-sb-alles', markieren.getAttribute('aria-pressed') === 'true');
  markieren.addEventListener('click', () => {
    markieren.setAttribute('aria-pressed', String(markieren.getAttribute('aria-pressed') !== 'true'));
    markierenAn();
  });
  // Fotos frei formatieren: Ausschnitt, Zoom, ganz zeigen (seite-fotos.ts)
  const fotoKnopf = $<HTMLButtonElement>('[data-sb-fotos]')!;
  /** Modus auf der Seite und in der Leiste zeigen: Fotos (einfach: nur mit „Fotos formatieren“), Hinweise, Knöpfe */
  function modusZeigen() {
    root.querySelectorAll<HTMLButtonElement>('[data-sb-modus]').forEach((b) => b.setAttribute('aria-pressed', String((b.dataset.sbModus === 'erweitert') === erweitert)));
    markieren.hidden = erweitert;
    fotoKnopf.hidden = erweitert;
    if (erweitert) markieren.setAttribute('aria-pressed', 'false');
    markierenAn();
    frame.contentDocument?.documentElement.toggleAttribute('data-sb-erweitert', erweitert);
    fotos?.modus(erweitert || fotoModus, erweitert);
    $('[data-sb-hinweis-erweitert]')!.hidden = !erweitert;
    $('[data-sb-hinweis-fotos]')!.hidden = erweitert || !fotoModus;
    $('[data-sb-hinweis-text]')!.hidden = erweitert || fotoModus;
  }
  fotoKnopf.addEventListener('click', () => {
    fotoModus = !fotoModus;
    fotoKnopf.setAttribute('aria-pressed', String(fotoModus));
    modusZeigen();
  });
  root.querySelectorAll<HTMLButtonElement>('[data-sb-modus]').forEach((b) =>
    b.addEventListener('click', () => {
      erweitert = b.dataset.sbModus === 'erweitert';
      try {
        localStorage.setItem('sb-modus', erweitert ? 'erweitert' : 'einfach');
      } catch {
        // nur für diesen Besuch
      }
      modusZeigen();
    }),
  );
  modusZeigen();
  $('[data-sb-zurueck]')!.addEventListener('click', zurueck);
  $('[data-sb-vor]')!.addEventListener('click', vor);
  root.querySelectorAll<HTMLButtonElement>('[data-sb-geraet]').forEach((b) =>
    b.addEventListener('click', () => {
      geraet = b.dataset.sbGeraet === 'handy' ? 'handy' : 'computer';
      root.querySelectorAll('[data-sb-geraet]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      groesse();
    }),
  );
  root.querySelectorAll<HTMLButtonElement>('[data-sb-sprache]').forEach((b) =>
    b.addEventListener('click', () => {
      lang = b.dataset.sbSprache === 'en' ? 'en' : 'de';
      root.querySelectorAll('[data-sb-sprache]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      laden();
    }),
  );
  wahl.value = seite;
  // andere Seite wählen: dorthin navigieren (ungespeicherte Änderungen bleiben erhalten)
  wahl.addEventListener('change', () => {
    seite = wahl.value;
    pfad = null;
    laden();
  });
  $('[data-sb-verwerfen]')!.addEventListener('click', () => {
    if (!confirm(vm.zahl() ? 'Alle ungespeicherten Änderungen verwerfen, auch die übernommenen Formulare?' : 'Alle ungespeicherten Änderungen verwerfen?')) return;
    vm.verwerfen();
    inh.vorgemerktVerwerfen();
    merken(true);
    zurueckL.push(letzter);
    wiederherstellen(ohneAenderung());
  });
  /** prüft die geänderten Texte; false = Fehler (gemeldet, Cursor im Text) */
  function textePruefen(): boolean {
    for (const x of offen()) {
      const id = textId(x.seite, x.abschnitt, x.key);
      const w = neu.get(id)!;
      const fehler = textPruefen(x.e, w.de, x.e.de, 'de') ?? textPruefen(x.e, w.en, x.e.en || x.e.de, 'en');
      if (fehler) {
        meldung(`${x.e.wo}: ${fehler}`, 'error', $('[data-sb-meldung]'));
        treffer.find((t) => t.id === id)?.els[0]?.focus();
        return false;
      }
    }
    return true;
  }
  /**
   * Texte, Abschnitte, Fotos und Einträge (Verschieben, Ausblenden, Löschen) in einem Rutsch speichern.
   * Gibt die Beschreibung des Gespeicherten zurück (leer = nichts zu speichern).
   */
  async function allesSpeichern(): Promise<string> {
    const liste = offen();
    const kopie = structuredClone(datei);
    const n = uebernehmen(kopie, new Map(liste.map((x) => [textId(x.seite, x.abschnitt, x.key), neu.get(textId(x.seite, x.abschnitt, x.key))!])));
    const ab = abschnittAenderungen();
    const na = abschnitteUebernehmen(kopie, new Map(ab.map(([id]) => [id, abschnitteNeu.get(id)!])));
    // Fotos: nur die geänderten auf den gespeicherten Stand, nur geprüfte Werte, leere Seiten fallen weg
    const fa = fotoAenderungen();
    const bilder = structuredClone(bilderGespeichert);
    for (const [p, f] of fa) {
      const st = bilderNeu[p]?.[f];
      if (st) (bilder[p] ??= {})[f] = st;
      else if (bilder[p]) delete bilder[p][f];
    }
    const bilderText = `${JSON.stringify(Object.fromEntries(Object.entries(bilder).map(([p, fs]) => [p, Object.fromEntries(Object.entries(fs).map(([f, st]) => [f, bildStilPruefen(st)]).filter(([, st]) => st))]).filter(([, fs]) => Object.keys(fs).length)), null, 2)}\n`;
    const ops = await inh.opsSpeichern();
    const texteText = dateiText(kopie);
    const aenderungen = [
      ...(n || na ? [{ pfad: PFAD, text: texteText, alt: sha }] : []),
      ...(fa.length ? [{ pfad: BILDER, text: bilderText, alt: bilderSha }] : []),
      ...(ops?.aenderungen ?? []),
    ];
    if (!aenderungen.length && !vm.zahl()) {
      // vorgemerkt, aber schon so gespeichert (z. B. zurückgeschoben)
      if (ops) inh.opsGespeichert();
      return '';
    }
    const seitenNamen = [...new Set(liste.map((x) => (datei[x.seite] as TextSeite).titel))].join(', ');
    const was = [
      n ? `Texte: ${seitenNamen} (${n} ${n === 1 ? 'Text' : 'Texte'})` : '',
      ...ab.map(([id, a]) => `Abschnitt „${a.titel}“ ${abschnitteNeu.get(id) ? 'ausgeblendet' : 'angezeigt'}`),
      ...((nf, nr) => [nf ? `${nf} ${nf === 1 ? 'Foto' : 'Fotos'} formatiert` : '', nr ? `${nr} Fotorahmen geändert` : ''])(
        fa.filter(([, f]) => !f.startsWith('#')).length,
        fa.filter(([, f]) => f.startsWith('#')).length,
      ),
      ...(ops?.text ?? []),
    ].filter(Boolean);
    // Formulare (vorgemerkt) und eigene Änderungen in einem Commit
    let formulare: string[] = [];
    const ergebnis = await vm.festschreiben(roh, (schritte) => {
      formulare = schritte;
      return `${[...schritte, ...was].join(' · ')} – auf der Seite`;
    }, aenderungen);
    if (!ergebnis) {
      if (ops) inh.opsGespeichert();
      return '';
    }
    const { commit } = ergebnis;
    inh.vorgemerktGespeichert();
    // gespeichert: ab jetzt der eigene Stand (Prüfsummen selbst gerechnet, nicht neu gelesen); die Website zeigt bis
    // zur Aktualisierung noch die bisherigen Texte – die findet der Editor weiterhin
    for (const x of liste) {
      const id = textId(x.seite, x.abschnitt, x.key);
      const bisher = aufWebsite.get(id) ?? [];
      if (!bisher.some((v) => v.de === x.e.de && v.en === x.e.en)) aufWebsite.set(id, [...bisher, { de: x.e.de, en: x.e.en }]);
    }
    if (n || na) {
      datei = kopie;
      sha = await blobSha(texteText);
    }
    if (fa.length) {
      bilderGespeichert = JSON.parse(bilderText) as BildStile;
      bilderSha = await blobSha(bilderText);
    }
    if (ops) inh.opsGespeichert();
    beobachten(commit);
    // für die Meldung kürzer als im Verlauf
    return [...formulare, n ? `${n} ${n === 1 ? 'Text' : 'Texte'}` : '', ...was.slice(n ? 1 : 0)].filter(Boolean).join(', ');
  }

  let speichertGerade = false;
  $<HTMLButtonElement>('[data-sb-speichern]')!.addEventListener('click', async () => {
    const knopf = $<HTMLButtonElement>('[data-sb-speichern]')!;
    if (speichertGerade || !textePruefen()) return;
    speichertGerade = true;
    knopf.disabled = true;
    knopf.textContent = 'Wird gespeichert …';
    try {
      // das offene Formular zuerst übernehmen (es prüft seine Felder selbst und zeigt Fehler dort)
      if (inh.offen() && !(await inh.formSpeichern())) {
        meldung(`Das Formular „${inh.formTitel()}“ ist noch nicht übernommen: Bitte prüfe die markierten Felder rechts.`, 'error', $('[data-sb-meldung]'));
        return;
      }
      let was = '';
      for (let versuch = 0; ; versuch++) {
        try {
          was = await allesSpeichern();
          break;
        } catch (e) {
          // jemand hat inzwischen dieselbe Datei gespeichert (andere Texte, anderes Foto): neu lesen und eigene Änderungen
          // darauf noch einmal anwenden
          if (versuch > 0 || !(e instanceof ApiFehler) || e.status !== 409) throw e;
          await dateiLaden();
        }
      }
      // neue Fassung ist jetzt der gespeicherte Stand; die Treffer zeigen auf die neuen Einträge
      const nach = new Map(alleTexte(datei).map((x) => [textId(x.seite, x.abschnitt, x.key), x.e]));
      for (const t of treffer) t.e = nach.get(t.id) ?? t.e;
      neu = new Map();
      abschnitteNeu = new Map();
      bilderNeu = structuredClone(bilderGespeichert);
      zurueckL.length = 0;
      vorL.length = 0;
      letzter = schnappschuss();
      for (const t of treffer) zeigen(t);
      fotos?.zeichnen();
      abschnitteZeigen();
      weitere();
      if (was) meldung(`Gespeichert: ${was}. Die Website zeigt das in 2–3 Minuten – hier siehst du es schon.`, 'ok', $('[data-sb-meldung]'));
    } catch (e) {
      meldung((e as Error).message, 'error', $('[data-sb-meldung]'));
    } finally {
      speichertGerade = false;
      knopf.textContent = 'Alles speichern';
      stand();
    }
  });

  // ---------- Aktualisierung der Website verfolgen ----------
  const wartend: { commit: string; seit: number }[] = [];
  let beobTimer = 0;
  /** nach dem Speichern: nachsehen, bis die Website mit diesem Stand neu gebaut ist */
  function beobachten(commit: string) {
    if (!wartend.some((x) => x.commit === commit)) wartend.push({ commit, seit: Date.now() });
    website = 'laeuft';
    stand();
    window.clearTimeout(beobTimer);
    beobTimer = window.setTimeout(nachsehen, 20_000);
  }
  async function nachsehen() {
    let s: WebsiteStatus;
    try {
      s = await r.a.status();
    } catch {
      beobTimer = window.setTimeout(nachsehen, 30_000);
      return;
    }
    const w = s.website;
    const stelle = (c: string) => s.verlauf.findIndex((x) => x.sha === c);
    // fertig: der letzte Lauf gehört zu diesem Commit oder einem späteren und ist durch (nicht abgebrochen)
    const fertig = (x: (typeof wartend)[number]) => {
      const a = stelle(x.commit);
      if (a < 0) return Date.now() - x.seit > 10 * 60_000;
      const b = w ? stelle(w.commit) : -1;
      return !!w && b >= 0 && b <= a && w.status === 'completed' && w.ergebnis !== 'cancelled';
    };
    if (!wartend.every(fertig)) {
      beobTimer = window.setTimeout(nachsehen, 15_000);
      return;
    }
    wartend.length = 0;
    website = !w || w.ergebnis === 'success' ? 'ok' : 'fehler';
    if (website === 'ok') {
      // nächste Seiten mit den Daten der neuen Website (Gespeichertes bleibt hier sichtbar, falls der Browser noch
      // eine ältere Fassung einer Seite zeigt)
      inh.aufgefrischt();
      try {
        r.stand = await r.a.stand();
      } catch {
        // dann eben mit dem bisherigen Stand weiter
      }
    }
    stand();
  }
  addEventListener('beforeunload', (ev) => {
    if (offen().length || fotoAenderungen().length || abschnittAenderungen().length || inh.opsZahl() || vm.zahl() || inh.offen()) ev.preventDefault();
  });

  async function dateiLaden() {
    const g = await r.a.lesen([PFAD, BILDER]);
    const d = g.dateien[PFAD];
    if (!d) throw new Error('Die Datei mit den Texten gibt es im Repository noch nicht (src/settings/texte.json).');
    sha = d.sha;
    datei = JSON.parse(d.text) as Record<string, unknown>;
    // Fotos: Datei fehlt noch = nichts formatiert (wird beim ersten Speichern angelegt)
    const b = g.dateien[BILDER];
    bilderSha = b?.sha ?? null;
    bilderGespeichert = b ? (JSON.parse(b.text) as BildStile) : {};
  }

  return (async () => {
    try {
      await dateiLaden();
      bilderNeu = structuredClone(bilderGespeichert);
      letzter = schnappschuss();
      root.hidden = false;
      laden();
      stand();
    } catch (e) {
      meldung((e as Error).message);
    }
  })();
}

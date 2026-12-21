/**
 * „Website bearbeiten“ (seite-bearbeiten.ts): Inhalte aus den Bereichen der Redaktion – Formate, Personen, Partner,
 * Vereinsdaten, Fotos … – direkt auf der Seite. Ein Klick öffnet das Formular des Eintrags in einer Seitenleiste
 * (Eintrag-Seite mit ?eingebettet=1). Was man dort tippt, ausblendet oder an Fotos wählt, zeigt die Seite sofort
 * (vorschau.ts → anwender); das Formular übernimmt nur (vormerken.ts), gespeichert wird mit „Alles speichern“ oben
 * (übernimmt das offene Formular mit).
 * Gespeichertes bleibt sichtbar, bis die Website neu gebaut ist. Die Leiste über einem Eintrag hat außerdem
 * Verschieben (Pfeile, nur Listen mit eigener Reihenfolge), Ausblenden, Löschen, Kopie und Neu; Verschieben,
 * Ausblenden und Löschen werden vorgemerkt und mit „Speichern“ oben gespeichert (seite-listen.ts).
 *
 * Gefunden wird ein Eintrag 1. über seinen Anker (bereiche.ts → anker, z. B. #pop-up), 2. über die Texte seiner Felder
 * (ein Element mit genau diesem Text; ein Text, den mehrere Einträge haben, zählt nur innerhalb des Ankers) und 3. über
 * seine Fotos (Dateiname im Bild). Ist die ganze Seite ein Eintrag (Textseite, Profil, Termin), gilt die ganze Seite.
 * Welche Bereiche zu einer Seite gehören, steht in src/settings/texte.json (Abschnitt → auch: redaktion:<bereich>).
 */
import type { TextSeite } from '../../../lib/texte-regeln';
import { ausblendbar, bereich as bereichNach, type Bereich } from './bereiche';
import { pfadIn } from '../../../lib/i18n';
import { istSichtbar } from '../../../lib/sichtbar';
import { internUrl } from '../session';
import type { Aenderung } from './api';
import { dateiPfad, enPfad, laden, type Eintrag, type Geladen } from './daten';
import { namenLaden, redaktionUrl, verwendungen, type Namen, type Redaktion } from './seite';
import { keineOps, opsAenderungen, opsBereiche, opsMischen, opsZahl, ordnung, sortierbar, type ListenOps } from './seite-listen';
import { anwender, bildPasst, type Zustand } from './vorschau';

interface Inhalt {
  b: Bereich;
  e: Eintrag;
  /** gehört zu „Auf jeder Seite“ (Vereinsdaten im Fuß) bzw. zur Seite selbst (beides möglich) */
  allgemein?: boolean;
  eigen?: boolean;
}
/** Zustand, wie ihn das Formular schickt: neue Fotos als Datei (eintrag/index.astro → zustandFuerSeite) */
type FachZustand = Zustand & { fotos?: [string, Blob][] };

const BILD = /\.(jpe?g|png|webp|avif)$/i;
const LINK = /^(https?:\/\/|mailto:|tel:)/i;
const ADRESSE = /^(https?:|mailto:|\/|\.\.?\/|#)|\.(md|pdf)$/i;
/** zum Vergleichen: ohne Leerraum, Anführungszeichen und Pfeile („Zitat“, „POP UP →“) */
const norm = (s: string) => s.replace(/[\s„“”"«»‚‘’→↗]+/g, '');
const linkNorm = (h: string) => h.trim().replace(/^https?:\/\/(www\.)?/i, '').replace(/\/+$/, '').toLowerCase();
const schluessel = (x: Inhalt) => `${x.b.id}|${x.e.id}`;
const BUCHSTABE = /[\p{L}\p{N}]/u;
/** hier nichts markieren: Leisten des Editors, feste Texte (die haben Vorrang) */
const FREMD = 'svg, script, style, template, noscript, .sb-leiste, .sb-chip, .sb-werkzeug, .sb-griff, .sb-masz, [data-sb-text]';
/** Karten: der Block um die Felder eines Eintrags (Klick auf Datum, Nummer, Initialen öffnet ihn) */
const KARTE = 'li, article, figure, details, blockquote, a, tr, [class*="card"], [class*="karte"], [class*="kachel"], [class*="venue"]';
/** darüber hinaus keine Karte (Abschnitte, Listen, Seite) */
const GRENZE = /^(BODY|MAIN|SECTION|UL|OL|NAV|HEADER|FOOTER|FORM|ASIDE)$/;
const BASIS = import.meta.env.BASE_URL.replace(/\/?$/, '/');

/** Texte eines Eintrags (beide Sprachen, Zeile für Zeile), Fotos (Dateiname) und Adressen (Website, Instagram) */
function werte(e: Eintrag): { texte: string[]; fotos: string[]; links: string[] } {
  const texte: string[] = [];
  const fotos: string[] = [];
  const links: string[] = [];
  const gehen = (v: unknown) => {
    if (typeof v === 'string') {
      const t = v.trim();
      if (BILD.test(t)) fotos.push(t.split('/').pop()!);
      else if (LINK.test(t)) links.push(t);
      else if (!ADRESSE.test(t) && !/^\d{4}-\d{2}-\d{2}/.test(t)) texte.push(...t.split('\n').map((z) => z.trim()).filter((z) => z.length >= 3));
    } else if (Array.isArray(v)) v.forEach(gehen);
    else if (v && typeof v === 'object') Object.values(v).forEach(gehen);
  };
  gehen(e.data);
  gehen(e.en?.data);
  return { texte, fotos, links };
}

/** Titel eines Eintrags (Name, Überschrift) */
const titelVon = (x: Inhalt) => (x.b.art === 'einstellung' ? x.b.label : x.b.titel(x.e, { name: (_q, id) => id }) || x.e.id);

/** Name im Knopf über dem Inhalt: „Format „POP UP“ bearbeiten“ */
function name(x: Inhalt): string {
  if (x.b.art === 'einstellung') return `${x.b.label} bearbeiten`;
  const titel = titelVon(x);
  return `${x.b.einzahl} „${titel.length > 40 ? `${titel.slice(0, 38)}…` : titel}“ bearbeiten`;
}

/** Seite einer Adresse wie im Seitenplan (ohne Basis-Pfad, englische Seiten unter der deutschen Adresse, mit #Sprungmarke) */
function linkSeite(a: HTMLAnchorElement): string | null {
  const u = new URL(a.href, a.ownerDocument.baseURI);
  if (u.origin !== location.origin || !u.pathname.startsWith(BASIS)) return null;
  const p = decodeURIComponent(u.pathname.slice(BASIS.length));
  return (/^en(\/|$)/.test(p) ? pfadIn(p.replace(/^en\/?/, ''), 'de') : p) + u.hash;
}
const finde1 = (d: Document, sel: string) => {
  try {
    return d.querySelector<HTMLElement>(sel);
  } catch {
    return null;
  }
};

/**
 * Markiert die Inhalte auf der Seite: data-sb-inhalt="<bereich>|<id>" (Anker, Karte, Feld, Foto), dazu data-sb-feld
 * (Text des Felds) bzw. data-sb-foto (Dateiname). Feste Texte (data-sb-text) haben Vorrang. Der Reihe nach:
 * ausdrücklich in der Seite (data-sb-eintrag), Anker und ganze Seiten, Elemente mit genau dem Text eines Felds, Texte
 * als Teil eines Textknotens („© 2026 TanzNetzDresden e.V.“, zwei Felder mit <br>), Links mit der Adresse eines Felds
 * (Instagram, Website), Fotos, Links zur Seite eines Eintrags und Sprungmarken (#pop-up, Inhaltsverzeichnis), die
 * Karte um die Felder eines Eintrags (Datum, Nummer, Initialen gehören dazu) und Kopien davon (Mosaik).
 * Gibt die Zahl der Einträge zurück.
 */
export function markieren(d: Document, inhalte: Inhalt[], pfad: string): number {
  const alle = inhalte.map((x) => ({ x, key: schluessel(x), titel: norm(titelVon(x)), ...werte(x.e) }));
  type A = (typeof alle)[number];
  const nach = new Map(alle.map((a) => [a.key, a]));
  const gefunden = new Set<string>();
  const setzen = (el: Element, a: A, feld?: { text?: string; foto?: string }) => {
    el.setAttribute('data-sb-inhalt', a.key);
    if (feld?.text) el.setAttribute('data-sb-feld', feld.text);
    if (feld?.foto) el.setAttribute('data-sb-foto', feld.foto);
    gefunden.add(a.key);
  };
  const frei = (el: Element) => !el.closest(FREMD);
  /** enthält Felder oder Anker eines anderen Eintrags (Fotos zählen nicht: die Demo-Ansicht leiht sich welche) */
  const fremdInnen = (el: Element, key: string) =>
    [...el.querySelectorAll('[data-sb-inhalt]:not([data-sb-foto])')].some((o) => o.getAttribute('data-sb-inhalt') !== key);

  // 0. ausdrücklich in der Seite (Ausgaben im Tanzkalender-Archiv …)
  for (const el of d.querySelectorAll<HTMLElement>('[data-sb-eintrag]')) {
    const a = nach.get(el.dataset.sbEintrag ?? '');
    if (a && !el.hasAttribute('data-sb-inhalt')) setzen(el, a);
  }

  // 1. Anker und ganze Seiten (Termin, Profil, Textseite: eigene Seite je Eintrag, nicht die Seite einer ganzen Liste)
  const proSeite = new Map<string, number>();
  for (const a of alle) {
    const s = a.x.b.seite?.(a.x.e);
    if (s) proSeite.set(`${a.x.b.id}|${s}`, (proSeite.get(`${a.x.b.id}|${s}`) ?? 0) + 1);
  }
  const eigeneSeite = (a: A) => {
    const s = a.x.b.seite?.(a.x.e);
    return s && proSeite.get(`${a.x.b.id}|${s}`) === 1 ? s : null;
  };
  const anker = new Map<string, HTMLElement>();
  const ganz = new Set<string>();
  for (const a of alle) {
    const { b, e } = a.x;
    const ganzeSeite = !b.anker && eigeneSeite(a) === pfad;
    let el = b.anker ? finde1(d, b.anker(e)) : ganzeSeite && b.textSelektor ? finde1(d, b.textSelektor) : null;
    // Anker an einer Überschrift (Sprungziel der Vorschau): der Block darum gehört dazu, bis zum nächsten Abschnitt
    if (el && /^H[1-6]$/.test(el.tagName)) {
      const andere = alle.filter((o) => o.x.b === b && o !== a && b.anker).map((o) => b.anker!(o.x.e));
      el = el.parentElement;
      for (let i = 0; el && i < 4 && !/^(SECTION|ARTICLE|LI|DETAILS)$/.test(el.tagName); i++) {
        const hoeher: HTMLElement | null = el.parentElement;
        if (!hoeher || hoeher === d.body || andere.some((sel) => { try { return hoeher.querySelector(sel); } catch { return false; } })) break;
        el = hoeher;
      }
    }
    if (el) {
      anker.set(a.key, el);
      if (!el.hasAttribute('data-sb-inhalt')) setzen(el, a);
    }
    if (ganzeSeite) {
      ganz.add(a.key);
      const main = d.querySelector('main');
      if (main && !main.hasAttribute('data-sb-inhalt')) setzen(main, a);
    }
  }

  // wem gehört ein Text an dieser Stelle? Dem Eintrag, in dessen Anker er steht, sonst dem einzigen mit diesem Text,
  // der ganzen Seite, dem mit diesem Titel (Name des Formats im Netz, auch wenn die Chronik ihn nennt) oder – zwei
  // Bereiche mit demselben Text (Vereinsdaten, Bausteine) – nach Lage: im Inhalt die Seite, außerhalb „Auf jeder Seite“
  const wer = new Map<string, A[]>();
  const roh = new Map<string, string>();
  for (const a of alle) {
    for (const t of a.texte) {
      const k = norm(t);
      if (!roh.has(k)) roh.set(k, t);
      const ks = wer.get(k) ?? wer.set(k, []).get(k)!;
      if (!ks.includes(a)) ks.push(a);
    }
  }
  const besitzer = (k: string, el: Element): A | undefined => {
    const ks = wer.get(k) ?? [];
    if (!ks.length) return undefined;
    const imAnker = ks.filter((x) => anker.get(x.key)?.contains(el)).sort((x, y) => (anker.get(x.key)!.contains(anker.get(y.key)!) ? 1 : -1))[0];
    if (imAnker) return imAnker;
    if (ks.length === 1) return ks[0];
    for (const passt of [(x: A) => ganz.has(x.key), (x: A) => x.titel === k]) {
      const hier = ks.filter(passt);
      if (hier.length === 1) return hier[0];
    }
    // außerhalb des Inhalts (Fuß) gilt „Auf jeder Seite“, auch wenn Einträge der Seite denselben Text haben („Dresden“)
    const aussen = !el.closest('main');
    const hier = ks.filter((x) => (aussen ? x.x.allgemein : x.x.eigen));
    if (hier.length === 1 && (aussen || new Set(ks.map((x) => x.x.b.id)).size === ks.length)) return hier[0];
    return undefined;
  };

  // 2. Elemente mit genau dem Text eines Felds (das innerste)
  const index = new Map<string, HTMLElement[]>();
  for (const el of d.body.querySelectorAll<HTMLElement>('*')) {
    if (/^(SCRIPT|STYLE|SVG|CANVAS|NOSCRIPT|TEMPLATE|IFRAME|IMG|TEXTAREA|BUTTON|SELECT|INPUT)$/i.test(el.tagName)) continue;
    if (!frei(el) || el.querySelector('[data-sb-text]')) continue;
    const k = norm(el.textContent ?? '');
    if (k && k.length <= 300 && wer.has(k)) (index.get(k) ?? index.set(k, []).get(k)!).push(el);
  }
  for (const [k, els] of index) {
    for (const el of els.filter((el) => !els.some((o) => o !== el && el.contains(o)))) {
      const a = el.hasAttribute('data-sb-feld') ? undefined : besitzer(k, el);
      if (a) setzen(el, a, { text: roh.get(k) });
    }
  }

  // 3. als Teil eines Textknotens: ein ganzer Knoten neben anderen (zwei Felder mit <br>) oder ein Feld mitten im Text
  // eines kurzen Knotens („© 2026 TanzNetzDresden e.V.“, „70+ Tanzschaffende“)
  // (ab 6 Zeichen, Zahlen ab 5: Postleitzahl)
  const teile = [...roh.values()].map((t) => t.replace(/\s+/g, ' ')).filter((t) => (t.length >= 6 || /^\d{5}$/.test(t)) && t.length <= 160);
  const knoten: Text[] = [];
  const w = d.createTreeWalker(d.body, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode() as Text | null; n; n = w.nextNode() as Text | null) {
    const p = n.parentElement;
    if (p && n.data.trim() && frei(p) && !p.closest('[data-sb-feld], [data-sb-foto], button, textarea, select')) knoten.push(n);
  }
  const huelle = (n: Text, von: number, bis: number) => {
    const r = d.createRange();
    r.setStart(n, von);
    r.setEnd(n, bis);
    const span = d.createElement('span');
    r.surroundContents(span);
    return span;
  };
  for (const n of knoten) {
    const p = n.parentElement!;
    const k = norm(n.data);
    if (wer.has(k)) {
      const a = besitzer(k, p);
      if (!a) continue;
      const anfang = n.data.length - n.data.trimStart().length;
      setzen(huelle(n, anfang, anfang + n.data.trim().length), a, { text: roh.get(k) });
      continue;
    }
    if (n.data.length > 200) continue;
    const s = n.data.replace(/\s+/g, ' ');
    let best = '';
    for (const t of teile) {
      if (t.length <= best.length || s.length > t.length + 40) continue;
      const i = s.indexOf(t);
      if (i >= 0 && !BUCHSTABE.test(s[i - 1] ?? '') && !BUCHSTABE.test(s[i + t.length] ?? '')) best = t;
    }
    const a = best ? besitzer(norm(best), p) : undefined;
    if (!a) continue;
    if (norm(p.textContent ?? '') === k && !GRENZE.test(p.tagName) && !p.hasAttribute('data-sb-inhalt')) setzen(p, a, { text: best });
    else {
      const m = new RegExp(best.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+')).exec(n.data);
      if (!m) continue;
      // Rest ohne Wörter (Postleitzahl, Jahr): der ganze Knoten
      const ganzerKnoten = !/\p{L}{2,}/u.test(n.data.replace(m[0], ''));
      const anfang = n.data.length - n.data.trimStart().length;
      setzen(ganzerKnoten ? huelle(n, anfang, anfang + n.data.trim().length) : huelle(n, m.index, m.index + m[0].length), a, { text: best });
    }
  }

  // 4. Links mit der Adresse eines Felds (Instagram, Website, Förderer)
  const linkWer = new Map<string, A[]>();
  for (const a of alle) for (const l of a.links) (linkWer.get(linkNorm(l)) ?? linkWer.set(linkNorm(l), []).get(linkNorm(l))!).push(a);
  for (const el of d.querySelectorAll<HTMLAnchorElement>('a[href]')) {
    if (!frei(el) || el.hasAttribute('data-sb-inhalt') || el.closest('[data-sb-feld]') || !LINK.test(el.getAttribute('href') ?? '')) continue;
    const ks = [...new Set(linkWer.get(linkNorm(el.href)) ?? [])];
    const a = ks.find((x) => anker.get(x.key)?.contains(el)) ?? (ks.length === 1 ? ks[0] : undefined);
    if (a) setzen(el, a, { text: a.links.find((l) => linkNorm(l) === linkNorm(el.href)) });
  }

  // 5. Fotos (Dateiname im Bild); mit Anker nur darin
  const bilder = [...d.querySelectorAll<HTMLImageElement>('img')];
  for (const a of alle) {
    const an = anker.get(a.key);
    for (const f of a.fotos) {
      for (const img of bilder) {
        if (img.hasAttribute('data-sb-foto') || (an && !ganz.has(a.key) && !an.contains(img))) continue;
        if (bildPasst(`${img.getAttribute('src') ?? ''} ${img.getAttribute('srcset') ?? ''}`, f.replace(/\.[^.]+$/, ''))) setzen(img, a, { foto: f });
      }
    }
  }

  // 6. Links zur Seite eines Eintrags (Profil, Termin, Format) und Sprungmarken zu einem markierten Block
  const zuSeite = new Map<string, A>();
  for (const a of alle) {
    const s = eigeneSeite(a);
    if (s && s !== pfad) zuSeite.set(s, a);
  }
  for (const el of d.querySelectorAll<HTMLAnchorElement>('a[href]')) {
    if (!frei(el) || el.hasAttribute('data-sb-inhalt') || el.closest('[data-sb-feld], .site-header, .site-footer, .skip-link')) continue;
    let a = (() => {
      const s = linkSeite(el);
      return s === null ? undefined : zuSeite.get(s);
    })();
    const href = el.getAttribute('href') ?? '';
    if (!a && href.startsWith('#') && href.length > 1) {
      const ziel = d.getElementById(decodeURIComponent(href.slice(1)));
      if (ziel && !el.contains(ziel)) a = nach.get(ziel.closest('[data-sb-inhalt]')?.getAttribute('data-sb-inhalt') ?? '');
    }
    if (a && !fremdInnen(el, a.key)) setzen(el, a);
  }

  // 7. Karten: der äußerste Block um ein Feld (bis 5 Ebenen), der nichts von einem anderen Eintrag enthält
  for (const el of [...d.querySelectorAll<HTMLElement>('[data-sb-feld]')]) {
    const key = el.getAttribute('data-sb-inhalt')!;
    let karte: HTMLElement | null = null;
    let k = el.parentElement;
    for (let i = 0; k && i < 5 && !GRENZE.test(k.tagName) && !k.hasAttribute('data-sb-inhalt') && !fremdInnen(k, key) && frei(k); i++, k = k.parentElement) {
      if (k.matches(KARTE) && !k.closest('.site-header')) karte = k;
    }
    if (karte) setzen(karte, nach.get(key)!);
  }

  // 8. Kopien eines markierten Blocks (Mosaik, Laufband): gleiche Klasse, gleicher Text
  for (const el of [...d.querySelectorAll<HTMLElement>('[data-sb-inhalt]:not([data-sb-feld]):not([data-sb-foto])')]) {
    const cls = el.classList[0];
    const t = norm(el.textContent ?? '');
    if (!cls || !t || el.tagName === 'MAIN') continue;
    const key = el.getAttribute('data-sb-inhalt')!;
    for (const o of d.querySelectorAll<HTMLElement>(`${el.tagName}.${CSS.escape(cls)}`)) {
      if (o !== el && !o.hasAttribute('data-sb-inhalt') && frei(o) && norm(o.textContent ?? '') === t && !fremdInnen(o, key)) setzen(o, nach.get(key)!);
    }
  }
  return gefunden.size;
}

/**
 * Beiträge und Termine aus dem internen Bereich (News-Editor, Kalender): Links zu ihnen bekommen den Knopf mit dem
 * Weg zum Bearbeiten (data-sb-extern = Adresse, data-sb-name = Beschriftung; neuer Tab). Ältere Termine aus Dateien
 * öffnen ihr Formular in der Seitenleiste (data-sb-daneben). Blöcke mit data-sb-quelle (Kalender, Beiträge) zeigen,
 * wo ihr Inhalt gepflegt wird; ein Beitrag aus dem News-Editor gilt als ganze Seite.
 */
function externMarkieren(d: Document, termineDateien: Set<string>, pfad: string) {
  const beitrag = (p: string) => `${redaktionUrl('bearbeiten/')}?seite=${encodeURIComponent(p)}`;
  for (const a of d.querySelectorAll<HTMLAnchorElement>('a[href]')) {
    if (a.hasAttribute('data-sb-inhalt') || a.closest('[data-sb-feld], [data-sb-text], .site-header, .site-footer')) continue;
    const p = linkSeite(a)?.replace(/#.*$/, '');
    const news = p && /^news\/([^/]+)\/$/.exec(p);
    const termin = p && /^termine\/([^/]+)\/$/.exec(p);
    if (news) {
      a.dataset.sbExtern = beitrag(p);
      a.dataset.sbName = 'Beitrag bearbeiten ↗';
    } else if (termin && termineDateien.has(termin[1])) {
      a.dataset.sbExtern = redaktionUrl('eintrag/', { b: 'termine', id: termin[1], eingebettet: '1' });
      a.dataset.sbName = 'Termin bearbeiten';
      a.dataset.sbDaneben = '';
    } else if (termin) {
      a.dataset.sbExtern = internUrl('kalender/');
      a.dataset.sbName = 'Im Kalender bearbeiten ↗';
    }
  }
  const quellen: Record<string, [string, string]> = {
    kalender: [internUrl('kalender/'), 'Im Kalender bearbeiten ↗'],
    news: [internUrl('news/'), 'Beiträge im News-Editor ↗'],
  };
  for (const el of d.querySelectorAll<HTMLElement>('[data-sb-quelle]')) {
    const q = quellen[el.dataset.sbQuelle ?? ''];
    if (q && !el.hasAttribute('data-sb-inhalt') && !el.dataset.sbExtern) [el.dataset.sbExtern, el.dataset.sbName] = q;
  }
  const main = d.querySelector<HTMLElement>('main');
  if (main && /^news\/[^/]+\/$/.test(pfad) && !main.hasAttribute('data-sb-inhalt')) {
    main.dataset.sbExtern = beitrag(pfad);
    main.dataset.sbName = 'Beitrag bearbeiten ↗';
  }
}

/**
 * Zustände zusammenlegen (Gespeichertes und das offene Formular). Ersetzungen verketten sich: zweimal gespeichert
 * (A → B, danach B → C) zeigt die Seite C, auch solange die Website noch A ausliefert.
 */
const zusammen = (zs: Zustand[]): Zustand => {
  const ersetzen: [string, string][] = [];
  for (const z of zs) {
    for (const [alt, neu] of z.ersetzen ?? []) {
      // weiter verketten (A → B, B → C) oder denselben Text noch einmal ersetzt (A → B, A → C): das Spätere gilt
      const i = ersetzen.findIndex(([a, n]) => n === alt || a === alt);
      if (i >= 0) ersetzen[i] = [ersetzen[i][0], neu];
      else ersetzen.push([alt, neu]);
    }
  }
  return {
    ersetzen,
    html: zs.flatMap((z) => z.html ?? []),
    aus: zs.flatMap((z) => z.aus ?? []),
    bilder: zs.flatMap((z) => z.bilder ?? []),
  };
};

const idVon = (key: string) => key.slice(key.indexOf('|') + 1);
/** Block eines Eintrags: das äußerste Element mit seinem Schlüssel (Karte statt Feld darin), nie die ganze Seite */
function aussen(el: HTMLElement, key: string): HTMLElement {
  let b = el;
  for (let o = b.parentElement?.closest<HTMLElement>(`[data-sb-inhalt="${CSS.escape(key)}"]`); o && o.tagName !== 'MAIN'; o = o.parentElement?.closest<HTMLElement>(`[data-sb-inhalt="${CSS.escape(key)}"]`)) b = o;
  return b;
}
/** Einträge desselben Bereichs nebeneinander (Karten einer Liste): zum Verschieben auf der Seite */
interface Gruppe {
  bid: string;
  /** Blöcke in der ursprünglichen Folge (je Eintrag das Element in der Liste, z. B. die Hülle um eine Karte) */
  bloecke: HTMLElement[];
  /** Schlüssel je Block */
  keys: string[];
  /** Platzhalter vor jedem ursprünglichen Platz (Kommentare) */
  plaetze: Comment[];
}

export interface InhalteOptionen {
  meldung(text: string, art?: 'error' | 'ok'): void;
  /** Vorgemerktes (Verschieben, Ausblenden, Löschen) hat sich geändert: Verlauf und Zähler oben */
  aenderung(): void;
  /** Formular hat (keine) ungespeicherten Änderungen mehr: Zähler oben */
  stand(): void;
  /** im Formular gespeichert: Commit, damit oben die Aktualisierung der Website verfolgt wird */
  commit(sha: string): void;
  /** Seite gesperrt (ändert nur der Vorstand) */
  gesperrt(): boolean;
  /** erweiterter Modus: Einträge auch am Griff ⠿ mit der Maus verschieben */
  erweitert(): boolean;
}

export interface Inhalte {
  /** nach dem Laden einer Seite im Rahmen: Inhalte finden, Werkzeuge und Klicks einrichten; gibt die Zahl der Einträge zurück */
  seite(d: Document, seiten: (TextSeite | undefined)[], pfad: string): Promise<number>;
  /** Formular zu einem markierten Element öffnen (Klick auf Feld oder Foto) */
  oeffnen(el: HTMLElement): void;
  /** Liste der Redaktion in der Seitenleiste öffnen („Listen“ oben) */
  liste(href: string): void;
  /** Formular hat ungespeicherte Änderungen */
  offen(): boolean;
  /** Titel des offenen Formulars */
  formTitel(): string;
  /** offenes Formular speichern (wie sein eigener Knopf); false = Fehler im Formular */
  formSpeichern(): Promise<boolean>;
  /** Vorgemerktes für den Verlauf (Rückgängig) */
  ops(): ListenOps;
  opsSetzen(o: ListenOps): void;
  opsZahl(): number;
  /** Dateien mit dem Vorgemerkten (frisch gelesen) und was es ist; null = nichts vorgemerkt */
  opsSpeichern(): Promise<{ aenderungen: Aenderung[]; text: string[] } | null>;
  /** gespeichert: bleibt auf der Seite sichtbar, bis die Website neu gebaut ist */
  opsGespeichert(): void;
  /** die Website ist neu gebaut: Gespeichertes zeigt sie jetzt selbst, Daten neu lesen */
  aufgefrischt(): void;
  /** „Alles speichern“ hat die übernommenen Formulare gespeichert: bleiben sichtbar, bis die Website neu gebaut ist */
  vorgemerktGespeichert(): void;
  /** übernommene Formulare verworfen */
  vorgemerktVerwerfen(): void;
}

export function inhalte(r: Redaktion, opt: InhalteOptionen): Inhalte {
  const { meldung } = opt;
  const fach = document.querySelector<HTMLElement>('[data-sb-fach]')!;
  const rahmen = fach.querySelector<HTMLIFrameElement>('iframe')!;
  const geladen = new Map<string, Promise<Geladen | null>>();
  let liste: Inhalt[] = [];
  let seiteJetzt: ReturnType<typeof anwender> | null = null;
  let dok: Document | null = null;
  /** gespeichert, aber noch nicht auf der Website (sie baut 2–3 Minuten) */
  const gespeichert: Zustand[] = [];
  let entwurf: Zustand = {};
  let ungespeichert = false;
  let titelJetzt = '';
  /** Verschieben, Ausblenden, Löschen: vorgemerkt bzw. gespeichert, aber noch nicht auf der Website */
  let ops = keineOps();
  let live = keineOps();
  /** im Formular gelöscht, aber erst mit „Alles speichern“ (vormerken.ts) */
  let vorOps = keineOps();
  /** im Formular übernommen, gespeichert wird mit „Alles speichern“ */
  let vorgemerkt: Zustand[] = [];
  /** Stand ohne das hier Vorgemerkte: gespeichert oder in einem Formular übernommen */
  const basisOps = () => opsMischen(live, vorOps);
  let gruppen: Gruppe[] = [];
  let werkzeugNeu: (() => void) | null = null;
  let warten: ((ok: boolean) => void) | null = null;
  let namen: Namen | null = null;

  const anwenden = () => seiteJetzt?.anwenden(zusammen([...gespeichert, ...vorgemerkt, entwurf]));
  // shortcut: Adressen der Fotos werden nie freigegeben, reicht für eine Sitzung im Editor
  const umwandeln = (z: FachZustand): Zustand => ({ ...z, bilder: (z.fotos ?? []).map(([stamm, blob]) => [stamm, URL.createObjectURL(blob)]) });

  function auf(href: string, titel: string) {
    if (ungespeichert && !confirm('Im Formular gibt es ungespeicherte Änderungen. Verwerfen?')) return;
    ungespeichert = false;
    entwurf = {};
    anwenden();
    titelJetzt = titel;
    fach.querySelector('[data-sb-fach-titel]')!.textContent = titel;
    rahmen.src = href;
    fach.hidden = false;
    opt.stand();
  }
  function zu() {
    if (ungespeichert && !confirm('Im Formular gibt es ungespeicherte Änderungen. Verwerfen?')) return;
    ungespeichert = false;
    entwurf = {};
    anwenden();
    fach.hidden = true;
    rahmen.src = 'about:blank';
    opt.stand();
  }
  fach.querySelector('[data-sb-fach-zu]')!.addEventListener('click', zu);
  addEventListener('keydown', (ev) => ev.key === 'Escape' && !fach.hidden && document.activeElement === document.body && zu());

  addEventListener('message', (ev) => {
    if (ev.origin !== location.origin || ev.source !== rahmen.contentWindow || ev.data?.quelle !== 'sb-fach') return;
    const m = ev.data as { sb: string; ja?: boolean; titel?: string; zustand?: FachZustand; commit?: string; neu?: boolean; b?: string; id?: string; text?: string };
    if (m.sb === 'offen') {
      ungespeichert = !!m.ja;
      opt.stand();
    } else if (m.sb === 'schliessen') zu();
    else if (m.sb === 'zustand' && m.zustand) {
      entwurf = umwandeln(m.zustand);
      anwenden();
    } else if (m.sb === 'gespeichert') {
      if (m.zustand) (m.commit ? gespeichert : vorgemerkt).push(umwandeln(m.zustand));
      entwurf = {};
      ungespeichert = false;
      anwenden();
      if (m.commit) opt.commit(m.commit);
      meldung(
        m.commit
          ? `Gespeichert: ${m.titel ?? 'Eintrag'}. ${m.neu ? 'Neue Einträge erscheinen auf der Seite, sobald die Website aktualisiert ist (2–3 Minuten).' : 'Die Website zeigt das in 2–3 Minuten.'}`
          : `Übernommen: ${m.titel ?? 'Eintrag'}. Gespeichert wird mit „Alles speichern“ oben.${m.neu ? ' Neue Einträge erscheinen auf der Seite, sobald die Website danach aktualisiert ist.' : ''}`,
        'ok',
      );
      warten?.(true);
      warten = null;
      opt.stand();
    } else if (m.sb === 'geloescht' && m.b && m.id) {
      const weg = { ...keineOps(), weg: [`${m.b}|${m.id}`] };
      if (m.commit) live = opsMischen(live, weg);
      else vorOps = opsMischen(vorOps, weg);
      ungespeichert = false;
      anzeigen();
      if (m.commit) opt.commit(m.commit);
      meldung(m.commit ? `Gelöscht: ${m.titel ?? 'Eintrag'}. Die Website zeigt das in 2–3 Minuten.` : `Wird gelöscht: ${m.titel ?? 'Eintrag'} – mit „Alles speichern“ oben.`, 'ok');
      opt.stand();
    } else if (m.sb === 'fehler') {
      warten?.(false);
      warten = null;
    }
  });

  const finde = (key: string) => liste.find((x) => schluessel(x) === key);
  function oeffnen(el: HTMLElement) {
    const x = finde(el.dataset.sbInhalt ?? '');
    if (!x) return;
    const feld = el.dataset.sbFoto ?? el.dataset.sbFeld;
    auf(redaktionUrl('eintrag/', { b: x.b.id, id: x.b.art === 'einstellung' ? undefined : x.e.id, feld, eingebettet: '1' }), name(x).replace(/ bearbeiten$/, ''));
    // die Seite wird schmaler: angeklickte Stelle im Blick behalten
    window.setTimeout(() => el.scrollIntoView({ block: 'center', behavior: 'instant' as ScrollBehavior }), 150);
  }

  // ---------- Verschieben, Ausblenden, Löschen ----------
  const gemischt = () => opsMischen(basisOps(), ops);
  const sichtbarJetzt = (x: Inhalt) => {
    const a = gemischt().aus[schluessel(x)];
    return a === undefined ? istSichtbar(x.e) : !a;
  };
  /** Vorgemerktes auf der Seite zeigen: ausgeblendet und gelöscht blass, Reihenfolge umgestellt */
  function anzeigen() {
    const d = dok;
    if (!d?.defaultView) return;
    const alle = gemischt();
    d.querySelectorAll('[data-sb-e]').forEach((el) => el.removeAttribute('data-sb-e'));
    for (const k of new Set([...alle.weg, ...Object.keys(alle.aus)])) {
      const x = finde(k);
      const art = alle.weg.includes(k) ? 'weg' : x && !sichtbarJetzt(x) ? 'aus' : null;
      if (!art) continue;
      for (const el of d.querySelectorAll<HTMLElement>(`[data-sb-inhalt="${CSS.escape(k)}"]`)) if (el.tagName !== 'MAIN' && aussen(el, k) === el) el.dataset.sbE = art;
    }
    for (const g of gruppen) {
      const reihe = alle.reihe[g.bid];
      const key = (el: HTMLElement) => g.keys[g.bloecke.indexOf(el)];
      const rang = (el: HTMLElement) => {
        const i = reihe ? reihe.indexOf(idVon(key(el))) : -1;
        return i >= 0 ? i : 1e6 + g.bloecke.indexOf(el);
      };
      // Laufband und Mosaik wiederholen die Liste: jede Wiederholung für sich sortieren
      const laeufe: HTMLElement[][] = [[]];
      for (const el of g.bloecke) {
        if (laeufe.at(-1)!.some((o) => key(o) === key(el))) laeufe.push([]);
        laeufe.at(-1)!.push(el);
      }
      const neu = laeufe.flatMap((l) => (reihe ? [...l].sort((a, b) => rang(a) - rang(b)) : l));
      neu.forEach((el, i) => {
        if (g.plaetze[i].nextSibling !== el) g.plaetze[i].after(el);
      });
    }
  }
  function nachAenderung() {
    anzeigen();
    opt.aenderung();
    werkzeugNeu?.();
  }
  /** Nachbarn eines Blocks in seiner Gruppe (Schlüssel) und ob sie nebeneinander stehen */
  function nachbarn(blk: HTMLElement): { vor?: string; nach?: string; quer: boolean } {
    const g = gruppen.find((x) => x.bloecke.some((o) => o.contains(blk)));
    if (!g) return { quer: false };
    const item = g.bloecke.find((o) => o.contains(blk))!;
    const key = (el: HTMLElement) => g.keys[g.bloecke.indexOf(el)];
    const folge = [...g.bloecke].sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
    const i = folge.indexOf(item);
    const k = key(item);
    const vorEl = folge.slice(0, i).reverse().find((o) => key(o) !== k);
    const nachEl = folge.slice(i + 1).find((o) => key(o) !== k);
    const r0 = item.getBoundingClientRect();
    const n = vorEl ?? nachEl;
    const quer = !!n && Math.abs(n.getBoundingClientRect().top - r0.top) < 12;
    return { vor: vorEl && key(vorEl), nach: nachEl && key(nachEl), quer };
  }
  function verschieben(key: string, nachbar: string, davor: boolean) {
    const bid = key.split('|')[0];
    const b = bereichNach(bid);
    if (!b) return;
    const basis = basisOps().reihe[bid] ?? ordnung(b, liste.filter((x) => x.b.id === bid).map((x) => x.e));
    const reihe = [...(ops.reihe[bid] ?? basis)];
    const id = idVon(key);
    const nid = idVon(nachbar);
    if (!reihe.includes(id) || !reihe.includes(nid)) return;
    reihe.splice(reihe.indexOf(id), 1);
    reihe.splice(reihe.indexOf(nid) + (davor ? 0 : 1), 0, id);
    if (reihe.join('\n') === basis.join('\n')) delete ops.reihe[bid];
    else ops.reihe[bid] = reihe;
    nachAenderung();
  }
  /**
   * Erweiterter Modus: Eintrag am Griff ⠿ an eine andere Stelle seiner Liste ziehen. Eine Linie zeigt, wo er landet,
   * am Rand der Seite scrollt sie mit; Loslassen verschiebt (vorgemerkt wie mit den Pfeilen), Esc bricht ab.
   */
  function ziehen(d: Document, blk: HTMLElement, key: string, titel: string, ev: PointerEvent, fertig: () => void) {
    const g = gruppen.find((x) => x.bloecke.some((o) => o.contains(blk)));
    const win = d.defaultView;
    if (!g || !win) return;
    const item = g.bloecke.find((o) => o.contains(blk))!;
    const keyVon = (el: HTMLElement) => g.keys[g.bloecke.indexOf(el)];
    const quer = nachbarn(blk).quer;
    ev.preventDefault();
    ev.stopPropagation();
    const html = d.documentElement;
    html.setPointerCapture(ev.pointerId);
    html.classList.add('sb-ziehen');
    item.classList.add('sb-zieht');
    const linie = d.createElement('div');
    linie.className = 'sb-einfuegen';
    linie.hidden = true;
    const marke = d.createElement('div');
    marke.className = 'sb-zieh-marke';
    marke.setAttribute('aria-live', 'polite');
    d.body.append(linie, marke);
    let ziel: { key: string; davor: boolean } | null = null;
    let zeiger = { x: ev.clientX, y: ev.clientY };
    let lauf = 0;
    const zeichnen = () => {
      const { x, y } = zeiger;
      // nächster andere Eintrag der Liste (sichtbar), davor oder dahinter je nach Hälfte
      let best: HTMLElement | null = null;
      let abstand = Infinity;
      for (const o of g.bloecke) {
        if (keyVon(o) === key || !o.isConnected || !o.getClientRects().length) continue;
        const r = o.getBoundingClientRect();
        const dx = Math.max(r.left - x, 0, x - r.right);
        const dy = Math.max(r.top - y, 0, y - r.bottom);
        const a = Math.hypot(dx, dy);
        if (a < abstand) {
          abstand = a;
          best = o;
        }
      }
      const sx = win.scrollX;
      const sy = win.scrollY;
      marke.style.left = `${sx + x + 14}px`;
      marke.style.top = `${sy + y + 14}px`;
      if (!best) {
        ziel = null;
        linie.hidden = true;
        marke.textContent = `⠿ ${titel}`;
        return;
      }
      const r = best.getBoundingClientRect();
      const davor = quer ? x < r.left + r.width / 2 : y < r.top + r.height / 2;
      ziel = { key: keyVon(best), davor };
      linie.hidden = false;
      Object.assign(linie.style, quer
        ? { left: `${sx + (davor ? r.left - 7 : r.right + 3)}px`, top: `${sy + r.top}px`, width: '4px', height: `${r.height}px` }
        : { left: `${sx + r.left}px`, top: `${sy + (davor ? r.top - 7 : r.bottom + 3)}px`, width: `${r.width}px`, height: '4px' });
      marke.textContent = `⠿ ${titel} · hier ablegen`;
    };
    // am oberen und unteren Rand: Seite scrollt mit (lange Listen, große Karten)
    const rollen = () => {
      const h = win.innerHeight;
      const v = zeiger.y < 70 ? -Math.ceil((70 - zeiger.y) / 4) : zeiger.y > h - 70 ? Math.ceil((zeiger.y - (h - 70)) / 4) : 0;
      if (v) {
        win.scrollBy(0, v);
        zeichnen();
      }
      lauf = win.requestAnimationFrame(rollen);
    };
    const bewegen = (e: PointerEvent) => {
      zeiger = { x: e.clientX, y: e.clientY };
      zeichnen();
    };
    const ende = (ok: boolean) => {
      win.cancelAnimationFrame(lauf);
      html.removeEventListener('pointermove', bewegen);
      html.removeEventListener('pointerup', los);
      html.removeEventListener('pointercancel', abbrechen);
      win.removeEventListener('keydown', taste, true);
      if (html.hasPointerCapture(ev.pointerId)) html.releasePointerCapture(ev.pointerId);
      html.classList.remove('sb-ziehen');
      item.classList.remove('sb-zieht');
      linie.remove();
      marke.remove();
      if (ok && ziel) verschieben(key, ziel.key, ziel.davor);
      fertig();
    };
    const los = () => ende(true);
    const abbrechen = () => ende(false);
    const taste = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      ende(false);
    };
    html.addEventListener('pointermove', bewegen);
    html.addEventListener('pointerup', los);
    html.addEventListener('pointercancel', abbrechen);
    win.addEventListener('keydown', taste, true);
    zeichnen();
    lauf = win.requestAnimationFrame(rollen);
  }
  function ausUmschalten(x: Inhalt) {
    const k = schluessel(x);
    const bo = basisOps();
    const basis = bo.aus[k] !== undefined ? !bo.aus[k] : istSichtbar(x.e);
    const soll = !sichtbarJetzt(x);
    if (soll === basis) delete ops.aus[k];
    else ops.aus[k] = !soll;
    nachAenderung();
  }
  async function loeschen(x: Inhalt) {
    const k = schluessel(x);
    if (ops.weg.includes(k)) {
      ops.weg = ops.weg.filter((o) => o !== k);
      return nachAenderung();
    }
    const titel = titelVon(x);
    meldung('Prüfe, ob der Eintrag noch verwendet wird …', 'ok');
    let benutzt: string[];
    try {
      namen ??= await namenLaden(r, []);
      benutzt = await verwendungen(r, x.b, x.e.id, namen);
    } catch (e) {
      return meldung((e as Error).message);
    }
    meldung('');
    if (benutzt.length) {
      return meldung(`„${titel}“ wird noch verwendet: ${benutzt.join(', ')}. Bitte entferne den Eintrag zuerst dort${ausblendbar(x.b) ? ' – oder blende ihn nur aus' : ''}.`);
    }
    const tipp = ausblendbar(x.b) ? '\n\nTipp: „Ausblenden“ nimmt ihn nur von der Website und lässt sich jederzeit rückgängig machen.' : '';
    if (!confirm(`„${titel}“ löschen?\n\nBeim Speichern verschwindet der Eintrag von der Website und aus der Redaktion. Zurückholen kann ihn danach nur der Admin.${tipp}`)) return;
    ops.weg.push(k);
    delete ops.aus[k];
    nachAenderung();
  }

  /** Leiste über dem Inhalt unter der Maus: Bearbeiten (Name des Eintrags), dazu Verschieben, Ausblenden, Löschen, Kopie, Neu */
  function werkzeug(d: Document) {
    const box = d.createElement('div');
    box.className = 'sb-werkzeug';
    box.hidden = true;
    d.body.append(box);
    let ziel: HTMLElement | null = null;
    let timer = 0;
    /** gerade wird ein Eintrag gezogen: Leiste bleibt zu */
    let zieht = false;
    const weg = () => {
      ziel?.classList.remove('sb-ueber');
      ziel = null;
      box.hidden = true;
    };
    const knopf = (text: string, titel: string, fn: () => void, haupt = false) => {
      const b = d.createElement('button');
      b.type = 'button';
      b.className = haupt ? 'sb-chip' : 'sb-chip sb-chip--klein';
      b.textContent = text;
      b.title = titel;
      if (!haupt) b.setAttribute('aria-label', titel);
      b.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        fn();
      });
      return b;
    };
    const werkzeuge = (el: HTMLElement, x: Inhalt): HTMLButtonElement[] => {
      const b = x.b;
      const k = schluessel(x);
      if (b.art === 'einstellung' || el.tagName === 'MAIN' || opt.gesperrt() || (b.nurVorstand?.(x.e.id) && !r.vorstand)) return [];
      if (basisOps().weg.includes(k)) return [];
      const out: HTMLButtonElement[] = [];
      const istWeg = ops.weg.includes(k);
      const blk = aussen(el, k);
      if (!istWeg && sortierbar(b)) {
        const n = nachbarn(blk);
        // erweitert: Griff zum Ziehen (die Pfeile bleiben für die Tastatur)
        if (opt.erweitert() && (n.vor || n.nach)) {
          const g = knopf('⠿', 'Ziehen, um den Eintrag zu verschieben (oder die Pfeile daneben)', () => undefined);
          g.classList.add('sb-chip--griff');
          g.addEventListener('pointerdown', (ev) => {
            if (ev.button !== 0) return;
            zieht = true;
            weg();
            ziehen(d, blk, k, titelVon(x), ev, () => {
              zieht = false;
            });
          });
          out.push(g);
        }
        if (n.vor) out.push(knopf(n.quer ? '←' : '↑', n.quer ? 'Nach links (davor)' : 'Nach oben (davor)', () => verschieben(k, n.vor!, true)));
        if (n.nach) out.push(knopf(n.quer ? '→' : '↓', n.quer ? 'Nach rechts (dahinter)' : 'Nach unten (dahinter)', () => verschieben(k, n.nach!, false)));
      }
      if (!istWeg && ausblendbar(b)) {
        const an = sichtbarJetzt(x);
        out.push(knopf(an ? 'Ausblenden' : 'Anzeigen', an ? 'Ausblenden: bleibt in der Redaktion, erscheint aber nicht auf der Website' : 'Wieder auf der Website anzeigen', () => ausUmschalten(x)));
      }
      if (b.loeschen) out.push(knopf(istWeg ? 'Doch behalten' : 'Löschen', istWeg ? 'Nicht löschen' : `${b.einzahl} löschen (beim Speichern)`, () => void loeschen(x)));
      if (!istWeg && b.art === 'ordner' && b.duplizieren) {
        out.push(knopf('Kopie', `${b.einzahl} als Vorlage für einen neuen kopieren`, () => auf(redaktionUrl('eintrag/', { b: b.id, neu: '1', kopie: x.e.id, eingebettet: '1' }), `${b.einzahl} anlegen`)));
      }
      if (b.anlegen) out.push(knopf('+ Neu', `${b.einzahl} neu anlegen`, () => auf(redaktionUrl('eintrag/', { b: b.id, neu: '1', eingebettet: '1' }), `${b.einzahl} anlegen`)));
      return out;
    };
    const zeichnen = () => {
      const el = ziel;
      if (!el || !el.isConnected) return weg();
      const x = finde(el.dataset.sbInhalt ?? '');
      const art = el.dataset.sbE;
      const haupt = knopf(`✎ ${x ? name(x) : el.dataset.sbName}${art === 'weg' ? ' · wird gelöscht' : art === 'aus' ? ' · ausgeblendet' : ''}`, 'Formular öffnen', () => {
        if (el.dataset.sbExtern === undefined) oeffnen(el);
        else if (el.dataset.sbDaneben !== undefined) auf(el.dataset.sbExtern, el.dataset.sbName ?? '');
        else window.open(el.dataset.sbExtern, '_blank', 'noopener');
      }, true);
      box.replaceChildren(haupt, ...(x ? werkzeuge(el, x) : []));
      box.hidden = false;
      const rect = el.getBoundingClientRect();
      const win = d.defaultView!;
      box.style.top = `${win.scrollY + Math.max(4, rect.top - box.offsetHeight)}px`;
      box.style.left = `${win.scrollX + Math.max(4, Math.min(rect.left, win.innerWidth - box.offsetWidth - 8))}px`;
    };
    werkzeugNeu = zeichnen;
    d.addEventListener('mouseover', (ev) => {
      if (zieht) return;
      const t = ev.target as Element;
      if (box.contains(t)) return window.clearTimeout(timer);
      const el = t.closest('[data-sb-text]') ? null : t.closest<HTMLElement>('[data-sb-inhalt], [data-sb-extern]');
      if (el === ziel) return window.clearTimeout(timer);
      window.clearTimeout(timer);
      if (!el) {
        timer = window.setTimeout(weg, 350);
        return;
      }
      if (!finde(el.dataset.sbInhalt ?? '') && !el.dataset.sbExtern) return;
      ziel?.classList.remove('sb-ueber');
      ziel = el;
      el.classList.add('sb-ueber');
      zeichnen();
    });
    // Maus verlässt die Seite (zur Leiste, ins Formular) oder die Seite scrollt: Leiste weg
    d.documentElement.addEventListener('mouseleave', () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(weg, 350);
    });
    d.addEventListener('scroll', weg, { passive: true });
  }

  /** Gruppen verschiebbarer Einträge (gleicher Bereich, gleiche Liste) auf der Seite */
  function gruppieren(d: Document) {
    gruppen = [];
    const proEltern = new Map<Element, Map<string, Map<HTMLElement, string>>>();
    for (const el of d.querySelectorAll<HTMLElement>('[data-sb-inhalt]')) {
      const k = el.dataset.sbInhalt!;
      if (el.tagName === 'MAIN' || el.hasAttribute('data-sb-feld') || el.hasAttribute('data-sb-foto') || !el.parentElement || aussen(el, k) !== el) continue;
      const b = bereichNach(k.split('|')[0]);
      if (!b || !sortierbar(b)) continue;
      // das Element in der Liste: nach oben, solange darin kein anderer Eintrag desselben Bereichs steht (Hülle um die Karte)
      const fremd = `[data-sb-inhalt^="${CSS.escape(b.id)}|"]:not([data-sb-inhalt="${CSS.escape(k)}"])`;
      let item = el;
      for (let i = 0; i < 4; i++) {
        const p: HTMLElement | null = item.parentElement;
        if (!p?.parentElement || /^(BODY|MAIN)$/.test(p.tagName) || p.querySelector(fremd)) break;
        item = p;
      }
      const eltern = item.parentElement!;
      // Liste, die die Seite selbst sortiert (nach Namen, Datum): Verschieben hätte keine Wirkung
      if (eltern.closest('[data-sb-sortiert]')) continue;
      const m = proEltern.get(eltern) ?? proEltern.set(eltern, new Map()).get(eltern)!;
      (m.get(b.id) ?? m.set(b.id, new Map()).get(b.id)!).set(item, k);
    }
    for (const m of proEltern.values()) {
      for (const [bid, items] of m) {
        if (new Set(items.values()).size < 2) continue;
        // nur, wo die Seite die gespeicherte Reihenfolge zeigt (das Netzwerk sortiert z. B. nach Namen: dort keine Pfeile)
        const b = bereichNach(bid)!;
        const daten = ordnung(b, liste.filter((x) => x.b.id === bid).map((x) => x.e));
        const folge = [...new Set(items.values())].map((k) => daten.indexOf(idVon(k)));
        if (folge.some((x, i) => x < 0 || (i > 0 && x < folge[i - 1]))) continue;
        const bloecke = [...items.keys()];
        const plaetze = bloecke.map((el) => {
          const c = d.createComment('sb-platz');
          el.before(c);
          return c;
        });
        gruppen.push({ bid, bloecke, keys: [...items.values()], plaetze });
      }
    }
  }

  return {
    async seite(d, seiten, pfad) {
      seiteJetzt = anwender(d);
      dok = d;
      gruppen = [];
      werkzeugNeu = null;
      const bereicheVon = (s: TextSeite | undefined) =>
        Object.values(s?.abschnitte ?? {}).flatMap((a) => (a.auch ?? []).map((z) => z.ziel)).filter((z) => z.startsWith('redaktion:')).map((z) => z.slice(10));
      const eigen = new Set(bereicheVon(seiten[0]));
      // Links zu Profilen (Termin, Startseite): Personen gehören dazu
      if (d.querySelector('main a[href*="/netzwerk/"], main a[href*="/network/"]')) eigen.add('personen');
      const ueberall = new Set(seiten.slice(1).flatMap(bereicheVon));
      const ids = new Set([...eigen, ...ueberall]);
      const bs = [...ids].map((id) => bereichNach(id)).filter((b): b is Bereich => !!b);
      const gs = await Promise.all(bs.map((b) => {
        // große Ordner (ältere Beiträge): nur Einträge, die hier verlinkt sind oder deren Seite das ist – jede Datei ist
        // eine Abfrage bei GitHub
        let dateien = r.stand.dateien;
        let key = b.id;
        if (b.art === 'ordner') {
          const ids = dateien.map((x) => (x.pfad.startsWith(`${b.ordner}/`) ? x.pfad.slice(b.ordner.length + 1, -3) : '')).filter((id) => id && !id.includes('/'));
          if (ids.length > 20) {
            const hier = ids.filter((id) => pfad.includes(`${id}/`) || d.querySelector(`a[href*="/${CSS.escape(id)}/"]`));
            dateien = dateien.filter((x) => hier.some((id) => x.pfad.endsWith(`/${id}.md`)));
            key = `${b.id}:${hier.join()}`;
          }
        }
        if (!geladen.has(key)) geladen.set(key, laden(r.a, b, dateien).catch(() => null));
        return geladen.get(key)!;
      }));
      // Rahmen ist inzwischen woanders (schnell weiternavigiert)
      if (!d.defaultView || dok !== d) return 0;
      liste = gs.flatMap((g, i) => (g ? g.eintraege.map((e) => ({ b: bs[i], e, eigen: eigen.has(bs[i].id), allgemein: ueberall.has(bs[i].id) })) : []));
      const n = markieren(d, liste, pfad);
      externMarkieren(d, new Set(r.stand.dateien.map((x) => /^src\/content\/termine\/(.+)\.md$/.exec(x.pfad)?.[1]).filter((x): x is string => !!x)), pfad);
      gruppieren(d);
      werkzeug(d);
      anwenden();
      anzeigen();
      return n;
    },
    oeffnen,
    liste(href) {
      auf(href, 'Listen und Inhalte');
    },
    offen: () => ungespeichert && !fach.hidden,
    formTitel: () => titelJetzt,
    formSpeichern() {
      if (!ungespeichert || fach.hidden) return Promise.resolve(true);
      return new Promise<boolean>((fertig) => {
        warten = fertig;
        rahmen.contentWindow?.postMessage({ quelle: 'sb-editor', sb: 'speichern' }, location.origin);
        window.setTimeout(() => {
          if (warten !== fertig) return;
          warten = null;
          fertig(false);
        }, 60_000);
      });
    },
    ops: () => structuredClone(ops),
    opsSetzen(o) {
      ops = structuredClone(o);
      anzeigen();
      werkzeugNeu?.();
    },
    opsZahl: () => opsZahl(ops),
    async opsSpeichern() {
      const bids = opsBereiche(ops);
      if (!bids.length) return null;
      // frisch: das Formular daneben hat vielleicht dieselbe Datei gespeichert
      const stand = await r.a.stand();
      r.stand = stand;
      const aenderungen: Aenderung[] = [];
      const text: string[] = [];
      for (const bid of bids) {
        const b = bereichNach(bid);
        if (!b) continue;
        let dateien = stand.dateien;
        if (b.art === 'ordner' && !ops.reihe[bid]) {
          const pfade = new Set([...ops.weg, ...Object.keys(ops.aus)].filter((k) => k.startsWith(`${bid}|`)).flatMap((k) => [dateiPfad(b, idVon(k)), enPfad(b, idVon(k))]));
          dateien = dateien.filter((x) => pfade.has(x.pfad));
        }
        aenderungen.push(...opsAenderungen(await laden(r.a, b, dateien), ops));
        const titel = (k: string) => {
          const x = finde(k);
          return x ? `„${titelVon(x)}“` : `„${idVon(k)}“`;
        };
        if (ops.reihe[bid]) text.push(`Reihenfolge ${b.label}`);
        for (const [k, a] of Object.entries(ops.aus)) if (k.startsWith(`${bid}|`)) text.push(`${b.einzahl} ${titel(k)} ${a ? 'ausgeblendet' : 'angezeigt'}`);
        for (const k of ops.weg) if (k.startsWith(`${bid}|`)) text.push(`${b.einzahl} ${titel(k)} gelöscht`);
      }
      return { aenderungen, text };
    },
    opsGespeichert() {
      live = opsMischen(live, ops);
      ops = keineOps();
      anzeigen();
      werkzeugNeu?.();
    },
    aufgefrischt() {
      live = keineOps();
      gespeichert.length = 0;
      geladen.clear();
      anwenden();
    },
    vorgemerktGespeichert() {
      gespeichert.push(...vorgemerkt);
      vorgemerkt = [];
      live = opsMischen(live, vorOps);
      vorOps = keineOps();
      anwenden();
    },
    vorgemerktVerwerfen() {
      vorgemerkt = [];
      vorOps = keineOps();
      geladen.clear();
      anwenden();
      anzeigen();
      werkzeugNeu?.();
    },
  };
}

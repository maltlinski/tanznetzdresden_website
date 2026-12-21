/**
 * „Website bearbeiten“ → Fotos formatieren: Foto anklicken, Ausschnitt mit der Maus (oder den Pfeiltasten) verschieben,
 * Zoom (Regler, Strg + Mausrad, zwei Finger), „Ganz zeigen“ statt die Fläche zu füllen, Zurücksetzen. Gilt für dieses
 * Foto auf dieser Seite (beide Sprachen, alle Bildschirmgrößen) und wird mit „Speichern“ oben in src/settings/bilder.json
 * gespeichert. Regeln und CSS (gleich wie auf der Website): src/lib/bild-stil.ts.
 *
 * Fotorahmen (data-sb-rahmen, nur an einigen Stellen): Griffe am Rahmen ändern Breite (rechts bzw. links), Format
 * (unten, rastet bei den Formaten aus FORMATE ein) und Lage („Verschieben“ oben links: links, mittig, rechts – und mit
 * data-sb-rahmen-tausch auf die andere Seite des Texts). Dasselbe geht über die Leiste und mit der Tastatur an den Griffen.
 *
 * Erweiterter Modus des Editors (Schalter oben): kein eigener Modus nötig. Ein Klick wählt das Foto, erst dann
 * verschiebt Ziehen den Ausschnitt; ein Klick daneben hebt die Auswahl auf. Die Leisten der Einträge bleiben, und
 * „Foto tauschen“ öffnet das Formular des Fotos.
 */
import { bildStamm, bildStilCss, bildStilPruefen, FORMATE, formatZahl, LAGEN, RAHMEN_AB, type BildStil } from '../../../lib/bild-stil';

const STIL = `
  html[data-sb-fotos]:not([data-sb-erweitert]) img { cursor: move; touch-action: none; outline: 1.5px dashed color-mix(in srgb, var(--magenta) 75%, transparent); outline-offset: -1.5px; }
  html[data-sb-fotos]:not([data-sb-erweitert]) [data-sb-rahmen] { outline: 1.5px dashed var(--cyan); outline-offset: 3px; }
  html[data-sb-erweitert] img { cursor: pointer; }
  html[data-sb-erweitert] img:hover { outline: 1.5px dashed var(--cyan); outline-offset: -1.5px; }
  html[data-sb-erweitert] .sb-foto-wahl img { cursor: move; touch-action: none; }
  html[data-sb-fotos] .sb-foto-wahl { outline: 3px solid var(--magenta) !important; outline-offset: -3px; }
  html[data-sb-fotos] [data-sb-rahmen].sb-foto-wahl { outline-offset: 0; }
  html[data-sb-fotos]:not([data-sb-erweitert]) .sb-chip, html[data-sb-fotos]:not([data-sb-erweitert]) .sb-werkzeug:not(.sb-werkzeug--foto) { display: none !important; }
  .sb-werkzeug--foto { position: absolute; z-index: 2147483002; display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; max-width: min(600px, calc(100vw - 16px));
    padding: 8px 10px; background: var(--purple); color: #fff; font: 600 11px/1.4 var(--font-mono); letter-spacing: 0.08em; text-transform: uppercase; }
  .sb-werkzeug--foto[hidden], .sb-griff[hidden], .sb-masz[hidden] { display: none; }
  .sb-werkzeug--foto .sb-werkzeug__name { flex: 1 1 100%; color: var(--cyan); text-transform: none; letter-spacing: 0.02em; }
  .sb-werkzeug--foto .sb-werkzeug__teil { flex: 1 1 100%; display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; padding-top: 6px; border-top: 1px solid rgba(255, 255, 255, 0.25); }
  .sb-werkzeug--foto .sb-werkzeug__k { color: var(--cyan); }
  .sb-werkzeug--foto label { display: flex; align-items: center; gap: 6px; }
  .sb-werkzeug--foto input[type=range] { width: 110px; accent-color: var(--magenta); }
  .sb-werkzeug--foto select { padding: 4px 6px; border: 1.5px solid rgba(255, 255, 255, 0.5); border-radius: 0; background: var(--purple); color: #fff; font: inherit; letter-spacing: 0.02em; text-transform: none; }
  .sb-werkzeug--foto button { padding: 5px 8px; border: 1.5px solid rgba(255, 255, 255, 0.5); border-radius: 0; background: transparent; color: #fff; font: inherit; letter-spacing: inherit; text-transform: inherit; cursor: pointer; }
  .sb-werkzeug--foto button[aria-pressed='true'] { background: #fff; color: var(--purple); }
  .sb-werkzeug--foto button:hover:not(:disabled) { border-color: var(--magenta); }
  .sb-werkzeug--foto button:disabled, .sb-werkzeug--foto input:disabled { opacity: 0.45; cursor: default; }
  .sb-werkzeug--foto button:focus-visible, .sb-werkzeug--foto input:focus-visible, .sb-werkzeug--foto select:focus-visible { outline: 2px solid var(--cyan); outline-offset: 1px; }
  .sb-werkzeug--foto .sb-werkzeug__tipp { flex: 1 1 100%; color: rgba(255, 255, 255, 0.75); text-transform: none; letter-spacing: 0.02em; font-weight: 400; }
  .sb-griff { position: absolute; z-index: 2147483003; padding: 0; border: 2px solid var(--magenta); border-radius: 0; background: #fff; touch-action: none; }
  .sb-griff:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
  .sb-griff--breite { width: 12px; height: 44px; cursor: ew-resize; }
  .sb-griff--hoehe { width: 44px; height: 12px; cursor: ns-resize; }
  .sb-griff--lage { padding: 4px 8px; border-color: var(--magenta); background: var(--magenta); color: #fff; font: 600 11px/1.2 var(--font-mono); letter-spacing: 0.08em; text-transform: uppercase; cursor: grab; }
  .sb-griff--lage:active { cursor: grabbing; }
  .sb-masz { position: absolute; z-index: 2147483003; padding: 3px 7px; background: var(--ink, #1a1033); color: #fff; font: 600 11px/1.3 var(--font-mono); letter-spacing: 0.04em; pointer-events: none; }
`;

export interface FotoOptionen {
  /** Stile der Fotos dieser Seite (Arbeitsstand; Fotorahmen unter „#name“) */
  lesen(): Record<string, BildStil>;
  /** ein Foto bzw. Rahmen geändert (null = zurückgesetzt); fertig = ein Schritt für Rückgängig */
  setzen(stamm: string, s: BildStil | null, fertig: boolean): void;
  /** anderes Foto wählen (Formular des Fotos), nur im erweiterten Modus und nur bei Fotos mit eigenem Feld */
  tauschen?(img: HTMLImageElement): void;
}

export interface Fotos {
  /** Modus an/aus; erweitert: Teil des erweiterten Modus (Klick wählt, erst dann ziehen) */
  modus(an: boolean, erweitert?: boolean): void;
  /** Stile neu zeichnen (nach Rückgängig, Verwerfen, Speichern) */
  zeichnen(): void;
}

const LAGE_NAME = { links: 'Links', mitte: 'Mitte', rechts: 'Rechts' } as const;
const formatName = (f?: string) => FORMATE.find((x) => x.wert === f)?.name ?? 'Format wie vorgesehen';
/** nächstes Format zu einem Seitenverhältnis (Breite/Höhe) */
const naechstes = (v: number) => FORMATE.reduce((a, b) => (Math.abs(Math.log(formatZahl(b.wert) / v)) < Math.abs(Math.log(formatZahl(a.wert) / v)) ? b : a)).wert;
const begrenzt = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

export function fotosFormatieren(d: Document, opt: FotoOptionen): Fotos {
  const win = d.defaultView!;
  // der Editor zeichnet die Stile selbst (der gespeicherte Stand aus Base.astro ginge sonst nicht zurückzusetzen)
  d.querySelector('style[data-bildstil]')?.remove();
  const css = d.createElement('style');
  const ui = d.createElement('style');
  ui.textContent = STIL;
  d.head.append(css, ui);
  const zeichnen = () => {
    css.textContent = bildStilCss(opt.lesen());
  };
  zeichnen();

  let an = false;
  let erweitert = false;
  let wahl: HTMLImageElement | null = null;
  /** Fotorahmen um das gewählte Foto (nur, wo die Seite ihn vorsieht) */
  let rahmen: HTMLElement | null = null;
  const werkzeug = d.createElement('div');
  werkzeug.className = 'sb-werkzeug sb-werkzeug--foto';
  werkzeug.hidden = true;
  werkzeug.setAttribute('role', 'group');
  werkzeug.setAttribute('aria-label', 'Foto formatieren');
  const griff = (art: string, label: string, text = '') => {
    const b = d.createElement('button');
    b.type = 'button';
    b.className = `sb-griff sb-griff--${art}`;
    b.hidden = true;
    b.textContent = text;
    b.setAttribute('aria-label', label);
    b.title = label;
    return b;
  };
  const gBreite = griff('breite', 'Breite ändern: ziehen oder Pfeiltasten links/rechts');
  const gHoehe = griff('hoehe', 'Format ändern: ziehen oder Pfeiltasten hoch/runter');
  const gLage = griff('lage', 'Verschieben: ziehen oder Pfeiltasten links/rechts', '✥ Verschieben');
  const masz = d.createElement('span');
  masz.className = 'sb-masz';
  masz.hidden = true;
  masz.setAttribute('aria-live', 'polite');
  d.body.append(werkzeug, gBreite, gHoehe, gLage, masz);

  const stamm = () => (wahl ? bildStamm(wahl.getAttribute('src') ?? wahl.currentSrc) : '');
  const rKey = () => (rahmen ? `#${rahmen.dataset.sbRahmen}` : '');
  const jetzt = (): BildStil => opt.lesen()[stamm()] ?? {};
  const jetztR = (): BildStil => opt.lesen()[rKey()] ?? {};
  /** Breite, Lage und Tausch gelten erst auf großen Bildschirmen */
  const gross = () => win.innerWidth >= RAHMEN_AB;
  const tauschbar = () => !!rahmen?.hasAttribute('data-sb-rahmen-tausch');
  const aendern = (s: BildStil, fertig: boolean) => {
    opt.setzen(stamm(), bildStilPruefen(s), fertig);
    zeichnen();
    if (fertig) leiste();
  };
  const aendernR = (s: BildStil, fertig: boolean) => {
    if (!rahmen) return;
    // Fotorahmen: nur seine eigenen Angaben
    const { format, breite, lage, tausch } = s;
    opt.setzen(rKey(), bildStilPruefen({ format, breite, lage, tausch }), fertig);
    zeichnen();
    if (fertig) leiste();
    else platzieren();
  };

  function leiste() {
    if (!wahl) return;
    const s = jetzt();
    const knopf = (text: string, fn: () => void, gedrueckt?: boolean, label?: string) => {
      const b = d.createElement('button');
      b.type = 'button';
      b.textContent = text;
      if (label) b.setAttribute('aria-label', label);
      if (gedrueckt !== undefined) b.setAttribute('aria-pressed', String(gedrueckt));
      b.addEventListener('click', fn);
      return b;
    };
    const regler = (label: string, min: number, max: number, wert: number, fn: (v: number, fertig: boolean) => void) => {
      const r = d.createElement('input');
      r.type = 'range';
      r.min = String(min);
      r.max = String(max);
      r.step = '5';
      r.value = String(wert);
      r.setAttribute('aria-label', label);
      const zahl = d.createElement('span');
      zahl.textContent = `${r.value} %`;
      r.addEventListener('input', () => {
        zahl.textContent = `${r.value} %`;
        fn(Number(r.value), false);
      });
      r.addEventListener('change', () => fn(Number(r.value), true));
      const l = d.createElement('label');
      l.append(label, r, zahl);
      return { l, r };
    };
    const name = d.createElement('span');
    name.className = 'sb-werkzeug__name';
    name.textContent = `Foto „${stamm()}“ · auf dieser Seite`;
    const zoom = regler('Zoom', 100, 300, Math.round((s.zoom ?? 1) * 100), (v, f) => aendern({ ...jetzt(), zoom: v / 100 }, f));
    const tipp = d.createElement('span');
    tipp.className = 'sb-werkzeug__tipp';
    tipp.textContent = 'Ziehen (oder Pfeiltasten) verschiebt den Ausschnitt, Strg + Mausrad oder zwei Finger zoomen. Gilt nach dem Speichern oben.';
    const teile: Node[] = [
      name,
      zoom.l,
      knopf('Füllen', () => aendern({ ...jetzt(), ganz: false }, true), !s.ganz),
      knopf('Ganz zeigen', () => aendern({ ...jetzt(), ganz: true }, true), !!s.ganz),
      knopf('Ausschnitt zurücksetzen', () => aendern({}, true)),
    ];
    if (rahmen) teile.push(rahmenTeil(knopf, regler));
    const img = wahl;
    if (erweitert && opt.tauschen && img.closest('[data-sb-foto]')) teile.push(knopf('Foto tauschen', () => opt.tauschen!(img)));
    teile.push(knopf('Fertig', () => waehlen(null)), tipp);
    werkzeug.replaceChildren(...teile);
    werkzeug.hidden = false;
    platzieren();
  }

  /** Teil der Leiste für den Fotorahmen: Format, Breite, Lage, Tauschen */
  function rahmenTeil(
    knopf: (t: string, fn: () => void, g?: boolean, l?: string) => HTMLButtonElement,
    regler: (l: string, min: number, max: number, w: number, fn: (v: number, f: boolean) => void) => { l: HTMLLabelElement; r: HTMLInputElement },
  ) {
    const r = jetztR();
    const teil = d.createElement('div');
    teil.className = 'sb-werkzeug__teil';
    teil.setAttribute('role', 'group');
    teil.setAttribute('aria-label', 'Rahmen');
    const k = d.createElement('span');
    k.className = 'sb-werkzeug__k';
    k.textContent = 'Rahmen';
    const format = d.createElement('select');
    format.setAttribute('aria-label', 'Format');
    format.append(new Option('Wie vorgesehen', ''), ...FORMATE.map((f) => new Option(f.name, f.wert)));
    format.value = r.format ?? '';
    format.addEventListener('change', () => aendernR({ ...jetztR(), format: format.value || undefined }, true));
    const breite = regler('Breite', 30, 100, r.breite ?? 100, (v, f) => aendernR({ ...jetztR(), breite: v }, f));
    const lagen = LAGEN.map((l) => knopf(LAGE_NAME[l], () => aendernR({ ...jetztR(), lage: l }, true), r.lage === l, `Lage: ${LAGE_NAME[l]}`));
    const extra: Node[] = [];
    if (tauschbar()) extra.push(knopf('Mit Text tauschen', () => aendernR({ ...jetztR(), tausch: !jetztR().tausch }, true), !!r.tausch));
    if (!gross()) {
      [breite.r, ...lagen, ...(extra as HTMLButtonElement[])].forEach((x) => (x.disabled = true));
      const h = d.createElement('span');
      h.className = 'sb-werkzeug__tipp';
      h.textContent = 'Breite und Lage gelten auf großen Bildschirmen, auf dem Handy steht das Foto in voller Breite.';
      extra.push(h);
    }
    teil.append(k, format, breite.l, ...lagen, ...extra, knopf('Rahmen zurücksetzen', () => aendernR({}, true)));
    return teil;
  }

  /** Platz, den der Rahmen bei voller Breite hätte (Spalte bzw. Fläche, in der er steht) */
  function platz(el: HTMLElement): DOMRect {
    const alt = el.style.cssText;
    for (const [p, v] of [['width', '100%'], ['max-width', 'none'], ['margin-left', '0'], ['margin-right', '0'], ['justify-self', 'stretch']])
      el.style.setProperty(p, v, 'important');
    const r = el.getBoundingClientRect();
    el.style.cssText = alt;
    return r;
  }
  /** Lage, wie der Rahmen gerade steht (eingestellt oder so, wie die Seite ihn setzt) */
  function lageJetzt(): (typeof LAGEN)[number] {
    const l = jetztR().lage;
    if (l || !rahmen) return l ?? 'links';
    const r = rahmen.getBoundingClientRect();
    const p = platz(rahmen);
    return Math.abs(r.left - p.left) < 2 ? 'links' : Math.abs(r.right - p.right) < 2 ? 'rechts' : 'mitte';
  }

  /** Leiste am Foto: darunter, wenn Platz ist, sonst darüber (auch beim Scrollen); Griffe am Rahmen */
  function platzieren() {
    if (!wahl || werkzeug.hidden) return;
    const r = wahl.getBoundingClientRect();
    const h = werkzeug.offsetHeight;
    // nicht unter die Kopfleiste der Website
    const oben = Math.max(8, (d.querySelector('.site-header')?.getBoundingClientRect().bottom ?? 0) + 8);
    const unten = (rahmen ?? wahl).getBoundingClientRect().bottom + (rahmen ? 18 : 8);
    const w = werkzeug.offsetWidth;
    const box = (rahmen ?? wahl).getBoundingClientRect();
    let x = Math.max(8, Math.min(r.left, win.innerWidth - w - 8));
    let y: number;
    // darunter, sonst darüber, sonst daneben (links oder rechts), sonst (großes Foto) oben im sichtbaren Teil des Fotos
    if (unten + h < win.innerHeight) y = unten;
    else if (box.top - h - 18 >= oben) y = box.top - h - 18;
    else if (box.left - w - 24 >= 0 || win.innerWidth - box.right - w - 24 >= 0) {
      x = box.left - w - 24 >= 0 ? box.left - w - 24 : box.right + 24;
      y = Math.max(oben, Math.min(box.top, win.innerHeight - h - 8));
    } else y = Math.max(r.top, oben) + 8;
    werkzeug.style.top = `${win.scrollY + y}px`;
    werkzeug.style.left = `${win.scrollX + x}px`;
    griffeSetzen();
  }
  function griffeSetzen() {
    const zeigen = !!rahmen && !werkzeug.hidden;
    gHoehe.hidden = !zeigen;
    gBreite.hidden = gLage.hidden = !zeigen || !gross();
    if (!rahmen || !zeigen) return;
    const r = rahmen.getBoundingClientRect();
    const sx = win.scrollX;
    const sy = win.scrollY;
    const pos = (el: HTMLElement, x: number, y: number) => {
      el.style.left = `${sx + x}px`;
      el.style.top = `${sy + y}px`;
    };
    pos(gHoehe, r.left + r.width / 2 - 22, r.bottom - 6);
    if (!gBreite.hidden) {
      // Griff auf der Seite, die sich bewegt (rechtsbündig: links)
      const links = lageJetzt() === 'rechts';
      pos(gBreite, (links ? r.left : r.right) - 6, r.top + r.height / 2 - 22);
      pos(gLage, r.left + 8, Math.max(r.top + 8, (d.querySelector('.site-header')?.getBoundingClientRect().bottom ?? 0) + 8));
    }
  }
  function maszZeigen(text: string | null) {
    masz.hidden = !text || !rahmen;
    if (!text || !rahmen) return;
    masz.textContent = text;
    const r = rahmen.getBoundingClientRect();
    masz.style.left = `${win.scrollX + r.left + r.width / 2 - masz.offsetWidth / 2}px`;
    masz.style.top = `${win.scrollY + r.top + r.height / 2 - masz.offsetHeight / 2}px`;
  }
  const maszText = () => {
    const s = jetztR();
    return `${s.breite ?? 100} % · ${formatName(s.format)}${s.lage ? ` · ${LAGE_NAME[s.lage]}` : ''}${s.tausch ? ' · getauscht' : ''}`;
  };

  /** Ziehen an einem Griff (Zeiger festhalten, Vorschau live, ein Schritt für Rückgängig beim Loslassen) */
  function ziehen(el: HTMLElement, start: () => (x: number, y: number) => BildStil | null) {
    el.addEventListener('pointerdown', (ev) => {
      if (!rahmen) return;
      ev.preventDefault();
      ev.stopPropagation();
      el.setPointerCapture(ev.pointerId);
      const fn = start();
      let bewegt = false;
      const move = (e: PointerEvent) => {
        const s = fn(e.clientX, e.clientY);
        if (!s) return;
        bewegt = true;
        aendernR(s, false);
        maszZeigen(maszText());
      };
      const ende = () => {
        el.removeEventListener('pointermove', move);
        el.removeEventListener('pointerup', ende);
        el.removeEventListener('pointercancel', ende);
        maszZeigen(null);
        if (bewegt) aendernR(jetztR(), true);
      };
      el.addEventListener('pointermove', move);
      el.addEventListener('pointerup', ende);
      el.addEventListener('pointercancel', ende);
    });
  }
  // Breite: rastet in 5-%-Schritten ein, mittig wächst der Rahmen nach beiden Seiten
  ziehen(gBreite, () => {
    const p = platz(rahmen!);
    const l = lageJetzt();
    const s0 = jetztR();
    return (x) => {
      const w = l === 'rechts' ? p.right - x : l === 'mitte' ? 2 * Math.abs(x - (p.left + p.width / 2)) : x - p.left;
      return { ...s0, breite: begrenzt(Math.round((w / p.width) * 20) * 5, 30, 100) };
    };
  });
  // Format: Höhe ziehen, rastet beim nächsten Format ein
  ziehen(gHoehe, () => {
    const r = rahmen!.getBoundingClientRect();
    const s0 = jetztR();
    return (_x, y) => ({ ...s0, format: naechstes(r.width / Math.max(40, y - r.top)) });
  });
  // Lage: Drittel des Platzes; mit Tausch auf der anderen Hälfte des Abschnitts die Seite wechseln
  ziehen(gLage, () => {
    const p = platz(rahmen!);
    const eltern = rahmen!.parentElement!.getBoundingClientRect();
    const s0 = jetztR();
    const nebeneinander = tauschbar() && p.width < eltern.width * 0.75;
    const mitte = eltern.left + eltern.width / 2;
    const fotoLinks = p.left + p.width / 2 < mitte;
    return (x) => {
      let tausch = !!s0.tausch;
      let links = p.left;
      if (nebeneinander && x < mitte !== fotoLinks) {
        tausch = !tausch;
        links = fotoLinks ? eltern.right - p.width : eltern.left;
      }
      const rel = (x - links) / p.width;
      return { ...s0, tausch, lage: rel < 1 / 3 ? 'links' : rel > 2 / 3 ? 'rechts' : 'mitte' };
    };
  });
  // Tastatur an den Griffen
  const tasten = (el: HTMLElement, fn: (k: string, s: BildStil) => BildStil | null) =>
    el.addEventListener('keydown', (ev) => {
      const s = fn(ev.key, jetztR());
      if (!s) return;
      ev.preventDefault();
      ev.stopPropagation();
      aendernR(s, true);
      el.focus();
      maszZeigen(maszText());
      win.setTimeout(() => maszZeigen(null), 1200);
    });
  tasten(gBreite, (k, s) => {
    const dx = { ArrowLeft: -5, ArrowRight: 5 }[k];
    if (!dx) return null;
    // rechtsbündig wächst der Rahmen nach links
    return { ...s, breite: begrenzt((s.breite ?? 100) + (lageJetzt() === 'rechts' ? -dx : dx), 30, 100) };
  });
  tasten(gHoehe, (k, s) => {
    const dy = { ArrowUp: 1, ArrowDown: -1 }[k];
    if (!dy) return null;
    // hoch = flacher (breiteres Format), runter = höher
    const i = FORMATE.findIndex((f) => f.wert === s.format);
    const j = i < 0 ? FORMATE.findIndex((f) => f.wert === naechstes(rahmen!.offsetWidth / rahmen!.offsetHeight)) : i;
    return { ...s, format: FORMATE[begrenzt(j + dy, 0, FORMATE.length - 1)].wert };
  });
  tasten(gLage, (k, s) => {
    const dx = { ArrowLeft: -1, ArrowRight: 1 }[k];
    if (!dx) return null;
    return { ...s, lage: LAGEN[begrenzt(LAGEN.indexOf(lageJetzt()) + dx, 0, 2)] };
  });

  /** Markierung am Rahmen um das Foto (ein vergrößertes Foto schneidet seine eigene Linie ab) */
  const umrandung = (img: HTMLImageElement | null) =>
    img ? (img.closest<HTMLElement>('[data-sb-rahmen]') ?? (img.parentElement?.tagName === 'PICTURE' ? img.parentElement.parentElement : img.parentElement) ?? img) : null;
  function waehlen(img: HTMLImageElement | null) {
    umrandung(wahl)?.classList.remove('sb-foto-wahl');
    wahl = img;
    rahmen = img?.closest<HTMLElement>('[data-sb-rahmen]') ?? null;
    if (rahmen && !/^[a-z0-9][a-z0-9_-]{0,120}$/i.test(rahmen.dataset.sbRahmen ?? '')) rahmen = null;
    umrandung(wahl)?.classList.add('sb-foto-wahl');
    if (wahl) leiste();
    else {
      werkzeug.hidden = true;
      griffeSetzen();
    }
  }

  /** Foto unter dem Zeiger, auch unter durchsichtigen Ebenen (Verläufe, Links über dem Bild) */
  const fotoBei = (x: number, y: number) => d.elementsFromPoint(x, y).find((el): el is HTMLImageElement => el.tagName === 'IMG' && !!bildStamm(el.getAttribute('src') ?? ''));
  const frei = (t: EventTarget | null) => !!(t as Element | null)?.closest?.('.sb-werkzeug, .sb-griff, .sb-leiste, [data-sb-text]');

  // Ziehen verschiebt den Ausschnitt, zwei Finger zoomen; vor allem anderen auf der Seite (Fenster, Erfassungsphase)
  let zug: { x: number; y: number; s: BildStil; w: number; h: number } | null = null;
  const finger = new Map<number, { x: number; y: number }>();
  let kneifen: { d: number; z: number } | null = null;
  const abstand = () => {
    const [a, b] = [...finger.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  win.addEventListener('pointerdown', (ev) => {
    // Leisten, Griffe und feste Texte (auch über einem Foto) bleiben bedienbar
    if (!an) return;
    const img = frei(ev.target) ? undefined : fotoBei(ev.clientX, ev.clientY);
    if (!img) {
      // erweitert: Klick daneben (auch in einen Text) hebt die Auswahl auf; Leiste und Griffe des Fotos bleiben bedienbar
      if (erweitert && wahl && !(ev.target as Element | null)?.closest?.('.sb-werkzeug--foto, .sb-griff, .sb-masz')) waehlen(null);
      return;
    }
    ev.preventDefault();
    ev.stopPropagation();
    if (img !== wahl) {
      waehlen(img);
      // erweitert: der erste Klick wählt nur aus, verschoben wird erst danach
      if (erweitert) return;
    }
    finger.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (finger.size === 2) {
      zug = null;
      kneifen = { d: abstand(), z: jetzt().zoom ?? 1 };
      return;
    }
    const r = img.getBoundingClientRect();
    zug = { x: ev.clientX, y: ev.clientY, s: { x: 50, y: 50, ...jetzt() }, w: r.width, h: r.height };
  }, true);
  win.addEventListener('pointermove', (ev) => {
    if (finger.has(ev.pointerId)) finger.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (kneifen && finger.size === 2) {
      aendern({ ...jetzt(), zoom: begrenzt(kneifen.z * (abstand() / kneifen.d), 1, 3) }, false);
      return;
    }
    if (!zug) return;
    const z = zug.s.zoom ?? 1;
    // Foto folgt dem Zeiger: nach rechts ziehen zeigt mehr vom linken Rand
    aendern({ ...zug.s, x: (zug.s.x ?? 50) - ((ev.clientX - zug.x) / zug.w) * 100 / z, y: (zug.s.y ?? 50) - ((ev.clientY - zug.y) / zug.h) * 100 / z }, false);
  }, true);
  const loslassen = (ev: PointerEvent) => {
    finger.delete(ev.pointerId);
    if (kneifen) {
      if (finger.size < 2) {
        kneifen = null;
        aendern(jetzt(), true);
      }
      return;
    }
    if (!zug) return;
    zug = null;
    aendern(jetzt(), true);
  };
  win.addEventListener('pointerup', loslassen, true);
  win.addEventListener('pointercancel', loslassen, true);
  // Strg + Mausrad (auch Zwei-Finger-Geste am Touchpad) zoomt das Foto unter dem Zeiger
  let radFertig = 0;
  win.addEventListener('wheel', (ev) => {
    if (!an || !ev.ctrlKey) return;
    const img = fotoBei(ev.clientX, ev.clientY);
    if (!img) return;
    ev.preventDefault();
    if (img !== wahl) waehlen(img);
    aendern({ ...jetzt(), zoom: begrenzt((jetzt().zoom ?? 1) * Math.exp(-ev.deltaY * 0.01), 1, 3) }, false);
    win.clearTimeout(radFertig);
    radFertig = win.setTimeout(() => aendern(jetzt(), true), 300);
  }, { capture: true, passive: false });
  // Klicks im Modus: keine Links, kein Formular
  win.addEventListener('click', (ev) => {
    if (!an || frei(ev.target)) return;
    if (fotoBei(ev.clientX, ev.clientY)) {
      ev.preventDefault();
      ev.stopPropagation();
    }
  }, true);
  win.addEventListener('dragstart', (ev) => an && (!erweitert || !!fotoBei(ev.clientX, ev.clientY)) && ev.preventDefault(), true);
  win.addEventListener('scroll', platzieren, { passive: true });
  win.addEventListener('resize', () => (wahl ? leiste() : undefined));
  win.addEventListener('keydown', (ev) => {
    if (!an || !wahl) return;
    if (ev.key === 'Escape') return waehlen(null);
    if ((ev.target as Element).closest?.('input, select, .sb-griff')) return;
    const s = jetzt();
    if (ev.key === '+' || ev.key === '-') {
      ev.preventDefault();
      return aendern({ ...s, zoom: begrenzt((s.zoom ?? 1) + (ev.key === '+' ? 0.1 : -0.1), 1, 3) }, true);
    }
    const schritt = ev.shiftKey ? 10 : 2;
    const dx = { ArrowLeft: -schritt, ArrowRight: schritt }[ev.key] ?? 0;
    const dy = { ArrowUp: -schritt, ArrowDown: schritt }[ev.key] ?? 0;
    if (!dx && !dy) return;
    ev.preventDefault();
    // wie Ziehen: Pfeil nach links schiebt das Foto nach links
    aendern({ ...s, x: (s.x ?? 50) - dx, y: (s.y ?? 50) - dy }, true);
  }, true);

  return {
    modus(x, erw = false) {
      if (erweitert !== erw) waehlen(null);
      an = x;
      erweitert = erw;
      d.documentElement.toggleAttribute('data-sb-fotos', x);
      if (!x) waehlen(null);
    },
    zeichnen() {
      zeichnen();
      if (wahl) leiste();
    },
  };
}

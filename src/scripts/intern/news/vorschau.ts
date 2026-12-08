/**
 * Vorschau im News-Editor: neben dem Editor (große Bildschirme) und als Vollbild (Knopf „Vorschau“).
 * Beide zeigen src/pages/intern/news/vorschau/ in einem Rahmen und bekommen den Stand per postMessage.
 * Vollbild („Auf der Seite bearbeiten“): echtes Vollbild des Browsers, Desktop in voller Breite (ab 1280 px
 * unverkleinert), damit die Seite so groß erscheint wie auf der Website.
 * Klick in der Vorschau springt im Editor an die Stelle; beim Schreiben scrollt die Vorschau mit.
 * Daneben ab VORSCHAU_AB px: Breite über den Trenner (ziehen oder Pfeiltasten, gemerkt); solange niemand
 * Desktop/Mobil gewählt hat, zeigt sie bei wenig Platz die Handy-Ansicht (lesbar statt stark verkleinert).
 * „Direkt bearbeiten“ (Knopf in beiden Leisten, Standard an, gemerkt): Texte und Fotos in der Vorschau ändern;
 * die Änderungen kommen als `news-direkt` zurück (src/scripts/intern/news/direkt.ts).
 */
import type { DirektNachricht } from './direkt';

export type Geraet = 'computer' | 'handy';
export type Sprache = 'de' | 'en';
/** Wohin ein Klick in der Vorschau springt */
export type Sprungziel = { ziel: 'abschnitt'; i: number } | { ziel: 'titel' | 'kurztext' | 'titelfoto' | 'fakten' | 'frist' | 'kopf' };

export interface Vorschau {
  /** neuen Stand schicken (gebündelt) */
  neu(): void;
  /** Block i (oder Titel, Teaser, Titelbild, Kopf, Eckdaten) in der Vorschau zeigen und markieren */
  zeigen(i: number | 'titel' | 'kurztext' | 'titelfoto' | 'kopf' | 'fakten'): void;
}

/** Breite, in der „Computer“ dargestellt und dann verkleinert wird */
const COMPUTER = 1280;
const HANDY = 390;
/** ab dieser Fensterbreite steht die Vorschau neben dem Formular */
export const VORSCHAU_AB = 1000;
/** schmaler als das (Platz in der Vorschau) zeigt sie von selbst die Handy-Ansicht */
const AUTO_HANDY = 720;
/** Formular und Vorschau mindestens so breit */
const MIN_FORMULAR = 420;
const MIN_VORSCHAU = 360;

export function vorschau(opt: {
  url: string;
  /** aktueller Stand für eine Sprache */
  daten: (lang: Sprache) => unknown;
  springen: (z: Sprungziel) => void;
  /** Änderung aus der Vorschau (Direkt bearbeiten); ein Ergebnis (z. B. gewählter Link) geht an die Vorschau zurück */
  direkt?: (m: DirektNachricht) => void | Promise<unknown>;
}): Vorschau {
  const panel = document.querySelector<HTMLElement>('[data-vp]');
  const dlg = document.querySelector<HTMLDialogElement>('[data-vorschau]');
  const SCHLUESSEL = 'tndd-news-direkt';
  let direktAn = (() => {
    try {
      return localStorage.getItem(SCHLUESSEL) !== 'aus';
    } catch {
      return true;
    }
  })();
  const direktKnoepfe = () => document.querySelectorAll<HTMLButtonElement>('[data-direkt]');
  direktKnoepfe().forEach((b) => {
    b.setAttribute('aria-pressed', String(direktAn));
    b.addEventListener('click', () => {
      direktAn = !direktAn;
      try {
        localStorage.setItem(SCHLUESSEL, direktAn ? 'an' : 'aus');
      } catch {
        /* nur für diese Sitzung */
      }
      direktKnoepfe().forEach((x) => x.setAttribute('aria-pressed', String(direktAn)));
      rahmen.forEach(senden);
    });
  });
  const rahmen: { frame: HTMLIFrameElement; buehne: HTMLElement; root: HTMLElement; geraet: Geraet; gewaehlt: boolean; sprache: Sprache; geladen: boolean; sichtbar: () => boolean; voll: boolean }[] = [];

  function einrichten(root: HTMLElement, sichtbar: () => boolean) {
    const frame = root.querySelector<HTMLIFrameElement>('iframe')!;
    const buehne = frame.parentElement as HTMLElement;
    const r = { frame, buehne, root, geraet: (root.dataset.geraet as Geraet) ?? 'computer', gewaehlt: false, sprache: 'de' as Sprache, geladen: false, sichtbar, voll: root.tagName === 'DIALOG' };
    rahmen.push(r);
    frame.addEventListener('load', () => {
      r.geladen = true;
      senden(r);
    });
    root.querySelectorAll<HTMLButtonElement>('[data-geraet]').forEach((b) =>
      b.addEventListener('click', () => {
        r.gewaehlt = true;
        geraetSetzen(r, b.dataset.geraet === 'handy' ? 'handy' : 'computer');
      }),
    );
    root.querySelectorAll<HTMLButtonElement>('[data-sprache]').forEach((b) =>
      b.addEventListener('click', () => {
        root.querySelectorAll('[data-sprache]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
        r.sprache = b.dataset.sprache === 'en' ? 'en' : 'de';
        senden(r);
      }),
    );
    new ResizeObserver(() => groesse(r)).observe(buehne);
    return r;
  }

  function geraetSetzen(r: (typeof rahmen)[number], g: Geraet) {
    r.root.querySelectorAll<HTMLElement>('button[data-geraet]').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.geraet === g)));
    r.geraet = g;
    r.buehne.dataset.geraet = g;
    groesse(r);
  }

  /** Rahmen in Computer- oder Handybreite darstellen und auf den Platz verkleinern */
  function groesse(r: (typeof rahmen)[number]) {
    // daneben, solange nichts gewählt ist: wenig Platz → Handy-Ansicht (Abstand gegen Hin und Her beim Umschalten)
    if (!r.voll && !r.gewaehlt && r.buehne.clientWidth > 0) {
      const auto: Geraet = r.buehne.clientWidth < AUTO_HANDY - (r.geraet === 'handy' ? 24 : 0) ? 'handy' : 'computer';
      if (auto !== r.geraet) return geraetSetzen(r, auto);
    }
    const platz = r.buehne.clientWidth - (r.geraet === 'handy' ? 24 : 0);
    // im Vollbild so breit wie der Bildschirm (mindestens Desktop-Breite, schmaler wird verkleinert)
    const breite = r.geraet === 'handy' ? HANDY : r.voll ? Math.max(COMPUTER, platz) : COMPUTER;
    const hoehe = r.buehne.clientHeight - (r.geraet === 'handy' ? 24 : 0);
    const s = Math.min(1, platz / breite);
    r.frame.style.width = `${breite}px`;
    r.frame.style.height = `${Math.max(200, hoehe / s)}px`;
    r.frame.style.transform = s < 1 ? `scale(${s})` : '';
  }

  function senden(r: (typeof rahmen)[number]) {
    if (!r.geladen || !r.sichtbar()) return;
    r.frame.contentWindow?.postMessage({ typ: 'news-vorschau', lang: r.sprache, beitrag: opt.daten(r.sprache), direkt: direktAn }, location.origin);
  }

  const laden = (r: (typeof rahmen)[number]) => {
    if (!r.frame.src) r.frame.src = opt.url;
    groesse(r);
  };

  // neben dem Editor
  const seite = panel ? einrichten(panel, () => !panel.hidden && getComputedStyle(panel).display !== 'none') : null;
  if (panel && seite) {
    const mq = matchMedia(`(min-width: ${VORSCHAU_AB}px)`);
    const an = () => {
      try {
        return localStorage.getItem('tndd-news-vorschau') !== 'aus';
      } catch {
        return true;
      }
    };
    const layout = document.querySelector<HTMLElement>('[data-layout]');
    const schalter = document.querySelector<HTMLButtonElement>('[data-vp-schalter]');
    const trenner = document.querySelector<HTMLElement>('[data-vp-trenner]');
    if (layout && trenner) trennerEinrichten(layout, trenner);
    const anwenden = () => {
      const zeigen = mq.matches && an();
      layout?.classList.toggle('mit-vorschau', zeigen);
      panel.hidden = !zeigen;
      if (trenner) trenner.hidden = !zeigen;
      if (schalter) {
        // schmal: der Knopf öffnet die Vorschau groß
        schalter.textContent = !mq.matches ? 'Vorschau' : zeigen ? 'Vorschau aus' : 'Vorschau an';
        if (mq.matches) schalter.setAttribute('aria-pressed', String(zeigen));
        else schalter.removeAttribute('aria-pressed');
      }
      if (zeigen) {
        laden(seite);
        senden(seite);
      }
    };
    schalter?.addEventListener('click', () => {
      if (!mq.matches) return grossOeffnen();
      try {
        localStorage.setItem('tndd-news-vorschau', an() ? 'aus' : 'an');
      } catch {
        /* nur für diese Sitzung */
      }
      anwenden();
    });
    mq.addEventListener('change', anwenden);
    anwenden();
  }

  /** Trenner zwischen Formular und Vorschau: Breite der Vorschau ziehen (oder Pfeiltasten), im Browser gemerkt */
  function trennerEinrichten(layout: HTMLElement, trenner: HTMLElement) {
    const KEY = 'tndd-news-vorschau-breite';
    // gemerkt als Anteil an der Fläche, damit es auch nach dem Ändern der Fenstergröße passt
    let anteil = (() => {
      try {
        const v = Number(localStorage.getItem(KEY));
        return v > 0.15 && v < 0.85 ? v : 0.5;
      } catch {
        return 0.5;
      }
    })();
    const setzen = (a: number, merken = false) => {
      const gesamt = layout.clientWidth || innerWidth;
      const px = Math.min(gesamt - MIN_FORMULAR, Math.max(MIN_VORSCHAU, a * gesamt));
      anteil = px / gesamt;
      layout.style.setProperty('--vp-breite', `${Math.round(px)}px`);
      trenner.setAttribute('aria-valuenow', String(Math.round(anteil * 100)));
      if (merken) {
        try {
          localStorage.setItem(KEY, anteil.toFixed(3));
        } catch {
          /* nur für diese Sitzung */
        }
      }
    };
    trenner.setAttribute('aria-valuemin', '15');
    trenner.setAttribute('aria-valuemax', '85');
    setzen(anteil);
    new ResizeObserver(() => setzen(anteil)).observe(layout);
    trenner.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      trenner.setPointerCapture(e.pointerId);
      layout.classList.add('is-zieht');
      trenner.classList.add('is-zieht');
      const rechts = layout.getBoundingClientRect().right;
      const zieh = (ev: PointerEvent) => setzen((rechts - ev.clientX) / layout.clientWidth);
      const los = () => {
        trenner.removeEventListener('pointermove', zieh);
        layout.classList.remove('is-zieht');
        trenner.classList.remove('is-zieht');
        setzen(anteil, true);
      };
      trenner.addEventListener('pointermove', zieh);
      trenner.addEventListener('pointerup', los, { once: true });
      trenner.addEventListener('pointercancel', los, { once: true });
    });
    trenner.addEventListener('dblclick', () => setzen(0.5, true));
    trenner.addEventListener('keydown', (e) => {
      const schritt = e.key === 'ArrowLeft' ? 0.04 : e.key === 'ArrowRight' ? -0.04 : 0;
      if (e.key === 'Home') setzen(0.85, true);
      else if (e.key === 'End') setzen(0.15, true);
      else if (schritt) setzen(anteil + schritt, true);
      else return;
      e.preventDefault();
    });
  }

  // Vollbild
  function grossOeffnen() {
    if (!dlg || !gross) return;
    dlg.showModal();
    // echtes Vollbild (ohne Leisten des Browsers), wo erlaubt; sonst bleibt es beim Dialog über die ganze Seite
    dlg.requestFullscreen?.().catch(() => {});
    laden(gross);
    senden(gross);
  }
  const gross = dlg ? einrichten(dlg, () => dlg.open) : null;
  if (dlg) {
    document.querySelectorAll<HTMLButtonElement>('[data-preview-open]').forEach((b) => b.addEventListener('click', grossOeffnen));
    dlg.querySelector('[data-vorschau-zu]')?.addEventListener('click', () => dlg.close());
    dlg.addEventListener('close', () => {
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    });
    document.addEventListener('fullscreenchange', () => gross && groesse(gross));
  }

  // Klick in der Vorschau → Editor
  addEventListener('message', (e) => {
    if (e.origin === location.origin && e.data?.typ === 'news-direkt') {
      const m = e.data as DirektNachricht;
      const r = opt.direkt?.(m);
      if (r && 'id' in m) void r.then((daten) => (e.source as Window | null)?.postMessage({ typ: 'news-antwort', id: m.id, daten }, location.origin));
      return;
    }
    if (e.origin !== location.origin || e.data?.typ !== 'news-springen') return;
    if (dlg?.open) dlg.close();
    opt.springen(e.data.ziel === 'abschnitt' ? { ziel: 'abschnitt', i: Number(e.data.i) } : { ziel: e.data.ziel });
  });

  let timer = 0;
  return {
    neu() {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => rahmen.forEach(senden), 250);
    },
    zeigen(i) {
      if (seite?.geladen && seite.sichtbar()) seite.frame.contentWindow?.postMessage(typeof i === 'number' ? { typ: 'news-zeigen', i } : { typ: 'news-zeigen', ziel: i }, location.origin);
    },
  };
}

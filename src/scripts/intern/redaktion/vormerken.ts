/**
 * „Website bearbeiten“: Vorgemerktes aus den Formularen der Seitenleiste. Statt gleich zu speichern, merkt das
 * Formular seine Dateien hier vor; gespeichert wird alles zusammen mit „Alles speichern“ oben (ein Commit mit Texten,
 * Abschnitten, Fotos, Listen und allen Formularen).
 *
 * Der Vormerker liegt im Fenster des Editors (window.sbVormerken). Die Seiten in der Seitenleiste (gleiche Herkunft)
 * benutzen ihn über starten() (seite.ts): Ihre Verbindung (api) liest dann den vorgemerkten Stand und „speichert“
 * nur vor – so zeigt ein Formular beim zweiten Öffnen schon die vorgemerkten Werte, und Verschieben/Ausblenden setzt
 * auf ihnen auf.
 *
 * Nach dem Speichern gilt der eigene Stand noch eine Weile weiter (Prüfsumme selbst gerechnet): GitHub liefert direkt
 * nach einem Commit mitunter noch den alten Stand, und die nächste Speicherung meldete sonst „inzwischen geändert“.
 */
import type { Aenderung, Api, Stand } from './api';

interface Datei {
  text?: string;
  base64?: string;
  loeschen?: boolean;
  /** Stand auf GitHub vor dem ersten Vormerken (null = Datei ist neu) */
  alt?: string | null;
  /** Prüfsumme des vorgemerkten Stands (nur hier gültig) */
  sha: string;
}
interface Nach {
  text?: string;
  loeschen?: boolean;
  sha: string;
  zeit: number;
}

export interface Vormerker {
  /** Anzahl vorgemerkter Speicherungen (je Formular, gleiche Beschreibung nur einmal) */
  zahl(): number;
  /** Beschreibungen, z. B. „Format „POP UP“ geändert“ */
  schritte(): string[];
  /** Verbindung, die den vorgemerkten Stand liest und beim Speichern nur vormerkt */
  api(a: Api): Api;
  /** Stand mit den vorgemerkten Dateien */
  standUeber(s: Stand): Stand;
  /** alles Vorgemerkte und die eigenen Änderungen in einem Commit speichern (mit der echten Verbindung) */
  festschreiben(a: Api, nachricht: (schritte: string[]) => string, eigene: Aenderung[]): Promise<{ commit: string } | null>;
  verwerfen(): void;
  /** wird nach jedem Vormerken aufgerufen */
  beiAenderung(fn: () => void): void;
}

const NACH_MS = 5 * 60_000;

/** Prüfsumme wie GitHub (Blob-SHA) über Bytes */
async function blobShaBytes(inhalt: Uint8Array): Promise<string> {
  const kopf = new TextEncoder().encode(`blob ${inhalt.length}\0`);
  const alles = new Uint8Array(kopf.length + inhalt.length);
  alles.set(kopf);
  alles.set(inhalt, kopf.length);
  const h = new Uint8Array(await crypto.subtle.digest('SHA-1', alles));
  return [...h].map((x) => x.toString(16).padStart(2, '0')).join('');
}
const bytes64 = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
const text64 = (t: string) => {
  let s = '';
  for (const b of new TextEncoder().encode(t)) s += String.fromCharCode(b);
  return btoa(s);
};

export function vormerker(): Vormerker {
  const dateien = new Map<string, Datei>();
  const nach = new Map<string, Nach>();
  let schritte: string[] = [];
  let zaehler = 0;
  const hoerer: (() => void)[] = [];
  const melden = () => hoerer.forEach((fn) => fn());
  const nachGilt = (p: string) => {
    const n = nach.get(p);
    if (n && Date.now() - n.zeit > NACH_MS) nach.delete(p);
    return nach.get(p);
  };

  function vormerken(nachricht: string, aenderungen: Aenderung[]) {
    for (const a of aenderungen) {
      const p = String(a.pfad);
      const vorher = dateien.get(p);
      // Stand auf GitHub: vom ersten Vormerken; sonst, was das Formular gelesen hat
      const alt = vorher ? vorher.alt : a.alt === undefined ? undefined : a.alt === null ? null : String(a.alt);
      // erst neu angelegt, dann gelöscht: nichts zu speichern
      if (a.loeschen && vorher && vorher.alt === null) {
        dateien.delete(p);
        continue;
      }
      dateien.set(p, {
        ...(a.loeschen ? { loeschen: true } : a.base64 !== undefined ? { base64: String(a.base64) } : { text: String(a.text ?? '') }),
        alt,
        sha: `vorgemerkt-${++zaehler}`,
      });
    }
    schritte.push(String(nachricht));
    melden();
  }

  const standUeber = (s: Stand): Stand => {
    const liste = new Map(s.dateien.map((d) => [d.pfad, { ...d }]));
    for (const [p, n] of [...nach]) {
      const d = liste.get(p);
      // GitHub ist nachgezogen (oder es ist zu lange her): wieder den echten Stand nehmen
      if ((n.loeschen ? !d : d?.sha === n.sha) || !nachGilt(p)) {
        nach.delete(p);
        continue;
      }
      if (n.loeschen) liste.delete(p);
      else liste.set(p, { pfad: p, sha: n.sha, groesse: n.text?.length ?? d?.groesse ?? 1 });
    }
    for (const [p, v] of dateien) {
      if (v.loeschen) liste.delete(p);
      else liste.set(p, { pfad: p, sha: v.sha, groesse: (v.text ?? v.base64 ?? '').length || 1 });
    }
    return { ...s, dateien: [...liste.values()] };
  };

  return {
    zahl: () => new Set(schritte).size,
    schritte: () => [...new Set(schritte)],
    standUeber,
    api(a: Api): Api {
      return {
        ...a,
        stand: async () => standUeber(await a.stand()),
        async lesen(pfade: string[]) {
          const eigen = (p: string) => dateien.has(p) || (!!nachGilt(p) && nach.get(p)!.text !== undefined);
          const roh = pfade.filter((p) => !eigen(p));
          const r = roh.length ? await a.lesen(roh) : { head: '', dateien: {} };
          const out: Record<string, { sha: string; text: string } | null> = { ...r.dateien };
          for (const p of pfade) {
            const v = dateien.get(p);
            if (v) out[p] = v.loeschen || v.text === undefined ? null : { sha: v.sha, text: v.text };
            else if (eigen(p)) out[p] = { sha: nach.get(p)!.sha, text: nach.get(p)!.text! };
            else if (nachGilt(p)?.loeschen) out[p] = null;
          }
          return { head: r.head, dateien: out };
        },
        async datei(pfad: string) {
          const v = dateien.get(pfad);
          if (v?.base64 !== undefined) return { sha: v.sha, base64: v.base64 };
          if (v?.text !== undefined) return { sha: v.sha, base64: text64(v.text) };
          return a.datei(pfad);
        },
        async speichern(nachricht: string, aenderungen: Aenderung[]) {
          vormerken(nachricht, aenderungen);
          return { commit: '', url: '' };
        },
      };
    },
    async festschreiben(a, nachricht, eigene) {
      const alle = new Map<string, Aenderung>();
      for (const [p, v] of dateien) alle.set(p, { pfad: p, ...(v.loeschen ? { loeschen: true } : v.base64 !== undefined ? { base64: v.base64 } : { text: v.text }), alt: v.alt });
      // eigene Änderungen (gelesen über den vorgemerkten Stand) ersetzen den Inhalt, der Stand auf GitHub bleibt
      for (const e of eigene) {
        const v = dateien.get(e.pfad);
        alle.set(e.pfad, v ? { ...e, alt: v.alt } : e);
      }
      if (!alle.size) return null;
      const liste = [...alle.values()];
      const { commit } = await a.speichern(nachricht([...new Set(schritte)]), liste);
      const zeit = Date.now();
      for (const x of liste) {
        if (x.loeschen) nach.set(x.pfad, { loeschen: true, sha: '', zeit });
        else if (x.text !== undefined) nach.set(x.pfad, { text: x.text, sha: await blobShaBytes(new TextEncoder().encode(x.text)), zeit });
        else if (x.base64 !== undefined) nach.set(x.pfad, { sha: await blobShaBytes(bytes64(x.base64)), zeit });
      }
      dateien.clear();
      schritte = [];
      melden();
      return { commit };
    },
    verwerfen() {
      dateien.clear();
      schritte = [];
      melden();
    },
    beiAenderung(fn) {
      hoerer.push(fn);
    },
  };
}

/** Vormerker des Editors, wenn diese Seite in seiner Seitenleiste läuft (sonst null: gleich speichern) */
export function vormerkerOben(): Vormerker | null {
  if (typeof document === 'undefined' || !document.documentElement.hasAttribute('data-eingebettet') || window.parent === window) return null;
  try {
    return ((window.parent as unknown as { sbVormerken?: Vormerker }).sbVormerken ?? null);
  } catch {
    return null;
  }
}

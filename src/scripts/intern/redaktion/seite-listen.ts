/**
 * „Website bearbeiten“: Einträge einer Liste direkt auf der Seite verschieben, ausblenden und löschen
 * (seite-inhalte.ts zeigt die Werkzeuge). Vorgemerkt wird hier nur, was sich ändert; gespeichert wird zusammen mit
 * den Texten über „Speichern“ oben – erst dann werden die Dateien frisch gelesen und geschrieben (opsAenderungen).
 *
 * Schlüssel der Einträge: „<bereich>|<id>“ wie data-sb-inhalt auf der Seite.
 */
import type { Aenderung } from './api';
import type { Bereich } from './bereiche';
import { dateiPfad, enPfad, listeSchreiben, mdSchreiben, sortiert, type Daten, type Eintrag, type Geladen } from './daten';

export interface ListenOps {
  /** neue Reihenfolge je Bereich: alle Kennungen, in der gewünschten Folge */
  reihe: Record<string, string[]>;
  /** Schlüssel → ausgeblendet (true) bzw. wieder angezeigt (false) */
  aus: Record<string, boolean>;
  /** Schlüssel der Einträge, die beim Speichern gelöscht werden */
  weg: string[];
}
export const keineOps = (): ListenOps => ({ reihe: {}, aus: {}, weg: [] });
export const opsZahl = (o: ListenOps) => Object.keys(o.reihe).length + Object.keys(o.aus).length + o.weg.length;
/** Bereiche, die die Ops betreffen */
export const opsBereiche = (o: ListenOps) =>
  [...new Set([...Object.keys(o.reihe), ...[...Object.keys(o.aus), ...o.weg].map((k) => k.split('|')[0])])];
/** zwei Stände übereinander (später gewinnt; gelöscht bleibt gelöscht) */
export const opsMischen = (a: ListenOps, b: ListenOps): ListenOps => ({
  reihe: { ...a.reihe, ...b.reihe },
  aus: { ...a.aus, ...b.aus },
  weg: [...new Set([...a.weg, ...b.weg])],
});

/** Reihenfolge lässt sich von Hand ändern (Personen, Partner …; Formate über das Feld „order“) */
export const sortierbar = (b: Bereich) => (b.art === 'liste' && b.sortierung === 'hand') || (b.art === 'ordner' && b.sortierung === 'order');

/** Reihenfolge der Einträge, wie die Website sie zeigt (Kennungen) */
export function ordnung(b: Bereich, es: Eintrag[]): string[] {
  if (b.art === 'ordner' && b.sortierung === 'order') return [...es].sort((x, y) => (x.data.order ?? 99) - (y.data.order ?? 99)).map((e) => e.id);
  return sortiert(b, es).map((e) => e.id);
}

/** „Auf der Website anzeigen“ setzen (Feld „sichtbar“, bei Terminen und älteren News „draft“ umgekehrt) */
export function sichtbarSetzen(b: Bereich, data: Daten, an: boolean): Daten {
  const f = b.felder.find((x) => x.typ === 'sichtbar');
  if (!f || f.typ !== 'sichtbar') return data;
  const out = { ...data };
  // Standard (sichtbar) steht nicht in der Datei
  if (an) delete out[f.key];
  else out[f.key] = !!f.umgekehrt;
  return out;
}

/** Dateien eines Bereichs mit den vorgemerkten Änderungen (g frisch gelesen) */
export function opsAenderungen(g: Geladen, ops: ListenOps): Aenderung[] {
  const b = g.bereich;
  const vorn = `${b.id}|`;
  const weg = new Set(ops.weg.filter((k) => k.startsWith(vorn)).map((k) => k.slice(vorn.length)));
  const aus = new Map(Object.entries(ops.aus).filter(([k]) => k.startsWith(vorn)).map(([k, v]) => [k.slice(vorn.length), v]));
  const reihe = ops.reihe[b.id];
  const nach = new Map(g.eintraege.map((e) => [e.id, e]));
  // Einträge, die es inzwischen neu gibt, bleiben in ihrer Folge hinten
  const geordnet = (ids: string[]) =>
    reihe ? ids.map((id, i) => ({ id, r: reihe.includes(id) ? reihe.indexOf(id) : 1e6 + i })).sort((x, y) => x.r - y.r).map((x) => x.id) : ids;
  const mit = (e: Eintrag): Eintrag => (aus.has(e.id) ? { ...e, data: sichtbarSetzen(b, e.data, !aus.get(e.id)) } : e);
  const bleiben = geordnet(ordnung(b, g.eintraege).filter((id) => !weg.has(id))).map((id) => mit(nach.get(id)!));

  if (b.art === 'liste') {
    const alt = g.quellen.get(b.datei);
    if (!alt) return [];
    // Datei in ihrer bisherigen Folge, wenn die Reihenfolge nicht geändert wurde
    const liste = reihe ? bleiben : g.eintraege.filter((e) => !weg.has(e.id)).map(mit);
    const text = listeSchreiben(alt.text, sortiert(b, liste));
    return text === alt.text ? [] : [{ pfad: b.datei, text, alt: alt.sha }];
  }
  if (b.art !== 'ordner') return [];
  const out: Aenderung[] = [];
  for (const id of weg) {
    if (!nach.has(id)) continue;
    const pfad = dateiPfad(b, id);
    out.push({ pfad, loeschen: true, alt: g.quellen.get(pfad)?.sha });
    const ep = enPfad(b, id);
    if (ep && g.quellen.has(ep)) out.push({ pfad: ep, loeschen: true, alt: g.quellen.get(ep)!.sha });
  }
  bleiben.forEach((e, i) => {
    let data = e.data;
    if (reihe && b.sortierung === 'order' && data.order !== i + 1) data = { ...data, order: i + 1 };
    if (JSON.stringify(data) === JSON.stringify(nach.get(e.id)!.data)) return;
    const pfad = dateiPfad(b, e.id);
    const alt = g.quellen.get(pfad);
    if (alt) out.push({ pfad, text: mdSchreiben(alt.text, data, e.body ?? ''), alt: alt.sha });
  });
  return out;
}

/**
 * Nur im Testlauf auf GitHub (src/lib/testlauf.ts): ein Termin, der immer in der Zukunft liegt – in 7 Tagen, eine
 * Kopie des letzten Trainings aus den Dateien mit verschobenem Datum. Nur einer und nur Training, denn die Tests des
 * Tanzkalenders zählen mit fester Uhr die Termine der Dateien (z. B. „2 Termine ab heute“ in Bühne).
 * Der Testlauf lädt die Termine aus Intern → Kalender nicht; ohne diese Kopie liefen die Termin-Dateien aus und alle
 * Tests, die einen kommenden Termin brauchen (Startseite, Terminfilter, Liste ohne JavaScript), schlügen fehl.
 * Auf der echten Website erscheinen sie nie.
 */
import type { Termin } from './content';

const TAGE = { Training: 7 } as const;

/** „JJJJ-MM-TT“ plus n Tage */
const plusTage = (datum: string, n: number) => {
  const d = new Date(`${datum}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const tageZwischen = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);

export function testTermine(termine: Termin[], jetzt = new Date()): Termin[] {
  const heute = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(jetzt);
  return Object.entries(TAGE).flatMap(([kategorie, n]) => {
    const vorlage = termine.filter((t) => t.data.category === kategorie).at(-1);
    if (!vorlage) return [];
    const { start, end } = vorlage.data;
    const datum = plusTage(heute, n);
    const verschoben = (wert: string) => plusTage(datum, tageZwischen(start.slice(0, 10), wert.slice(0, 10))) + wert.slice(10);
    const id = `${datum}-${vorlage.id.replace(/^\d{4}-\d{2}-\d{2}-/, '')}`;
    return [{ ...vorlage, id, data: { ...vorlage.data, start: verschoben(start), end: end ? verschoben(end) : undefined } } as Termin];
  });
}

/**
 * Feedback der Mitglieder (Intern → Feedback): Arten und Status wie in der Tabelle `feedback`
 * (Migration 20261208000000_feedback.sql), mit Namen auf Deutsch und Englisch. Gilt für die Seite
 * (src/views/intern/FeedbackView.astro) und das Skript (src/scripts/intern/feedback.ts).
 */
import type { Lang } from './i18n';

export const ARTEN = {
  fehler: { de: 'Fehler', en: 'Bug' },
  idee: { de: 'Idee', en: 'Idea' },
  frage: { de: 'Frage', en: 'Question' },
  lob: { de: 'Lob', en: 'Praise' },
} as const;

export const STATUS = {
  neu: { de: 'Neu', en: 'New' },
  in_arbeit: { de: 'In Arbeit', en: 'In progress' },
  erledigt: { de: 'Erledigt', en: 'Done' },
  nicht_geplant: { de: 'Nicht geplant', en: 'Not planned' },
} as const;

export type Art = keyof typeof ARTEN;
export type Status = keyof typeof STATUS;

/** [Wert, Name] in der Reihenfolge der Auswahl */
export const liste = <K extends string>(o: Record<K, { de: string; en: string }>, lang: Lang): [K, string][] =>
  (Object.keys(o) as K[]).map((k) => [k, o[k][lang]]);

export interface Rueckmeldung {
  id: string;
  person: string;
  art: Art;
  seite: string;
  text: string;
  foto: string | null;
  status: Status;
  antwort: string;
  beantwortet_am: string | null;
  created_at: string;
}

/**
 * Mitgliedschaft und Mitgliedsausweis (Intern → Mein Status, Migration 20261022000000_mitgliedschaft.sql).
 * Dieselbe Regel steht in der Datenbank (privat.ausweis_stand(), Migration 20261225000000_ausweis_frist.sql) und in
 * der Funktion für Google Wallet (supabase/functions/ausweis).
 */

/** Zeile der Tabelle mitgliedschaften */
export interface Mitgliedschaft {
  person: string;
  nummer: string | null;
  art: string;
  seit: string | null;
  /** letztes Jahr, für das der Beitrag bezahlt ist */
  bezahlt_bis: number | null;
  bezahlt_am: string | null;
  /** Ende der Mitgliedschaft (Austritt) */
  ende: string | null;
  pruefcode: string;
  updated_at?: string;
}

export type Status = 'aktiv' | 'offen' | 'abgelaufen';

/** Bis wann der Jahresbeitrag bezahlt sein soll (Monat-Tag); so lange gilt der Ausweis des Vorjahres weiter */
export const BEITRAG_FAELLIG = '03-31';

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

type Stand = Pick<Mitgliedschaft, 'bezahlt_bis' | 'ende'>;

export function status(m: Stand, heute = new Date()): Status {
  if (m.ende && m.ende < iso(heute)) return 'abgelaufen';
  if (m.bezahlt_bis != null && m.bezahlt_bis >= heute.getFullYear()) return 'aktiv';
  return inFrist(m, heute) ? 'aktiv' : 'offen';
}

/** Übergangsfrist: Beitrag für das Vorjahr bezahlt, der neue ist noch nicht fällig; der Ausweis gilt weiter */
export function inFrist(m: Stand, heute = new Date()): boolean {
  const jahr = heute.getFullYear();
  return !(m.ende && m.ende < iso(heute)) && m.bezahlt_bis === jahr - 1 && iso(heute) <= `${jahr}-${BEITRAG_FAELLIG}`;
}

/** Gültig bis: 31.12. des bezahlten Jahres, danach Ende der Übergangsfrist; ein früheres Ende der Mitgliedschaft geht vor */
export function gueltigBis(m: Stand, heute = new Date()): string | null {
  if (m.bezahlt_bis == null || (m.ende && m.ende < iso(heute))) return m.ende;
  const bis = m.bezahlt_bis >= heute.getFullYear() ? `${m.bezahlt_bis}-12-31` : `${m.bezahlt_bis + 1}-${BEITRAG_FAELLIG}`;
  return m.ende && m.ende < bis ? m.ende : bis;
}

/** Jahr, das der Ausweis zeigt: laufendes Jahr, in der Übergangsfrist das bezahlte, nach dem Ende das letzte der Mitgliedschaft */
export function ausweisJahr(m: Stand, heute = new Date()): number {
  if (inFrist(m, heute)) return heute.getFullYear() - 1;
  if (status(m, heute) === 'abgelaufen') return Number((gueltigBis(m, heute) ?? iso(heute)).slice(0, 4));
  return heute.getFullYear();
}

/** Englische Namen der Arten, die Intern → Mitglieder vorschlägt (freie Eingaben bleiben, wie sie sind) */
const ART_EN: Record<string, string> = {
  'Ordentliches Mitglied': 'Full member',
  Tanzschaffende: 'Dance professional',
  Fördermitglied: 'Supporting member',
  Ehrenmitglied: 'Honorary member',
};
/** „Ordentliches Mitglied · Tanzschaffende“ → „Full member · Dance professional“ */
export const artName = (art: string, sprache: 'de' | 'en' = 'de') =>
  sprache === 'en' ? art.split(' · ').map((teil) => ART_EN[teil] ?? teil).join(' · ') : art;

/** Datumsangaben; `locale` 'en-GB' für die englischen Seiten */
const fmt = (o: Intl.DateTimeFormatOptions, locale: string) => new Intl.DateTimeFormat(locale, { ...o, timeZone: 'UTC' });
const datum = (s: string) => new Date(`${s.slice(0, 10)}T00:00:00Z`);
/** 31.12.2026 (en: 31/12/2026) */
export const kurz = (s: string, locale = 'de-DE') => fmt({ day: '2-digit', month: '2-digit', year: 'numeric' }, locale).format(datum(s));
/** 31. Dezember 2026 (en: 31 December 2026) */
export const lang = (s: string, locale = 'de-DE') => fmt({ day: 'numeric', month: 'long', year: 'numeric' }, locale).format(datum(s));
/** März 2019 (en: March 2019) */
export const monat = (s: string, locale = 'de-DE') => fmt({ month: 'long', year: 'numeric' }, locale).format(datum(s));

/** Adresse der öffentlichen Prüfseite für den QR-Code */
export function pruefUrl(code: string, origin = location.origin): string {
  const base = import.meta.env.BASE_URL.replace(/\/?$/, '/');
  return `${origin}${base}mitglied/pruefen/?c=${encodeURIComponent(code)}`;
}

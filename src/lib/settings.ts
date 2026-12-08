/**
 * Vereinsdaten aus src/settings/verein.json – zentral gepflegt (auch über das CMS).
 * Das Schema bricht den Build ab, wenn Pflichtangaben fehlen.
 * Englische Texte stehen im Block "en" und überschreiben die deutschen.
 */
import { z } from 'astro/zod';
import raw from '../settings/verein.json';
import type { Lang } from './i18n';
import { nurSichtbare, sichtbareWorte } from './sichtbar';

/**
 * Listeneinträge mit „Auf der Website anzeigen“ (Redaktion): ausgeblendete fallen hier schon heraus
 * (src/lib/sichtbar.ts). Wortlisten: Text oder { text, sichtbar: false }.
 */
const sichtbar = z.boolean().default(true);
const sichtbareListe = <T extends z.ZodRawShape>(form: T) => z.array(z.object({ ...form, sichtbar })).transform((l) => nurSichtbare(l));
const worte = z.array(z.union([z.string(), z.object({ text: z.string(), sichtbar })])).transform((l) => sichtbareWorte(l));

const stat = { value: z.string(), label: z.string() };

const schema = z.object({
  name: z.string(),
  legalName: z.string(),
  claim: z.string(),
  description: z.string(),
  founded: z.number(),
  address: z.object({ street: z.string(), zip: z.string(), city: z.string() }),
  phone: z.string(),
  emails: z.object({ kontakt: z.email(), vorstand: z.email(), datenschutz: z.email() }),
  register: z.object({
    court: z.string(),
    number: z.string(),
    representatives: z.string(),
    representationNote: z.string(),
    contentResponsible: z.string(),
    taxNote: z.string(),
  }),
  social: z.object({ instagram: z.string(), telegram: z.string() }),
  stats: sichtbareListe(stat),
  training: z.object({
    rhythm: z.string(), rhythmNote: z.string(), fee: z.string(), feeNote: z.string(),
    place: z.string(), placeAddress: z.string(),
  }),
  membership: z.object({ fee: z.string(), feeNote: z.string(), applicationPdf: z.string(), statutesPdf: z.string() }),
  map: z.object({ lat: z.number(), lon: z.number(), note: z.string().optional() }),
  press: z.object({
    contact: z.string(),
    role: z.string(),
    /** Profil der Person (Kürzel aus „Personen“ oder freigegebenes Mitgliederprofil): Foto und Link von dort */
    person: z.string().default(''),
    /** eigenes Porträt, Dateiname in src/assets/personen/ (geht vor dem Foto aus dem Profil) */
    photo: z.string().default(''),
    /** eigene Adresse der Pressestelle (leer = Kontaktadresse) */
    email: z.union([z.email(), z.literal('')]).default(''),
  }),
  partners: worte,
  funders: sichtbareListe({
      name: z.string(),
      name_en: z.string().optional(),
      url: z.url(),
      /** Dateiname in src/assets/foerderer/ (leer = Name als Text) */
      logo: z.string(),
      /** Anzeigehöhe des Logos in px (Logos haben sehr unterschiedliche Formate) */
      height: z.number().min(24).max(120).default(48),
      /** Pflicht-Förderhinweis als Text (wird unter den Logos ausgegeben) */
      notice: z.string().optional(),
      notice_en: z.string().optional(),
      note: z.string().optional(),
  }),
  funders_note: z.string().optional(),
  fundingText: z.string(),
  analytics: z.object({ provider: z.enum(['', 'matomo', 'plausible']), url: z.string(), siteId: z.string(), note: z.string().optional() }),
  newsletter: z.object({ action: z.string(), note: z.string().optional() }),
  taxExemption: z.object({
    purpose: z.string(),
    purpose_en: z.string(),
    office: z.string(),
    taxNumber: z.string(),
    noticeDate: z.string(),
    period: z.string(),
  }),
  donation: z.object({
    accountHolder: z.string(),
    /** leer lassen, solange es keine Spendenverbindung gibt */
    iban: z.string(),
    bic: z.string(),
    bank: z.string(),
    reference: z.string().max(140),
    onlineUrl: z.string(),
    onlineProvider: z.string(),
    /** „Deine Spende wird Bewegung“: Formate (Kürzel aus src/content/formate/) mit eigener Zeile und eigenem Text */
    formate: z
      .array(z.object({ format: z.string(), meta: z.string(), meta_en: z.string().optional(), text: z.string(), text_en: z.string().optional(), sichtbar }))
      .max(6)
      .transform((l) => nurSichtbare(l)),
    note: z.string().optional(),
  }),
  en: z
    .object({
      claim: z.string(),
      description: z.string(),
      stats: sichtbareListe(stat),
      fundingText: z.string(),
      training: z.object({ rhythmNote: z.string(), feeNote: z.string() }).partial(),
      membership: z.object({ fee: z.string(), feeNote: z.string() }).partial(),
      register: z.object({ representationNote: z.string(), taxNote: z.string() }).partial(),
      press: z.object({ role: z.string() }).partial(),
      partners: worte,
      donation: z.object({ reference: z.string().max(140) }).partial(),
    })
    .partial(),
});

export const verein = schema.parse(raw);
export type Verein = typeof verein;

/** Vereinsdaten in der gewünschten Sprache (englische Felder überschreiben deutsche). */
export function getVerein(lang: Lang): Verein {
  if (lang === 'de' || !verein.en) return verein;
  const en = verein.en;
  return {
    ...verein,
    claim: en.claim ?? verein.claim,
    description: en.description ?? verein.description,
    stats: en.stats ?? verein.stats,
    fundingText: en.fundingText ?? verein.fundingText,
    partners: en.partners ?? verein.partners,
    training: { ...verein.training, ...en.training },
    membership: { ...verein.membership, ...en.membership },
    register: { ...verein.register, ...en.register },
    press: { ...verein.press, ...en.press },
    funders: verein.funders.map((f) => ({ ...f, name: f.name_en || f.name, notice: f.notice_en || f.notice })),
    donation: {
      ...verein.donation,
      ...en.donation,
      formate: verein.donation.formate.map((f) => ({ ...f, meta: f.meta_en || f.meta, text: f.text_en || f.text })),
    },
    taxExemption: { ...verein.taxExemption, purpose: verein.taxExemption.purpose_en },
  };
}

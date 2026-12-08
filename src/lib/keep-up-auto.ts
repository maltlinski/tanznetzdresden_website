/**
 * KEEP UP · Dozent:innen aus den Mitgliederprofilen: Wer in Mein Profil „Ich gebe Training“ ankreuzt und ein
 * öffentliches, freigegebenes Profil hat, erscheint auf /profitraining/ und im internen KEEP UP-Plan – ohne
 * Eintrag der Redaktion. Ein Eintrag unter Website-Inhalte → Dozent:innen (dozentinnen.yaml) geht vor:
 * eigener Schwerpunkt und Text, eigene Stelle im Mosaik, Ausblenden mit „sichtbar: false“.
 * Ohne astro:-Importe, damit die Tests die Regeln direkt prüfen können.
 */

export interface TrainingsProfil {
  id: string;
  name: string;
  tags: string[];
  profession?: string;
  profession_en?: string;
  pitch?: string;
  pitch_en?: string;
  bio?: string;
  bio_en?: string;
  /** im internen Bereich „Ich gebe Training“ angekreuzt */
  gibtTraining?: boolean;
}

/** Länge des Kurztexts auf der Karte (wie „zwei bis drei Sätze“ in dozentinnen.yaml) */
export const TEXT_MAX = 300;

const inSprache = (de: string | undefined, en: string | undefined, lang: 'de' | 'en') => ((lang === 'en' && en?.trim()) || de?.trim() || '');

/** Schwerpunkt im Unterricht: erster Schwerpunkt des Profils, sonst die Tätigkeit */
export function stilAusProfil(p: TrainingsProfil, lang: 'de' | 'en'): string {
  return p.tags.find((x) => x.trim())?.trim() || inSprache(p.profession, p.profession_en, lang);
}

/** Kürzt auf ganze Sätze (oder Wörter mit …), höchstens `max` Zeichen */
export function kuerzen(text: string, max = TEXT_MAX): string {
  const t = text.replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const stueck = t.slice(0, max);
  const satz = Math.max(...['. ', '! ', '? '].map((z) => stueck.lastIndexOf(z)));
  if (satz > max * 0.4) return stueck.slice(0, satz + 1);
  return `${stueck.slice(0, stueck.lastIndexOf(' ')).replace(/[\s,;:–-]+$/, '')} …`;
}

/** Text zum Unterricht: „In einem Satz“, sonst der Anfang der Kurzbio */
export function textAusProfil(p: TrainingsProfil, lang: 'de' | 'en'): string {
  const satz = inSprache(p.pitch, p.pitch_en, lang);
  if (satz) return kuerzen(satz);
  const bio = inSprache(p.bio, p.bio_en, lang).split(/\n\s*\n/)[0] ?? '';
  return kuerzen(bio);
}

/** Profile mit „Ich gebe Training“, die noch keinen Eintrag der Redaktion haben – nach Namen sortiert */
export function automatischeDozentinnen<T extends TrainingsProfil>(profile: T[], eingetragen: Set<string>): T[] {
  return profile
    .filter((p) => p.gibtTraining && !eingetragen.has(p.id))
    .sort((a, b) => a.name.localeCompare(b.name, 'de'));
}

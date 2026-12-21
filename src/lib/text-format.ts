/**
 * Formatierung in Fließtexten aus src/settings/texte.json (Einträge mit `format: true`, z. B. „Text unter der Überschrift“):
 * **fett**, *kursiv* und [Linktext](Adresse). Mehr nicht – Überschriften und Knöpfe bleiben ohne, damit das Design gleich
 * bleibt. Die Redaktion setzt die Formatierung im Editor „Website bearbeiten“ mit den Knöpfen F, K und Link.
 *
 * Auf der Website: `fliesstext(text)` aus src/lib/texte.ts (mit `set:html`), alles andere wird maskiert – auch spitze Klammern, eigenes HTML
 * kommt so nie auf die Seite. Adressen nur `https://`, `http://`, `mailto:` oder eine Seite der Website (`/termine/`).
 */
export type Teil =
  | { art: 'text'; text: string }
  | { art: 'fett' | 'kursiv'; text: string }
  | { art: 'link'; text: string; adresse: string };

const MUSTER = /\[([^\]\n]+)\]\(([^)\s]+)\)|\*\*([^*\n]+?)\*\*|\*([^*\n]+?)\*/g;

/** Text in Stücke zerlegen (Fett, Kursiv, Link, Rest) */
export function formatTeile(text: string): Teil[] {
  const out: Teil[] = [];
  let i = 0;
  for (const m of text.matchAll(MUSTER)) {
    if (m.index! > i) out.push({ art: 'text', text: text.slice(i, m.index) });
    if (m[1] !== undefined) out.push({ art: 'link', text: m[1], adresse: m[2] });
    else if (m[3] !== undefined) out.push({ art: 'fett', text: m[3] });
    else out.push({ art: 'kursiv', text: m[4] });
    i = m.index! + m[0].length;
  }
  if (i < text.length) out.push({ art: 'text', text: text.slice(i) });
  return out;
}

/** Text ohne Formatierung, wie er auf der Website zu lesen ist */
export const ohneFormat = (text: string) => formatTeile(text).map((t) => t.text).join('');

/** erlaubte Adresse für einen Link im Text */
export const adresseOk = (a: string) => /^(https?:\/\/[^\s<>"]+|mailto:[^\s<>"]+@[^\s<>"]+|\/[^\s<>"]*)$/i.test(a) && !/^\/\//.test(a);

/** Fehler in der Formatierung (für die Prüfung beim Speichern), sonst null */
export function formatPruefen(text: string): string | null {
  const falsch = formatTeile(text).find((t) => t.art === 'link' && !adresseOk(t.adresse));
  if (falsch && falsch.art === 'link') return `Link „${falsch.text}“: Bitte eine Adresse mit https:// oder eine Seite der Website wie /termine/.`;
  return null;
}

const maske = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * HTML für die Website (und die Vorschau im Editor). `link` macht aus einer Seite der Website ihre Adresse
 * (die Website kann unter einem Unterpfad laufen). Ungültige Adressen werden zu Text. Ohne Imports, damit auch die
 * Regeln für Texte (texte-regeln.ts) es ohne Build nutzen können.
 */
export function formatHtml(text: string, link: (adresse: string) => string): string {
  return formatTeile(text)
    .map((t) => {
      if (t.art === 'fett') return `<strong>${maske(t.text)}</strong>`;
      if (t.art === 'kursiv') return `<em>${maske(t.text)}</em>`;
      if (t.art === 'link') {
        if (!adresseOk(t.adresse)) return maske(t.text);
        const extern = /^https?:/i.test(t.adresse);
        return `<a class="text-link" href="${maske(t.adresse.startsWith('/') ? link(t.adresse) : t.adresse)}"${extern ? ' rel="noopener"' : ''}>${maske(t.text)}</a>`;
      }
      return maske(t.text);
    })
    .join('');
}

/**
 * Eigenes HTML in Texten erkennen, Notizen (<!-- … -->) und Tags sicher entfernen. Ohne Importe.
 * Dieselben Regeln wie `textPruefen` in supabase/functions/inhalte/index.ts (dort kopiert, weil die Funktion eine
 * einzige Datei bleibt); tests/sicherheit.spec.ts vergleicht beide.
 */

/** Notiz, wie der Browser sie liest: `<!-->` ist schon zu Ende, `--!>` beendet sie auch */
const NOTIZ = /<!--(?!-?>)[\s\S]*?--!?>/g;
/** Anfang eines Tags, auch unvollständig oder ohne Leerzeichen (`<svg/onload=…>`); „a < b“ und „<3“ sind Text */
const TAG = /<[a-z/!?]/i;

/** Text ohne Notizen; das Leerzeichen verhindert, dass die Reste daneben zusammen ein neues Tag ergeben */
export const ohneNotizen = (text: string) => text.replace(NOTIZ, ' ');

export const hatEigenesHtml = (text: string) => TAG.test(ohneNotizen(text));

/** Nur der Text aus HTML; wiederholt, bis kein Tag mehr übrig ist (`<b<i>>` ergäbe sonst wieder eins) */
export function ohneTags(html: string): string {
  let vorher: string;
  do {
    vorher = html;
    html = html.replace(/<[^>]+>/g, '');
  } while (html !== vorher);
  return html;
}

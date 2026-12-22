/**
 * Adresse aus Daten der Seite für `href` und `src` im Browser: nur http(s), mailto und eigene Dateien (blob, Vorschau),
 * nie „javascript:“. Alles andere wird „#“. Relative Adressen bleiben, wie sie sind.
 */
export function sichereAdresse(adresse: string): string {
  try {
    if (!/^(https?|mailto|blob):$/.test(new URL(adresse, 'https://tanznetzdresden.de/').protocol)) return '#';
  } catch {
    return '#';
  }
  return adresse.replace(/[<>"]/g, encodeURIComponent);
}

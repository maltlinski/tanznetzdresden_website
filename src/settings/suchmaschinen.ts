/**
 * Ist die Website für Suchmaschinen sichtbar? Bis zum Livegang nicht: Solange hier `false` steht, trägt jede Seite
 * „noindex, nofollow“ (src/layouts/Base.astro) – unter jeder Adresse, unter der sie liegt (github.io, Cloudflare,
 * später tanznetzdresden.de). Zum Livegang auf `true` setzen (docs/livegang.md, Abschnitt Technik).
 *
 * robots.txt bleibt offen: Sperrte sie Suchmaschinen aus, könnten sie den Hinweis auf den Seiten nicht lesen, und
 * schon aufgenommene Seiten blieben im Index.
 */
export const suchmaschinen = false;

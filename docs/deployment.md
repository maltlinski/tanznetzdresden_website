# Veröffentlichen

Die Website ist statisch (HTML, CSS, JS) und läuft auf jedem Webspace.

## GitHub Pages (eingerichtet)

`.github/workflows/deploy.yml` baut bei jedem Push auf `main` und jede Nacht neu.

Einmalig: *Settings → Pages → Build and deployment → Source: **GitHub Actions***.

Danach ist die Seite unter `https://<user>.github.io/<repo>/` erreichbar. Unterpfad und Adresse erkennt der
Workflow selbst.

**Eigene Domain:** In *Settings → Pages → Custom domain* `tanznetzdresden.de` eintragen und beim Domain-Anbieter die
DNS-Einträge setzen (siehe GitHub-Hilfe). Dann die Actions-Variablen `SITE_URL=https://tanznetzdresden.de` und
`BASE_PATH=/` anlegen.

## Cloudflare Pages (im Test, neben GitHub Pages)

`.github/workflows/deploy-cloudflare.yml` („Deploy (Cloudflare)“, von Hand im Repository angelegt – die Claude-App darf keine Workflows schreiben) baut zu denselben Zeitpunkten wie GitHub Pages,
diesmal ohne Unterpfad, und lädt den Ordner `dist/` mit `wrangler` zu Cloudflare hoch. Das Projekt legt der erste Lauf
selbst an. Ohne die Zugangsdaten unten lädt der Workflow nichts hoch und meldet nur einen Hinweis.

Einmalig:

1. Cloudflare-Konto; die **Account ID** steht im Dashboard unter *Workers & Pages* rechts.
2. *My Profile → API Tokens → Create Token → Custom token*, Berechtigung *Account → Cloudflare Pages → Edit*.
3. GitHub → *Settings → Secrets and variables → Actions*: Secret `CLOUDFLARE_API_TOKEN`, Variable (oder Secret)
   `CLOUDFLARE_ACCOUNT_ID`.
4. Supabase → *Authentication → URL Configuration → Redirect URLs*: `https://tanznetzdresden.pages.dev/**`
   (sonst funktionieren Anmelde- und Passwort-Links dort nicht).

Optional als Variablen: `CLOUDFLARE_PROJECT` (Name des Projekts, Standard `tanznetzdresden`) und
`CLOUDFLARE_SITE_URL` (Adresse der Website, Standard `https://tanznetzdresden.pages.dev`). Vergibt Cloudflare eine
andere Testadresse (der Name ist schon belegt), steht sie im Projekt – dann `CLOUDFLARE_SITE_URL` darauf setzen.
Solange die Adresse auf `.pages.dev` endet, bekommt jede Seite `X-Robots-Tag: noindex` (keine doppelte Seite bei
Google). Die Server-Header stehen in `cloudflare/_headers`; die Content-Security-Policy kommt nach dem Testen dazu.

**Umzug der Domain:** tanznetzdresden.de im Cloudflare-Projekt unter *Custom domains* eintragen (für die Adresse ohne
„www“ muss die Domain meist mit ihren Nameservern zu Cloudflare); `CLOUDFLARE_SITE_URL=https://tanznetzdresden.de`;
in Supabase die Redirect URLs, die Site URL und das Secret `SITE_URL` (Funktionen `einladen` und `erinnerungen`) anpassen; Cloudflare in
`src/content/seiten/datenschutz.md` unter „Hosting“ eintragen und den Vertrag zur Auftragsverarbeitung im Dashboard
abschließen; danach „Deploy (GitHub Pages)“ abschalten.

## Fotos aus Supabase

Beim Bauen holt Astro die Fotos aus Supabase Storage (Porträts, Galerien, News) und legt verkleinerte Fassungen in die
Website; Besucher:innen laden nichts von Supabase. Bis Dezember 2026 hat jeder Build jedes Foto mehrfach geladen, rund
90 MB. Bei zwei Websites und mehreren Builds am Tag war so das Limit „Cached Egress“ des Free Plan (5 GB im Monat)
erreicht. Seitdem gilt:

- `scripts/foto-speicher.mjs` lädt jedes Foto höchstens einmal und legt es in `.cache/supabase-fotos/`.
- Beide Deploy-Workflows heben diesen Ordner zwischen den Builds auf (Schritt „Fotos aus Supabase vom letzten Build“).
- Voraussetzung: Fotos im Speicher nie überschreiben, jeder Upload bekommt einen neuen Dateinamen (`upsert: false`).
- Gelöschte und ersetzte Fotos entfernt der nächste Build aus dem Ordner; alte Stände löscht GitHub nach 7 Tagen.

Prüfen: Im Log des Deploy-Laufs steht „… Fotos aus Supabase, davon … neu geladen“, der Verbrauch unter
Supabase → *Usage → Cached Egress*.

## Datenschutz-Hinweis zum Hosting

GitHub Pages wird von GitHub Inc. (USA) betrieben. Das ist über das EU-US Data Privacy Framework zulässig, muss aber
in der Datenschutzerklärung stehen. Wer auf Nummer sicher gehen will, hostet in der EU. Das geht ohne Codeänderung:

- **Webspace in Deutschland** (z. B. Uberspace, All-Inkl, Hetzner Webhosting): `npm run build` und den Ordner `dist/`
  hochladen, oder per GitHub Action mit `rsync`/FTP automatisieren.
- **Netlify / Cloudflare Pages / Vercel**: Repository verbinden, Build-Befehl `npm run build`, Ausgabe `dist`.

Den Anbieter dann in `src/content/seiten/datenschutz.md` unter „Hosting“ eintragen.

## Empfohlene Server-Header

Wenn der Hoster es erlaubt (z. B. `_headers` bei Netlify/Cloudflare, `.htaccess` bei Apache):

```
Content-Security-Policy: default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; connect-src 'self' https://*.supabase.co; frame-src https://www.openstreetmap.org https://www.youtube-nocookie.com; font-src 'self'
Referrer-Policy: strict-origin-when-cross-origin
X-Content-Type-Options: nosniff
Permissions-Policy: camera=(), microphone=(), geolocation=()
```

(`/admin/` braucht zusätzlich `https://unpkg.com` und `https://api.github.com`.)

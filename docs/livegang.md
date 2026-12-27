# Checkliste vor dem Livegang

Stand: Oktober 2026. Offene Platzhalter finden: `grep -rn "BITTE" src` (24 Stellen in sieben Dateien, Liste unten).
Vieles lässt sich ohne Code ändern: *Intern → Redaktion → Website-Inhalte* (Verein, Seiten, Termine …) und
*Intern → Redaktion → Texte*. Impressum, Datenschutz und rechtliche Vereinsdaten ändert nur der Vorstand.

## 1. Recht (Vorstand)

- [ ] **Impressum** (*Redaktion → Website-Inhalte → Verein*, Datei `src/settings/verein.json` → `register`):
      Registernummer (`VR …`), Vertretung laut Satzung (einzeln oder gemeinsam), Hinweis zur Gemeinnützigkeit,
      verantwortliche Person nach § 18 MStV. Im Text `src/content/seiten/impressum.md`: Fotonachweis je Bild.
- [ ] **Datenschutzerklärung** (`src/content/seiten/datenschutz.md` + `en/`): Der Text ist ein Muster. Ergänzen:
      Hoster und Löschfrist der Logfiles, Newsletter-Dienst, ggf. Statistik. Neu seit dem Muster und zu erwähnen:
      Supabase (interner Bereich, Profile, Fotos, Mitgliedschaften, Open Calls, E-Mail-Versand der Einladungen und
      Erinnerungen), GitHub Pages,
      optional Google Wallet (nur wenn eingeschaltet, Entwurf in docs/intern.md). Bitte prüfen lassen, z. B. über den Dachverband oder eine
      Datenschutzberatung für Vereine.
- [ ] **Auftragsverarbeitungsverträge** (Art. 28 DSGVO) mit Hoster, Supabase (DPA im Dashboard bei den
      Organisationseinstellungen) und Newsletter-Dienst abschließen. Supabase-Projekt in der Region EU (Frankfurt) prüfen.
- [ ] **Barrierefreiheitserklärung** (`src/content/seiten/barrierefreiheit.md`): Stelle `[BITTE PRÜFEN]` klären.
- [ ] **Englische Rechtstexte** (`src/content/seiten/en/`) nach jeder Änderung der deutschen mitziehen.
- [ ] **Gestaltung**: Vereinbarung zwischen Malte Leonard Herz und dem Verein über die Nutzung der Gestaltung
  (wofür, ob der Verein ändern darf, was nach einem Wechsel gilt, Nennung). Die Website nennt die Gestaltung im Fuß
  und im Impressum (`src/settings/gestaltung.ts`), die Rechte stehen in `LICENSE`.
- [ ] **Bildrechte**: für alle Fotos auf der Website geklärt, Nachweise in der Mediathek (*Intern → Medien*) eingetragen.
- [ ] Postfächer `kontakt@` und `vorstand@tanznetzdresden.de` gibt es und jemand liest sie (`verein.json` → `emails`).

## 2. Förderer (Vorstand, mit den Zuwendungsbescheiden)

Gepflegt unter *Redaktion → Website-Inhalte → Verein → Förderer* (Logo hochladen, Pflichttext eintragen).
Maßgeblich ist immer der Wortlaut im jeweiligen Bescheid bzw. dessen Anlage zur Öffentlichkeitsarbeit.

- [ ] **Welche Förderungen laufen noch?** Nur zeigen, was aktuell gefördert wird oder laut Bescheid weiter genannt
      werden muss. NEUSTART KULTUR (über den Dachverband Tanz, Programme DIS-TANZEN u. a.) lief 2020–2023 und ist
      entfernt; den Eintrag „Dachverband Tanz“ ebenfalls entfernen, wenn keine Nennungspflicht mehr besteht.
- [x] **BKM**: Logo „Der Beauftragte der Bundesregierung für Kultur und Medien“ (seit 2025, Wolfram Weimer) liegt
      als `src/assets/foerderer/bkm.svg` vor (Web-Fassung farbig, unverändert, nur der weiße Rand abgeschnitten –
      den Schutzraum gibt der Förderer-Streifen im Fuß). Verlinkt auf kulturstaatsminister.de.
- [ ] **Landeshauptstadt Dresden, Amt für Kultur und Denkmalschutz**: offizielles Förderlogo und ggf. Pflichttext
      beim Amt anfragen (kultur-denkmalschutz@dresden.de); das jetzige Logo ist aus der Förderer-Grafik ausgeschnitten.
- [ ] **Kulturstiftung des Freistaates Sachsen**: Logodatei und Pflichttext laut Bescheid prüfen (der jetzige Text
      „… mitfinanziert durch Steuermittel auf der Grundlage des vom Sächsischen Landtag beschlossenen Haushaltes“
      ist der übliche Wortlaut).
- [ ] Größen: Förderlogos etwa so groß wie das eigene Logo, keins dominiert (*Förderer → Höhe des Logos*).

## 3. Vereinsdaten und Geld (Vorstand)

- [x] **Mitgliedsbeitrag** (ab 40 €, Organisationen ab 80 €, Beitragsordnung vom 08.09.2020) und **Satzung**
      (`public/downloads/satzung.pdf`, Fassung vom 07.05.2020 von der alten Website; § 4 sieht Fördermitglieder vor).
      Ändert sich etwas: *Redaktion → Website-Inhalte → Verein*, Beträge am Antrag unter *Texte → Mitglied werden*.
- [ ] **Mitgliederregister verbinden** ([mitgliederregister.md](mitgliederregister.md)), damit Anträge von selbst in der
      Mitgliederliste landen und die Zahlungsmail kommt.
- [ ] **Spenden** (`verein.json` → `donation`): Die IBAN ist eingetragen, Bankverbindung und GiroCode erscheinen.
      BIC und Name der Bank bei Bedarf ergänzen (für Überweisungen im SEPA-Raum nicht nötig).
      Texte zu den Formaten (`donation.formate`) und die Zusage „fließt vollständig dorthin“ abstimmen.
- [ ] **Freistellungsbescheid** (`verein.json` → `taxExemption`: Finanzamt, Steuernummer, Datum, Zeitraum). Ohne ihn
      ist der vereinfachte Spendennachweis (`/spenden/nachweis/`) ungültig und der Hinweis auf die
      Gemeinnützigkeit erscheint nicht.
- [ ] **Transparenz-Seite** (`src/content/seiten/transparenz.md` + `en/`): Tätigkeitsbericht, Personal,
      Mittelherkunft und -verwendung des letzten Jahres, Mitgliedschaften in Verbänden. Jährlich aktualisieren.
- [ ] Optional Online-Spende (z. B. betterplace) – externer Dienst, braucht dann Einwilligung und Datenschutztext.

## 4. Inhalte (Presse und Vorstand)

- [ ] **Termine**: Platzhalter aus dem Entwurf durch echte ersetzen (*Intern → Kalender*), alte löschen.
- [ ] **Orte** (*Kooperationen → Orte*): Adressen prüfen und ergänzen (TENZA, Palucca, Semperoper, Staatsoperette,
  HELLERAU fehlen noch). Der Tanzkalender zeigt sie unter dem Ort eines Termins.
- [ ] **Alte Beiträge** (WordPress, docs/news.md#alte-beiträge-aus-wordpress): Bericht `docs/wordpress-import.md`
      durchsehen (Rubriken, Fristen, Hinweise), Bildbeschreibungen der wichtigsten Titelbilder ergänzen. **Bilder und
      PDFs übernehmen, solange die alte Website noch läuft** – danach gibt es sie nicht mehr.
- [ ] **Archiv der Formate** (docs/formate.md): `npm run archiv:laden` – Plakate und PDFs des Tanzkalenders und den
      Pressespiegel LINIE 08 übernehmen, **solange die alte Website noch läuft**. Links im Archiv prüfen.
- [ ] **Formate**: Eckdaten (Projektleitung, Orte) und Termine mit „Gehört zum Format“ prüfen.
- [ ] **KEEP UP**: Dozent:innen einplanen, Beschreibungen anstoßen (*Intern → Kalender*, *Meine Trainings*).
- [ ] **Fotos**: Formate *Welttanztag* und *Bodies & Textiles* nutzen fremde Fotos – eigene ergänzen.
- [ ] **Kooperationen** (`src/content/kooperation/`): Partnerliste und Rollen mit den Partnern abstimmen,
      Koordinaten der Orte prüfen, Website-Links ergänzen.
- [ ] **Texte** (*Intern → Redaktion → Texte*, Textbuch zum Durchlesen): einmal komplett gegenlesen, Englisch prüfen.
- [ ] **Leichte Sprache**: von Prüfer:innen aus der Zielgruppe gegenlesen lassen.
- [ ] **Newsletter**: Dienst wählen und `verein.json` → `newsletter.action` eintragen (sonst Anmeldung per E-Mail).
- [ ] Telegram-Link für KEEP UP (`verein.json` → `social.telegram`, leer = ausgeblendet), Koordinaten der Karte
      (`verein.json` → `map`).

## 5. Technik

**Website**

- [ ] **Für Suchmaschinen sichtbar machen:** In `src/settings/suchmaschinen.ts` `suchmaschinen = true` setzen. Bis
      dahin trägt jede Seite „noindex, nofollow“ und erscheint bei keiner Suchmaschine.
- [ ] Domain und HTTPS (docs/deployment.md); die Adresse kommt aus `SITE_URL` bzw. `astro.config.mjs`.
      Beim Umzug der Domain leiten die alten Beitragsadressen (`/<beitrag>/`) automatisch auf `/news/<beitrag>/`
      weiter (`src/content/news/weiterleitungen.json`).
- [ ] **Workflow von Hand übernehmen**: `.github/workflows/deploy.yml` reagiert noch nicht auf `news-updated`. Die
      Fassung aus `docs/github-workflows/deploy.yml` hineinkopieren (docs/github-workflows/README.md), sonst
      erscheinen News aus dem internen Bereich erst nachts.
- [ ] Statistik: entscheiden, ob und welche (Matomo cookielos / Plausible), `verein.json` → `analytics`,
      Datenschutz-Abschnitt anpassen.
- [ ] Demo-Ansicht (Beispielprofile) gilt nur im eigenen Browser; vor Screenshots und Pressebildern mit `?demo=0` aus.
- [ ] Optional: CMS unter `/admin/` für Admins (docs/inhalte.md). Für alle anderen reicht der interne Bereich.

**Supabase** (docs/intern.md)

- [ ] **Alle Migrationen** aus `supabase/migrations/` der Reihe nach im SQL-Editor ausgeführt
      (bis `20261225000000_ausweis_frist.sql`: Ausweis gilt bis 31. März weiter; davor `20261224100000_absichern.sql`: sichert Neues von selbst ab, `20261224000000_training_ausbau.sql`: Training mit Höchstzahl, Anwesenheit und Mails, `20261223100000_advisor.sql`: öffentliche Ansichten nur lesbar, `20261223000000_kleine_fotos.sql`,
      `20261222000000_training_anmeldung.sql`: Anmeldung zum Training, `20261208000000_feedback.sql`:
      Feedback der Mitglieder, `20261123000000_pruefung.sql`: Telefonnummer
      privat, freigegebene Fotos geschützt, KEEP UP-Uhrzeit).
- [ ] **`supabase/pruefen.sql`** im SQL-Editor ausgeführt: überall „ok“ (prüft die Zugriffsregeln, nimmt alles zurück).
- [ ] *Authentication*: Selbst-Registrierung aus, Site URL gesetzt, **Redirect URLs** `…/intern/**` und
      `…/en/intern/**`.
- [ ] **E-Mails** (*Authentication → Emails*): Vorlagen für Einladung, Login-Link und Passwort auf Deutsch (und
      Englisch, Beispiel in docs/intern.md), eigener SMTP-Server für mehr als ein paar Mails pro Stunde.
- [ ] **Funktionen** (*Edge Functions*) angelegt und Secrets eingetragen:
  - [ ] `inhalte` – Redaktion, Texte, Neubau der Website (`GITHUB_TOKEN`, `GITHUB_REPO`; docs/redaktion.md).
        Nach jeder Änderung an `supabase/functions/inhalte/index.ts` neu einspielen (zuletzt: Schutz der
        Rechtstexte für Nicht-Vorstand).
  - [ ] `einladen` – Mitglieder einladen (`SITE_URL`; docs/intern.md → „Mitglieder einladen“).
  - [ ] optional `erinnerungen` – Fristen der Open Calls und Anmeldung zum Training per Mail (SMTP-Secrets, täglicher
        Cron, dann `erinnerungen: true` und `trainingMails: true` in `src/settings/supabase.ts`; docs/open-calls.md,
        docs/keep-up.md).
  - [ ] optional `ausweis` – Google Wallet (`AUSWEISE_URL`, `AUSWEISE_SCHLUESSEL` aus der Ausweistabelle, dann `wallet: true`
        in `src/settings/supabase.ts`; docs/intern.md → „Google Wallet“).
  - [ ] optional `ausweis-apple` – Apple Wallet, braucht ein Apple-Entwicklerkonto (docs/intern.md → „Apple Wallet“).
- [ ] Ersten Vorstand im *Table Editor → profiles* ernennen, danach alles unter *Intern → Mitglieder*.

**Einmal mit echten Personen durchspielen**

- [ ] Einladen (*Intern → Mitglieder*), Mail kommt an, Passwort festlegen, auch eine englische Einladung.
- [ ] Mitgliedschaft anlegen, Beitrag buchen, Ausweis als PDF, QR-Code auf `/mitglied/pruefen/` prüfen.
- [ ] Profil mit Foto ausfüllen, öffentlich schalten, unter *Redaktion → Freigaben* freigeben, erscheint unter Netzwerk.
- [ ] News: Rolle „Presse“ vergeben, Testbeitrag schreiben, veröffentlichen, zurückziehen (Website baut neu).
- [ ] Texte: einen Text ändern und zurückholen; mit Rolle Presse darf „Rechtliches“ nicht änderbar sein.
- [ ] Open Calls: als Mitglied einen Call melden, als Presse prüfen und freigeben, merken, Kalenderdatei öffnen.
- [ ] KEEP UP: Dozent:in einplanen, Beschreibung schreiben und veröffentlichen, im Kalender auf `/profitraining/` sehen.
- [ ] Training: ohne Konto auf `/profitraining/` anmelden, unter *Intern → Training* in der Liste sehen, wieder abmelden.

## Offene Platzhalter `[BITTE …]` (Stand dieser Liste)

| Datei | Was |
|---|---|
| `src/settings/verein.json` | Registernummer, Vertretung, Gemeinnützigkeit, Mitgliedsbeitrag, Finanzamt, Steuernummer, Datum und Zeitraum des Freistellungsbescheids |
| `src/content/seiten/impressum.md` | Fotonachweis je Bild |
| `src/content/seiten/datenschutz.md` | Hoster und Löschfrist, Newsletter-Dienst, Statistik |
| `src/content/seiten/transparenz.md` | Tätigkeitsbericht, Personal, Einnahmen und Ausgaben, Verbände, Förderungen |
| `src/content/seiten/barrierefreiheit.md` | eine Angabe prüfen |
| `src/views/SpendenView.astro`, `SpendenNachweisView.astro` | kein Eintrag nötig: blenden Angaben mit Platzhalter automatisch aus |
| `src/views/MitgliedView.astro` | kein Eintrag nötig: ohne Mitgliedsbeitrag in `verein.json` zeigt der Kasten keine Zahl |

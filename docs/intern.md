# Interner Bereich einrichten (Supabase)

Der interne Bereich (`/intern/`) nutzt [Supabase](https://supabase.com): Login, Datenbank und Dateiablage.
Die Website bleibt statisch. Der Browser spricht direkt mit Supabase, und **Row Level Security** in der Datenbank
sorgt dafür, dass nur angemeldete Mitglieder:innen Daten sehen. Der öffentliche Schlüssel im Browser allein
öffnet nichts.

## 1. Projekt anlegen (ca. 15 Minuten)

1. Auf supabase.com ein Konto anlegen und ein neues Projekt erstellen. **Region: Central EU (Frankfurt)**.
2. Den Auftragsverarbeitungsvertrag (DPA) im Dashboard unter *Organization → Legal Documents* abschließen.
3. *SQL Editor* öffnen und nacheinander ausführen:
   `supabase/migrations/20261007000000_intern.sql` (Login, Profile, Dokumente),
   `supabase/migrations/20261008000000_oeffentliche_profile.sql` (öffentliche Profile mit Freigabe, Porträts) und
   `supabase/migrations/20261009000000_news.sql` (News-Redaktion, Rolle „Presse“, siehe docs/news.md),
   `supabase/migrations/20261010000000_rollen_im_dashboard.sql` (Rollen auch im Dashboard änderbar),
   `supabase/migrations/20261013000000_freigaben.sql` (Presse gibt Profile frei, neue Fotos warten auf Freigabe),
   `supabase/migrations/20261015000000_news_bilder.sql` (News mit Bildausschnitt und längeren Texten),
   `supabase/migrations/20261016000000_mediathek.sql` (Mediathek der Redaktion, Newsletter-Vormerkung) und
   `supabase/migrations/20261020000000_profil_seite.sql` (Profilseite mit Galerie, Arbeiten und Kontakt, siehe docs/profile.md) und
   `supabase/migrations/20261022000000_mitgliedschaft.sql` (Mitgliedschaft und Mitgliedsausweis, siehe unten „Mein Status“) und
   `supabase/migrations/20261025000000_keepup.sql` (KEEP UP planen und beschreiben, siehe [keep-up.md](keep-up.md)) und
   `supabase/migrations/20261026000000_kalender.sql` (Termine im internen Kalender eintragen, siehe [kalender.md](kalender.md)) und
   `supabase/migrations/20261027000000_open_calls.sql` (Open Calls, siehe [open-calls.md](open-calls.md)) und
   `supabase/migrations/20261028000000_kalender_eintritt.sql` (Eintritt bei Terminen, siehe [kalender.md](kalender.md)),
   danach alle weiteren Dateien im Ordner in der Reihenfolge ihres Datums, darunter
   `supabase/migrations/20261115000000_mitgliedsantraege.sql` (Anträge aus dem Formular „Mitglied werden“, siehe unten),
   `supabase/migrations/20261123000000_pruefung.sql` (Telefonnummer nur für die Person selbst und den
   Vorstand, freigegebene Fotos nicht mehr austauschbar, KEEP UP-Uhrzeit nur „von–bis“),
   `supabase/migrations/20261208000000_feedback.sql` (Feedback der Mitglieder, siehe unten),
   `supabase/migrations/20261222000000_training_anmeldung.sql` (Anmeldung zum Training, siehe [keep-up.md](keep-up.md#anmeldung-zum-training)),
   `supabase/migrations/20261223000000_kleine_fotos.sql` (kleine Porträts im internen Bereich, siehe [profile.md](profile.md#datenbank)),
   `supabase/migrations/20261223100000_advisor.sql` (öffentliche Ansichten nur lesbar, siehe [Supabase-Advisor](#supabase-advisor)),
   `supabase/migrations/20261224000000_training_ausbau.sql` (Training: Höchstzahl, Anwesenheit, Mails, siehe [keep-up.md](keep-up.md#anmeldung-zum-training)),
   `supabase/migrations/20261224100000_absichern.sql` (sichert Neues von selbst ab, siehe [Supabase-Advisor](#supabase-advisor)),
   `supabase/migrations/20261225000000_ausweis_frist.sql` (Mitgliedsausweis gilt nach Neujahr bis 31. März weiter),
   `supabase/migrations/20261226000000_antrag_register.sql` (Mitgliedsantrag mit allen Angaben, Übergabe ans Register, siehe [mitgliederregister.md](mitgliederregister.md)),
   zuletzt `supabase/migrations/20261227000000_funktionspruefung.sql` (Funktionsprüfung im [Adminpanel](#adminpanel)).
   Oben rechts im SQL-Editor muss als Rolle `postgres` stehen. Alle Dateien dürfen erneut ausgeführt werden; nach einer älteren danach auch alle
   jüngeren, sonst gilt wieder der alte Stand.
4. **Danach und nach jeder neuen Migration:** `supabase/pruefen.sql` im SQL-Editor ausführen. Es spielt ein normales
   Mitglied, ein zweites Mitglied und einen Besuch ohne Anmeldung durch und zeigt eine Tabelle; in der Spalte
   „ergebnis“ muss überall „ok“ stehen. Der Lauf nimmt alles wieder zurück. Neue Tabelle mit privaten Daten → dort
   eine Prüfung ergänzen.

### Supabase-Advisor

Der Advisor (Dashboard → *Advisors*) prüft die Datenbank von selbst. Nach `20261223100000_advisor.sql` darf unter
*Security* kein „Critical“ mehr stehen. Die öffentlichen Ansichten `public_*` reichen nur weiter, was die gleichnamige
Ansicht im Schema `privat` auswählt; `privat` nie unter *Settings → API → Exposed schemas* eintragen. Neue
Ansichten, Trigger-Funktionen und Zugriffsregeln sichert die Datenbank seit `20261224100000_absichern.sql` von selbst ab
(Event-Trigger `absichern`, Funktion `privat.absichern()`). Klappt das einmal nicht, meldet es `pruefen.sql`; dann diese
Datei erneut ausführen. Eine neue Ansicht bekommt trotzdem erst mit `grant select … to anon` Leser:innen.

Diese Warnungen „… Can Execute SECURITY DEFINER Function“ bleiben mit Absicht: Website und interner Bereich rufen die
Funktionen auf, und jede gibt nur heraus, was sie soll.

| Funktion | Wer | Warum unbedenklich |
|---|---|---|
| `ausweis_pruefen` | alle | nur mit dem Prüfcode vom Ausweis (zufällige UUID) |
| `mitgliedsantrag_stellen` | alle | legt nur einen Antrag an, höchstens 30 je Stunde und 3 je Adresse am Tag |
| `training_anmelden`, `training_abmelden` | alle | nur an Trainingstagen, höchstens 60 ohne Konto je Stunde; abmelden nur mit eigenem Schlüssel |
| `is_vorstand`, `is_redaktion`, `keepup_ich` | Angemeldete | sagen nur etwas über die eigene Person |
| `member_directory` | Angemeldete | E-Mail und Telefon nur mit Häkchen im Profil |
| `freigabe`, `galerie_freigabe`, `keepup_kontakte` | Angemeldete | prüfen selbst, ob die Person zur Redaktion gehört |
| `funktionspruefung` | Angemeldete | antwortet nur Vorstand und Admin, liest nur, gibt keine Schlüssel oder Personen heraus |
| `foto_freigegeben`, `training_am` | Angemeldete | antworten nur mit Ja oder Nein, gebraucht in den Zugriffsregeln |

„Leaked Password Protection Disabled“ bleibt im kostenlosen Tarif ebenfalls stehen: Den Abgleich mit bekannten
Passwort-Leaks gibt es erst ab dem Pro-Tarif.

## 2. Login konfigurieren

Unter *Authentication*:

- **Sign In / Providers → Email**: aktiv. „Allow new users to sign up“ **ausschalten** (nur Einladungen).
- **URL Configuration → Site URL**: die Website-Adresse, z. B. `https://tanznetzdresden.de`.
  **Redirect URLs**: `https://tanznetzdresden.de/intern/**` und `https://tanznetzdresden.de/en/intern/**` (englische
  Seiten, siehe unten; bei GitHub Pages mit Unterpfad entsprechend).
- **Emails → Templates**: Texte auf Deutsch anpassen. Der Einladungslink sollte auf `/intern/passwort/` führen.
  Empfohlen: Links, die erst auf der Website eingelöst werden. Sonst öffnen Virenscanner mancher Postfächer
  (z. B. Microsoft 365) den Link vorher, und er gilt als „schon benutzt“. Dafür in den Vorlagen den Link ersetzen:
  - *Invite user*: `<a href="{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=invite">…</a>`
  - *Magic link*: `<a href="{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=email">…</a>`
  - *Reset password*: `<a href="{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=recovery">…</a>`

  Die Standardvorlagen (`{{ .ConfirmationURL }}`) funktionieren ebenfalls.
- **SMTP**: Für mehr als ein paar Mails pro Stunde einen eigenen Mailserver eintragen (z. B. vom Webhoster).
- Optional **Attack Protection → CAPTCHA** (z. B. Cloudflare Turnstile) gegen automatisierte Login-Versuche.

## 3. Website verbinden

*Project Settings → API*: `Project URL` und `anon public key` kopieren und in **`src/settings/supabase.ts`**
eintragen (direkt auf GitHub über den Stift bearbeiten). Die Adresse ohne `/rest/v1/` dahinter. Beide Werte sind
öffentlich, die Daten schützt Row Level Security. **Niemals den `service_role`-Schlüssel eintragen.**

Nach dem Speichern baut die Website neu, nach 2–3 Minuten ist der Login aktiv. Für ein Testprojekt lassen sich die
Werte lokal per `.env` (`PUBLIC_SUPABASE_URL`, `PUBLIC_SUPABASE_ANON_KEY`) oder in GitHub als Actions-Variablen
mit denselben Namen überschreiben.

## Wenn es nicht klappt

Zuerst ins [Adminpanel](#adminpanel) schauen: Es nennt je Funktion, was fehlt.

| Was passiert | Ursache und Lösung |
|---|---|
| `/intern/` zeigt „Noch nicht eingerichtet“ | Zugangsdaten fehlen in `src/settings/supabase.ts`, oder der Neubau läuft noch (*Actions*). |
| Anmelden: „Für diese Adresse gibt es kein Konto“ | Person unter *Authentication → Users* einladen. Registrieren geht absichtlich nicht. |
| Link aus der E-Mail: „abgelaufen oder wurde schon benutzt“ | Jeder Link gilt nur einmal und eine Stunde lang (*Authentication → Sign In / Providers → Email → Email OTP Expiration*). Neuen Link über „Passwort vergessen?“ anfordern. Passiert es oft, öffnet ein Virenscanner des Postfachs die Links vorher: Vorlagen mit `token_hash` nutzen (Schritt 2). |
| Link aus der E-Mail führt auf `localhost` oder eine Fehlerseite | *Authentication → URL Configuration*: Site URL und Redirect URLs prüfen (Schritt 2). Bei GitHub Pages: `https://maltlinski.github.io/tanznetzdresden_website/intern/**`. |
| Angemeldet, aber Fehlermeldungen oder leere Listen | Nicht alle Migrationen ausgeführt. Im SQL-Editor der Reihe nach ausführen; meldet eine „already exists“, war sie schon ausgeführt. |
| Table Editor oder SQL-Editor: „Nur der Vorstand kann Rollen ändern.“ | Fünfte Migration `20261013000000_freigaben.sql` (noch einmal) ausführen, dann erneut speichern. Im SQL-Editor oben rechts muss als Rolle `postgres` stehen, nicht ein angemeldetes Mitglied. |
| Freigaben: „Die Datenbank kennt die Freigabe noch nicht“ | Fünfte Migration `20261013000000_freigaben.sql` ausführen. |
| News: „Die Datenbank kennt den Bildausschnitt noch nicht“ oder „Der Text ist zu lang“ | Sechste Migration `20261015000000_news_bilder.sql` ausführen. |
| Medien: „erst speichern, wenn die Migration … ausgeführt ist“, Newsletter-Schalter gesperrt | Siebte Migration `20261016000000_mediathek.sql` ausführen. |
| Mein Profil: „Galerie, Arbeiten und weitere Angaben kommen bald dazu“; Freigaben: „Die Datenbank kennt die Galerie noch nicht“ | Achte Migration `20261020000000_profil_seite.sql` ausführen. |
| Mein Profil: „Neue Fotos gibt die Redaktion frei.“ | Die Seite ist älter als die Datenbank. Seite neu laden. |
| Mein Status zeigt immer „In Vorbereitung“; Mitglieder: „Mitgliedschaften lassen sich pflegen, sobald …“ | Neunte Migration `20261022000000_mitgliedschaft.sql` ausführen, dann unter *Intern → Mitglieder* die Mitgliedschaft eintragen. |
| Kalender: „Termine eintragen geht, sobald die Migration … ausgeführt ist“ | Elfte Migration `20261026000000_kalender.sql` ausführen. |
| Open Calls: „Open Calls gibt es, sobald die Migration … ausgeführt ist“ | Zwölfte Migration `20261027000000_open_calls.sql` ausführen. |
| Kalender: kein Feld „Eintritt“ unter *Mehr Angaben* | Dreizehnte Migration `20261028000000_kalender_eintritt.sql` ausführen. |
| KEEP UP: „Die Tabelle für KEEP UP fehlt noch“ | Zehnte Migration `20261025000000_keepup.sql` ausführen. |
| Dozent:in sieht „Meine Trainings“ nicht | Profiladresse muss genau dem Kürzel in `keep-up/dozentinnen.yaml` entsprechen (oder „Ich gebe Training“ mit öffentlichem Profil angekreuzt sein) und das Profil freigegeben sein; und der Vorstand muss sie eingeplant haben ([keep-up.md](keep-up.md)). |
| Google Wallet: „noch nicht eingerichtet“ | Funktion `ausweis` und ihre Secrets fehlen, siehe „Google Wallet“ unten. |
| „Redaktion“ fehlt im Menü | Rolle ist `mitglied`. Vorstand oder *Table Editor → profiles → role* auf `presse`, `vorstand` oder `admin` setzen. |
| Redaktion: „noch nicht eingerichtet“ | Supabase-Funktion `inhalte` und GitHub-Schlüssel fehlen, siehe [redaktion.md](redaktion.md#einrichten-einmalig-admin). |
| Veröffentlichte News oder freigegebene Profile erscheinen erst am nächsten Morgen | Die Redaktion (Funktion `inhalte` mit GitHub-Schlüssel) ist nicht eingerichtet; sie stößt den Neubau an. Siehe [redaktion.md](redaktion.md#einrichten-einmalig-admin). |

## 4. Mitglieder einladen

**Im internen Bereich (Vorstand):** *Intern → Mitglieder → Neues Mitglied einladen*. Name, E-Mail, Rolle, Sprache
der Einladung und – wenn die Tabelle `mitgliedschaften` da ist – Art und Beginn der Mitgliedschaft eintragen,
„Einladung senden“. Die Person bekommt eine E-Mail, legt über den Link ihr Passwort fest (`/intern/passwort/`, bei
englischer Einladung `/en/intern/passwort/`) und ist drin. Darunter stehen die Einladungen, die noch niemand
angenommen hat: **Erneut senden** (Link abgelaufen, Mail im Spam) oder **Zurücknehmen** (z. B. Tippfehler in der
Adresse). Bestehende Zugänge kann die Funktion nicht löschen.

**Einrichten (einmal):**

1. *Edge Functions → Deploy a new function → Via Editor*, Name `einladen`, Inhalt von
   `supabase/functions/einladen/index.ts` hineinkopieren. „Verify JWT“ eingeschaltet lassen.
   (Oder mit der CLI: `supabase functions deploy einladen --project-ref <projekt>`.)
2. *Edge Functions → Secrets*: `SITE_URL`, z. B. `https://tanznetzdresden.de/` (gibt es schon, wenn Google Wallet
   eingerichtet ist). Den Service-Schlüssel setzt Supabase selbst (`SUPABASE_SERVICE_ROLE_KEY`); er steht nur in der
   Funktion, nie im Repository oder im Browser.
3. *Authentication → URL Configuration → Redirect URLs*: `…/intern/**` und `…/en/intern/**` (siehe Schritt 2).
4. *Authentication → Emails → Invite user*: Text anpassen. Die Sprache der Einladung steht in `.Data.sprache`,
   der Name in `.Data.display_name`, zum Beispiel:

   ```html
   {{ if eq .Data.sprache "en" }}
   <h2>Welcome to TanzNetzDresden</h2>
   <p>Hello {{ .Data.display_name }}, the board has invited you to the members area.</p>
   <p><a href="{{ .ConfirmationURL }}">Set your password</a></p>
   {{ else }}
   <h2>Willkommen im TanzNetzDresden</h2>
   <p>Hallo {{ .Data.display_name }}, der Vorstand hat dich in den internen Bereich eingeladen.</p>
   <p><a href="{{ .ConfirmationURL }}">Passwort festlegen</a></p>
   {{ end }}
   ```

Ohne die Funktion zeigt *Intern → Mitglieder* einen Hinweis. Dann geht es wie bisher über das Dashboard:
*Authentication → Users → Invite user*. Beim ersten Login wird automatisch ein Profil angelegt.

**Ersten Vorstand ernennen:** *Table Editor → profiles* → bei der Person `role` auf `vorstand` oder `admin` setzen
(braucht die vierte Migration, sonst kommt „Nur der Vorstand kann Rollen ändern.“).
Danach vergibt der Vorstand Rollen direkt unter *Intern → Mitglieder*:

| Rolle | darf |
|---|---|
| Mitglied | eigenes Profil, Mitgliederliste, Dokumente lesen, Open Calls merken und melden |
| Presse | zusätzlich die Redaktion: News, Open Calls prüfen und eintragen, Termine, Formate, Profitraining, Personen, Partner, Texte, Profile und Fotos freigeben (docs/redaktion.md) |
| Vorstand | zusätzlich Rollen vergeben, Dokumente hochladen, Redaktion inkl. Impressum, Datenschutz und rechtlicher Vereinsdaten |
| Admin | wie Vorstand (Admin vergeben nur Admins) |

**Mitgliedschaft beendet:** *Authentication → Users* → Person löschen. Das Profil wird mit gelöscht.

### Anträge von der Website

Das Formular auf „Mitglied werden“ (`src/components/MitgliedAntrag.astro`) fragt dasselbe wie das Google-Formular des
Mitgliederregisters und schickt den Antrag an die Supabase-Funktion `mitgliedsantrag_stellen`
(`supabase/migrations/20261226000000_antrag_register.sql`). Der Vorstand sieht offene Anträge unter
*Intern → Mitglieder* im Bereich „Anträge von der Website“: „Einladen“ füllt die Einladung aus, „Löschen“ entfernt
den Antrag. Erledigte Anträge bitte löschen, so steht es in der Datenschutzerklärung.

Ist die Verbindung zum Register eingerichtet ([mitgliederregister.md](mitgliederregister.md)), geht jeder Antrag von
selbst dorthin, und die Zahlungsmail kommt aus dem Register. Der Bereich zeigt dann die Anmeldenummer und den Stand
(„wartet auf Zahlung“ …), und Mitgliedsnummer, Beitrag und Austritt auf den Karten kommen aus dem Register.

Besucher:innen können die Tabelle weder lesen noch direkt beschreiben; die Funktion prüft die Angaben und nimmt
höchstens 30 Anträge je Stunde an. Ist die Migration nicht eingespielt oder Supabase nicht erreichbar, öffnet das
Formular stattdessen eine vorbereitete E-Mail an den Vorstand. Wie viele Anträge offen sind, steht für den
Vorstand als Zahl neben „Mitglieder“ im Menü.

## Feedback

Unter *Intern → Feedback* schicken Mitglieder Rückmeldungen zur Website und zum internen Bereich: Art (Fehler, Idee,
Frage, Lob), Seite, Text und auf Wunsch ein Bildschirmfoto (verkleinert, Bucket `feedback`, nicht öffentlich). Darunter
sehen sie ihre eigenen Rückmeldungen mit Status („Neu“, „In Arbeit“, „Erledigt“, „Nicht geplant“) und der Antwort;
solange eine Rückmeldung „neu“ ist, lässt sie sich zurückziehen. Auf der Website steht für alle Angemeldeten unten
links **„Feedback zu dieser Seite“**; der Knopf öffnet die Seite mit der passenden Auswahl (`?seite=…`,
`src/components/BearbeitenKnopf.astro`).

Presse, Vorstand und Admin sehen auf derselben Seite **alle Rückmeldungen** (Standard: offene), mit Namen, setzen den
Status und antworten. Die Zahl neben „Feedback“ in der Seitenleiste zählt neue Rückmeldungen. Den Text eines Mitglieds
ändert niemand; eine Mail bei neuen Rückmeldungen oder Antworten gibt es noch nicht (bitte regelmäßig nachsehen).

Technik: Tabelle `feedback` und Bucket `feedback` aus `supabase/migrations/20261208000000_feedback.sql` (Mitglieder
sehen nur ihre eigenen, höchstens 20 je Stunde; Prüfungen in `supabase/pruefen.sql`), Seite
`src/views/intern/FeedbackView.astro` (auch englisch), Skript `src/scripts/intern/feedback.ts`, Arten und Status in
`src/lib/feedback.ts`, Tests `tests/feedback.spec.ts`. Ohne die Migration zeigt die Seite „noch nicht eingerichtet“.

## Adminpanel

*Intern → Adminpanel → Funktionen* (`/intern/funktionen/`, nur Vorstand und Admin) prüft beim Öffnen live, ob jede Funktion
der Website läuft. Oben steht das Fazit, darunter je Funktion eine Zeile mit einem Satz und, wo nötig, dem nächsten Schritt.

| Zustand | heißt |
|---|---|
| Läuft | geprüft und in Ordnung |
| Klappt nicht | war eingerichtet und antwortet falsch oder gar nicht |
| Einrichten | ein Schritt fehlt noch (Migration, Supabase-Funktion, Secret, täglicher Lauf) |
| Beachten | läuft, aber etwas fällt auf (z. B. kein Training eingeplant) |
| Aus | Schalter in `src/settings/supabase.ts` steht auf `false` |
| Nicht prüfbar | die Angabe fehlt, meist weil die Migration `20261227000000_funktionspruefung.sql` noch nicht eingespielt ist |

- Die Prüfung verändert nichts: Sie liest, oder sie schickt bewusst unvollständige Angaben, die der Dienst ablehnt, bevor er
  etwas speichert (leerer Mitgliedsantrag, Training am 1.1.2000, Funktion `register` ohne Aktion). **Jetzt abgleichen**
  beim Mitgliederregister ist die Ausnahme: Das ist derselbe Abgleich wie nachts und zeigt, ob die Google-Tabelle antwortet.
- **Bericht kopieren** legt alles als Text in die Zwischenablage, ohne Namen von Mitgliedern, z. B. für die Entwicklung.
- Was die Seite nicht prüft: ob Mails ankommen, ob eine Karte in Google Wallet entsteht, ob GitHub Schreibrechte hat (das
  zeigt die nächste Speicherung) und die Zugriffsregeln im Einzelnen (`supabase/pruefen.sql`). Sie läuft nur, wenn jemand sie
  öffnet; von selbst meldet sie sich nicht.

Technik: Prüfungen in `src/scripts/intern/funktionen.ts`, Seite `src/pages/intern/funktionen/index.astro`, Datenbankfunktion
`funktionspruefung()` für alles, was der Browser nicht sieht (tägliche Läufe, Einträge im Vault nur dem Namen nach,
Schutzregeln), Tests `tests/funktionen.spec.ts`. Neue Funktion → `pruefungen()`; neue Migration → `MIGRATIONEN` (ein Test
erinnert daran).

## Auf Englisch

Die Seiten für Mitglieder gibt es auch auf Englisch unter `/en/intern/`: Anmelden, Mein Status mit Ausweis, Passwort,
Mein Profil, Open Calls, Training, Feedback und KEEP UP (Meine Trainings, Training beschreiben). Wer auf der englischen Website auf „Login“ klickt,
landet dort. Oben in der Seitenleiste schaltet **DE | EN** um; der interne Bereich merkt sich die Wahl im Browser und
öffnet beim nächsten Mal in dieser Sprache.

Redaktion, Kalender, Mitglieder und Dokumente bleiben deutsch (die Links in der englischen Leiste führen dorthin).
Welche Seiten es auf Englisch gibt, steht in `src/lib/intern-sprache.ts`. Die Seiten selbst liegen als Views in
`src/views/intern/`, Texte mit `tr()` (Seite) und `t()` aus `src/scripts/intern/sprache.ts` (Skript).

Nicht übersetzt: E-Mails von Supabase (Einladung, Login-Link; *Emails → Templates*), der Ausweis in Google Wallet
und die Prüfseite `/mitglied/pruefen/`.

## Was wo gespeichert wird

| Daten | Wer sieht es |
|---|---|
| Name, Pronomen, Kurzbio, Website, Instagram, AGs | alle angemeldeten Mitglieder; *Intern → Mitglieder* zeigt je Karte die AGs und filtert nach Arbeitsgruppe (wer ist in welcher Gruppe) |
| E-Mail, Telefon | in der Mitgliederliste nur, wenn die Person es freigibt; das Telefon steht in `profil_privat` (lesen: die Person selbst und der Vorstand), nicht in der für alle lesbaren Tabelle `profiles` |
| `public_listing` | öffentliches Profil gewünscht; erscheint nach Freigabe (`verified`) in der Ansicht `public_profiles` |
| Porträt (Bucket `profilbilder`) | öffentlich; ein neues Foto (`photo_pending`) erscheint erst nach Freigabe – auf der Website nur mit öffentlichem Profil, sonst nur im internen Bereich (Mitgliederliste, Seitenleiste, Ausweis). Freigegebene Fotos lassen sich weder überschreiben noch löschen und neu hochladen (erst austragen, dann löschen) |
| Dokumente (Bucket `intern`) | Lesen: alle Mitglieder · Hochladen/Löschen: Vorstand |
| Rolle | ändern kann nur der Vorstand |
| News (`news_posts`, Bucket `newsbilder`) | Entwürfe: nur Presse/Vorstand/Admin · veröffentlicht: öffentlich über `public_news` |
| Feedback (`feedback`, Bucket `feedback`) | die Person selbst und Presse/Vorstand/Admin; Status und Antwort setzen nur Presse/Vorstand/Admin |

## Mein Status und Mitgliedsausweis

Nach dem Login landen alle auf *Mein Status* (`/intern/`): Ausweis zum Umdrehen, Angaben zur Mitgliedschaft und der
Ausweis als PDF (Druckdialog → „Als PDF speichern“). Der ganze interne Bereich hat denselben Rahmen mit Seitenleiste
(`src/layouts/Intern.astro`); Presse, Vorstand und Admin sehen dort zusätzlich die Redaktion.

**Pflegen (Vorstand):** *Intern → Mitglieder* → auf der Karte „Mitgliedschaft“ aufklappen. Nummer leer lassen, dann
vergibt die Datenbank eine (`TNDD-<Eintrittsjahr>-<laufende Nummer>`). Wenn der Beitrag da ist: „Beitrag <Jahr> bezahlt“.
Austritt: „Mitglied bis“ eintragen.

| Status | wann | was das Mitglied sieht |
|---|---|---|
| aktiv | Beitrag für das laufende Jahr bezahlt | Ausweis, PDF (und Google Wallet) |
| aktiv, Übergangsfrist | Beitrag für das Vorjahr bezahlt, bis 31. März | Ausweis des Vorjahres „gültig bis 31.03.“, dazu Hinweis auf den offenen Beitrag |
| Beitrag offen | sonst | grauer Ausweis mit Stempel, Hinweis mit E-Mail „Zahlungsinfos anfragen“; fällig bis 31. März |
| abgelaufen | „Mitglied bis“ liegt in der Vergangenheit | grauer Ausweis, Hinweis „Mitgliedschaft verlängern“ |

Die Frist steht an drei Stellen und muss überall gleich sein: `BEITRAG_FAELLIG` in `src/lib/mitgliedschaft.ts`,
`privat.ausweis_stand()` in der Datenbank (`20261225000000_ausweis_frist.sql`) und `aktiv()` in der Funktion `ausweis`.

**Prüfen:** Der QR-Code auf der Rückseite führt auf `/mitglied/pruefen/?c=<Prüfcode>`. Die Seite zeigt Name, Nummer,
Art, Status und „gültig bis“, ohne Anmeldung, aber nur mit dem zufälligen Code. Ausweis verloren: im SQL-Editor
`update public.mitgliedschaften set pruefcode = gen_random_uuid() where nummer = 'TNDD-…';` – der alte Code gilt dann
nicht mehr.

### Google Wallet

Die Karten für Google Wallet stellt nur eine Stelle aus: die Google-Tabelle **„TNDD Vereinsausweise“** mit ihrem Skript.
Sie legt Karten an, sperrt sie und gleicht sie jede Nacht mit der Mitgliederliste ab. Die Website ist der Eingang:

```
Mein Status → „Zu Google Wallet hinzufügen“ → Funktion „ausweis“ → Ausweistabelle (Dienst „link“) → Google Wallet
              Anmeldung, Beitrag                Nummer + E-Mail     Karte anlegen oder auffrischen
```

- Jedes Mitglied hat **eine** Karte. Sie bleibt über die Jahre dieselbe und wird von selbst gültig oder ungültig.
- Nummer und E-Mail-Adresse des Kontos müssen in der Ausweistabelle zusammengehören. Sonst gibt es keinen Link: Die Nummern
  der alten Liste und des Registers können sich überschneiden, und niemand soll die Karte einer anderen Person bekommen.
- Der Dienst verschickt nichts. Holt sich jemand die Karte über die Website, steht die Person beim nächsten *Ausweise
  ausstellen und versenden* in der Tabelle trotzdem noch in der Vorschau („Mail fehlt noch“); die Mail schadet nicht.
- Der QR-Code der Karte führt auf die Prüfseite der Tabelle (mit Check-in zum Profitraining), der QR-Code des Ausweises
  auf der Website auf `/mitglied/pruefen/`.

**Einrichten** (der Knopf erscheint erst mit dem letzten Schritt):

1. **Skript:** In „TNDD Vereinsausweise“ *Erweiterungen → Apps Script*, den Inhalt von `55_Ausweise_Dienst` durch
   `google/vereinsausweise/55_Ausweise_Dienst.gs` ersetzen (Fassung 2.5) und prüfen, dass `56_Ausweise_Einstieg` oben
   „Fassung 2.4“ nennt, sonst ebenfalls ersetzen. Speichern, dann *Bereitstellen → Bereitstellungen verwalten → Stift →
   Version: Neue Version*. Die Adresse bleibt gleich.
2. **Schlüssel:** Tabelle neu laden, *Vereinsausweise → Einrichtung → Prüfdienst & Check-in einrichten*, dann
   *Dienstschlüssel anzeigen*. Dort stehen Schlüssel und Adresse (`…/exec`).
3. **Register:** *Einrichtung → Auf das Mitgliederregister umstellen …* Beim ersten Mal entsteht nur ein Probeblatt; dort
   einmal „Zugriff erlauben“. Beim zweiten Mal zeigt der Punkt, welche Karten ungültig würden und ob eine Nummer für zwei
   Personen steht, und stellt erst nach „Ja“ um. Vorher müssen die Mitglieder im Register freigegeben sein. Ohne
   Umstellung gilt eine Karte unabhängig vom Beitrag.
4. **Supabase:** Funktion `supabase/functions/ausweis/index.ts` einspielen (*Edge Functions → Deploy a new function → Via
   Editor*, Name `ausweis`). Unter *Secrets* `AUSWEISE_URL` (Adresse) und `AUSWEISE_SCHLUESSEL` (Dienstschlüssel) eintragen.
   **Den Schlüssel nie ins Repository legen.** Die früheren Secrets `WALLET_…` braucht die Funktion nicht mehr.
5. **Datenschutz:** den Absatz unten prüfen lassen und in `src/content/seiten/datenschutz.md` und `en/datenschutz.md` unter
   „Mitgliederverwaltung“ einfügen.
6. **Einschalten:** `wallet: true` in `src/settings/supabase.ts`. Erst mit der eigenen Karte testen: In der Ausweistabelle
   steht dafür `ausweis.testmodus` auf „ja“ und die eigene Nummer in `ausweis.test_mitglieder`; alle anderen sehen dann „testen
   wir gerade noch“. Danach `ausweis.testmodus` auf „nein“.

Entwurf für den Datenschutz (kein Rechtsrat):

> Den Mitgliedsausweis gibt es auch als Karte für Google Wallet. Dafür übermitteln wir Name, Mitgliedsnummer, Art und Beginn
> der Mitgliedschaft und die Adresse der Prüfseite an Google (Google Ireland Limited). Speicherst du die Karte, liegt sie in
> deinem Google-Konto, und es gilt zusätzlich die Datenschutzerklärung von Google. Das ist freiwillig; der Ausweis im internen
> Bereich und als PDF gilt genauso.

> The membership card is also available for Google Wallet. For this we send your name, membership number, type and start of
> membership and the address of the verification page to Google (Google Ireland Limited). If you save the card, it is stored in
> your Google account and Google's privacy policy applies as well. This is voluntary; the card in the members area and the PDF
> are just as valid.

### Apple Wallet

Vorbereitet und ausgeschaltet (`appleWallet: false`). Eine Karte für Apple Wallet muss mit dem Zertifikat eines
[Apple-Entwicklerkontos](https://developer.apple.com/programs/) unterschrieben sein, sonst nimmt kein iPhone sie an
(99 US-Dollar im Jahr; gemeinnützige Organisationen können eine
[Befreiung](https://developer.apple.com/support/fee-waiver) beantragen).

Googles [pass-converter](https://github.com/google-pay/pass-converter) wandelt Google-Karten in Apple-Karten um, braucht aber
dasselbe Zertifikat und dazu einen eigenen Server, der immer läuft. Deshalb baut die Supabase-Funktion `ausweis-apple` die
Karte selbst, ohne Server und ohne fremde Bibliothek. Sie nimmt die Angaben der Prüfseite, zeigt auf `/mitglied/pruefen/` und
läuft mit dem Beitrag ab. Im neuen Jahr holt sich das Mitglied die nächste Karte, sie ersetzt die alte.

**Einrichten**, sobald es ein Entwicklerkonto gibt:

1. *Certificates, Identifiers & Profiles → Identifiers*: eine **Pass Type ID** anlegen, z. B. `pass.de.tanznetzdresden.ausweis`.
2. Schlüssel und Zertifikat (nicht im Repository-Ordner ausführen, die Dateien danach sicher ablegen):

   ```sh
   openssl req -newkey rsa:2048 -nodes -keyout pass.key -out pass.csr -subj "/CN=TNDD Mitgliedsausweis"
   # pass.csr bei der Pass Type ID unter „Create Certificate“ hochladen, pass.cer herunterladen
   openssl x509 -inform DER -in pass.cer -out pass.pem
   # Zwischenzertifikat „Worldwide Developer Relations - G4“ von https://www.apple.com/certificateauthority/
   openssl x509 -inform DER -in AppleWWDRCAG4.cer -out wwdr.pem
   ```
3. Supabase: Funktion `supabase/functions/ausweis-apple/index.ts` unter dem Namen `ausweis-apple` einspielen und bei ihr
   **„Verify JWT“ ausschalten**: Das iPhone lädt die Karte ohne Anmeldung, die Funktion prüft den unterschriebenen Link selbst.
   Secrets: `APPLE_PASS_TYPE_ID`, `APPLE_TEAM_ID`, `APPLE_ZERTIFIKAT` (pass.pem), `APPLE_SCHLUESSEL` (pass.key), `APPLE_WWDR`
   (wwdr.pem), dazu `SITE_URL`. **Schlüssel und Zertifikate nie ins Repository legen.**
4. `appleWallet: true` in `src/settings/supabase.ts`, dann auf einem echten iPhone testen. Der Knopf erscheint nur dort.
5. Das Zertifikat läuft nach einem Jahr ab: Schritt 2 wiederholen, Secrets ersetzen. Gespeicherte Karten bleiben.

## Open Calls

Ausschreibungen merken, Bewerbungen verfolgen, Calls melden; die Redaktion prüft und trägt ein. Anleitung und
Erinnerungen per Mail: [open-calls.md](open-calls.md).

## Kalender und KEEP UP

Unter *Intern → Kalender* tragen Presse, Vorstand und Admin Termine ein und planen KEEP UP ([kalender.md](kalender.md)),
auch wie der Google Kalender des Vereins das abonniert. Die Dozent:innen beschreiben ihre Trainings unter
*Meine Trainings* ([keep-up.md](keep-up.md)).

## Redaktion

Die Redaktion (*Intern → Redaktion*) braucht zusätzlich die Supabase-Funktion `inhalte` und einen GitHub-Schlüssel.
Einrichtung in [redaktion.md](redaktion.md#einrichten-einmalig-admin).

## Ideen für später

- Interne Termine (Plenum, AG-Treffen) im selben Kalender (`src/components/Kalender.astro`), sichtbar nur für Mitglieder.

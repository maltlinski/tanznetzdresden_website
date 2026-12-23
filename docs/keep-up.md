# KEEP UP · Profitraining planen und beschreiben

Entwürfe: `design/entwuerfe/2026-10-keep-up/` (Intern und Website).

Presse, Vorstand und Admin planen im internen Kalender (*Intern → Kalender*, [kalender.md](kalender.md)), wer wann unterrichtet. Die Dozent:innen beschreiben ihr Training selbst und
veröffentlichen es. Auf `/profitraining/` steht die Beschreibung dann in der Tagesansicht des Kalenders, mit
Schwerpunkten, „Mitbringen“ und einem Bild.

| Wer | Wo | Was |
|---|---|---|
| Presse, Vorstand, Admin | *Intern → Kalender* (Knopf „KEEP UP einplanen“) | Trainingswochen und Workshops einplanen, ändern, löschen; an fehlende Beschreibungen erinnern; jede Beschreibung bearbeiten |
| Dozent:in | *Intern → Meine Trainings* (Gruppe KEEP UP) | eigene Einplanungen sehen, beschreiben, ein Bild hinzufügen, veröffentlichen oder offline nehmen |
| alle | `/profitraining/`, Tanzkalender, Kalender-Abo | Trainingstage und veröffentlichte Beschreibungen |

## Einrichten (einmalig)

1. Im Supabase-SQL-Editor `supabase/migrations/20261025000000_keepup.sql` ausführen (Rolle oben rechts: `postgres`).
   Das legt die Tabelle `keepup_termine`, die öffentliche Ansicht `public_keepup` und den Bilder-Bucket `keepup` an.
2. Damit eine Dozent:in ihre Trainings sieht, braucht sie ein Konto im internen Bereich (*Authentication → Users →
   Invite*). In *Mein Profil* trägt sie als **Adresse** genau ihr Kürzel aus `src/content/keep-up/dozentinnen.yaml` ein
   (z. B. `aurora-fradella`), und die Redaktion gibt das Profil frei (*Redaktion → Freigaben*). Die Freigabe ist die
   Sicherung: Nur ein freigegebenes Profil mit dieser Adresse darf die Trainings bearbeiten.
3. Neue Dozent:innen kommen auf zwei Wegen dazu:
   - **von selbst:** Wer in *Mein Profil* „Ich gebe Training (KEEP UP, Workshops)“ ankreuzt und ein öffentliches,
     freigegebenes Profil hat, erscheint beim nächsten Neubau der Website (spätestens am nächsten Morgen) im Mosaik auf
     `/profitraining/` – hinter den Einträgen der Redaktion, nach Namen – und steht in der Planung zur Auswahl.
     Schwerpunkt = erster Schwerpunkt des Profils (sonst die Tätigkeit), Text = „In einem Satz“ (sonst der Anfang der
     Kurzbio, gekürzt). Regeln in `src/lib/keep-up-auto.ts`. Unter dem Häkchen sagt *Mein Profil*, ob die Person
     erscheint oder was noch fehlt. Die Mitgliederliste filtert mit „Training“ alle, die Training geben.
   - **von der Redaktion:** *Redaktion → Website-Inhalte → Dozent:innen* (Stil, kurzer Text, Platz im Mosaik). Ein
     Eintrag dort geht immer vor – auch für jemanden, der von selbst erschiene; mit „ausgeblendet“ nimmt die Redaktion
     eine Person aus dem Mosaik. Personen aus der Personenliste der Redaktion (ohne eigenes Konto) kommen nur so dazu.

Ohne die Migration zeigen Planung und „Meine Trainings“ einen Hinweis, und die Website nimmt weiter den Plan aus
`src/content/keep-up/wochen.yaml`.

## Planung (im Kalender)

Seit Migration `20261026000000_kalender.sql` dürfen Presse, Vorstand und Admin planen; die Planung ist Teil von
*Intern → Kalender*, neben den übrigen Terminen.

- Pro Woche eine Zeile mit den sieben Tagen (cyan = Profitraining, magenta = Workshop, Rahmen = heute) und rechts den
  Einplanungen mit Status: **Ohne Beschreibung**, **Entwurf**, **Online**, **Änderungen offen**.
- **Training einplanen** oder ein freier Tag öffnet die Schublade: Art, Dozent:in, Woche und Tage, Uhrzeit (nur
  „von–bis“, z. B. 10:00–11:30 – sonst fehlt das Ende im Kalender-Abo; die Datenbank prüft es ab Migration
  20261123000000), Ort und
  eine **Notiz an die Dozent:in** (nur intern sichtbar). Überschneidungen mit einer anderen Einplanung gleicher Art
  werden angezeigt. Löschen fragt einmal nach und lässt sich in der Meldung rückgängig machen.
- **Erinnern:** Termine der nächsten drei Wochen ohne veröffentlichte Beschreibung stehen oben im lila Kasten.
  „Alle erinnern“ öffnet eine vorbereitete Mail im eigenen Mailprogramm (Adressen im Bcc) und merkt sich das Datum.
  Dozent:innen ohne Konto werden genannt; sie erinnert man direkt. Die Website verschickt selbst keine Mails.

## Meine Trainings und Editor (Dozent:in)

- „Meine Trainings“ zeigt anstehende Termine als Karten (mit Notiz vom Vorstand und kleiner Prüfliste) und darunter
  vergangene.
- Im Editor: **Titel** (bis 60 Zeichen), **Kurzbeschreibung** (bis 240 Zeichen, Pflicht zum Veröffentlichen),
  **ausführliche Beschreibung** (Leerzeile = neuer Absatz), **Schwerpunkte** (Vorschläge oder eigene mit Enter),
  **Bitte mitbringen** und **ein Bild** (hochladen, hineinziehen oder aus den Fotos der Website wählen; die
  Bildbeschreibung ist freiwillig). Rechts steht die Vorschau so, wie die Website den Tag zeigt.
- Alles speichert von selbst. **Veröffentlichen** übernimmt den Stand auf die Website und stößt den Neubau an
  (wenige Minuten). Spätere Änderungen bleiben ein Entwurf („Änderungen offen“), bis man erneut veröffentlicht.
  **Offline nehmen** nimmt die Beschreibung von der Website.
- „Von einem früheren Training übernehmen“ kopiert Text und Bild einer älteren Einplanung derselben Person.

## Website

- `src/lib/keep-up.ts` holt beim Build die Ansicht `public_keepup` (Planung und veröffentlichter Text, keine Notizen,
  keine Entwürfe). Eine Woche mit einem Training aus dem internen Bereich ersetzt dieselbe Woche aus `wochen.yaml`.
  Ist Supabase nicht erreichbar, baut die Website nur mit der Datei.
- Die Tagesansicht (`src/components/Kalender.astro`, auf `/profitraining/` mit `breit`) zeigt Uhrzeit und Ort, Name
  und Stil, dann Titel, Kurzbeschreibung, Absätze, Schwerpunkte und „Mitbringen“, rechts das Bild mit Keil. Ohne
  Beschreibung steht der Name da und „Die Beschreibung zu diesem Training folgt.“ (nur bei Einplanungen aus dem
  internen Bereich). Die Pfeile springen zum vorigen und nächsten Termin, auch über den Monat hinaus.
- Die Beschreibungen sind nur auf Deutsch; die englische Seite zeigt sie mit `lang="de"`.

## Anmeldung zum Training

Wer zum Training kommt, kann sich vorher online anmelden. Spontan kommen geht weiter; bezahlt wird bar vor Ort, Beleg
und Kasse laufen wie bisher über das Google-Formular am Eingang.

| Wer | Wo | Was |
|---|---|---|
| Gäste ohne Konto | `/profitraining/`, Kasten neben dem Kalender | Tag wählen, Name (E-Mail freiwillig), anmelden; im selben Browser wieder abmelden |
| Mitglieder | *Intern → Training* oder derselbe Kasten auf der Website | mit einem Tipp an- und abmelden, der Name kommt aus dem Profil |
| Dozent:in | *Intern → Training* | sieht an den eigenen Trainingstagen, wer kommt, und hakt ab, wer da war |
| Presse, Vorstand, Admin | *Intern → Training* | sehen alle Anmeldungen, können sie entfernen und die Anwesenheit abhaken |

- **Einrichten:** `supabase/migrations/20261222000000_training_anmeldung.sql` und danach
  `supabase/migrations/20261224000000_training_ausbau.sql` im SQL-Editor ausführen, dann `supabase/pruefen.sql`, dann die Website neu bauen lassen. Vorher erscheint auf der Website kein Formular, und
  *Intern → Training* sagt, dass die Anmeldung noch nicht eingerichtet ist.
- Am Trainingstag schließt die Anmeldung mit dem Ende des Trainings (`istVorbei()` in `src/lib/keep-up-plan.ts`).
- Anmelden geht nur an Tagen, die unter *Intern → Kalender* als **Training** eingeplant sind. Trainings aus
  `wochen.yaml` und Workshops haben kein Formular (Workshops weiter über Telegram).
- Gespeichert wird der Tag: Wechselt die Dozent:in, bleiben die Anmeldungen stehen. Fällt ein Tag weg, stehen die
  Angemeldeten bei der Redaktion unter „kein Training mehr geplant“, mit E-Mail, wenn sie eine angegeben haben. Die
  Website schreibt ihnen nicht selbst.
- **Höchstzahl:** 14 je Training; danach meldet das Formular, dass es voll ist. Eine Warteliste gibt es bewusst nicht
  (die Zahl wird praktisch nie erreicht). Zwei Trainings am selben Tag teilen sich eine Liste mit 28 Plätzen. Andere
  Zahl: im SQL-Editor `create or replace function public.training_plaetze() returns int language sql immutable set
  search_path = public as $$ select 20 $$;` (`null` = ohne Höchstzahl).
- **Anwesenheit:** Häkchen neben dem Namen, am Trainingstag und bis zu 7 Tage danach. Sie wird mit der Anmeldung nach
  30 Tagen gelöscht; Kasse und Teilnahmezahlen führt weiter die Google-Tabelle.
- 30 Tage nach dem Training werden die Anmeldungen gelöscht (täglich mit `pg_cron`, sonst mit der nächsten Anmeldung).

### Mails zur Anmeldung (optional)

Wer sich ohne Konto anmeldet und eine E-Mail angibt, bekommt gleich eine Bestätigung und am Vortag eine Erinnerung,
beide mit einem Link zum Abmelden. Mitglieder mit Konto bekommen keine Mails, sie sehen ihre Anmeldung unter
*Intern → Training*. Verschickt wird mit der Funktion `erinnerungen`, die auch an die Fristen der Open Calls erinnert.

1. Funktion, Secrets und täglichen Aufruf einrichten wie in [open-calls.md](open-calls.md#erinnerungen-per-mail-optional)
   (Schritte 1 bis 3). Läuft die Funktion schon: den neuen Inhalt von `supabase/functions/erinnerungen/index.ts`
   hineinkopieren und neu veröffentlichen.
2. Damit die Bestätigung sofort kommt, im SQL-Editor die Adresse der Funktion hinterlegen (der Schlüssel
   `service_role_key` liegt seit Schritt 1 im Vault):

   ```sql
   select vault.create_secret('https://<projekt>.supabase.co/functions/v1/erinnerungen', 'erinnerungen_url');
   ```

   Ohne diesen Eintrag kommt die Bestätigung mit dem nächsten täglichen Lauf.
3. `trainingMails: true` in `src/settings/supabase.ts` setzen. Dann nennt das Formular die Mails, und Anmeldungen auf
   der englischen Seite bekommen sie auf Englisch.

Der tägliche Lauf ist morgens; wer sich am selben Tag für den nächsten anmeldet, bekommt nur die Bestätigung. Fällt ein
Training weg, geht keine Mail raus: Die Redaktion schreibt den Angemeldeten selbst.
Schutz vor Missbrauch: höchstens 10 Anmeldungen je Adresse und 60 insgesamt pro Stunde, kein eingetippter Text in der Mail.

## Google Kalender

**Heute schon:** Die Website erzeugt zwei Kalender-Abos, die sich in Google Kalender einbinden lassen
(*Weitere Kalender → Per URL*):

- `https://<website>/profitraining.ics`: nur KEEP UP (Trainings und Workshops, mit Titel und Kurzbeschreibung),
- `https://<website>/termine.ics`: der ganze Tanzkalender, KEEP UP eingeschlossen.

So steht alles, was im internen Bereich geplant wird, nach dem nächsten Website-Update auch im Google Kalender des
Vereins. Google holt Abos selbst nur alle paar Stunden neu; in Google bearbeiten lassen sich abonnierte Termine nicht.

Entschieden (Oktober 2026): Der interne Kalender führt, Google abonniert ihn. Anleitung in [kalender.md](kalender.md).

**Falls später nötig (echte Synchronisierung):** Die Tabelle hat dafür schon die Spalte `google_event_id`. Eine
Supabase-Funktion könnte mit einem Google-Dienstkonto (Schlüssel nur als Supabase-Secret) direkt in den Vereinskalender
schreiben; dann wären Änderungen sofort in Google statt nach ein paar Stunden. Dafür bräuchte es ein Dienstkonto mit
Schreibrechten und einen Absatz zu Google in der Datenschutzerklärung.

## Dateien

| Datei | Inhalt |
|---|---|
| `supabase/migrations/20261025000000_keepup.sql` | Tabelle, Rechte (RLS), Trigger fürs Veröffentlichen, `keepup_ich()`, `keepup_kontakte()`, Ansicht, Bucket |
| `src/lib/keep-up-plan.ts` | Typen, Status, Datums-Helfer (Website und interner Bereich) |
| `src/lib/keep-up.ts` | Build: Supabase + `wochen.yaml` + Workshops → Kalendertage |
| `src/pages/intern/kalender/`, `src/pages/intern/keep-up/` | Planung im Kalender; `meine/`, `beschreiben/` |
| `src/scripts/intern/keep-up.ts`, `src/components/intern/KeepUpDaten.astro` | gemeinsame Helfer, Daten aus dem Build, Meldung |
| `supabase/migrations/20261222000000_training_anmeldung.sql` | Anmeldungen: Tabelle, Rechte, `training_anmelden()`, `training_abmelden()` |
| `supabase/migrations/20261224000000_training_ausbau.sql` | Höchstzahl `training_plaetze()`, Anwesenheit, Anstoß der Bestätigung |
| `supabase/functions/erinnerungen/index.ts` | Bestätigung und Erinnerung per Mail |
| `src/components/keep-up/Anmeldung.astro` | Anmeldung auf `/profitraining/` |
| `src/views/intern/TrainingView.astro`, `src/scripts/intern/training.ts` | *Intern → Training* |
| `src/pages/profitraining.ics.ts`, `src/lib/ics.ts` | Kalender-Abo |
| `tests/training-anmeldung.spec.ts` | Tests der Anmeldung |
| `tests/keep-up.spec.ts` | Tests mit nachgebautem Supabase |

# Öffentliche Profile der Künstler:innen

Unter `/netzwerk/` (englisch `/en/network/`) hat jede Person aus dem Netzwerk eine eigene Seite. Aufbau (Entwurf
„Profil v2“, Stand 25.10.2026, `design/entwuerfe/2026-10-profil/`), jeder Abschnitt erscheint nur, wenn er gefüllt ist:

| Abschnitt | Inhalt |
|---|---|
| Kopf | großer Name, Porträt rechts mit schrägem Rand; ein langer Name läuft über das Foto, dort mit getauschten Farben (Vorname magenta, Nachname weiß; Entwurf v3). Pronomen · Tätigkeit · Basis, Vorstandsfunktion, „Anfrage senden“, „Showreel“ |
| Leiste | klebt beim Scrollen unter dem Seitenkopf: Name, Abschnitte (aktueller markiert), „Anfrage“, Fortschritt |
| 01 Pitch | „In einem Satz“: Wörter leuchten beim Scrollen auf, Teil nach dem Doppelpunkt pink (ohne Doppelpunkt die letzten drei Wörter); Schwerpunkte darunter |
| 02 Galerie | Filmstreifen (zieht beim Scrollen seitlich vorbei, auf dem Handy zum Wischen), Mosaik oder Raster; Vollbild mit Pfeiltasten |
| 03 Über | Profiltext links (erster Absatz groß), rechts klebend die Angaben (Ausbildung, Techniken, Sprachen, Arbeitsorte, Basis, Körpergröße, Verfügbar) und Links |
| 04 Arbeiten | Stücke und Projekte mit Jahr und Ort, neueste oben |
| 05 Termine | nächste Termine, an denen die Person mitwirkt |
| 06 Kontakt | „Mit … arbeiten.“, offen für (Kooperationen, Engagements …), E-Mail (geschützt, mit Vorlage und „Kopieren“), Instagram-Nachricht |

Die Nummern zählt CSS (`counter`), sie stimmen also auch, wenn Abschnitte fehlen. Bei „Bewegung reduzieren“ gibt es
keine Animationen, der Filmstreifen ist dann eine wischbare Reihe. Code: `src/views/ProfilView.astro`,
`src/scripts/profil.ts`, gemeinsame Listen (offen für, Galerie-Darstellung, Angaben) in `src/lib/profil-felder.ts`.

## Zwei Wege, ein Profil zu füllen

**1. Redaktion (ohne Login):** in `src/content/personen.yaml` oder im CMS unter *Personen*.

```yaml
- id: rika-yotsumoto              # Adresse: /netzwerk/rika-yotsumoto/
  name: "Rika Yotsumoto"
  pronouns: "sie/ihr"
  roles: [mitglied, trainer]
  vorstand: "Finanzen, AG-Koordination, Projektleitung KEEP UP"
  vorstand_en: "Finances, working-group coordination, project lead KEEP UP"
  bio: |
    Erster Absatz erscheint groß.

    Weitere Absätze mit Leerzeile trennen.
  bio_en: "English text (optional)"
  tags: [Contemporary, Release, Improvisation]
  photo: ../assets/personen/rika-yotsumoto.jpg   # Datei in src/assets/personen/
  photoCredit: "Name Fotograf:in"
  photoFocus: "50% 30%"           # Ausschnitt: dieser Punkt bleibt in jeder Form sichtbar (von links, von oben)
  website: "https://…"
  instagram: "handle"
  vimeo: "https://vimeo.com/…"     # Video oder Showreel (auch YouTube oder eigene Seite)
  email: "name@example.org"       # erscheint verschlüsselt (Bot-Schutz)
  profession: "Tänzerin und Choreografin"    # + profession_en
  base: "Dresden-Neustadt"
  pitch: "Ich bringe Tanz an Orte, an denen ihn niemand erwartet: Höfe, Haltestellen, leere Läden."  # + pitch_en
  openFor: [kooperationen, engagements, workshops, unterricht, auftraege]
  works:
    - { year: 2026, title: "Echo, draußen", place: "Welttanztag · Öffentlicher Raum" }
  education: "Palucca Hochschule für Tanz Dresden"
  techniques: "Release, Contact Improvisation"
  languages: "Deutsch, Englisch"
  regions: "Dresden, Leipzig · reisebereit"
  height: "168 cm"
  available: "ab Januar 2027"
  gallery:                         # Fotos in src/assets/personen/
    - photo: ../assets/personen/name-probe.jpg
      caption: "Probe im Hof"      # + caption_en; beschreibt das Foto auch für Screenreader
      credit: "Name Fotograf:in"
      fokus: "40% 35%"             # optional, Ausschnitt; oder ganz: true (nicht zuschneiden)
  galleryLayout: filmstreifen      # filmstreifen | mosaik | raster
```

Alles außer `name` und `roles` ist freiwillig. In der Redaktion (*Website-Inhalte → Personen*) stehen dieselben Felder.

**2. Selbst gepflegt (interner Bereich):** Mitglieder öffnen *Intern → Mein Profil*, setzen den Haken
„Öffentliches Profil“, wählen eine Adresse und füllen Tätigkeit, Basis, „In einem Satz“, Text und Schwerpunkte aus.
Das Profilbild steht ganz oben im Formular und geht auch ohne öffentliches Profil: Dann sehen es nur die Mitglieder
im internen Bereich (Mitgliederliste, Seitenleiste, Ausweis, Open Calls); freigegeben wird es wie jedes Porträt. Aufklappbar darunter: Galerie (bis 12 Fotos, mit Bildunterschrift, Reihenfolge und Darstellung), Arbeiten,
Ausbildung/Sprachen/…, Kontakt (öffentliche E-Mail, offen für, Video) und die englische Fassung.

- **Vorschau daneben** (wie in der Redaktion): Rechts neben dem Formular steht das öffentliche Profil so, wie es auf der
  Website aussähe, schon beim Tippen und vor dem Speichern – mit neuen Fotos (auch solchen, die noch auf Freigabe
  warten), Arbeiten und der gewählten Galerie-Darstellung. Desktop, Tablet, Handy; DE/EN (englische Felder schalten
  auf EN); beim Bearbeiten springt sie zur Stelle. Auf Tablet und Handy öffnet sie der Knopf „Vorschau“. Es fehlen nur
  die Termine (kommen beim Build aus dem Kalender) und Angaben aus `personen.yaml` (z. B. Vorstandsfunktion).
  Technik: Vorlage der Profilseite unter `/intern/profil/vorschau/` (`ProfilView` mit `vorlage`, Inhalt
  `src/lib/profil-vorlage.ts`, nicht in Suchmaschinen), gefüllt von `src/scripts/profil-vorschau.ts` nach denselben
  Regeln wie beim Build (`src/lib/profil-ansicht.ts`: Name, Pitch, Galerie-Formen). Neuer Baustein in `ProfilView` →
  auch dort füllen.

- **Ausschnitt der Fotos** (Porträt: „Ausschnitt wählen“, Galerie: „Ausschnitt“ unter jedem Foto): Fotos stehen auf
  der Website in festen Formen (Keil im Profilkopf, Karte im Netzwerk, Kachel im Profitraining, Filmstreifen, Mosaik,
  Raster) und werden dafür zugeschnitten. Im Dialog setzt die Person einen Fokuspunkt (ziehen, antippen, Pfeiltasten);
  er bleibt in jeder Form sichtbar. Daneben stehen alle Formen, in denen das Foto erscheint, live mit Keil; im großen
  Foto ist dunkel, was nirgends zu sehen ist, und umrandet, was überall zu sehen ist. Galeriefotos können statt dessen
  **ganz** gezeigt werden (Filmstreifen im eigenen Format ohne Keil, Mosaik und Raster vollständig auf Lila) oder im
  Filmstreifen und Raster ein **eigenes Format** bekommen (Quer 3 : 2, Hoch 4 : 5, Quadrat; im Eintrag `format`,
  Regeln `GALERIE_FORMATE` in `src/lib/bild-zuschnitt.ts`). Im Mosaik gibt die Anordnung die Form vor.
  **Hochladen:** Fotos werden im Browser auf höchstens 2400 px verkleinert und neu gespeichert
  (`src/scripts/intern/foto-datei.ts`); dabei fallen die Kamera-Angaben weg, auch der Aufnahmeort von Handyfotos.
  **Vorschlag:** Neue Fotos bekommen gleich einen Fokus, beim Porträt öffnet sich danach der Dialog zum Prüfen. Erst
  Gesichter, sonst Personen auf Kopfhöhe (MediaPipe im Browser, Modelle in `src/assets/modelle/`), sonst eine
  Auswertung des Bildinhalts (Hautton, Kanten, Farben). Kein externer Dienst, das Foto verlässt den Rechner nicht;
  Modelle und WebAssembly (~15 MB) lädt der Browser erst beim ersten Vorschlag.
  Technik: Regeln und Formen `src/lib/bild-zuschnitt.ts` (gilt für Build und Dialog – neue Form auf der Website →
  dort eintragen), Dialog `src/scripts/intern/zuschnitt.ts` + `src/styles/zuschnitt.css`, Erkennung
  `src/scripts/intern/bild-erkennung.ts`. Gespeichert: Porträt in `profiles.photo_focus` (je Foto-Pfad, gilt auch für
  ein wartendes Foto), Galerie als `fokus`/`ganz` im Eintrag. In `personen.yaml`: `photoFocus: "50% 30%"` und je
  Galeriefoto `fokus`/`ganz` – in der Redaktion (*Personen*) mit Knopf „Ausschnitt wählen“ neben dem Feld
  (`ausschnitt` in bereiche.ts). Derselbe Dialog steckt im News-Editor und in der Mediathek („Ausschnitt-Editor“,
  `fokusFlaeche()` in `src/scripts/intern/news/medien.ts`, Formen `RAHMEN_NEWS`/`RAHMEN_NEWS_BLOECKE`).
  Ausschnitt ändern braucht keine neue Freigabe.

- **Presse, Vorstand oder Admin geben frei** (*Intern → Redaktion → Freigaben*). Erst dann erscheint das Profil.
  Ändert eine Person später ihre Adresse, muss neu freigegeben werden. Textänderungen brauchen keine neue Freigabe.
- **Fotos:** Ein neues Foto wartet auf Freigabe, bis dahin bleibt das bisherige online. Unter *Freigaben* steht
  „bisher“ neben „neu“. Abgelehnte und ersetzte Fotos werden gelöscht. Profilbilder von Mitgliedern ohne
  öffentliches Profil stehen dort mit „Nur intern“ (nur „Foto freigeben“/„Foto ablehnen“, kein Neubau der Website).
- **Galerie:** Jedes neue Galeriefoto wartet ebenso auf Freigabe (einzeln oder „Alle Galeriefotos freigeben“). Wird ein
  neues Profil freigegeben, gehen seine Galeriefotos mit online. Bildunterschriften ändern braucht keine neue Freigabe.
  Abgelehnte Fotos werden gelöscht.
- Nimmt die Person dieselbe Adresse wie ihr Eintrag in `personen.yaml` (z. B. `rika-yotsumoto`), ergänzt der
  selbst gepflegte Inhalt diesen Eintrag. Vorstandsfunktion und Startseiten-Auswahl bleiben aus der Datei.
  Steht der Name schon mit anderer Adresse auf der Website, warnt die Freigaben-Seite vor einem doppelten Profil.
- Neue Personen bekommen automatisch eine eigene Seite.

## Wo das Profil erscheint

Ein Profil, eine Person, überall gleich (Name, Foto, Profil-Link):

| Wo | Was |
|---|---|
| `/netzwerk/` und Startseite | Karte bzw. Name mit Foto, Schwerpunkten, Text |
| `/netzwerk/<adresse>/` | ganze Profilseite mit den nächsten Terminen |
| Termine | „Mit …“ auf der Terminseite, wenn die Person bei *Mitwirkende* eingetragen ist |
| `/profitraining/` | Kachel im Dozent:innen-Mosaik (Foto aus dem Profil, ohne Foto ein Platzhalter) – von selbst bei „Ich gebe Training“ im eigenen Profil ([keep-up.md](keep-up.md)) |
| `/verein/` (Über uns) | *Vorstand & Team*: Karte mit Porträt (ohne Foto die Initialen auf Lila), Name und Aufgaben für alle mit `vorstand`; dahinter die Karte der Pressestelle |

In der Redaktion stehen freigegebene Mitgliederprofile bei *Mitwirkende* (Termine) und *Person* (Dozent:innen) mit
zur Auswahl, gekennzeichnet als „(Mitgliederprofil)“. Nimmt jemand ein solches Profil später von der Website, bleibt
der Termin bzw. das Training stehen, nur ohne Link.

**Pressestelle** (Karte auf Über uns, Redaktion → *Vereinsdaten* → Presse und Partner): Name und Funktion aus
`press.contact`/`press.role` (die stehen auch auf der Kontaktseite), Porträt aus `press.photo` (Datei in
`src/assets/personen/`) oder aus dem Profil `press.person` (leer: das öffentliche Profil mit demselben Namen), sonst Initialen; „E-Mail an die Pressestelle“ geht an
`press.email`, leer an die Kontaktadresse.

## Wann erscheinen Änderungen?

Die Website ist statisch und holt freigegebene Profile **beim Bauen**: jede Nacht automatisch und **sofort nach jeder
Freigabe**. Dafür stößt die Freigaben-Seite über die Supabase-Funktion `inhalte` einen Neubau an (sie braucht den
GitHub-Schlüssel der Redaktion, docs/redaktion.md). Ohne sie erscheint die Freigabe mit dem nächtlichen Update.

Textänderungen an schon freigegebenen Profilen erscheinen mit dem nächsten Neubau (spätestens nachts). Wer das sofort
will, legt zusätzlich einen Supabase-Webhook an:

1. GitHub: *Settings → Developer settings → Fine-grained token* mit Recht „Contents: read & write“ für das
   Repository anlegen.
2. Supabase: *Database → Webhooks → Create*: Tabelle `profiles`, Ereignis *Update*, Typ *HTTP Request*,
   `POST https://api.github.com/repos/maltlinski/tanznetzdresden_website/dispatches`,
   Header `Authorization: Bearer <token>` und `Accept: application/vnd.github+json`,
   Body `{"event_type":"profile-updated"}`.

Der Deploy-Workflow reagiert auf `profile-updated` und baut die Website in 1–2 Minuten neu.

## Datenbank

Für die selbst gepflegten Profile braucht es die Migrationen
`supabase/migrations/20261008000000_oeffentliche_profile.sql` (Felder, Freigabe, Ansicht `public_profiles`, öffentlicher
Bucket `profilbilder`, jede Person schreibt nur in ihren eigenen Ordner) und
`supabase/migrations/20261013000000_freigaben.sql` (wartende Fotos `photo_pending`, Funktion `freigabe()` für Presse,
Vorstand und Admin) und `supabase/migrations/20261020000000_profil_seite.sql` (Felder der neuen Profilseite, Galerie als
Liste `gallery` mit Merker `frei`, den nur die Redaktion setzt (Trigger `profiles_galerie`), Funktion `galerie_freigabe()`,
öffentliche Ansicht nur mit freigegebenen Fotos) und `supabase/migrations/20261106000000_foto_ausschnitt.sql` (Ausschnitt
des Porträts `photo_focus`, in der öffentlichen Ansicht) und `supabase/migrations/20261108000000_links_pruefen.sql`
(Website und Video nur als `http(s)`-Link; bereinigt alte Einträge – dieselbe Regel prüft `webLink()` in
`src/lib/profil-ansicht.ts` beim Bauen) und `supabase/migrations/20261109000000_portraet_ordner.sql` (ein wartendes
Porträt nur aus dem eigenen Ordner – sonst könnte „Ablehnen“ das Foto einer anderen Person löschen). und
`supabase/migrations/20261223000000_kleine_fotos.sql` (kleine Porträts, siehe unten). Alle im SQL-Editor ausführen. Ohne die Ausschnitt-Migration
fehlt nur „Ausschnitt wählen“ beim Porträt. Ohne die letzte Migration bleibt
*Mein Profil* wie bisher, die neuen Bereiche sind verborgen.

**Kleine Porträts:** Mitgliederliste, Seitenleiste, Ausweis und Open Calls zeigen das Porträt klein. Dafür liegt neben dem
Original eine Fassung mit 480 px (`…-klein.jpg`, rund 40 KB statt 2–3 MB, 30 Tage im Browser). Sie entsteht bei der
Freigabe; fehlt sie, legt die Redaktion sie beim Öffnen der Mitgliederliste oder der Freigaben von selbst an, alle
anderen sehen so lange das Original. Mitglieder dürfen sie nicht selbst hochladen, sonst stünde dort ein anderes Foto als
das freigegebene. Code: `src/scripts/intern/kleines-foto.ts`. Porträts immer mit `kleinZeigen()` anzeigen und mit
`fotosLoeschen()` löschen.

Wartende Fotos liegen schon im öffentlichen Bucket, unter einem nicht erratbaren Namen. Verlinkt sind sie erst nach
der Freigabe.

## Demo-Ansicht (zum Weiterentwickeln)

Solange kaum echte Profile gefüllt sind, zeigt die Demo-Ansicht, wie die Seiten mit Inhalt aussehen: Leere Profile
bekommen ein Beispielfoto (aus `src/assets/photos/`), einen Beispieltext („Beispieltext: …“), Schwerpunkte, einen
Beispielsatz, Tätigkeit, Galerie, Arbeiten und „offen für“. Echte Angaben werden nie ersetzt.

- Einschalten: *Intern → Übersicht → Demo-Ansicht* (Presse, Vorstand, Admin) oder eine Adresse mit `?demo=1` öffnen.
- Ausschalten: „Ausschalten“ im Band unten links, der Schalter oder `?demo=0`.
- Gilt nur im eigenen Browser (localStorage `tndd-demo`). Besucher:innen und Suchmaschinen sehen nichts davon.
- Code: `src/lib/demo.ts` (Beispiele), Klassen `demo-an`/`demo-aus` (`src/styles/global.css`), Band
  `src/components/DemoBand.astro`.

# Redaktion (Intern → Website-Inhalte)

Mit der Redaktion pflegen Presse und Vorstand die Website selbst, im Browser und ohne GitHub-Konto. Jede Änderung
landet als Commit im Repository. Danach baut sich die Website neu und ist nach 2–3 Minuten online.

Alles, was auf der Website steht, liegt im internen Bereich unter **Website-Inhalte** (nur Presse, Vorstand, Admin):

```
Website-Inhalte
├─ Übersicht        „Was möchtest du ändern?“: große Kacheln, Seiten mit Suche, Zustand, Zuletzt geändert.
│                   Von hier geht es zu Seiten, Texten und Änderungen (stehen nicht mehr einzeln in der Leiste)
│  ├─ Seiten        die Website Seite für Seite: Seite › Abschnitt › Element (Texte und was dort sonst steht)
│  ├─ Texte         alle festen Texte mit Suche und Filtern, dazu das Textbuch (docs/texte.md)
│  └─ Änderungen    wer wann was geändert hat, mit vorher/nachher (Dateien und Datenbank zusammen)
├─ Beiträge         News schreiben (docs/news.md); ältere Beiträge und Bausteine sind dort verlinkt
├─ Termine          Kalender: Termine und KEEP UP (docs/kalender.md); ältere Termine sind dort verlinkt
├─ Medien           Fotos hochladen, beschreiben, sehen, wo sie verwendet werden
└─ Freigaben        Profile und Fotos der Mitglieder
Adminpanel (nur Vorstand/Admin, ganz unten)
├─ Funktionen       läuft alles? Live-Prüfung jeder Funktion (docs/intern.md#adminpanel)
└─ Verwaltung       Impressum, Datenschutz, rechtliche Vereinsdaten, Mitglieder und Rollen,
                    Zustand und Verlauf, Demo-Ansicht, Datenbank
```

Auf schmalen Bildschirmen klappt der Knopf „Menü“ die Leiste auf.

**Auf der Seite bearbeiten** (Seiten → Knopf je Seite, oder „Seite bearbeiten“ auf der Website): die echte Seite im
Vollbild (`src/pages/intern/redaktion/seite-bearbeiten/`, Logik `src/scripts/intern/redaktion/seite-bearbeiten.ts`).
Hier lässt sich alles ändern, was auf der Seite steht:

- **Feste Texte** (Überschriften, Einleitungen, Knöpfe, Menü, Fuß) anklicken und tippen; zweizeilige Überschriften mit
  der Eingabetaste. Über dem Text: wo er steht, Zeichen, Zurücksetzen, Ausblenden (wo erlaubt), **Abschnitt
  ausblenden** (nur Abschnitte mit `ausblendbar` in `texte.json`; markiert wird die `section` um seine Texte, unter
  „Mehr Texte → Ganze Abschnitte“ auch wieder einblenden). Texte mit Platzhaltern
  („Acht Formate.“ aus „{zahlwort} Formate.“) zeigen beim Bearbeiten die Vorlage; der Platzhalter muss bleiben.
  Gespeichert wird mit **Alles speichern** oben (schreibt `texte.json` wie unter Texte, online nach 2–3 Minuten).
  **Fließtexte mit Formatierung** (in `texte.json` `"format": true`, bisher die Einleitungen unter den Überschriften):
  in der Leiste **F** (fett, Strg+B), **K** (kursiv, Strg+I) und **Link** (Strg+K; Adresse mit `https://` oder eine
  Seite der Website wie `/termine/`, „Link entfernen“ an einem Link). Gespeichert als `**fett**`, `*kursiv*`,
  `[Text](Adresse)`; Zeichen zählen ohne diese Zeichen. Die Ansicht gibt den Text mit `fliesstext()` aus
  (`src/lib/texte.ts`, `set:html`, alles andere maskiert, Regeln `src/lib/text-format.ts`). Neuer formatierbarer Text:
  `"format": true` setzen und in der Ansicht `set:html={fliesstext(t.x)}` statt `{t.x}`.
- **Inhalte aus Listen** (Formate, Personen, Partner, Orte, Statements, Vereinsdaten, Chronik …) und **Fotos**: Mit der
  Maus darüber zeigt ein Knopf, was es ist („Format „POP UP“ bearbeiten“). Ein Klick öffnet das Formular daneben in
  einer Seitenleiste, gleich beim angeklickten Feld bzw. Foto. Was man dort tippt, ausblendet oder an Fotos wählt,
  zeigt die Seite sofort. **Übernehmen** im Formular merkt nur vor (auch Anlegen und Löschen, ebenso in der Liste
  der Seitenleiste); so lassen sich beliebig viele Formulare, Texte, Fotos und Einträge auf allen Seiten ändern.
  **Alles speichern** oben speichert alles zusammen in *einer* Speicherung und übernimmt dabei das offene Formular mit
  (hat es Fehler, bleibt alles ungespeichert und die Meldung sagt es). **Verwerfen** nimmt auch Übernommenes zurück.
  Die Seite behält die Änderung, bis die Website neu gebaut ist (zweimal übernommen: die neueste Fassung).
  Technik: `src/scripts/intern/redaktion/vormerken.ts` – der Vormerker liegt im Fenster des Editors
  (`window.sbVormerken`); Seiten in der Seitenleiste bekommen über `starten()` eine Verbindung, die den vorgemerkten
  Stand liest und beim Speichern nur vormerkt. Der Editor liest ebenso (Verschieben/Ausblenden setzt auf
  Übernommenem auf) und schreibt mit `festschreiben()` alles in einem Commit; der Stand auf GitHub (`alt`) stammt vom
  ersten Vormerken, Konflikte meldet die Funktion `inhalte` wie sonst.
- **Verschieben, Ausblenden, Löschen, Kopie, Neu**: in derselben Leiste über einem Eintrag. Pfeile (↑↓ oder ←→ je nach
  Anordnung) nur in Listen mit eigener Reihenfolge (`sortierung: 'hand'` bzw. `'order'`) und nur, wo die Seite die
  gespeicherte Reihenfolge zeigt – eine Liste, die die Seite selbst sortiert (Netzwerk nach Namen), trägt
  `data-sb-sortiert`. Ausblenden setzt „Auf der Website anzeigen“ (`sichtbar`/`draft`), Löschen fragt nach und prüft
  vorher, ob der Eintrag noch verwendet wird. Vorgemerkt wird auf der Seite (blass bzw. umgestellt), mit Rückgängig und
  Verwerfen; gespeichert mit **Alles speichern** oben zusammen mit Texten und Fotos in einer Speicherung (die Dateien werden
  dafür frisch gelesen: `src/scripts/intern/redaktion/seite-listen.ts`). Kopie und Neu öffnen das Formular daneben.
  Logik `src/scripts/intern/redaktion/seite-inhalte.ts`: Welche Bereiche zu einer Seite gehören, steht in `texte.json`
  (Abschnitt → `auch`; Personen kommen dazu, sobald der Inhalt auf Profile verlinkt). Gefunden wird ein Eintrag der
  Reihe nach über `data-sb-eintrag="<bereich>|<id>"` in der Seite (z. B. Ausgaben im Tanzkalender-Archiv), seinen
  Anker (`bereiche.ts` → `anker`) bzw. die ganze Seite (Termin, Profil, Textseite), Elemente mit genau dem Text eines
  Felds, Felder als Teil eines Textknotens („© 2026 TanzNetzDresden e.V.“, Straße und Ort mit `<br>`), Links mit der
  Adresse eines Felds (Instagram, Förderer), den Dateinamen der Fotos, Links zur Seite eines Eintrags und Sprungmarken
  (`#pop-up`, Inhaltsverzeichnis). Danach gehört die **Karte** um die Felder dazu (Nummer, Datum, Initialen, Rolle:
  Klick öffnet den Eintrag; Knöpfe und Filter darin bleiben Knöpfe) und ihre **Kopien** (Mosaik). Ein Text, den
  mehrere Einträge haben, gehört dem, in dessen Anker er steht, sonst dem mit diesem Titel, sonst nach Lage (im Fuß
  „Auf jeder Seite“, im Inhalt die Seite). Das Formular ist die normale Eintrag-Seite mit `?eingebettet=1` (ohne
  Seitenleiste und eigene Vorschau, schickt seinen Stand an die Seite daneben). Beiträge und Termine aus dem internen
  Bereich haben einen Knopf zum News-Editor bzw. Kalender (neuer Tab); Blöcke, die aus dem Kalender oder den
  Beiträgen kommen, tragen `data-sb-quelle="kalender"` bzw. `"news"` (Kalender, nächstes Training, Chronik) und zeigen
  denselben Knopf. „Listen“ oben öffnet die Listen der Seite ebenfalls in der Seitenleiste. Neuer Baustein mit
  Inhalten, die so nicht zu finden sind → `data-sb-eintrag` oder `data-sb-quelle` setzen.
- **Einfach | Erweitert** (Schalter oben, gemerkt in diesem Browser): *Erweitert* ist ein Modus für alles wie in einem
  Textprogramm – „Markieren“ und „Fotos formatieren“ fallen weg. Texte wie oben; **Fotos**: ein Klick wählt das Foto
  (Leiste und Griffe wie unter „Fotos formatieren“, dazu **Foto tauschen** bei Fotos mit eigenem Feld: öffnet dessen
  Formular), erst danach verschiebt Ziehen den Ausschnitt, ein Klick daneben oder Esc hebt die Auswahl auf; **Einträge**:
  in der Leiste über dem Eintrag der Griff **⠿** – ziehen, eine Linie zeigt, wo er landet (am Rand scrollt die Seite
  mit, Esc bricht ab), vorgemerkt wie mit den Pfeilen, die für die Tastatur bleiben. Technik: Schalter
  `data-sb-modus`, im Rahmen `html[data-sb-erweitert]`, Fotos `fotos.modus(an, erweitert)` (`seite-fotos.ts`),
  Ziehen `ziehen()` in `seite-inhalte.ts` (eigener kleiner Code statt einer Bibliothek: die Reihenfolge stellt der
  Editor selbst um, `anzeigen()`, eine Bibliothek würde die Elemente selbst verschieben).
- **Fotos formatieren** (Knopf oben, im einfachen Modus): Foto anklicken, Ausschnitt mit der Maus ziehen (oder Pfeiltasten),
  Zoom 100–300 % (Regler, Strg + Mausrad bzw. Zwei-Finger-Geste am Touchpad, zwei Finger am Tablet, Tasten +/−),
  „Ganz zeigen“ statt die Fläche zu füllen, Zurücksetzen. Gilt für dieses Foto auf dieser Seite (beide
  Sprachen, alle Bildschirmgrößen), gespeichert mit **Alles speichern** oben in `src/settings/bilder.json`
  (`{ "<seite>": { "<dateiname ohne endung>": { x, y, zoom, ganz } } }`). `src/layouts/Base.astro` schreibt daraus CSS
  in den Kopf der Seite; nur geprüfte Zahlen und sichere Dateinamen kommen hinein (`src/lib/bild-stil.ts`).
- **Fotorahmen** (türkis umrandet, nur an einigen Stellen: Über uns, Kopf von Profitraining und Spenden, jedes Kapitel
  der Formate): Griffe am gewählten Foto ändern die **Breite** (Griff rechts, bei rechtsbündigen Fotos links; rastet in
  5-%-Schritten ein, 30–100 %), das **Format** (Griff unten, rastet bei 2:3, 4:5, 1:1, 4:3, 3:2, 16:9, 21:9 ein) und die
  **Lage** („Verschieben“ oben links: links, mittig, rechts; bei Über uns auch auf die andere Seite des Texts).
  Dasselbe in der Leiste („Rahmen“) und mit den Pfeiltasten an den Griffen; beim Ziehen zeigt eine Marke die Werte.
  Breite, Lage und Tausch gelten ab 760 px Breite – auf dem Handy steht das Foto in voller Breite –, das Format überall.
  Gespeichert unter `"#<name>"` bei der Seite (`{ "verein/": { "#haltung": { format, breite, lage, tausch } } }`).
  Neue Stelle: am Rahmen um das Foto `data-sb-rahmen="<name>"` setzen (Name je Seite eindeutig, nur a–z, 0–9, -),
  `data-sb-rahmen-tausch`, wenn er in einem zweispaltigen Raster neben Text steht (Tausch = `order: 2`). Der Rahmen
  muss Breite und Seitenverhältnis selbst bestimmen (Foto darin `position: absolute; inset: 0` oder `height: 100%`).

Oben außerdem: Seite wählen, Desktop/Mobil, DE/EN (englische Seiten unter ihrer englischen Adresse, z. B.
`en/formats/`; Leichte Sprache bleibt deutsch). Seiten ohne eigenen Eintrag im Seitenplan (Datenschutz, Transparenz,
Spendennachweis) gehören zur Seite mit dem gleichnamigen Abschnitt, Leichte Sprache zu Barrierefreiheit; Rückgängig/Wiederholen für Texte, Abschnitte, Fotos und Einträge (auch Strg+Z), **Markieren** (umrandet alles, was sich
bearbeiten lässt: Texte magenta, Inhalte cyan), Verwerfen, Speichern. Gefunden wird jedes Element oder Textstück, das
genau den Text zeigt (auch innerhalb eines längeren Texts, mehrzeilige Texte Zeile für Zeile); ein gleicher Text an
mehreren Stellen wird nach Teil der Seite zugeordnet (Kopfleiste und Login-Blende, Fuß, Einwilligung, Newsletter,
Inhalt). Was nicht sichtbar auf der Seite steht – Platzhalter in Feldern, Betreff von E-Mails, Meldungen, Titel für
Suchmaschinen, Ausgeblendetes –, steht oben unter **Mehr Texte** als Feld zum Bearbeiten.
**Navigieren** geht wie auf der Website (Menü, Links, Sprache, Auswahl oben): Die Leiste stellt sich auf die neue
Seite um, ungespeicherte Änderungen bleiben erhalten und werden zusammen gespeichert („3 Änderungen auf 2 Seiten“).
Texte und Inhalte in Links (Menü, Knöpfe, Karten): Klick folgt dem Link, **Doppelklick** bearbeitet. Externe Links,
Dateien und der interne Bereich öffnen in einem neuen Tab. Auf einem Beitrag führt „Diesen Beitrag bearbeiten“ zum
News-Editor. Einstieg im internen Bereich: **Website bearbeiten** in der Seitenleiste (unter Übersicht).

**Von der Website aus:** Wer als Presse, Vorstand oder Admin angemeldet ist (einmal im internen Bereich gewesen),
sieht auf jeder Seite der Website unten links „Seite bearbeiten“ (`src/components/BearbeitenKnopf.astro`, nur im
Browser gebaut, nichts im HTML). Er führt über `src/pages/intern/redaktion/bearbeiten/` zum Beitrag im Editor oder
zur Seite unter Seiten. Das Merkzeichen `tndd-redaktion` setzt `src/scripts/intern/session.ts`; es ist kein Recht,
die Rolle prüft weiter der interne Bereich.

Jede Seite zeigt oben Breadcrumbs („Website-Inhalte › Seiten › Startseite › Kopf › …“), jeder Bereich, wo er auf der
Website erscheint („Erscheint auf der Website: …“). Selten gebrauchte Felder stehen im Formular unter **Erweitert**,
die englischen Felder blendet „Englische Fassung zeigen“ ein (die Wahl merkt sich der Browser).

**Seitenplan:** Seiten und Abschnitte kommen aus `src/settings/texte.json` (Reihenfolge wie auf der Website), was in
einem Abschnitt sonst steht, aus dessen Liste `auch` (`redaktion:<bereich>` oder ein Pfad wie `intern/kalender/`).
Logik in `src/scripts/intern/redaktion/seitenplan.ts`. **Neuer Bereich in `bereiche.ts` → beim passenden Abschnitt in
`texte.json` unter `auch` eintragen**, sonst ist er unter „Seiten“ nicht zu finden (`tests/redaktion.spec.ts` prüft das).

## Für die Redaktion

### Wer darf was?

| Rolle | darf |
|---|---|
| Presse | alles in der Redaktion (auch Profile und Fotos freigeben), außer Impressum, Datenschutz und den rechtlichen Vereinsdaten |
| Vorstand, Admin | alles |
| Mitglied | nichts in der Redaktion (eigenes Profil wie bisher) |

Die Rolle vergibt der Vorstand unter *Intern → Mitglieder*.

### Was steht wo?

| Bereich | Was | Wo in der Redaktion |
|---|---|---|
| **Beiträge** | neue Beiträge mit Titelbild, Blöcken, Frist oder Zitat (docs/news.md) | Website-Inhalte → Beiträge |
| **Ältere Beiträge**, **Bausteine für Beiträge** | Beiträge von der früheren Website (nur bearbeiten), wiederkehrende Texte wie Förderhinweise | Seiten → News, Links unter Beiträge |
| **Termine** | Tanzkalender, Startseite, Terminseiten, KEEP UP (docs/kalender.md) | Website-Inhalte → Termine |
| **Ältere Termine**, **Älterer Trainingsplan** | Termine und KEEP UP-Wochen aus der Zeit vor dem Kalender: bearbeiten und löschen, nichts Neues | Seiten → Tanzkalender bzw. Profitraining |
| **Freigaben** | Profile und Fotos, die Mitglieder selbst pflegen (docs/profile.md) | Website-Inhalte → Freigaben |
| **Formate**, **Archiv**, **Chronik**, **Tanzkalender-Archiv** | Formate-Seite und Startseite (docs/formate.md) | Seiten → Formate |
| **Dozent:innen**, **Seite Profitraining** | Foto-Mosaik, Überschrift, Einleitung, Infos, Kopffoto | Seiten → Profitraining |
| **Personen** | Mitglieder:innen und Trainer:innen mit Profil | Seiten → Netzwerk, Über uns |
| **Orte auf der Karte**, **Partner** | Kooperationsseite | Seiten → Kooperationen |
| **Statements** | Fotos mit Zitat im Kopf der Netzwerk-Seite (Diashow, Start bei einem zufälligen Statement; Zitat, Name und Fotonachweis stehen im Bild, die Felder beschreiben es für Screenreader) | Seiten → Netzwerk |
| **Arbeitsgruppen**, **Über uns: Haltung** | Vereinsseite | Seiten → Über uns |
| **Startseite: Kopf** | „Tanz für …“ mit den wechselnden Wörtern | Seiten → Startseite → Kopf |
| **Vereinsdaten** | Claim, Zahlen, Training, Mitgliedschaft, Presse, Partner, Förderer, Spenden; Rechtliches nur Vorstand | Seiten → Auf jeder Seite, Verwaltung |
| **Textseiten** | Transparenz, Barrierefreiheit, Leichte Sprache; Impressum und Datenschutz (nur Vorstand) | Seiten → Barrierefreiheit und Textseiten, Verwaltung |
| **Texte** | Überschriften, Knöpfe und Hinweise aller Seiten, Deutsch und Englisch, Textbuch ([texte.md](texte.md)) | Website-Inhalte → Texte |

### So geht's

- **Neu:** In der Liste oben rechts „… anlegen“ (nicht bei älteren Terminen und Wochen: die entstehen im Kalender). Pflichtfelder sind markiert. Fehlt etwas, springt der Cursor
  dorthin und die Meldung steht direkt am Feld.
- **Bearbeiten:** Eintrag in der Liste anklicken, ändern, „Speichern“.
- **Sortieren:** Mit ↑ und ↓ oder per Ziehen mit der Maus, danach „Reihenfolge speichern“.
- **Löschen:** ✕ in der Liste oder „Löschen“ im Formular, mit Rückfrage. Wird ein Eintrag noch woanders gebraucht,
  zum Beispiel eine Person in einem Termin, sagt die Redaktion wo. Dann zuerst dort entfernen.
- **Englisch:** „Englische Fassung zeigen“ oben im Formular blendet die englischen Felder ein (hell hinterlegt, „Englisch“). Sie sind freiwillig.
  Fehlt es, zeigt die englische Seite den deutschen Text. Lange Texte haben darunter „englische Fassung“ zum
  Aufklappen.
- **Fotos:** „Aus vorhandenen Fotos wählen“ zeigt alle Fotos mit Vorschaubild und Suche. „Neues Foto hochladen“ oder
  Hineinziehen verkleinert das Foto im Browser und lädt es beim Speichern mit hoch. Den Ausschnitt setzt „Ausschnitt wählen“. Eine Bildbeschreibung ist Pflicht, weil sie für Barrierefreiheit gebraucht
  wird.
- **Text formatieren:** Lange Texte schreibst du wie in einem Textprogramm: Zwischenüberschrift, Fett, Kursiv, Liste
  und Link über die Knöpfe, ohne Sonderzeichen. Bei Beiträgen fügt „Bild“ ein Foto aus den Medien ein (die
  Bildbeschreibung ist Pflicht). Tabellen, Notizen und Bilder-Abschnitte stehen als Kasten im Text und bleiben, wie
  sie sind. Enthält ein Text etwas, das der Editor nicht kennt, öffnet er im Textmodus mit den bisherigen Knöpfen.
- **Vorschau:** Neben dem Formular (auf Tablet und Handy über den Knopf „Vorschau“) steht die Seite der Website.
  Was du tippst oder ausblendest, siehst du dort sofort, bevor du speicherst; beim Bearbeiten springt sie zur Stelle.
  Oben: Desktop, Tablet, Handy, Deutsch/Englisch, „Ausgeblendetes markiert zeigen“. Neue Einträge und neue Fotos
  zeigt sie erst nach dem Speichern. Jede Seite ansehen: *Website-Inhalte → Übersicht → Vorschau öffnen*.
  Mehr Platz: Der Knopf oben in der Seitenleiste klappt sie ein (bleibt so, bis du ihn wieder drückst). Den
  Trenner zwischen Formular und Vorschau ziehst du nach links oder rechts (oder Pfeiltasten; Doppelklick: zurück).
  „Vollbild“ legt die Vorschau über das ganze Fenster, Esc schließt.
- **Medien:** drei Reiter. *Fotos für Beiträge* (Mediathek: hochladen per Ziehen, verkleinert automatisch,
  Bildbeschreibung Pflicht, Fotonachweis, Ausschnitt – schnell per Klick oder im großen *Ausschnitt-Editor*, ausblenden).
  Bei *Personen* hat das Porträt und jedes Galeriefoto „Ausschnitt wählen“ (gleicher Dialog wie unter „Mein Profil“). *Fotos der Seiten* (Formate, Personen, Förderer)
  und *Dokumente (PDF)* (hochladen per Ziehen, höchstens 8 MB). Jede Datei zeigt „Wird verwendet auf …“; löschen
  lässt sich nur, was nirgends verwendet wird.
- **Entwurf:** Termine und News mit dem Haken „Entwurf“ erscheinen nicht auf der Website.
- **Personen auswählen:** Bei *Mitwirkende* (Termine) und *Person* (Dozent:innen) stehen auch freigegebene
  Mitgliederprofile zur Auswahl, gekennzeichnet als „(Mitgliederprofil)“. Eine Person muss also nicht doppelt unter
  *Personen* angelegt werden.

### Ausblenden

Statt zu löschen lässt sich fast alles **ausblenden**: Schalter „Auf der Website anzeigen“ aus, speichern. Ausgeblendetes
bleibt in der Redaktion erhalten und bearbeitbar, ist dort ausgegraut und mit „Ausgeblendet“ markiert, und lässt sich
jederzeit wieder einblenden. Auf der Website fehlt es ganz, auch im Quelltext der Seiten. Listen haben den Filter
„Alle / Sichtbar / Ausgeblendet“.

| Was | Wo der Schalter steht |
|---|---|
| Einträge: Termine, ältere Beiträge, Formate, Archiv, Chronik, Tanzkalender-Ausgaben, Dozent:innen, Trainingswochen, Personen, Orte, Partnergruppen, Statements | oben im Formular |
| Listeneinträge: Eckdaten und Links der Formate, Galerie und Arbeiten einer Person, Partner, Säulen, Zahlen, Förderer, Spenden-Formate, Arbeitsgruppen | im jeweiligen Listeneintrag |
| einzelne Wörter: wechselnde Wörter, Auszeichnungen, Partner auf der Startseite, Ereignisse der Chronik | „Ausblenden“ neben dem Wort (gilt je Sprache) |
| Texte: Einleitungen und Hinweise, z. B. der Text unter einer Überschrift | Texte → am Text |
| ganze Abschnitte: Startseite (Netz, Mitglied werden), Formate (Chronik, Archiv, Mitmachen), Über uns (Das Netz), Spenden (Fragen), Kooperationen (Anfrage) | Texte → am Abschnitt |
| Fotos der Mediathek | Medien → am Foto: fehlt dann in allen Beiträgen |

Nicht ausblenden lassen sich Überschriften, Menüpunkte und Knöpfe (die Seite sähe sonst kaputt aus), Impressum,
Datenschutz und die übrigen Pflichtseiten. Ein ausgeblendeter Termin ist dasselbe wie ein Entwurf.

### Freigaben

Mitglieder pflegen ihr Profil und Foto unter *Mein Profil*. Unter *Redaktion → Freigaben* steht, was wartet:

- **Profil freigeben:** Das Profil erscheint unter Netzwerk, ein mitgeschicktes Foto gleich mit.
- **Foto freigeben** oder **Foto ablehnen:** für neue Fotos schon freigegebener Profile. Bis zur Freigabe bleibt
  das bisherige Foto online.
- **Auf der Website:** Foto entfernen oder die Freigabe zurückziehen.
- Steht ein Name schon mit einer anderen Adresse auf der Website, warnt die Seite vor einem doppelten Profil.

Nach jeder Freigabe baut sich die Website neu (2–3 Minuten). Das funktioniert auch, wenn sonst nichts in der Redaktion
gespeichert wird. Auf der Übersicht im internen Bereich und unter *Mitglieder* steht, wie viel wartet.

### Wann ist es online?

Oben rechts steht der Zustand der Website:

- **Wird gerade aktualisiert:** Die Änderung ist gespeichert, die Website baut sich neu (2–3 Minuten).
- **Aktuell:** Alles ist online.
- **Fehlgeschlagen:** Die Website zeigt noch den vorherigen Stand. Bitte dem Vorstand oder Admin Bescheid geben.
  Meist passt ein Wert nicht zu den Regeln der Website. Die Fehlermeldung steht im Build-Log auf GitHub (*Actions*).

Auf der Übersicht steht unter „Zuletzt geändert“, wer wann was gespeichert hat.

In „Website bearbeiten“ steht es neben Speichern: „Gespeichert · Website wird aktualisiert …“, dann „Website ist
aktuell“. Bis dahin zeigt der Editor das Gespeicherte schon auf der Seite, auch nach dem Weiternavigieren (er findet
die Texte über den Stand vor dem Speichern). Nach dem Speichern rechnet der Editor die Prüfsumme der Datei selbst
(`blobSha()` in `api.ts`) statt sie gleich neu zu lesen – GitHub liefert direkt nach einem Commit mitunter noch den
alten Stand.

### Zwei Leute gleichzeitig

Speichert jemand anderes dieselbe Datei, während du noch tippst, sagt die Redaktion beim Speichern Bescheid, statt
die andere Änderung zu überschreiben. Dann die Seite neu laden und die eigene Änderung noch einmal eintragen.
„Website bearbeiten“ macht das bei den Texten und Fotos selbst: Datei neu lesen, die eigenen Änderungen darauf
anwenden, noch einmal speichern.

### Änderungen

*Website-Inhalte → Änderungen* zeigt alles, was über den internen Bereich gespeichert wurde, nach Tagen geordnet:
Texte, Seiten und Listen, Fotos der Seiten und PDFs ebenso wie Beiträge, Termine, KEEP UP, Fotos für Beiträge,
Freigaben und (nur für Vorstand/Admin) Rollen. Filter: Bereich, Person, Zeitraum (7 Tage bis 1 Jahr), Suche.
**Was wurde geändert?** klappt auf, was vorher und was danach dastand (lange Texte nur die geänderten Zeilen).
Die Übersicht zeigt unter „Zuletzt geändert“ die letzten acht davon. Wiederherstellen geht hier nicht (siehe unten).

Nicht im Verlauf: was Mitglieder in ihrem eigenen Profil ändern (nur die Freigabe durch die Redaktion steht drin),
Änderungen direkt im Supabase-Dashboard erscheinen mit „Datenbank“ statt einem Namen.

**Einrichten:** `supabase/migrations/20261105000000_aenderungen.sql` im SQL-Editor ausführen (Tabelle `aenderungen`
und Trigger) und die Funktion `inhalte` neu einspielen. Ohne Migration zeigt die Seite nur die Dateien und einen
Hinweis; erfasst wird ab dem Einspielen, ältere Änderungen an Beiträgen und Terminen gibt es nicht.

**Für Entwickler:innen:** Logik `src/scripts/intern/redaktion/aenderungen.ts`, Seite
`src/pages/intern/redaktion/aenderungen/`. Dateien: Aktion `verlauf` (nur Commits mit „Geändert von … (Intern →
Redaktion)“, die Commits der Entwicklung bleiben draußen; neue Commits tragen zusätzlich `Dateien: …`) und
`aenderung` (geänderte Zeilen eines Commits). Datenbank: Trigger `aenderung_merken()` schreibt nur geänderte Felder,
fasst Änderungen derselben Person am selben Eintrag innerhalb von 15 Minuten zusammen und verhindert nie das Speichern.
Neue Tabelle mit Redaktionsinhalten → Trigger in einer Migration ergänzen und den Bereich in `DB_ORT` eintragen.

### Rückgängig machen

Jede Änderung ist ein Commit mit deinem Namen. Ein Admin kann sie auf GitHub zurücknehmen (*Commits →* Commit
öffnen *→ Revert* bzw. die alte Fassung wieder einsetzen).

## Einrichten (einmalig, Admin)

Voraussetzung: Der interne Bereich läuft schon (docs/intern.md).

### 1. GitHub-Schlüssel anlegen

Auf GitHub (Konto mit Schreibrechten auf das Repository): *Settings → Developer settings → Personal access tokens →
Fine-grained tokens → Generate new token*.

- **Repository access:** *Only select repositories* → `tanznetzdresden_website`
- **Permissions → Repository:** *Contents: Read and write* (speichern und die Website nach Freigaben und News neu
  bauen lassen), *Actions: Read-only* (für den Website-Status).
  *Metadata: Read-only* kommt automatisch dazu.
- **Expiration:** so lang wie möglich, und einen Kalendereintrag zum Erneuern machen. Läuft der Schlüssel ab,
  meldet die Redaktion „Der GitHub-Schlüssel der Redaktion ist ungültig oder abgelaufen“.

Den Schlüssel (`github_pat_…`) kopieren. Er kommt **nur** in Supabase, nie ins Repository.

### 2. Funktion in Supabase anlegen

*Supabase → Edge Functions → Deploy a new function → Via Editor*:

- Name: **`inhalte`**
- Inhalt: die Datei `supabase/functions/inhalte/index.ts` aus dem Repository vollständig hineinkopieren.
- *Deploy*. Die Einstellung „Verify JWT“ bleibt an. Nur angemeldete Mitglieder kommen durch, die Rolle prüft die
  Funktion selbst.

Alternativ mit der Supabase-CLI: `supabase functions deploy inhalte --project-ref <projekt>`.

### 3. Secrets eintragen

*Edge Functions → Secrets* (bzw. *Project Settings → Edge Functions*):

| Name | Wert |
|---|---|
| `GITHUB_TOKEN` | der Schlüssel aus Schritt 1 |
| `GITHUB_REPO` | `maltlinski/tanznetzdresden_website` |
| `GITHUB_BRANCH` | optional, Standard `main` |

`SUPABASE_URL` und `SUPABASE_ANON_KEY` setzt Supabase selbst.

### 4. Testen

Mit Rolle Presse oder Vorstand anmelden, *Intern → Redaktion* öffnen. Die Kacheln zeigen Zahlen, oben rechts steht
„Die Website ist aktuell“. Einen Entwurfs-Termin anlegen, speichern, auf GitHub unter *Commits* nachsehen und wieder
löschen.

### Wenn es nicht klappt

| Meldung | Ursache und Lösung |
|---|---|
| „Die Supabase-Funktion „inhalte“ fehlt“ | Schritt 2. Der Name muss genau `inhalte` sein. |
| „GITHUB_TOKEN oder GITHUB_REPO fehlt“ | Schritt 3. Nach dem Eintragen etwa eine Minute warten. |
| „Der GitHub-Schlüssel … ist ungültig oder abgelaufen“ | Neuen Schlüssel anlegen (Schritt 1) und `GITHUB_TOKEN` ersetzen. |
| „GitHub verweigert den Zugriff (403/404)“ | Schlüssel hat keine Rechte auf das Repository oder `GITHUB_REPO` ist falsch geschrieben. |
| „Die Redaktion ist für Mitglieder mit der Rolle …“ | Rolle unter *Intern → Mitglieder* auf Presse oder Vorstand setzen. |
| Status bleibt „nicht abrufbar“ | Schlüssel ohne *Actions: Read-only*. Speichern geht trotzdem. |
| Freigabe oder News: „erscheint … spätestens morgen früh“ | Die Funktion `inhalte` ist nicht eingerichtet oder der Schlüssel darf nicht schreiben. Schritte 1–3. |
| Gespeichert, aber die Website ändert sich nicht | Unter *Actions* auf GitHub nachsehen. Rot = Build-Fehler, Meldung lesen und den Wert in der Redaktion korrigieren. |

## Sicherheit

- Der GitHub-Schlüssel liegt nur als Supabase-Secret. Der Browser kennt ihn nicht.
- Die Funktion prüft bei jedem Aufruf die Anmeldung und die Rolle in `public.profiles`.
- Schreiben darf sie nur Inhalte: `src/content/**` (Markdown, YAML), `src/settings/*.json`, Fotos in
  `src/assets/{photos,personen,foerderer}/` und PDFs in `public/downloads/`. Code, Workflows und Konfiguration sind
  ausgeschlossen.
- Eigenes HTML, `javascript:`-Links und Dateien, deren Inhalt nicht zur Endung passt, lehnt sie ab. Das gilt
  auch für versteckte Fassungen (`<svg/onload=…>`, `<!-->`, `java&#115;cript:`). Dieselbe Regel für Tags und Notizen
  prüft das Formular (`src/lib/eigenes-html.ts`); wer sie ändert, ändert beide (geprüft von `tests/sicherheit.spec.ts`).
- Impressum, Datenschutz und die rechtlichen Angaben in `verein.json` (Anschrift, E-Mail-Adressen, Register, Steuer,
  Bankverbindung) ändert nur Vorstand/Admin. Das prüft die Funktion, nicht nur das Formular.
- Konflikte: Jede Änderung trägt den Stand mit, auf dem sie beruht. Hat sich die Datei inzwischen geändert, wird
  nichts überschrieben.
- Kaputte Inhalte gehen nicht online: Der Build prüft alle Schemas und bricht sonst ab. Die Website zeigt dann
  weiter den vorherigen Stand.

## Für Entwickler:innen

**Vorschau:** `src/scripts/intern/redaktion/vorschau.ts` lädt die echte Seite (gleiche Adresse) in einen Rahmen und
ändert sie im Browser: Texte ersetzen, `html` für lange Texte, Ausgeblendetes mit `data-vs-aus` markieren, `springen()`
zur Stelle. Leiste und Rahmen: `src/components/intern/VorschauPanel.astro` (mit Trenner `--r-form` in `.r-split` und
Vollbild; gemerkt in `localStorage`, Seitenleiste eingeklappt über `html.leiste-zu` in `src/layouts/Intern.astro`). Welche Seite und Stelle: in `bereiche.ts`
`seite()`, `anker()` (CSS-Selektor) und `textSelektor` (wo der lange Text steht), Zustand aus dem Formular in
`vorschau-eintrag.ts`. Ausblendbare Abschnitte tragen auf der Website `data-abschnitt="seite.abschnitt"`,
Chronik-Jahre `data-inhalt`. Die Website selbst bleibt unverändert, nur unsichtbare `data-`Attribute kommen dazu.
Seiten, die sich selbst füllen, bekommen den Stand als `daten` (an `window.vorschauDaten` im Rahmen) – so arbeitet die
Vorschau unter *Mein Profil* (docs/profile.md). `VorschauPanel` ist zweisprachig (`markieren`, `info` als Optionen).

**Text-Editor:** TipTap (`@tiptap/core`, `@tiptap/pm`, `@tiptap/starter-kit`, `@tiptap/extension-link`, feste
Versionen), nur im internen Bereich geladen. `src/scripts/intern/redaktion/richtext.ts` wandelt Markdown → Editor →
Markdown; gespeichert wird weiter Markdown. Bevor der Editor ein Feld übernimmt, prüft er den Hin- und Rückweg
(gleiche Ausgabe auf der Website, Notizen erhalten), sonst bleibt das Feld im Textmodus. Bilder-Abschnitte, Tabellen,
Notizen und Code sind geschützte Kästen (`roh`). „Bild aus Medien“ nur bei Feldern mit `bilder: true`.

**Medien:** Mediathek `src/pages/intern/news/medien/` (Supabase), *Fotos der Seiten* und *Dokumente*
`src/pages/intern/redaktion/medien/?art=…` (Repository über die Funktion `inhalte`), Reiter
`src/components/intern/MedienReiter.astro`. „Wird verwendet auf“ liest die Dateien, in denen Fotos und PDFs stehen
können (Formate, Personen, Listen, Einstellungen); die Bühnenfotos der Startseite sind fest eingebaut.

**Ausblenden (Regel):** Feld `sichtbar` (Standard `true`, fehlt = sichtbar) in Schemas und Listeneinträgen; Termine und
News nutzen `draft`. Gefiltert wird **in den Ladern** (`src/lib/content.ts`, `formate.ts`, `keep-up.ts`, `settings.ts`,
`src/settings/*.ts`, `news.ts`), nie erst in der Ansicht, damit nichts im HTML landet; Regeln in `src/lib/sichtbar.ts`.
Wortlisten: Text oder `{ text, sichtbar: false }`. Texte und Abschnitte in `texte.json`: `ausblendbar` legt die
Entwicklung fest (die Funktion `inhalte` lehnt anderes ab), `aus` setzt die Redaktion; `texte()` liefert dann `''`,
`abschnittZeigen()` false, die Ansicht lässt das Element samt Abständen weg. Neuer ausblendbarer Abschnitt: in
`texte.json` `ausblendbar: true` und in der Ansicht `abschnittZeigen('seite', 'abschnitt')` (`tests/sichtbar.spec.ts`
prüft beides). Neues Schema mit Einträgen: `sichtbar` ins Schema, Lader filtern, in `bereiche.ts` das Feld `SICHTBAR`.
Mediathek: Spalte `news_medien.sichtbar` (Migration `20261104000000_sichtbar.sql`), ausgeblendete Fotos fallen in
`medienAnwenden()` heraus. Die Datei eines ausgeblendeten Fotos bleibt über ihre direkte Adresse erreichbar.


| Was | Wo |
|---|---|
| Funktion (GitHub-Commits, Rollen, Prüfungen) | `supabase/functions/inhalte/index.ts`, Tests: `tests/redaktion-funktion.spec.ts` |
| Bereiche und Felder | `src/scripts/intern/redaktion/bereiche.ts` |
| Lesen/Schreiben von Markdown, YAML, JSON (Kommentare bleiben erhalten) | `src/scripts/intern/redaktion/daten.ts` |
| Formularbausteine | `src/scripts/intern/redaktion/formular.ts` |
| Seiten | `src/pages/intern/redaktion/` (Übersicht, `liste/`, `eintrag/`, `freigaben/`), Stil: `src/styles/redaktion.css` |
| Freigaben (Datenbank) | `supabase/migrations/20261013000000_freigaben.sql` (Funktion `freigabe()`), Zähler: `src/scripts/intern/freigaben.ts` |
| Browser-Tests (Supabase und Funktion nachgebaut) | `tests/redaktion.spec.ts` |

**Neues Feld in einem Schema** (`src/content.config.ts`, `src/lib/settings.ts`): in `bereiche.ts` beim passenden
Bereich ergänzen. Felder, die dort fehlen, bleiben beim Speichern unverändert erhalten, sind aber nicht bearbeitbar.

**Neuer Inhaltstyp:** Collection anlegen, dann in `bereiche.ts` einen Bereich (`art: 'ordner'` für einen Ordner mit
Markdown-Dateien, `'liste'` für eine YAML-Liste mit `id`, `'einstellung'` für eine JSON-Datei). Verweise auf andere
Bereiche (`typ: 'verweis'`) schützen automatisch vor dem Löschen verwendeter Einträge.

**Texte aus `.ts`-Dateien:** Die Redaktion kann nur Markdown, YAML und JSON schreiben. Texte, die sie ändern soll,
gehören in eine JSON-Datei unter `src/settings/`, die `.ts`-Datei liest sie ein (siehe `haltung.ts`).

**Funktion ändern:** Danach in Supabase neu einspielen (Schritt 2), sonst läuft die alte Fassung weiter. Seit den
Freigaben kennt sie die Aktion `neu_bauen`. Wer die Funktion vorher angelegt hat, spielt sie einmal neu ein.

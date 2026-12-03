# KEEP UP · Profitraining – Farbschema und Kopf, Entwurf Dezember 2026

Aus Claude Design (Fotos und Schriften aus der Datei entfernt). Umgesetzt in `src/views/ProfitrainingView.astro`
(`/profitraining/`, `/en/training/`), Farben als Tokens `--ku-*` in `src/styles/overrides.css`. Baut auf dem Entwurf
`2026-10-profitraining/` auf.

Umgesetzt wie im Entwurf:
- Eigenes Farbschema wie auf den Instagram-Postern: Verlaufsfeld (Cyan · Koralle · Violett) in Kopfleiste, Kopf,
  Monatsplan und Mitglieds-Band; Linie im Farbverlauf über Infos und Tagesansicht des Kalenders. Nur auf dieser
  Seite – bewusste Ausnahme von „keine Verläufe“.
- Kopf mit lila Schrift, Monat groß unter der Überschrift, Kopffoto schwarz-weiß mit Dozent:in der Woche.
- Monatsplan wie die Box auf dem Monatsposter: „Woche 1: Name, Datum …“ und „+++ Nächste Einheit +++“.

Abweichungen:
- Kopfleiste der Website (Menü, Sprache, Login) statt eigener KEEP-UP-Leiste, in Höhe und Inhalt wie überall, nur
  im Verlaufsfeld. Der Kopf bleibt so hoch wie auf den anderen Seiten (`--buehne-h`); der Monatsplan steht darunter
  und läuft im selben Verlaufsfeld weiter (am Bildschirm fest zum Fenster, auf Touch-Geräten ein gemeinsames Feld).
- Überschrift aus der Redaktion („KEEP UP / Training.“), Monat und Plan aus der Planung (beim täglichen Build).
- Datum und Uhrzeit in JetBrains Mono (Regel „Datumsschrift“), Monat als Monatskopf in Work Sans.
- „TanzNetzDresden × TENZA“ unter den Knöpfen statt neben dem Kicker (Regel „Köpfe“: Headline überall auf gleicher
  Höhe, der Kicker bleibt einzeilig).
- Vergangene Wochen im Plan blasser, laufende Woche mit Magenta-Quadrat.
- Die kleine Foto-Kachelwand neben der Tagesansicht ist nicht umgesetzt (noch keine Porträts der Dozent:innen).

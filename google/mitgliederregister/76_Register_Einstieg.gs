/**
 * TNDD Mitgliederregister · 76_Register_Einstieg
 * TanzNetzDresden e.V. · Fassung 1.2 · 23.12.2026
 *
 * Die einzige Datei, die das Register mit der Tabelle verdrahtet. Anmeldungen kommen über das Google-Formular oder
 * über die Website (77_Register_Website, Web-App mit Dienstschlüssel), andere Systeme lesen die Sicht per IMPORTRANGE.
 * Die Dateien 77 (Website) und 78 (einfache Ansicht) sind je für sich entbehrlich: Fehlt 78, gilt das Menü aus
 * mrMenueAufbauen (75).
 */
function onOpen() {
  if (typeof mrEinfachMenue === 'function') mrEinfachMenue(); else mrMenueAufbauen();
  if (typeof mrWebMenueAufbauen === 'function') mrWebMenueAufbauen();
}
function doPost(e) { return mrWebDienst_(e); }

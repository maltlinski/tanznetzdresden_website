/**
 * TNDD Mitgliederregister · 76_Register_Einstieg
 * TanzNetzDresden e.V. · Fassung 1.1 · 23.12.2026
 *
 * Die einzige Datei, die das Register mit der Tabelle verdrahtet. Anmeldungen kommen über das Google-Formular oder
 * über die Website (77_Register_Website, Web-App mit Dienstschlüssel), andere Systeme lesen die Sicht per IMPORTRANGE.
 */
function onOpen() { mrMenueAufbauen(); mrWebMenueAufbauen(); }
function doPost(e) { return mrWebDienst_(e); }

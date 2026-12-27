/**
 * Vereinsausweise (Google Wallet) · 56_Ausweise_Einstieg
 * Fassung 2.4 · 23.09.2026
 *
 * Die Einstiegspunkte dieses Skriptprojekts. Es gehört ausschließlich zur Tabelle
 * „TNDD Vereinsausweise" – deshalb darf es hier ein eigenes onOpen, doGet und doPost geben.
 *
 * Neu in 2.4: Menü und Prüfseite kommen aus 55_Ausweise_Dienst (mit Prüfdienst und Check-in-Knopf),
 * doPost beantwortet die Anfragen von Profitraining und Zentrale.
 */

/** Beim Öffnen der Tabelle: Menü „Vereinsausweise". Einfaches onOpen, kein löschbarer Trigger. */
function onOpen() {
  waMenueAufbauenMitDienst();
}

/** Web-App: die Prüfseite hinter dem QR-Code und der Browser-Ausweis – mit Check-in-Knopf. */
function doGet(e) {
  // Baut auf waPruefseite_ (54) auf; der Selbsttest aus 53 sucht diesen Namen hier.
  return waPruefseiteMitCheckin_(e);
}

/** Web-App: der Prüfdienst für die anderen Vereinssysteme (nur mit Dienstschlüssel). */
function doPost(e) {
  return waDienst_(e);
}

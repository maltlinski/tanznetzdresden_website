/**
 * Vereinsausweise (Google Wallet) · 55_Ausweise_Dienst
 * TanzNetzDresden e.V. · Fassung 2.5 · 27.12.2026
 *
 * Neu in 2.5 – die Website holt die Karte hier ab:
 *
 *   1. DIENST „link". { dienst: "link", mitglied: "M-0004", email: "…" } → persönlicher Link „Zu Google
 *      Wallet hinzufügen". Fehlt die Karte noch, wird sie angelegt; ist sie veraltet, erst aufgefrischt.
 *      Die Adresse muss zur Nummer passen, sonst gibt es keinen Link. Gegenstück: die Supabase-Funktion
 *      „ausweis" im Repository der Website, Einrichtung: docs/intern.md (Abschnitt „Google Wallet").
 *   2. MENÜ „Auf das Mitgliederregister umstellen …". Vergleicht erst, stellt dann nach Rückfrage um.
 *
 * Neu in 2.4 – der Ausweis wird zum Baustein für die anderen Vereinssysteme:
 *
 *   1. PRÜFDIENST (doPost). Andere Systeme fragen mit einem Dienstschlüssel:
 *        { dienst: "pruefen", code: "<Ausweis-ID>.<Token>" } → gültig? Mitglieds-ID, Name
 *        { dienst: "lage" }                                   → Zahlen für die Zentrale
 *      Der Dienst antwortet nur mit dem, was auch die Prüfseite zeigt – bzw. mit Zählwerten.
 *   2. CHECK-IN. Ist ein Ausweis gültig, zeigt die Prüfseite den Knopf „Beim Profitraining
 *      einchecken". Er öffnet das Profitraining-Formular mit Ausweis-Code, Name und Kategorie
 *      „Mitglied" vorausgefüllt. Das Profitraining prüft den Code beim Prüfdienst nach.
 *
 * Die Dateien 50–54 und 56 bleiben unverändert. 56_Ausweise_Einstieg (Fassung 2.4) leitet doGet, doPost
 * und das Menü hierher. Die Sicherheitsregeln bleiben: Das Skript öffnet keine fremde Tabelle, und
 * der Prüfdienst verrät nichts, was nicht auch der QR-Code verrät.
 */

var WA_DIENST_FASSUNG = '1.1';

var WA_STAMMDATEN_DIENST = [
  ['# Prüfdienst & Profitraining-Check-in', '', ''],
  ['ausweis.checkin_vorlage', '', 'Check-in-Link zum Profitraining-Formular mit den Platzhaltern {code} und {name}. ' +
    'Kommt aus der Profitraining-Tabelle: Menü Ausweisbrücke → Check-in-Vorlage anzeigen. Leer = kein Knopf auf der Prüfseite'],
  ['ausweis.checkin_text', 'Beim Profitraining einchecken', 'Beschriftung des Knopfs auf der Prüfseite']
];

// ───────────────────────────── Menü (ersetzt das aus 53, ergänzt um den Dienst) ─────────────────────────────

function waMenueAufbauenMitDienst() {
  var ui = waUi_();
  if (!ui) return;
  ui.createMenu('Vereinsausweise')
    .addItem('Status öffnen', 'waStatusOeffnen')
    .addSeparator()
    .addItem('Ausweise ausstellen und versenden …', 'waAusstellenUndVersenden')
    .addItem('Ausweis-Link für ein Mitglied anzeigen …', 'waLinkAnzeigen')
    .addItem('Ausweis-Mail erneut senden …', 'waMailErneutSenden')
    .addSeparator()
    .addItem('Ausweis neu ausstellen (alten sperren) …', 'waNeuAusstellen')
    .addItem('Ausweis sperren …', 'waSperren')
    .addItem('Ungültige Ausweise anonymisieren …', 'waAnonymisieren')
    .addSeparator()
    .addItem('Abgleich mit Google Wallet jetzt', 'waAbgleichJetzt')
    .addItem('Selbsttest', 'waSelbsttestMitDienst')
    .addSubMenu(ui.createMenu('Einrichtung')
      .addItem('Blätter prüfen / reparieren', 'waEinrichtungPruefen')
      .addItem('Auf das Mitgliederregister umstellen …', 'waRegisterUmstellen')
      .addItem('Externe Mitgliederquelle verknüpfen (nur lesen) …', 'waQuelleVerknuepfen')
      .addItem('Zugangsdaten (Dienstkonto) hinterlegen …', 'waZugangsdatenDialog')
      .addItem('Verbindung zu Google Wallet testen', 'waVerbindungTesten')
      .addItem('Automatik einrichten', 'waAutomatikEinrichten')
      .addSeparator()
      .addItem('Prüfdienst & Check-in einrichten', 'waDienstEinrichten')
      .addItem('Dienstschlüssel anzeigen …', 'waDienstschluesselAnzeigen')
      .addItem('Dienstschlüssel erneuern …', 'waDienstschluesselErneuern')
      .addSeparator()
      .addItem('Zugangsdaten entfernen …', 'waZugangsdatenEntfernen'))
    .addToUi();
}

// ───────────────────────────── Prüfdienst (doPost) ─────────────────────────────

/** Antwort des Prüfdienstes als JSON. Fehler werden nie als Stacktrace nach außen gegeben. */
function waDienst_(e) {
  waNeuerLauf_();
  var antwort;
  try {
    var body = {};
    try { body = JSON.parse((e && e.postData && e.postData.contents) || '{}') || {}; } catch (x) { body = {}; }
    antwort = waDienstAntwort_(body);
  } catch (err) {
    console.log('Prüfdienst: ' + err);
    antwort = { ok: false, fehler: 'interner Fehler' };
  }
  return ContentService.createTextOutput(JSON.stringify(antwort)).setMimeType(ContentService.MimeType.JSON);
}

/** Reine Verteilung – testbar ohne Web-App. */
function waDienstAntwort_(body) {
  var soll = PropertiesService.getScriptProperties().getProperty('WA_DIENST_SCHLUESSEL') || '';
  if (!soll || !body || !waGleich_(String(body.k || ''), soll)) return { ok: false, fehler: 'nicht berechtigt' };
  if (body.dienst === 'pruefen') return waDienstPruefen_(body.code);
  if (body.dienst === 'lage') return waDienstLage_();
  if (body.dienst === 'link') return waDienstLink_(body.mitglied, body.email);
  return { ok: false, fehler: 'unbekannter Dienst' };
}

/**
 * Ausweis-Code in ID und Token zerlegen. Akzeptiert „M-0004_v1.<Token>" und die vollständige
 * Prüfseiten-Adresse aus dem QR-Code (…/exec?a=…&t=…). Ergebnis { a, t } oder null.
 */
function waCodeZerlegen_(code) {
  var s = String(code || '').trim();
  if (!s) return null;
  var ma = s.match(/[?&]a=([^&#\s]+)/), mt = s.match(/[?&]t=([^&#\s]+)/);
  if (ma && mt) {
    try { return { a: decodeURIComponent(ma[1]), t: decodeURIComponent(mt[1]) }; } catch (e) { return null; }
  }
  var i = s.lastIndexOf('.');
  if (i <= 0 || i === s.length - 1) return null;
  return { a: s.substring(0, i), t: s.substring(i + 1) };
}

/** Der Code, den der Check-in-Link ins Formular trägt. Enthält nichts, was nicht auch im QR-Code steht. */
function waCheckinCode_(ausweisId) {
  return ausweisId + '.' + waPruefToken_(ausweisId);
}

/** { ok, art, gueltig, mitgliedsId, name, artText, grund } – dieselbe Prüfung wie die Prüfseite. */
function waDienstPruefen_(code) {
  var teile = waCodeZerlegen_(code);
  if (!teile) return { ok: true, art: 'unbekannt', gueltig: false, mitgliedsId: '', name: '', artText: '', grund: '' };
  var r = waPruefen_(teile.a, teile.t);
  var bekannt = r.art === 'gueltig' || r.art === 'ungueltig';
  return {
    ok: true,
    art: r.art,
    gueltig: r.art === 'gueltig',
    mitgliedsId: bekannt ? String(r.nummer || '') : '',
    name: bekannt ? String(r.name || '') : '',
    artText: bekannt ? String(r.artText || '') : '',
    grund: String(r.grund || '')
  };
}

/** Zählwerte für die Zentrale. Keine Namen, keine Adressen. */
function waDienstLage_() {
  var ausweise = waAusweiseLesen_();
  var z = { gueltig: 0, ohneMail: 0, ungueltig: 0, warten: 0, hinweise: 0 };
  ausweise.forEach(function (a) {
    if (a.status === 'aktiv' && a.wallet === 'ACTIVE') { z.gueltig++; if (!a.mail) z.ohneMail++; }
    if (a.wallet === 'INACTIVE') z.ungueltig++;
    if (a.wallet && ((a.status === 'aktiv') !== (a.wallet === 'ACTIVE'))) z.warten++;
    if (/^⚠/.test(a.hinweis)) z.hinweise++;
  });
  var mg = waMitglieder_();
  var heute = waHeute_();
  var aktiv = mg.quelleGestoert ? null : mg.liste.filter(function (m) { return waLage_(m, heute).gueltig; }).length;
  var st = waBlatt_(WA_BLATT.status);
  var gesamt = st ? String(st.getRange(14, 2).getValue() || '') : '';
  var letzter = st ? st.getRange(10, 2).getValue() : '';
  if (mg.quelleGestoert) gesamt = '⚠ Mitgliederquelle liefert gerade keine Daten';
  else if (!gesamt) gesamt = '? Statusblatt fehlt';
  return {
    ok: true,
    system: 'Vereinsausweise',
    fassung: WA_FASSUNG + ' / Dienst ' + WA_DIENST_FASSUNG,
    gesamt: gesamt,
    gueltig: z.gueltig, ohneMail: z.ohneMail, ungueltig: z.ungueltig, warten: z.warten, hinweise: z.hinweise,
    mitgliederAktiv: aktiv,
    letzterAbgleich: waIstDatum_(letzter) ? letzter.toISOString() : '',
    testmodus: waKJa_('ausweis.testmodus', true),
    checkin: !!waCheckinVorlage_(),
    zeit: new Date().toISOString()
  };
}

// ───────────────────────────── Karte für die Website ─────────────────────────────

/**
 * Link „Zu Google Wallet hinzufügen" für ein angemeldetes Mitglied der Website.
 * { ok: true, url } oder { ok: true, grund } mit
 *   gestoert    die verknüpfte Mitgliederquelle liefert gerade nichts
 *   unbekannt   Nummer steht nicht im Blatt „Mitglieder"
 *   email       Nummer gehört hier zu einer anderen Adresse (nie die Karte einer anderen Person herausgeben)
 *   test        Testmodus, Mitglied steht nicht in ausweis.test_mitglieder
 *   ohne        steht in ausweis.ohne_ausweis
 *   ungueltig   kein Anspruch (Beitrag offen, ausgetreten, noch nicht eingetreten)
 *   gesperrt    Ausweis wurde gesperrt, neu nur über das Menü
 * Verschickt nichts und nimmt keine Sperre zurück.
 */
function waDienstLink_(mitglied, email) {
  var id = String(mitglied || '').trim();
  var adresse = String(email || '').trim().toLowerCase();
  var stand = waLinkStand_(id, adresse);
  if (stand.grund) return { ok: true, grund: stand.grund };
  if (!stand.aktuell) {
    try {
      stand = waMitSperre_(function () {
        // Unter der Sperre neu lesen: Vielleicht hat das Menü oder der zweite Tipp die Karte gerade angelegt.
        var s = waLinkStand_(id, adresse);
        if (!s.grund && !s.aktuell) s.a = waKarteAuffrischen_(s);
        return s;
      });
    } catch (e) {
      waLog_('Fehler beim Anlegen', id, 'Website: ' + e.message);
      throw e;
    }
    if (stand.grund) return { ok: true, grund: stand.grund };
  }
  var url = waSpeicherLink_(stand.a.id);
  waLog_('Link an die Website', stand.a.id, '');
  return { ok: true, url: url };
}

/** Darf das Mitglied eine Karte haben, und ist die vorhandene auf Stand? { grund } oder { m, a, soll, ausweise, aktuell } */
function waLinkStand_(id, adresse) {
  var mg = waMitglieder_();
  if (mg.quelleGestoert) return { grund: 'gestoert' };
  var m = Object.prototype.hasOwnProperty.call(mg.nachId, id) ? mg.nachId[id] : null;
  if (!id || !m || !m.name) return { grund: 'unbekannt' };
  if (!waIstEmail_(adresse) || m.email.toLowerCase() !== adresse) return { grund: 'email' };
  if (waKJa_('ausweis.testmodus', true) && waKListe_('ausweis.test_mitglieder').indexOf(id) < 0) return { grund: 'test' };
  if (waKListe_('ausweis.ohne_ausweis').indexOf(id) >= 0) return { grund: 'ohne' };
  if (!waLage_(m).gueltig) return { grund: 'ungueltig' };
  var ausweise = waAusweiseLesen_();
  var a = waAktuelleAusweise_(ausweise)[id] || null;
  if (a && a.status === 'gesperrt') return { grund: 'gesperrt' };
  if (a && (!a.wallet || WA_STATUS_ENDGUELTIG.indexOf(a.status) >= 0)) {
    // Wie beim Ausstellen: abgebrochene Zeile weiterverwenden, nach „ersetzt"/„anonymisiert" die nächste Version
    return { m: m, a: null, zeile: a.wallet ? null : a, ausweise: ausweise, aktuell: false };
  }
  var soll = a ? waSoll_(a, m) : null;
  return {
    m: m, a: a, zeile: null, soll: soll, ausweise: ausweise,
    aktuell: !!a && a.status === 'aktiv' && a.wallet === soll.wallet && a.pruefsumme === soll.pruefsumme
  };
}

/** Karte anlegen oder auf den Soll-Zustand bringen (z. B. Beitrag seit heute bezahlt, Name geändert). */
function waKarteAuffrischen_(s) {
  waKlasseSicherstellen_();
  if (!s.a) return waNeuerAusweis_(s.m, s.zeile ? s.zeile.version : waNaechsteVersion_(s.ausweise, s.m.id), s.zeile);
  var a = s.a, vorher = a.status;
  waObjektUebertragen_(s.soll.koerper);
  a.status = s.soll.status; a.wallet = s.soll.wallet; a.name = s.soll.name; a.art = s.soll.art;
  a.pruefsumme = s.soll.pruefsumme; a.uebertragen = new Date();
  if (/^⚠/.test(a.hinweis) && !/^⚠ Mail/.test(a.hinweis)) a.hinweis = waHinweisOhneFehler_(a.hinweis);
  waAusweisSchreiben_(a);
  if (vorher !== a.status) waLog_('Status ' + vorher + ' → ' + a.status, a.id, a.name);
  return a;
}

// ───────────────────────────── Umstellung auf das Mitgliederregister ─────────────────────────────

var WA_REGISTER_SICHT = 'Sicht_Ausweise';
var WA_REGISTER_PROBE = 'Register_Probe';

/**
 * In zwei Schritten: Der erste Aufruf legt ein Probeblatt mit der Verknüpfung an (nur lesen), der zweite
 * vergleicht es mit der bisherigen Liste und stellt nach Rückfrage um. Bis dahin ändert sich an den Ausweisen nichts.
 */
function waRegisterUmstellen() {
  var titel = 'Auf das Mitgliederregister umstellen';
  waMenueLauf_(titel, function () {
    if (waBlatt_(WA_REGISTER_PROBE)) {
      var v = waRegisterVergleich_();
      if (v.stopp) { waMelden_(titel, v.text); return; }
      if (!waFragen_(titel, v.text + '\n\nJetzt umstellen?')) return;
      waMelden_(titel, waMitSperre_(waRegisterUebernehmen_));
      return;
    }
    if (waMitglieder_().verknuepft && String(waK_('quelle.blatt', '')) === WA_REGISTER_SICHT) {
      waMelden_(titel, 'Schon erledigt: Das Blatt „Mitglieder" kommt aus dem Mitgliederregister.');
      return;
    }
    var eingabe = waEingabe_(titel, 'Adresse der Tabelle „TNDD Mitgliederregister" (aus der Adresszeile kopieren).\n\n' +
      'Es entsteht erst nur ein Probeblatt zum Vergleichen. An den Ausweisen ändert sich noch nichts.');
    if (!eingabe) return;
    waMelden_(titel, waMitSperre_(function () { return waRegisterProbe_(eingabe); }));
  });
}

function waRegisterProbe_(adresse) {
  var id = waTabellenId_(adresse);
  if (!id) throw new Error('Das ist keine Tabellen-Adresse (https://docs.google.com/spreadsheets/d/…).');
  if (id === waTabelle_().getId()) throw new Error('Das ist die Adresse dieser Tabelle, nicht die des Registers.');
  var sh = waTabelle_().insertSheet(WA_REGISTER_PROBE);
  waFormelSetzen_(sh.getRange(1, 1), '=IMPORTRANGE("https://docs.google.com/spreadsheets/d/' + id + '","' + WA_REGISTER_SICHT + '!A1:H")');
  waLog_('Register: Probeblatt angelegt', '', id);
  return 'Fast fertig. Zwei Schritte noch:\n\n1. Blatt „' + WA_REGISTER_PROBE + '" öffnen, auf Zelle A1 zeigen und „Zugriff erlauben" klicken.\n' +
    '2. Wenn dort Mitglieder stehen: diesen Menüpunkt noch einmal wählen. Dann kommt der Vergleich.\n\n' +
    'Doch nicht? Das Blatt „' + WA_REGISTER_PROBE + '" einfach löschen.';
}

/** Liest das Probeblatt mit denselben Regeln wie das Blatt „Mitglieder". */
function waRegisterProbeLesen_() {
  var bisher = WA_BLATT.mitglieder;
  WA_BLATT.mitglieder = WA_REGISTER_PROBE;
  try { return waMitglieder_(); } finally { WA_BLATT.mitglieder = bisher; }
}

/** Was die Umstellung bewirken würde. { stopp, text } */
function waRegisterVergleich_() {
  var neu = waRegisterProbeLesen_();
  function stopp(text) { return { stopp: true, text: text }; }
  if (neu.quelleGestoert || !neu.verknuepft) {
    return stopp('Das Blatt „' + WA_REGISTER_PROBE + '" liefert noch nichts. Dort auf Zelle A1 zeigen und „Zugriff erlauben" klicken, kurz warten ' +
      'und den Menüpunkt noch einmal wählen. Bleibt es leer: Blatt löschen und mit der richtigen Adresse neu beginnen.');
  }
  if (neu.fehler.length) return stopp('Im Register stimmt etwas nicht:\n\n• ' + neu.fehler.join('\n• '));
  if (['email', 'status', 'eintritt', 'austritt', 'beitragsart'].some(function (f) { return neu.spalten[f] === undefined; })) {
    return stopp('Im Blatt „' + WA_REGISTER_PROBE + '" fehlen Spalten. Es muss die „' + WA_REGISTER_SICHT + '" des Mitgliederregisters zeigen.');
  }
  if (!neu.liste.length) return stopp('Im Register steht noch niemand. Mit der Umstellung würden alle Karten ungültig. Bitte warten, bis die Mitglieder dort freigegeben sind.');
  if (waKListe_('ausweis.status_inaktiv').map(function (s) { return s.toLowerCase(); }).indexOf('inaktiv') < 0) {
    return stopp('In den Stammdaten fehlt bei „ausweis.status_inaktiv" der Wert „inaktiv". So nennt das Register Mitglieder mit offenem Beitrag. Bitte ergänzen.');
  }

  var alt = waMitglieder_();
  if (alt.quelleGestoert) return stopp('Das bisherige Blatt „Mitglieder" liefert gerade keine Daten. Ohne Vergleich wird nicht umgestellt.');
  var ausweise = waAusweiseLesen_();
  var karten = waAktuelleAusweise_(ausweise);

  // Dieselbe Nummer für zwei Personen: Eine Karte würde den Namen wechseln.
  var norm = function (s) { return String(s || '').trim().toLowerCase().replace(/\s+/g, ' '); };
  var doppelt = [];
  neu.liste.forEach(function (n) {
    var a = alt.nachId[n.id], k = karten[n.id];
    if (k && k.status === 'anonymisiert') k = null;
    if (!a && !k) return;
    if (a && ((a.email && norm(a.email) === norm(n.email)) || norm(a.name) === norm(n.name))) return;
    if (!a && norm(k.name) === norm(n.name)) return;
    doppelt.push(n.id + ': bisher ' + (a ? a.name : k.name) + ', im Register ' + n.name);
  });
  if (doppelt.length) {
    return stopp('Noch nicht umstellbar: Dieselbe Nummer steht für zwei verschiedene Personen. Bitte im Register klären ' +
      '(Nummer anpassen, dazu „mr.naechste_nummer" über die höchste bisherige Nummer setzen):\n\n• ' + waKurzliste_(doppelt, 15) +
      '\n\nIst es dieselbe Person mit neuem Namen und neuer Adresse: erst im bisherigen Blatt „Mitglieder" angleichen.');
  }

  var heute = waHeute_();
  var gueltig = neu.liste.filter(function (m) { return waLage_(m, heute).gueltig; }).length;
  var weg = ausweise.filter(function (a) {
    return a.wallet === 'ACTIVE' && WA_STATUS_ENDGUELTIG.indexOf(a.status) < 0 && waSoll_(a, neu.nachId[a.mitglied] || null, heute).wallet === 'INACTIVE';
  });
  var text = 'Im Register: ' + neu.liste.length + ' Mitglieder, davon ' + gueltig + ' mit gültigem Ausweis.\nBisherige Liste: ' + alt.liste.length + ' Mitglieder.\n\n';
  text += weg.length ? 'Beim nächsten Abgleich ungültig, weil die Person nicht im Register steht oder der Beitrag offen ist (Karten: ' + weg.length + '):\n• ' +
    waKurzliste_(weg.map(function (a) { return a.mitglied + ' ' + a.name; }), 15) : 'Alle vorhandenen Karten bleiben gültig.';
  text += '\n\nDie bisherige Liste bleibt als eigenes Blatt erhalten.';
  return { stopp: false, text: text, weg: weg.length };
}

/** Tauscht die Blätter: Die Verknüpfung ist schon erlaubt, es gibt keinen Moment ohne Mitgliederliste. */
function waRegisterUebernehmen_() {
  // Zwischen Vergleich und Ja kann Zeit vergangen sein.
  var v = waRegisterVergleich_();
  if (v.stopp) return v.text;
  var t = waTabelle_();
  var probe = t.getSheetByName(WA_REGISTER_PROBE);
  var id = waTabellenId_(String(probe.getRange(1, 1).getFormula()));
  var altName = 'Mitglieder_alt';
  for (var i = 2; t.getSheetByName(altName); i++) altName = 'Mitglieder_alt' + i;
  t.getSheetByName(WA_BLATT.mitglieder).setName(altName);
  probe.setName(WA_BLATT.mitglieder);
  waStammdatumSetzen_('quelle.blatt', WA_REGISTER_SICHT);
  waStammdatumSetzen_('quelle.tabelle', 'https://docs.google.com/spreadsheets/d/' + id);
  waLog_('Auf das Mitgliederregister umgestellt', '', 'bisherige Liste: ' + altName);
  return '✓ Umgestellt. Die bisherige Liste heißt jetzt „' + altName + '" und wird nicht mehr gelesen.\n\n' +
    'Als Nächstes: Einrichtung → Selbsttest, dann „Abgleich mit Google Wallet jetzt".\n\n' +
    'Zurück geht es so: Blatt „Mitglieder" löschen, „' + altName + '" in „Mitglieder" umbenennen, in den Stammdaten „quelle.tabelle" leeren.';
}

// ───────────────────────────── Prüfseite mit Check-in-Knopf ─────────────────────────────

function waCheckinVorlage_() {
  var v = String(waK_('ausweis.checkin_vorlage', '')).trim();
  if (!v || v.indexOf('{code}') < 0) return '';
  return /^https:\/\/docs\.google\.com\/forms\/\S+$/.test(v) ? v : '';
}

/** Persönlicher Check-in-Link: Formular mit Ausweis-Code und Name vorausgefüllt. '' ohne Vorlage. */
function waCheckinLink_(ausweisId, name) {
  var v = waCheckinVorlage_();
  if (!v) return '';
  return v.split('{code}').join(encodeURIComponent(waCheckinCode_(ausweisId)))
    .split('{name}').join(encodeURIComponent(String(name || '')));
}

/** Wie waPruefseite_ aus 54 – bei gültigem Ausweis zusätzlich mit Check-in-Knopf. */
function waPruefseiteMitCheckin_(e) {
  waNeuerLauf_();
  var p = (e && e.parameter) || {};
  var a = String(p.a || ''), t = String(p.t || '');
  var erg;
  try {
    erg = waPruefen_(a, t);
  } catch (err) {
    console.log('Prüfseite: ' + err);
    erg = { art: 'fehler', verein: '' };
  }
  var html = waPruefHtml_(erg);
  if (erg.art === 'gueltig') {
    var link = '';
    try { link = waCheckinLink_(a, erg.name); } catch (x) { link = ''; }
    if (link) html = html.replace('</main>', waCheckinKnopfHtml_(link) + '</main>');
  }
  return HtmlService.createHtmlOutput(html)
    .setTitle(erg.verein ? 'Vereinsausweis · ' + erg.verein : 'Vereinsausweis')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/** Knopf im TNDD-Aussehen. target=_top: Apps Script zeigt die Seite in einem Rahmen. */
function waCheckinKnopfHtml_(link) {
  var text = String(waK_('ausweis.checkin_text', 'Beim Profitraining einchecken'));
  return '<a href="' + waHtml_(link) + '" target="_top" rel="noopener" ' +
    'style="display:flex;flex-direction:column;gap:2px;background:#6dc6de;color:#33163a;text-decoration:none;' +
    'border-radius:12px;padding:16px;font-weight:700;font-size:18px;border-bottom:4px solid #e61f5e">' +
    waHtml_(text) + ' →<span style="font-weight:400;font-size:14px;color:#33163a">Check in to Profitraining · ' +
    'erst bezahlen, dann einchecken</span></a>';
}

// ───────────────────────────── Einrichtung ─────────────────────────────

function waDienstEinrichten() {
  waMenueLauf_('Prüfdienst & Check-in einrichten', function () {
    var bericht = waMitSperre_(waDienstEinrichten_);
    waMelden_('Prüfdienst & Check-in einrichten', bericht.join('\n'));
  });
}

function waDienstEinrichten_() {
  var bericht = [];
  var sd = waBlatt_(WA_BLATT.stammdaten);
  if (!sd) throw new Error('Blatt „Stammdaten" fehlt – zuerst Einrichtung → Blätter prüfen / reparieren.');
  var letzte = waLetzteDatenzeile_(sd);
  var vorhanden = {};
  if (letzte >= 2) sd.getRange(2, 1, letzte - 1, 1).getValues().forEach(function (z) { vorhanden[String(z[0]).trim()] = true; });
  var neu = WA_STAMMDATEN_DIENST.filter(function (z) { return !vorhanden[z[0]]; });
  if (neu.length && neu.every(function (z) { return z[0].charAt(0) === '#'; })) neu = [];
  if (neu.length) {
    sd.getRange(letzte + 1, 1, neu.length, 3).setValues(neu);
    bericht.push('✓ Stammdaten ergänzt: ' + neu.filter(function (z) { return z[0].charAt(0) !== '#'; }).map(function (z) { return z[0]; }).join(', '));
  }
  waLauf_().konfig = null;
  if (!PropertiesService.getScriptProperties().getProperty('WA_DIENST_SCHLUESSEL')) {
    waDienstschluesselNeu_();
    bericht.push('✓ Dienstschlüssel erzeugt (Einrichtung → Dienstschlüssel anzeigen)');
  } else {
    bericht.push('✓ Dienstschlüssel vorhanden');
  }
  bericht.push('');
  bericht.push('Jetzt einmal NEU BEREITSTELLEN, sonst kennt die Web-App den Prüfdienst noch nicht: Apps Script → Bereitstellen → ' +
    'Bereitstellungen verwalten → Stift → Version: Neue Version → Bereitstellen. Die Adresse bleibt gleich.');
  bericht.push('Danach: Dienstschlüssel und Prüfseiten-Adresse in der Profitraining-Tabelle (Ausweisbrücke → Einrichten) und in der Zentrale hinterlegen. ' +
    'Für die Website kommen beide als Secrets in die Supabase-Funktion „ausweis".');
  return bericht;
}

function waDienstschluesselNeu_() {
  var roh = Utilities.getUuid() + Utilities.getUuid() + String(Date.now());
  var s = waB64uBytes_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, roh, Utilities.Charset.UTF_8)).substring(0, 40);
  PropertiesService.getScriptProperties().setProperty('WA_DIENST_SCHLUESSEL', s);
  waLog_('Dienstschlüssel erzeugt', '', '');
  return s;
}

function waDienstschluesselAnzeigen() {
  waMenueLauf_('Dienstschlüssel', function () {
    var s = PropertiesService.getScriptProperties().getProperty('WA_DIENST_SCHLUESSEL');
    if (!s) { waMelden_('Dienstschlüssel', 'Noch keiner – Einrichtung → Prüfdienst & Check-in einrichten.'); return; }
    var url = String(waK_('ausweis.pruefseite_url', ''));
    waMelden_('Dienstschlüssel', 'Diesen Schlüssel nur in die Profitraining-Tabelle (Ausweisbrücke → Einrichten) und in die Zentrale ' +
      '(Einrichtung → Dienstschlüssel hinterlegen, Kürzel AW) kopieren und bei Supabase als Secret AUSWEISE_SCHLUESSEL – nirgendwo sonst hin, nicht in Tabellen, nicht in Chats.\n\n' +
      s + '\n\nAdresse des Prüfdienstes (= Prüfseite):\n' + (url || '(ausweis.pruefseite_url fehlt)'));
  });
}

function waDienstschluesselErneuern() {
  waMenueLauf_('Dienstschlüssel erneuern', function () {
    if (!waFragen_('Dienstschlüssel erneuern', 'Der bisherige Schlüssel wird sofort ungültig. Profitraining, Zentrale und Website können den ' +
      'Dienst erst wieder nutzen, wenn dort der neue Schlüssel hinterlegt ist. Das Profitraining trägt Anmeldungen in der ' +
      'Zwischenzeit weiter ein, nur mit dem Vermerk „nicht prüfbar".\n\nDie Ausweise und QR-Codes der Mitglieder bleiben gültig.\n\nErneuern?')) return;
    waDienstschluesselNeu_();
    waDienstschluesselAnzeigen();
  });
}

// ───────────────────────────── Selbsttest mit Dienst ─────────────────────────────

function waSelbsttestMitDienst() {
  waMenueLauf_('Selbsttest', function () {
    var e = waSelbsttestErgebnis_(true);
    waDienstSelbsttest_(e.probleme, e.hinweise);
    var text = e.probleme.length ? 'Probleme:\n• ' + e.probleme.join('\n• ') : 'Keine Probleme gefunden.';
    if (e.hinweise.length) text += '\n\nHinweise:\n• ' + e.hinweise.join('\n• ');
    waMelden_('Selbsttest Vereinsausweise', waKurzliste_(text.split('\n'), 60));
  });
}

function waDienstSelbsttest_(probleme, hinweise) {
  var gebaut = typeof doPost === 'function' && String(doPost).indexOf('waDienst_') >= 0;
  if (!gebaut) probleme.push('doPost fehlt – Datei 56_Ausweise_Einstieg (Fassung 2.4) übernehmen, sonst gibt es keinen Prüfdienst.');
  if (typeof doGet === 'function' && String(doGet).indexOf('waPruefseiteMitCheckin_') < 0) {
    hinweise.push('doGet zeigt die Prüfseite ohne Check-in-Knopf – Datei 56_Ausweise_Einstieg (Fassung 2.4) übernehmen.');
  }
  var schluessel = PropertiesService.getScriptProperties().getProperty('WA_DIENST_SCHLUESSEL') || '';
  if (!schluessel) hinweise.push('Kein Dienstschlüssel – Profitraining und Zentrale können den Prüfdienst nicht nutzen (Einrichtung → Prüfdienst & Check-in einrichten).');
  var v = String(waK_('ausweis.checkin_vorlage', '')).trim();
  if (v && !waCheckinVorlage_()) probleme.push('ausweis.checkin_vorlage ist keine Formular-Adresse mit {code} – aus der Profitraining-Tabelle neu kopieren (Ausweisbrücke → Check-in-Vorlage anzeigen).');
  else if (!v) hinweise.push('Kein Check-in-Link hinterlegt – die Prüfseite zeigt keinen Knopf „Beim Profitraining einchecken".');
  else if (v.indexOf('{name}') < 0) hinweise.push('Check-in-Vorlage ohne {name} – Mitglieder müssen ihren Namen selbst eintippen.');

  // Ende-zu-Ende: den eigenen Prüfdienst so aufrufen, wie es Profitraining und Zentrale tun.
  var url = String(waK_('ausweis.pruefseite_url', ''));
  if (gebaut && schluessel && WA_PRUEFSEITE_MUSTER.test(url)) {
    try {
      var r = UrlFetchApp.fetch(url, { method: 'post', contentType: 'application/json', muteHttpExceptions: true, followRedirects: true,
        payload: JSON.stringify({ dienst: 'lage', k: schluessel }) });
      var j = null;
      try { j = JSON.parse(r.getContentText()); } catch (x) { j = null; }
      if (!j) probleme.push('Der Prüfdienst antwortet nicht mit Daten (' + r.getResponseCode() + '). Meist fehlt die neue Bereitstellung: ' +
        'Bereitstellen → Bereitstellungen verwalten → Stift → Version: Neue Version.');
      else if (!j.ok) probleme.push('Der Prüfdienst lehnt ab: ' + (j.fehler || '?'));
      else hinweise.push('Prüfdienst antwortet: ' + j.gueltig + ' gültige Ausweise' + (j.checkin ? ', Check-in eingerichtet' : '') + '.');
    } catch (x) { probleme.push('Prüfdienst nicht erreichbar: ' + x.message); }
  }
}

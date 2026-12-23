/**
 * TNDD Mitgliederregister · 77_Register_Website
 * TanzNetzDresden e.V. · Fassung 1.0 · 23.12.2026
 *
 * Verbindung zur Website (tanznetzdresden.de), als Dienst nach Kosmos-Regel R3:
 *   { dienst: "antraege", antraege: [ … ] }              Anträge von „Mitglied werden“ → „Anmeldungen“, Zahlungsmail
 *   { dienst: "stand", emails: [ … ], anmeldungen: [ … ] }  Nummer, Art, Eintritt, bezahlt bis, Austritt
 *
 * Ein Antrag von der Website durchläuft genau denselben Weg wie eine Antwort aus dem Google-Formular
 * (mrAnmeldungAnlegen_): Prüfung, Dubletten, Anmeldenummer, Eingangsbuch, Mail. Das Register bleibt führend; die
 * Website liest nur. Anschrift, Telefon und Beträge gibt der Dienst nie heraus, und den Stand nur zu Adressen, nach
 * denen die Website fragt.
 *
 * Gegenstück: supabase/functions/register im Repository der Website. Einrichtung: docs/mitgliederregister.md dort.
 * Die Dateien 70–75 bleiben unverändert. 76_Register_Einstieg (Fassung 1.1) leitet doPost und das Menü hierher.
 */

var MR_WEB_SCHLUESSEL = 'MR_DIENST_SCHLUESSEL';

// ───────────────────────────── Dienst ─────────────────────────────

/** Antwort als JSON. Fehler gehen nie als Stacktrace nach außen. */
function mrWebDienst_(e) {
  mrNeuerLauf_();
  var antwort;
  try {
    var body = {};
    try { body = JSON.parse((e && e.postData && e.postData.contents) || '{}') || {}; } catch (x) { body = {}; }
    antwort = mrWebAntwort_(body);
  } catch (err) {
    mrLog_('Fehler', '', 'Website: ' + (err && err.message ? err.message : err));
    antwort = { ok: false, fehler: 'interner Fehler, siehe MR_Log' };
  }
  return ContentService.createTextOutput(JSON.stringify(antwort)).setMimeType(ContentService.MimeType.JSON);
}

/** Reine Verteilung – testbar ohne Web-App. */
function mrWebAntwort_(body) {
  var soll = PropertiesService.getScriptProperties().getProperty(MR_WEB_SCHLUESSEL) || '';
  if (!soll || !mrWebGleich_(String(body.k || ''), soll)) return { ok: false, fehler: 'nicht berechtigt (Dienstschlüssel stimmt nicht)' };
  if (body.dienst === 'antraege') return mrWebAntraege_(body.antraege || []);
  if (body.dienst === 'stand') return mrWebStand_(body.emails || [], body.anmeldungen || []);
  return { ok: false, fehler: 'unbekannter Dienst' };
}

/** Vergleich, dessen Dauer nichts über den Schlüssel verrät. */
function mrWebGleich_(a, b) {
  var gleich = a.length === b.length ? 0 : 1;
  for (var i = 0; i < b.length; i++) gleich |= (a.charCodeAt(i) || 0) ^ b.charCodeAt(i);
  return gleich === 0;
}

/** Anträge eintragen. Ein schon verarbeiteter Antrag wird nicht noch einmal angelegt, nur seine Nummer gemeldet. */
function mrWebAntraege_(antraege) {
  // Wie beim Öffnen des Formulars: ohne Kontodaten käme eine Anmeldung ohne Zahlungsmail an.
  var fehlt = mrKonfigProbleme_();
  if (fehlt.length) return { ok: false, fehler: 'Stammdaten unvollständig: ' + fehlt.join(' ') };
  return mrMitSperre_(function () {
    var an = mrZeilen_(MR_BLATT.anmeldungen, MR_KOPF_ANMELDUNGEN.length);
    var mg = mrZeilen_(MR_BLATT.mitglieder, MR_KOPF_MITGLIEDER.length);
    var buch = mrEingangsbuch_(an);
    var schon = {};
    mrZeilen_(MR_BLATT.eingang, MR_KOPF_EINGANG.length).forEach(function (r) { schon[String(r[0])] = String(r[1]); });
    var ergebnis = [];
    antraege.forEach(function (w) {
      if (!/^[0-9a-f-]{36}$/.test(String(w.id)) || mrZeitUebrig_() < 30000) return;
      var schluessel = 'W' + w.id;
      var zeile = an.filter(function (z) { return String(z[MR_AN.schluessel]) === schluessel; })[0];
      if (!zeile && !buch.bekannt[schluessel]) {
        zeile = mrAnmeldungAnlegen_(mrWebLesen_(w), schluessel, an, mg, buch.nummern).zeile;
        buch.bekannt[schluessel] = true;
        buch.nummern.push(String(zeile[MR_AN.nr]));
        an.push(zeile);
      }
      // Zeile auf Löschwunsch entfernt: Nummer aus dem Eingangsbuch
      ergebnis.push({ id: w.id, nr: zeile ? String(zeile[MR_AN.nr]) : schon[schluessel], status: zeile ? String(zeile[MR_AN.status]) : 'gelöscht' });
    });
    return { ok: true, ergebnis: ergebnis };
  });
}

/** Antrag von der Website in der Form von mrAntwortLesen_ */
function mrWebLesen_(w) {
  function t(k) { return mrSauber_(w[k]).slice(0, 200); }
  var zeit = new Date(String(w.zeit || ''));
  return {
    zeit: isNaN(zeit.getTime()) ? new Date() : zeit,
    art: w.art === 'bisher' ? 'bisher' : 'neu',
    nummer: mrMitgliedsIdNorm_(t('nummer')),
    nummerRoh: t('nummer'),
    seit: /^(19|20)\d\d$/.test(t('seit')) ? +t('seit') : '',
    vorname: t('vorname'),
    nachname: t('nachname'),
    email: t('email').toLowerCase(),
    telefon: t('telefon'),
    strasse: t('strasse'),
    plz: t('plz'),
    ort: t('ort'),
    beitragsart: mrBeitragsart_(t('beitragsart')) ? t('beitragsart') : '',
    beitragsartRoh: t('beitragsart'),
    organisation: t('organisation'),
    satzung: w.satzung === true,
    datenschutz: w.datenschutz === true,
    volljaehrig: w.volljaehrig === true,
    fotos: w.fotos === true,
    newsletter: w.newsletter === true
  };
}

/** Stand für Konten der Website. Organisationen fehlen: Sie haben keinen Ausweis, die Adresse gehört der Ansprechperson. */
function mrWebStand_(emails, anmeldungen) {
  var gefragt = {}, je = mrBezahlteJahre_(), beste = {}, jahr = mrHeute_().getFullYear();
  emails.forEach(function (m) { gefragt[String(m).toLowerCase()] = true; });
  mrZeilen_(MR_BLATT.mitglieder, MR_KOPF_MITGLIEDER.length).forEach(function (m) {
    var email = String(m[MR_MG.email]).trim().toLowerCase();
    if (!gefragt[email] || mrKennungMg_(m)) return;
    // Zwei Einträge mit derselben Adresse: der laufende gilt
    if (beste[email] && (mrAusgetreten_(m) || !mrAusgetreten_(beste[email]))) return;
    beste[email] = m;
  });
  var nr = {};
  mrZeilen_(MR_BLATT.anmeldungen, MR_KOPF_ANMELDUNGEN.length).forEach(function (z) {
    if (anmeldungen.indexOf(String(z[MR_AN.nr])) >= 0) nr[String(z[MR_AN.nr])] = String(z[MR_AN.status]);
  });
  anmeldungen.forEach(function (n) { if (!nr[n]) nr[n] = 'gelöscht'; });
  return {
    ok: true,
    mitglieder: Object.keys(beste).map(function (email) {
      var m = beste[email], bis = 0;
      Object.keys(je[String(m[MR_MG.id])] || {}).forEach(function (j) { bis = Math.max(bis, +j); });
      return {
        email: email,
        nummer: String(m[MR_MG.id]),
        beitragsart: String(m[MR_MG.beitragsart]).trim().toLowerCase(),
        seit: mrWebTag_(m[MR_MG.eintritt]),
        austritt: mrWebTag_(m[MR_MG.austritt]),
        bis: mrBeitragsfrei_(m[MR_MG.beitragsart]) ? jahr : bis || ''
      };
    }),
    anmeldungen: nr
  };
}

function mrWebTag_(v) {
  var d = mrDatum_(v);
  return d ? Utilities.formatDate(d, mrZeitzone_(), 'yyyy-MM-dd') : '';
}

// ───────────────────────────── Menü und Dienstschlüssel ─────────────────────────────

function mrWebMenueAufbauen() {
  var ui = mrUi_();
  if (!ui) return;
  ui.createMenu('Website')
    .addItem('Dienstschlüssel anzeigen …', 'mrWebSchluesselAnzeigen')
    .addItem('Dienstschlüssel erneuern …', 'mrWebSchluesselErneuern')
    .addToUi();
}

function mrWebSchluesselNeu_() {
  var roh = Utilities.getUuid() + Utilities.getUuid() + Utilities.getUuid();
  var s = Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, roh, Utilities.Charset.UTF_8)).replace(/=+$/, '');
  PropertiesService.getScriptProperties().setProperty(MR_WEB_SCHLUESSEL, s);
  mrLog_('Dienstschlüssel für die Website erzeugt', '', '');
  return s;
}

function mrWebSchluesselAnzeigen() {
  mrMenueLauf_('Dienstschlüssel', function () {
    var s = PropertiesService.getScriptProperties().getProperty(MR_WEB_SCHLUESSEL) || mrWebSchluesselNeu_();
    mrMelden_('Dienstschlüssel für die Website', 'Diesen Schlüssel nur in Supabase hinterlegen (Edge Functions → Secrets → REGISTER_SCHLUESSEL), ' +
      'nirgendwo sonst: nicht in Tabellen, nicht in Chats, nicht in E-Mails.\n\n' + s);
  });
}

function mrWebSchluesselErneuern() {
  mrMenueLauf_('Dienstschlüssel erneuern', function () {
    if (!mrFragen_('Dienstschlüssel erneuern', 'Der bisherige Schlüssel gilt sofort nicht mehr. Bis der neue in Supabase steht, bleiben Anträge auf der ' +
      'Website liegen und werden danach nachgeholt. Erneuern?')) return;
    mrWebSchluesselNeu_();
    mrWebSchluesselAnzeigen();
  });
}

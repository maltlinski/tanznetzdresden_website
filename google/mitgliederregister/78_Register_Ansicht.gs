/**
 * TNDD Mitgliederregister · 78_Register_Ansicht
 * TanzNetzDresden e.V. · Fassung 1.0 · 23.12.2026
 *
 * Die einfache Bedienung: ein Blatt „Übersicht“, aufgeräumte Blätter und die Seitenleiste „Aufgaben“, in der man
 * Zahlungen abhakt, Hinweise klärt und Mitglieder aufnimmt, ohne Nummern abzutippen.
 *
 * Gerechnet und gebucht wird weiter in den Dateien 70–75. Blattnamen, Kopfzeilen und Spaltenfolge bleiben, wie sie
 * sind: Darauf bauen das Skript, die Vereinsausweise (Sicht_Ausweise), die Zentrale (MR_Status) und die Website.
 *
 * Einrichten: Menü Mitgliederregister → Einrichtung → Ansicht einrichten. Mehrfaches Ausführen schadet nicht.
 */

var MR_UEBERSICHT = 'Übersicht';
var MR_FARBE = {
  lila: '#2E1A4D', lilaHell: '#EDE9F2', magenta: '#B0144F', magentaHell: '#FCE4ED', grau: '#5A4F70',
  gelb: '#FFF3D6', gruen: '#E3F3E6', blau: '#E3EDFA', stumm: '#F3F3F5', weiss: '#FFFFFF'
};

// ───────────────────────────── Menü ─────────────────────────────

function mrEinfachMenue() {
  var ui = mrUi_();
  if (!ui) return;
  ui.createMenu('Mitgliederregister')
    .addItem('Aufgaben öffnen', 'mrAufgabenOeffnen')
    .addSeparator()
    .addItem('Zahlungserinnerungen senden …', 'mrErinnern')
    .addItem('Beitragsrunde für ein Jahr …', 'mrBeitragsrunde')
    .addSeparator()
    .addSubMenu(ui.createMenu('Einrichtung')
      .addItem('Selbsttest', 'mrSelbsttest')
      .addItem('Ansicht einrichten', 'mrAnsichtEinrichten')
      .addItem('Technische Blätter ein-/ausblenden', 'mrTechnikUmschalten')
      .addSeparator()
      .addItem('Formular öffnen (Anmeldungen annehmen)', 'mrFormularOeffnen')
      .addItem('Formular schließen', 'mrFormularSchliessen')
      .addItem('Formular-Texte aktualisieren', 'mrFormularAktualisieren')
      .addItem('Formular anlegen', 'mrFormularAnlegen')
      .addSeparator()
      .addItem('Blätter prüfen / reparieren', 'mrEinrichtungPruefen')
      .addItem('Automatik einrichten', 'mrAutomatikEinrichten')
      .addItem('Unverarbeitete Anmeldungen nachholen', 'mrNachholen')
      .addItem('Sicht für die Ausweise jetzt aktualisieren', 'mrSichtJetzt'))
    .addToUi();
}

// ───────────────────────────── Seitenleiste: Daten ─────────────────────────────

function mrAufgabenOeffnen() {
  mrMenueLauf_('Aufgaben', function () {
    SpreadsheetApp.getUi().showSidebar(HtmlService.createHtmlOutput(MR_AUFGABEN_HTML).setTitle('Aufgaben'));
  });
}

/** Alles, was die Seitenleiste zeigt. Nur Texte und Zahlen: Datumswerte kämen im Browser nicht an. */
function mrAufgabenDaten() {
  mrNeuerLauf_();
  return mrMitSperre_(mrAufgabenLesen_);
}

function mrAufgabenLesen_() {
  var heute = mrHeute_(), frist = mrKZahl_('beitrag.frist_tage', 14);
  var an = mrZeilen_(MR_BLATT.anmeldungen, MR_KOPF_ANMELDUNGEN.length);
  // „Bezahlt am“ von Hand getippt? Gleich nachziehen, nicht erst im Tageslauf.
  an.forEach(function (z) {
    if (String(z[MR_AN.status]) === MR_AN_STATUS.offen && mrAnmeldungBezahlt_(z)) {
      z[MR_AN.status] = MR_AN_STATUS.bezahlt;
      mrZeileSchreiben_(MR_BLATT.anmeldungen, z);
    }
  });
  var mg = mrZeilen_(MR_BLATT.mitglieder, MR_KOPF_MITGLIEDER.length), nachId = {};
  mg.forEach(function (m) { nachId[String(m[MR_MG.id])] = m; });

  var zahlungen = [], klaeren = [], imHinweis = {};
  an.forEach(function (z) {
    var nr = String(z[MR_AN.nr]), st = String(z[MR_AN.status]);
    if (st === MR_AN_STATUS.offen) {
      zahlungen.push(mrAufgabeZahlungsZeile_(nr, mrAnzeigename_(z[MR_AN.vorname], z[MR_AN.nachname], z[MR_AN.organisation]),
        'Anmeldung', z[MR_AN.soll], z[MR_AN.betrag], z[MR_AN.eingang], heute, frist));
    }
    if ([MR_AN_STATUS.offen, MR_AN_STATUS.bezahlt, MR_AN_STATUS.pruefen].indexOf(st) < 0) return;
    mrAufgabeHinweise_(z).forEach(function (h) { klaeren.push(h); imHinweis[nr] = true; });
  });
  mrZeilen_(MR_BLATT.beitraege, MR_KOPF_BEITRAEGE.length).forEach(function (b) {
    if (mrDatum_(b[MR_BT.bezahltAm])) return;
    var m = nachId[String(b[MR_BT.mitglied])];
    zahlungen.push(mrAufgabeZahlungsZeile_(String(b[MR_BT.nr]),
      m ? mrAnzeigename_(m[MR_MG.vorname], m[MR_MG.nachname], m[MR_MG.organisation]) : String(b[MR_BT.mitglied]),
      'Beitrag ' + b[MR_BT.jahr], b[MR_BT.soll], b[MR_BT.betrag], b[MR_BT.mail], heute, frist));
  });
  zahlungen.sort(function (a, b) { return a.name.localeCompare(b.name); });

  var plan = mrFreigabePlan_();
  // Was die Freigabe zurückhält, ohne dass es als ⚠ in der Tabelle steht (etwa eine schon vergebene Nummer)
  plan.zurueck.forEach(function (e) {
    var nr = String(e.z[MR_AN.nr]);
    if (imHinweis[nr]) return;
    klaeren.push({ nr: nr, name: mrAufgabeName_(e.z), text: e.grund, teil: '', knoepfe: /Nr\.|Nummer/.test(e.grund) ? [['nummer', 'Neue Nummer vergeben']] : [] });
  });

  var erinnern = mrErinnerungsPlan_();
  return {
    zahlungen: zahlungen,
    klaeren: klaeren,
    aufnehmen: plan.bereit.map(function (e) {
      return { nr: String(e.z[MR_AN.nr]), id: e.id, name: mrAufgabeName_(e.z), art: mrBeitragsart_(e.z[MR_AN.beitragsart]).name,
        zusatz: e.wieder ? 'Wiedereintritt' : e.uebernommen ? 'behält die bisherige Nummer' : '', folge: e.folgejahre.join(', ') };
    }),
    nachtragen: plan.nachtragen.length,
    mehr: plan.mehr,
    erinnern: erinnern.an.length + erinnern.bt.length,
    mitglieder: mg.map(function (m) {
      return { id: String(m[MR_MG.id]), name: mrAnzeigename_(m[MR_MG.vorname], m[MR_MG.nachname], m[MR_MG.organisation]),
        email: String(m[MR_MG.email]), art: (mrBeitragsart_(m[MR_MG.beitragsart]) || { name: String(m[MR_MG.beitragsart]) }).name,
        status: mrAusgetreten_(m) ? 'ausgetreten' : 'aktiv', bis: String(m[MR_MG.bezahltBis]), austritt: mrDatumText_(mrDatum_(m[MR_MG.austritt])) };
    }),
    heute: Utilities.formatDate(heute, mrZeitzone_(), 'yyyy-MM-dd')
  };
}

function mrAufgabeName_(z) { return mrAnzeigename_(z[MR_AN.vorname], z[MR_AN.nachname], z[MR_AN.organisation]); }

function mrAufgabeZahlungsZeile_(nr, name, was, soll, ist, seit, heute, frist) {
  var s = mrZahl_(soll) || 0, i = mrZahl_(ist) || 0, d = mrDatum_(seit);
  return { nr: nr, name: name, was: was, offen: Math.max(Math.round((s - i) * 100) / 100, 0) || s, soll: mrEuro_(s), ist: i ? mrEuro_(i) : '',
    seit: mrDatumText_(d), spaet: !!d && mrTageZwischen_(d, heute) > frist };
}

/** Je ⚠ in der Spalte „Hinweis“ ein Eintrag mit den passenden Antworten. Teilzahlungen stehen bei den Zahlungen. */
function mrAufgabeHinweise_(z) {
  return String(z[MR_AN.hinweis]).split(' · ').filter(function (t) { return t.indexOf('⚠') >= 0 && t.indexOf('Teilzahlung') < 0; }).map(function (t) {
    var knoepfe = [['geklaert', 'Geklärt, passt']];
    if (/früheres Mitglied M-\d{4} \(/.test(t)) knoepfe = [['dasselbe', 'Ist dasselbe Mitglied'], ['geklaert', 'Ist jemand anderes']];
    else if (/gleicher Name|gleiche Organisation/.test(t)) knoepfe = [['geklaert', 'Ist jemand anderes']];
    else if (/Nummer M-\d{4} gehört schon/.test(t)) knoepfe = [['nummer', 'Neue Nummer vergeben']];
    else if (/Nummer M-\d{4} steht auch/.test(t)) knoepfe = [['geklaert', 'Nummer gehört hierher'], ['nummer', 'Neue Nummer vergeben']];
    else if (/Ehrenmitgliedschaft bestätigen/.test(t)) knoepfe = [['geklaert', 'Ist Ehrenmitglied']];
    else if (/unvollständig/.test(t)) knoepfe = [['ergaenzt', 'Angaben sind ergänzt']];
    var text = /Ehrenmitgliedschaft bestätigen/.test(t) ? 'Meldet sich als Ehrenmitglied an (beitragsfrei). Stimmt das?'
      : t.replace(/⚠\s*/, '').replace(/ – ist es dasselbe Mitglied,.*$/, '').replace(/ – vor der Freigabe (prüfen|klären).*$/, '');
    return { nr: String(z[MR_AN.nr]), name: mrAufgabeName_(z), text: text.charAt(0).toUpperCase() + text.slice(1), teil: t, knoepfe: knoepfe };
  });
}

// ───────────────────────────── Seitenleiste: Handlungen ─────────────────────────────

/** Führt eine Handlung unter der Sperre aus und gibt Meldung und neuen Stand zurück. */
function mrAufgabeLauf_(fn) {
  mrNeuerLauf_();
  return mrMitSperre_(function () {
    var meldung = fn();
    return { meldung: meldung, daten: mrAufgabenLesen_() };
  });
}

function mrAufgabeAnmeldung_(nr) {
  var z = mrZeilen_(MR_BLATT.anmeldungen, MR_KOPF_ANMELDUNGEN.length).filter(function (x) { return String(x[MR_AN.nr]) === String(nr); })[0];
  if (!z) throw new Error(nr + ' gibt es nicht mehr.');
  return z;
}

function mrAufgabeDatum_(text, was) {
  var d = mrDatum_(String(text || ''));
  if (!d) throw new Error('Bitte ' + was + ' als Datum angeben.');
  return d;
}

function mrAufgabeZahlung(nr, betrag, datum) {
  return mrAufgabeLauf_(function () {
    var info = mrZahlungFinden_(String(nr));
    if (info.fehler) throw new Error(info.fehler);
    var b = mrZahl_(betrag), d = mrAufgabeDatum_(datum, 'den Tag des Eingangs');
    if (b === null || b <= 0) throw new Error('„' + betrag + '“ ist kein Betrag.');
    if (d.getTime() > mrHeute_().getTime()) throw new Error('Das Datum liegt in der Zukunft.');
    return mrZahlungBuchen_(String(nr), b, d);
  });
}

/** beschluss = { 'AN-…': 'M-…' }, genau die Liste, die in der Seitenleiste stand (Vorschau = Beschluss, wie im Menü). */
function mrAufgabeAufnehmen(beschluss) {
  return mrAufgabeLauf_(function () { return mrFreigabeAusfuehren_(beschluss || {}); });
}

function mrAufgabeKlaeren(nr, teil, antwort) {
  return mrAufgabeLauf_(function () {
    var z = mrAufgabeAnmeldung_(nr), alt = String(z[MR_AN.hinweis]), text = '✓ Geklärt.';
    if ([MR_AN_STATUS.offen, MR_AN_STATUS.bezahlt, MR_AN_STATUS.pruefen].indexOf(String(z[MR_AN.status])) < 0) throw new Error(nr + ' ist schon erledigt.');
    if (teil && alt.split(' · ').indexOf(teil) < 0) throw new Error('Der Hinweis hat sich geändert. Bitte noch einmal ansehen.');
    if (antwort === 'dasselbe') {
      var id = (String(teil).match(/früheres Mitglied (M-\d{4})/) || [])[1];
      if (!id) throw new Error('Im Hinweis steht keine Mitgliedsnummer.');
      z[MR_AN.bisherigeNr] = id;
      text = '✓ Bei der Aufnahme wird ' + id + ' wieder aktiv.';
    } else if (antwort === 'nummer') {
      z[MR_AN.bisherigeNr] = '';
      text = '✓ Bei der Aufnahme gibt es eine neue Nummer.';
    } else if (antwort === 'ergaenzt') {
      var fehlt = [['Vorname', MR_AN.vorname], ['Nachname', MR_AN.nachname]].filter(function (f) { return !mrSauber_(z[f[1]]); }).map(function (f) { return f[0]; });
      var art = mrBeitragsart_(z[MR_AN.beitragsart]);
      if (!mrIstEmail_(z[MR_AN.email])) fehlt.push('E-Mail');
      if (!art) fehlt.push('Beitragsart (' + MR_BEITRAGSARTEN.map(function (a) { return a.schluessel; }).join(', ') + ')');
      if (art && art.organisation && !mrSauber_(z[MR_AN.organisation])) fehlt.push('Organisation');
      if (fehlt.length) throw new Error('Es fehlt noch in der Tabelle: ' + fehlt.join(', ') + '.');
      if (z[MR_AN.soll] === '') z[MR_AN.soll] = mrBeitrag_(art.schluessel);
      if (z[MR_AN.soll] === null) throw new Error('In den Stammdaten fehlt der Beitrag für diese Mitgliedschaft.');
      z[MR_AN.status] = MR_AN_STATUS.offen;
      if (mrAnmeldungBezahlt_(z)) z[MR_AN.status] = MR_AN_STATUS.bezahlt;
      text = '✓ Vollständig.' + (z[MR_AN.bestaetigt] || mrDatum_(z[MR_AN.bezahltAm]) ? '' : ' Die Mail mit den Zahlungsdaten geht mit dem nächsten Tageslauf raus.');
    }
    if (teil) z[MR_AN.hinweis] = alt.split(' · ').filter(function (t) { return t !== teil; }).join(' · ');
    mrZeileSchreiben_(MR_BLATT.anmeldungen, z);
    mrLog_('Hinweis geklärt', String(nr), antwort);
    return text;
  });
}

function mrAufgabeAblehnen(nr, grund) {
  return mrAufgabeLauf_(function () {
    var z = mrAufgabeAnmeldung_(nr);
    if (String(z[MR_AN.status]) === MR_AN_STATUS.freigegeben) throw new Error(nr + ' ist schon Mitglied. Dafür gibt es „Austritt eintragen“.');
    var geld = mrDatum_(z[MR_AN.bezahltAm]) || mrZahl_(z[MR_AN.betrag]);
    z[MR_AN.status] = MR_AN_STATUS.abgelehnt;
    z[MR_AN.hinweis] = mrHinweisPlus_(mrHinweisOhne_(z[MR_AN.hinweis], '⚠'), 'abgelehnt/zurückgezogen: ' + (mrSauber_(grund) || 'ohne Angabe') + (geld ? ' – Geld zurücküberweisen' : ''));
    mrZeileSchreiben_(MR_BLATT.anmeldungen, z);
    mrLog_('Anmeldung abgelehnt', String(nr), '');
    return '✓ Abgelehnt. Es ging keine Mail raus, bitte persönlich Bescheid geben.' + (geld ? ' Es ist schon Geld eingegangen, bitte zurücküberweisen.' : '');
  });
}

function mrAufgabeAustritt(id, zumText, eingangText) {
  return mrAufgabeLauf_(function () {
    var m = mrZeilen_(MR_BLATT.mitglieder, MR_KOPF_MITGLIEDER.length).filter(function (x) { return String(x[MR_MG.id]) === String(id); })[0];
    if (!m) throw new Error(id + ' gibt es nicht.');
    if (String(m[MR_MG.status]) === 'ausgetreten') throw new Error(id + ' ist schon ausgetreten.');
    var zum = mrAufgabeDatum_(zumText, 'den Austritt');
    m[MR_MG.austritt] = zum;
    m[MR_MG.kuendigung] = mrAufgabeDatum_(eingangText, 'den Eingang der Kündigung');
    m[MR_MG.geaendert] = new Date();
    if (zum.getTime() < mrHeute_().getTime()) m[MR_MG.status] = 'ausgetreten';
    mrZeileSchreiben_(MR_BLATT.mitglieder, m);
    mrLog_('Austritt erfasst', String(id), 'zum ' + mrDatumText_(zum));
    mrSichtAktualisieren_();
    return '✓ Austritt zum ' + mrDatumText_(zum) + ' eingetragen. Bis dahin bleibt der Ausweis gültig.';
  });
}

/** Springt in der Tabelle zur Zeile. */
function mrAufgabeZeigen(nr) {
  mrNeuerLauf_();
  var name = /^AN-/.test(nr) ? MR_BLATT.anmeldungen : /^B-/.test(nr) ? MR_BLATT.beitraege : MR_BLATT.mitglieder;
  var sh = mrBlattPflicht_(name), last = mrLetzteDatenzeile_(sh);
  var a = sh.getRange(1, 1, last, 1).getValues();
  for (var i = 1; i < a.length; i++) if (String(a[i][0]) === String(nr)) { mrTabelle_().setActiveSheet(sh); sh.setActiveRange(sh.getRange(i + 1, 1, 1, sh.getLastColumn())); return; }
  throw new Error(nr + ' gibt es nicht mehr.');
}

// ───────────────────────────── Ansicht der Tabelle ─────────────────────────────

/** Klarnamen für die Schlüssel in den Stammdaten. Der Schlüssel bleibt in der Zelle, nur die Anzeige ändert sich. */
var MR_STAMM_NAMEN = {
  '# Verein': 'Verein', 'verein.name': 'Name des Vereins', 'mail.verwaltung': 'E-Mail der Verwaltung', 'verein.website': 'Website',
  'verein.satzung_url': 'Link zur Satzung', 'verein.datenschutz_url': 'Link zum Datenschutz', 'mail.logo_url': 'Logo in den Mails (Link)',
  '# Beitrag': 'Beitrag', 'beitrag.regulär': 'Regulär, € im Jahr', 'beitrag.fördernd': 'Fördermitglied, € im Jahr',
  'beitrag.juristisch': 'Organisation, € im Jahr', 'beitrag.erstes_jahr': 'Erstes Beitragsjahr', 'beitrag.folgejahr_ab': 'Zahlt fürs Folgejahr ab',
  'beitrag.frist_tage': 'Zahlungsziel in Tagen', 'beitrag.kulanz_bis': 'Ausweis gilt weiter bis',
  '# Konto': 'Konto', 'konto.inhaber': 'Kontoinhaber', 'konto.iban': 'IBAN', 'konto.bic': 'BIC', 'konto.bank': 'Bank',
  '# Formular': 'Google-Formular', 'formular.titel': 'Titel', 'formular.id': 'Kennung (nicht ändern)', 'formular.url': 'Adresse zum Weitergeben',
  '# Mitgliedsnummern': 'Nummern und Mails', 'mr.naechste_nummer': 'Nächste freie Mitgliedsnummer', 'mr.mail_reserve': 'Mails in Reserve'
};

/** breiten: Spalte → Pixel · gruppen: einklappbar · versteckt: nur fürs Skript · notizen: Erklärung am Spaltenkopf */
var MR_ANSICHT = {
  Anmeldungen: {
    farbe: MR_FARBE.magenta, fest: 1,
    breiten: { A: 120, B: 95, D: 110, E: 130, F: 210, K: 105, L: 80, Q: 100, R: 95, S: 85, T: 90, Y: 380, AA: 180 },
    gruppen: ['C:C', 'G:J', 'M:P', 'U:X'], versteckt: ['Z:Z'], datum: ['B2:B', 'R2:R', 'U2:X'], euro: ['L2:L', 'S2:S'], mitte: ['Q2:Q', 'T2:T'],
    notizen: { Q1: 'offen = wartet auf Zahlung\nbezahlt = kann aufgenommen werden\nfreigegeben = ist Mitglied\nprüfen = Angaben fehlen\ndoppelt = zweite Anmeldung derselben Person',
      R1: 'Setzt die Seitenleiste „Aufgaben“. Geht auch von Hand.', Y1: 'Ein ⚠ hält die Aufnahme zurück. Klären in der Seitenleiste „Aufgaben“.' }
  },
  Mitglieder: {
    farbe: MR_FARBE.lila, fest: 3,
    breiten: { A: 90, B: 110, C: 130, D: 210, I: 105, J: 95, K: 95, L: 95, P: 110, S: 260, T: 180 },
    gruppen: ['E:H', 'M:O', 'Q:R'], versteckt: [], datum: ['K2:M', 'R2:R'], euro: [], mitte: ['J2:L', 'P2:P'],
    notizen: { D1: 'Kontaktdaten, Mitgliedsart und Notiz dürft ihr hier direkt ändern.', J1: 'Rechnet das Register aus dem Austrittsdatum.', P1: 'Rechnet das Register aus den Beiträgen.' }
  },
  Beitraege: {
    farbe: MR_FARBE.lila, fest: 1,
    breiten: { A: 110, B: 90, C: 60, D: 105, E: 80, F: 95, G: 90, K: 300, L: 200 },
    gruppen: ['H:J'], versteckt: [], datum: ['F2:F', 'I2:J'], euro: ['E2:E', 'G2:G'], mitte: ['C2:C', 'F2:F'],
    notizen: { A1: 'Zugleich der Verwendungszweck der Überweisung.', F1: 'Leer = noch offen. Setzt die Seitenleiste „Aufgaben“.' }
  }
};

function mrTechnikBlaetter_() {
  var namen = [MR_BLATT.start, MR_BLATT.sicht, MR_BLATT.status, MR_BLATT.log, MR_BLATT.eingang];
  var antwort = mrAntwortblatt_();
  if (antwort) namen.push(antwort.getName());
  return namen;
}

function mrAnsichtEinrichten() {
  mrMenueLauf_('Ansicht einrichten', function () {
    var fehler = mrMitSperre_(mrAnsichtEinrichten_);
    mrMelden_('Ansicht einrichten', (fehler.length ? 'Fertig, aber das hat nicht geklappt (die Daten sind unberührt):\n' + fehler.join('\n') : '✓ Fertig.') +
      '\n\nAb jetzt: Blatt „Übersicht“ ansehen, dann „Aufgaben öffnen“ (Knopf dort oder Menü Mitgliederregister).');
  });
}

/** Ändert nur Aussehen, Sichtbarkeit und das Blatt „Übersicht“, nie eine Datenzeile. Ergebnis: Liste der Fehlschläge. */
function mrAnsichtEinrichten_() {
  var t = mrTabelle_(), fehler = [];
  function schritt(name, fn) { try { fn(); } catch (e) { fehler.push('• ' + name + ': ' + (e && e.message ? e.message : e)); } }

  schritt('Übersicht', mrUebersichtSchreiben_);
  Object.keys(MR_ANSICHT).forEach(function (name) {
    var sh = mrBlattPflicht_(name), a = MR_ANSICHT[name], zeilen = sh.getMaxRows();
    var breite = { Anmeldungen: MR_KOPF_ANMELDUNGEN, Mitglieder: MR_KOPF_MITGLIEDER, Beitraege: MR_KOPF_BEITRAEGE }[name].length;
    if (name === MR_BLATT.beitraege) schritt(name + ', Namen', function () {
      breite++;
      mrFormelSetzen_(sh.getRange(1, breite), '=ARRAYFORMULA(IF(ROW(B1:B)=1,"Name",IFERROR(VLOOKUP(B1:B,Mitglieder!A:C,2,FALSE)&" "&VLOOKUP(B1:B,Mitglieder!A:C,3,FALSE),"")))');
    });
    schritt(name + ', Kopfzeile', function () { mrKopfzeile_(sh, breite); sh.setFrozenColumns(a.fest); sh.setTabColor(a.farbe); });
    schritt(name + ', Spalten', function () {
      Object.keys(a.breiten).forEach(function (s) { sh.setColumnWidth(sh.getRange(s + '1').getColumn(), a.breiten[s]); });
      a.datum.forEach(function (r) { sh.getRange(r).setNumberFormat('dd.MM.yyyy'); });
      a.euro.forEach(function (r) { sh.getRange(r).setNumberFormat('#,##0.00 "€"'); });
      a.mitte.forEach(function (r) { sh.getRange(r).setHorizontalAlignment('center'); });
      a.versteckt.forEach(function (r) { sh.hideColumn(sh.getRange(r)); });
      a.gruppen.forEach(function (r) {
        var b = sh.getRange(r);
        if (sh.getColumnGroupDepth(b.getColumn()) < 1) b.shiftColumnGroupDepth(1);
      });
      sh.collapseAllColumnGroups();
    });
    schritt(name + ', Erklärungen', function () { Object.keys(a.notizen).forEach(function (z) { sh.getRange(z).setNote(a.notizen[z]); }); });
    schritt(name + ', Filter', function () { if (!sh.getFilter()) sh.getRange(1, 1, zeilen, breite).createFilter(); });
    schritt(name + ', Farben', function () { mrFarbregeln_(sh, name); });
  });
  schritt('Auswahllisten', mrAuswahllisten_);
  schritt('Stammdaten', mrStammdatenAnsicht_);
  schritt('Schutz', mrSchutz_);
  schritt('Reihenfolge', function () {
    [MR_UEBERSICHT, MR_BLATT.anmeldungen, MR_BLATT.mitglieder, MR_BLATT.beitraege, MR_BLATT.stammdaten].forEach(function (n, i) {
      t.setActiveSheet(mrBlattPflicht_(n)); t.moveActiveSheet(i + 1);
    });
    t.setActiveSheet(t.getSheetByName(MR_UEBERSICHT));
    mrTechnikBlaetter_().forEach(function (n) { var sh = t.getSheetByName(n); if (sh) sh.hideSheet(); });
  });
  mrLog_('Ansicht eingerichtet', '', fehler.length ? fehler.length + ' Schritt(e) nicht möglich' : '');
  return fehler;
}

function mrTechnikUmschalten() {
  mrMenueLauf_('Technische Blätter', function () {
    var blaetter = mrTechnikBlaetter_().map(function (n) { return mrTabelle_().getSheetByName(n); }).filter(function (s) { return !!s; });
    var zeigen = blaetter.some(function (s) { return s.isSheetHidden(); });
    blaetter.forEach(function (s) { if (zeigen) s.showSheet(); else s.hideSheet(); });
  });
}

function mrKopfzeile_(sh, breite) {
  sh.getRange(1, 1, 1, breite).setBackground(MR_FARBE.lila).setFontColor(MR_FARBE.weiss).setFontWeight('bold').setVerticalAlignment('middle').setWrap(true);
  sh.setRowHeight(1, 40);
  sh.setFrozenRows(1);
}

function mrFarbregeln_(sh, name) {
  function regel(bereich, formel, grund, schrift) {
    var r = SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied(formel).setRanges([sh.getRange(bereich)]);
    if (grund) r.setBackground(grund);
    if (schrift) r.setFontColor(schrift);
    return r.build();
  }
  // Formeln ohne Komma, damit sie in jedem Gebietsschema gelten
  var regeln = name === MR_BLATT.anmeldungen ? [
    regel('Q2:Q', '=$Q2="offen"', MR_FARBE.gelb), regel('Q2:Q', '=$Q2="bezahlt"', MR_FARBE.blau), regel('Q2:Q', '=$Q2="freigegeben"', MR_FARBE.gruen),
    regel('Q2:Q', '=$Q2="prüfen"', MR_FARBE.magentaHell, MR_FARBE.magenta),
    regel('A2:AA', '=($Q2="doppelt")+($Q2="abgelehnt")', MR_FARBE.stumm, MR_FARBE.grau),
    SpreadsheetApp.newConditionalFormatRule().whenTextContains('⚠').setRanges([sh.getRange('Y2:Y')]).setBackground(MR_FARBE.magentaHell).setFontColor(MR_FARBE.magenta).build()
  ] : name === MR_BLATT.mitglieder ? [
    regel('A2:T', '=$J2="ausgetreten"', MR_FARBE.stumm, MR_FARBE.grau), regel('J2:J', '=$J2="aktiv"', MR_FARBE.gruen)
  ] : [
    regel('F2:F', '=($A2<>"")*($F2="")', MR_FARBE.gelb), regel('F2:F', '=$F2<>""', MR_FARBE.gruen)
  ];
  sh.setConditionalFormatRules(regeln);
}

/** Nur Vorschläge mit Warnung, keine Sperre: Sonst könnte ein Schreibvorgang des Skripts scheitern. */
function mrAuswahllisten_() {
  function liste(blatt, bereich, werte) {
    mrBlattPflicht_(blatt).getRange(bereich).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(werte, true).setAllowInvalid(true).build());
  }
  var arten = MR_BEITRAGSARTEN.map(function (a) { return a.schluessel; });
  liste(MR_BLATT.anmeldungen, 'K2:K', arten);
  liste(MR_BLATT.mitglieder, 'I2:I', arten);
}

function mrStammdatenAnsicht_() {
  var sh = mrBlattPflicht_(MR_BLATT.stammdaten), last = mrLetzteDatenzeile_(sh);
  mrKopfzeile_(sh, 3);
  sh.setTabColor(MR_FARBE.grau);
  sh.setColumnWidth(1, 230); sh.setColumnWidth(2, 340); sh.setColumnWidth(3, 460);
  sh.getRange(2, 2, last - 1, 1).setHorizontalAlignment('left').setBackground(MR_FARBE.gelb);
  sh.getRange(2, 2, last - 1, 2).setWrap(true);
  sh.getRange(2, 3, last - 1, 1).setFontColor(MR_FARBE.grau);
  sh.getRange(2, 1, last - 1, 1).getValues().forEach(function (r, i) {
    var k = String(r[0]).trim(), zelle = sh.getRange(i + 2, 1);
    if (MR_STAMM_NAMEN[k]) zelle.setShowHyperlink(false).setNumberFormat('0;0;0;"' + MR_STAMM_NAMEN[k] + '"'); // „verein.name“ hält Google sonst für einen Link
    if (k.charAt(0) === '#') sh.getRange(i + 2, 1, 1, 3).setBackground(MR_FARBE.lilaHell).setFontColor(MR_FARBE.lila).setFontWeight('bold');
    if (/skript ein – nicht ändern/i.test(String(sh.getRange(i + 2, 3).getValue()))) sh.getRange(i + 2, 2).setBackground(MR_FARBE.stumm);
  });
}

/** Fragt nach, bevor jemand von Hand in Kopfzeilen, Nummern oder technische Blätter schreibt. Das Skript darf weiter. */
function mrSchutz_() {
  var marke = 'Mitgliederregister: füllt das Skript';
  function schuetzen(p) { p.setDescription(marke).setWarningOnly(true); }
  mrTabelle_().getSheets().forEach(function (sh) {
    sh.getProtections(SpreadsheetApp.ProtectionType.RANGE).concat(sh.getProtections(SpreadsheetApp.ProtectionType.SHEET))
      .forEach(function (p) { if (p.getDescription() === marke) p.remove(); });
  });
  Object.keys(MR_ANSICHT).forEach(function (n) {
    var sh = mrBlattPflicht_(n);
    schuetzen(sh.getRange('1:1').protect()); schuetzen(sh.getRange('A2:A').protect());
  });
  schuetzen(mrBlattPflicht_(MR_BLATT.stammdaten).getRange('A:A').protect());
  mrTechnikBlaetter_().concat([MR_UEBERSICHT]).forEach(function (n) { var sh = mrTabelle_().getSheetByName(n); if (sh) schuetzen(sh.protect()); });
}

// ───────────────────────────── Übersicht ─────────────────────────────

/** [Zeile, Beschriftung, Formel in B, Formel oder Text in C]. Nur Zahlen, keine Namen. */
var MR_UEBERSICHT_ZEILEN = [
  [5, 'Zahlungen, die noch fehlen', '=COUNTIF(Anmeldungen!Q2:Q,"offen")+COUNTIFS(Beitraege!A2:A,"B-*",Beitraege!F2:F,"")',
    '=IF(B5=0,"Alles bezahlt.","Kontoauszug daneben legen und eingegangene Zahlungen abhaken.")'],
  [6, 'Hinweise zu klären', '=COUNTIF(Anmeldungen!Y2:Y,"*⚠*")-COUNTIF(Anmeldungen!Y2:Y,"*⚠ Teilzahlung*")+COUNTIF(Anmeldungen!Y2:Y,"*⚠*⚠ Teilzahlung*")',
    '=IF(B6=0,"Nichts unklar.","Zum Beispiel gleicher Name oder Ehrenmitglied. Kurz ansehen und beantworten.")'],
  [7, 'Bereit zur Aufnahme', '=COUNTIFS(Anmeldungen!Q2:Q,"bezahlt",Anmeldungen!Y2:Y,"<>*⚠*")',
    '=IF(B7=0,"Niemand wartet.","Bezahlt und geklärt. Der Vorstand nimmt auf, die Willkommensmail geht dann raus.")'],
  [8, 'Zahlungsziel überschritten',
    '=COUNTIFS(Anmeldungen!Q2:Q,"offen",Anmeldungen!B2:B,"<"&(TODAY()-MR_Status!B16))+COUNTIFS(Beitraege!A2:A,"B-*",Beitraege!F2:F,"",Beitraege!I2:I,"<"&(TODAY()-MR_Status!B16))',
    '=IF(B8=0,"Niemand ist im Verzug.","Unter „Aufgaben“ erinnern, je Person höchstens alle 14 Tage.")'],
  [11, 'Mitglieder', '=COUNTIF(Mitglieder!J2:J,"aktiv")', 'Aktive Mitglieder, auch Organisationen und Ehrenmitglieder'],
  [12, 'Ausweise gültig', '=COUNTIF(Sicht_Ausweise!E2:E,"aktiv")', 'Beitrag bezahlt oder beitragsfrei'],
  [13, 'Beiträge eingegangen', '=SUMIFS(Beitraege!G2:G,Beitraege!C2:C,MAX(YEAR(TODAY()),IFERROR(VALUE(VLOOKUP("beitrag.erstes_jahr",Stammdaten!A:B,2,FALSE)),0)))',
    '="Für das Beitragsjahr "&MAX(YEAR(TODAY()),IFERROR(VALUE(VLOOKUP("beitrag.erstes_jahr",Stammdaten!A:B,2,FALSE)),0))'],
  [14, 'Google-Formular', '=IF(MR_Status!B11="","unbekannt",MR_Status!B11)', 'Stand von heute früh. Öffnen und schließen: Menü → Einrichtung'],
  [15, 'Automatik', '=IF(LEFT(MR_Status!C12,1)="✓","✓ läuft","⚠ prüfen")', 'Läuft jede Nacht um 4 Uhr. Bei ⚠: Menü → Einrichtung → Selbsttest']
];

var MR_UEBERSICHT_GUT = [
  'Neue Anmeldungen kommen von selbst, die Mail mit den Zahlungsdaten auch.',
  'Kontaktdaten, Mitgliedsart und Notizen ändert ihr direkt im Blatt „Mitglieder“, Beiträge und Konto in den „Stammdaten“. Mit [+] über den Spalten klappt ihr Anschrift und weitere Angaben auf.',
  'Jedes Jahr ab November: Menü → Beitragsrunde für ein Jahr. Alle aktiven Mitglieder bekommen ihre Zahlungsdaten per Mail.',
  'Nach der Aufnahme: In „TNDD Vereinsausweise“ die Ausweise ausstellen und versenden.',
  'Will jemand gelöscht werden: Zeile in „Anmeldungen“ und „Mitglieder“ löschen, dazu die Antwort im Google-Formular und im Blatt der Formularantworten (Menü → Einrichtung → Technische Blätter). Bezahlte Beiträge müsst ihr aufbewahren.'
];

function mrUebersichtSchreiben_() {
  var t = mrTabelle_(), sh = t.getSheetByName(MR_UEBERSICHT) || t.insertSheet(MR_UEBERSICHT, 0);
  function text(z, s, v) { return sh.getRange(z, s).setValue(v); }
  sh.setHiddenGridlines(true);
  sh.setColumnWidth(1, 260); sh.setColumnWidth(2, 130); sh.setColumnWidth(3, 560);
  sh.getRange(1, 1, 24, 3).setVerticalAlignment('middle').setFontColor(MR_FARBE.lila);
  sh.getRange(1, 1, 1, 3).setBackground(MR_FARBE.lila).setFontColor(MR_FARBE.weiss);
  text(1, 1, 'Mitgliederregister').setFontSize(20).setFontWeight('bold');
  sh.setRowHeight(1, 64);
  [[4, 'Zu tun'], [10, 'Stand'], [17, 'Gut zu wissen']].forEach(function (u) { text(u[0], 1, u[1]).setFontSize(13).setFontWeight('bold'); });
  MR_UEBERSICHT_ZEILEN.forEach(function (z) {
    text(z[0], 1, z[1]);
    mrFormelSetzen_(sh.getRange(z[0], 2), z[2]);
    if (z[3].charAt(0) === '=') mrFormelSetzen_(sh.getRange(z[0], 3), z[3]); else text(z[0], 3, z[3]);
    sh.setRowHeight(z[0], z[0] < 10 ? 44 : 28);
    sh.getRange(z[0], 3).setFontColor(MR_FARBE.grau).setWrap(true);
    sh.getRange(z[0], 1, 1, 3).setBorder(false, false, true, false, false, false, MR_FARBE.lilaHell, SpreadsheetApp.BorderStyle.SOLID);
  });
  sh.getRange('A5:A8').setFontWeight('bold');
  sh.getRange('B5:B8').setFontSize(18).setFontWeight('bold').setHorizontalAlignment('center').setNumberFormat('0');
  sh.getRange('B11:B15').setFontWeight('bold').setHorizontalAlignment('center').setWrap(true);
  sh.getRange('B13').setNumberFormat('#,##0 "€"');
  MR_UEBERSICHT_GUT.forEach(function (satz, i) {
    sh.getRange(18 + i, 1, 1, 3).merge().setValue(satz).setWrap(true).setFontColor(MR_FARBE.grau);
    sh.setRowHeight(18 + i, satz.length > 130 ? 40 : 26);
  });
  sh.setConditionalFormatRules([
    SpreadsheetApp.newConditionalFormatRule().whenNumberGreaterThan(0).setBackground(MR_FARBE.magentaHell).setFontColor(MR_FARBE.magenta).setRanges([sh.getRange('B5:B8')]).build()
  ]);
  sh.setTabColor(MR_FARBE.magenta);
  // Knopf oben rechts. Klappt das Bild nicht, bleibt der Weg über das Menü.
  sh.getImages().forEach(function (b) { b.remove(); });
  text(2, 1, 'Alles Weitere über „Aufgaben öffnen“: der Knopf oben oder Menü Mitgliederregister.').setFontColor(MR_FARBE.grau);
  var bild = sh.insertImage(Utilities.newBlob(Utilities.base64Decode(MR_KNOPF_PNG), 'image/png', 'aufgaben.png'), 3, 1, 330, 12);
  bild.setWidth(200).setHeight(40).assignScript('mrAufgabenOeffnen');
}

// ───────────────────────────── Seitenleiste: Oberfläche ─────────────────────────────

/** Knopf „Aufgaben öffnen“ auf der Übersicht */
var MR_KNOPF_PNG = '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';

var MR_AUFGABEN_HTML = `<!DOCTYPE html>
<html lang="de"><head><base target="_top"><meta charset="utf-8"><style>
*{box-sizing:border-box}
body{margin:0;font:14px/1.45 Arial,sans-serif;color:#2E1A4D;background:#fff}
button,input{font:inherit;color:inherit;border-radius:0}
nav{position:sticky;top:0;z-index:1;display:grid;grid-template-columns:repeat(4,1fr);background:#2E1A4D}
nav button{border:0;border-bottom:4px solid transparent;background:none;color:#fff;padding:9px 2px 6px;font-size:11.5px;cursor:pointer}
nav b{display:block;font-size:18px;line-height:1.2}
nav button[aria-selected=true]{border-color:#DA1A6A}
main{padding:14px 12px 40px}
h2{margin:0 0 4px;font-size:16px}
p{margin:0 0 12px;color:#5A4F70}
#meldung{margin:0;padding:10px 12px;background:#E3F3E6;color:#2E1A4D;white-space:pre-line}
#meldung.fehler{background:#FCE4ED}
#meldung:empty{display:none}
.feld{width:100%;padding:8px;border:1px solid #8B85A0;background:#fff}
.such{margin-bottom:10px}
.karte{border-top:1px solid #D9D3E3;padding:10px 0}
.kopf{display:flex;justify-content:space-between;gap:8px}
.name{font-weight:bold;overflow-wrap:anywhere}
.klein{font-size:12.5px;color:#5A4F70;overflow-wrap:anywhere}
.spaet{color:#B0144F;font-weight:bold}
.knoepfe{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
.k{border:1px solid #2E1A4D;background:#fff;padding:6px 10px;cursor:pointer}
.k.voll{background:#2E1A4D;color:#fff}
.k.link{border:0;background:none;padding:6px 2px;text-decoration:underline;color:#5A4F70}
.k:disabled,nav button:disabled{opacity:.5;cursor:default}
:focus-visible{outline:2px solid #DA1A6A;outline-offset:1px}
form{margin-top:8px;padding:10px;background:#EDE9F2}
label{display:block;margin-bottom:8px;font-size:12.5px}
</style></head><body>
<nav id="nav" role="tablist"></nav><div id="meldung" role="status"></div><main id="inhalt"><p>Einen Moment …</p></main>
<script>
var D = null, bereich = 'zahlungen', suche = '', offen = '';
var BEREICHE = [['zahlungen', 'Zahlungen'], ['klaeren', 'Klären'], ['aufnehmen', 'Aufnehmen'], ['mitglieder', 'Mitglieder']];
// Texte aus der Tabelle kommen nur über textContent auf die Seite, nie als HTML
function el(tag, klasse, text, kinder) {
  var e = document.createElement(tag);
  if (klasse) e.className = klasse;
  if (text !== undefined && text !== null) e.textContent = text;
  (kinder || []).forEach(function (k) { if (k) e.appendChild(k); });
  return e;
}
function knopf(text, klasse, fn) { var b = el('button', 'k ' + (klasse || ''), text); b.type = 'button'; b.onclick = fn; return b; }
function melde(text, fehler) { var m = document.getElementById('meldung'); m.className = fehler ? 'fehler' : ''; m.textContent = text || ''; }
function sperre(an) { document.querySelectorAll('button,input').forEach(function (b) { b.disabled = an; }); }
function rufe(name, werte, danach) {
  sperre(true); melde('Einen Moment …');
  var r = google.script.run.withSuccessHandler(function (a) {
    sperre(false); melde('');
    danach(a);
  }).withFailureHandler(function (e) { sperre(false); melde((e && e.message) || String(e), true); });
  r[name].apply(r, werte);
}
function tue(name, werte) { rufe(name, werte, function (a) { D = a.daten; offen = ''; zeige(); melde(a.meldung); }); }
function lade() { rufe('mrAufgabenDaten', [], function (d) { D = d; zeige(); }); }
function menue(name) { rufe(name, [], lade); }
function feld(titel, typ, wert) {
  var i = el('input', 'feld'); i.type = typ; i.value = wert || '';
  return { e: el('label', '', titel, [i]), i: i };
}
function formular(felder, text, los) {
  var f = el('form', '', null, felder.map(function (x) { return x.e; })), b = el('button', 'k voll', text);
  b.type = 'submit';
  f.appendChild(el('div', 'knoepfe', null, [b, knopf('Abbrechen', 'link', function () { offen = ''; zeige(); })]));
  f.onsubmit = function (e) { e.preventDefault(); los(); };
  return f;
}
function auf(id) { offen = id; melde(''); zeige(); var i = document.querySelector('form input'); if (i) { i.focus(); i.select(); } }
function zeigen(nr) { return knopf('Zeile zeigen', 'link', function () { rufe('mrAufgabeZeigen', [nr], function () {}); }); }
function ablehnen(nr) {
  if (offen !== 'ab' + nr) return null;
  var g = feld('Grund (steht nur in der Tabelle)', 'text');
  return formular([g], 'Anmeldung ablehnen', function () { tue('mrAufgabeAblehnen', [nr, g.i.value]); });
}
function glatt(s) { return String(s).toLowerCase().replace(/[\\s-]/g, ''); }
/** Findet Namen und Nummern, auch wenn der ganze Verwendungszweck eingefügt wird */
function passt(z) {
  if (!suche) return true;
  var s = glatt(suche), nr = glatt(z.nr || z.id);
  return s.indexOf(nr) >= 0 || nr.indexOf(s) >= 0 || glatt(z.name).indexOf(s) >= 0 || (z.email && z.email.toLowerCase().indexOf(suche.trim().toLowerCase()) >= 0);
}
function suchfeld(titel, liste) {
  var i = el('input', 'feld such'); i.type = 'search'; i.value = suche; i.placeholder = titel; i.setAttribute('aria-label', titel);
  i.oninput = function () { suche = i.value; offen = ''; liste(); };
  return i;
}
var ANSICHT = {
  zahlungen: function (m) {
    m.appendChild(el('h2', '', 'Ist Geld eingegangen?'));
    m.appendChild(el('p', '', D.zahlungen.length ? 'Name oder Verwendungszweck aus dem Kontoauszug suchen und abhaken.' : 'Es fehlt keine Zahlung.'));
    var l = el('div');
    function liste() {
      l.textContent = '';
      var t = D.zahlungen.filter(passt);
      t.slice(0, 60).forEach(function (z) {
        var k = el('div', 'karte', null, [
          el('div', 'kopf', null, [el('span', 'name', z.name), el('span', '', z.soll)]),
          el('div', 'klein', z.was + ' · ' + z.nr),
          z.ist ? el('div', 'klein spaet', 'Bisher ' + z.ist + ' von ' + z.soll) : null,
          z.seit ? el('div', 'klein' + (z.spaet ? ' spaet' : ''), (z.spaet ? 'Überfällig, seit ' : 'Seit ') + z.seit) : null]);
        if (offen === z.nr) {
          var b = feld('Eingegangen in €', 'text', z.offen.toFixed(2).replace('.', ',')), d = feld('Eingang am', 'date', D.heute);
          b.i.inputMode = 'decimal'; d.i.max = D.heute;
          k.appendChild(formular([b, d], 'Speichern', function () { tue('mrAufgabeZahlung', [z.nr, b.i.value, d.i.value]); }));
        } else if (offen === 'ab' + z.nr) k.appendChild(ablehnen(z.nr));
        else k.appendChild(el('div', 'knoepfe', null, [knopf('Zahlung ist da', 'voll', function () { auf(z.nr); }),
          z.nr.indexOf('AN-') === 0 ? knopf('Ablehnen', 'link', function () { auf('ab' + z.nr); }) : null, zeigen(z.nr)]));
        l.appendChild(k);
      });
      if (!t.length && suche) l.appendChild(el('p', '', 'Nichts gefunden. Vielleicht schon abgehakt?'));
      if (t.length > 60) l.appendChild(el('p', '', 'Und ' + (t.length - 60) + ' weitere. Bitte suchen.'));
    }
    if (D.zahlungen.length) m.appendChild(suchfeld('Name oder Verwendungszweck', liste));
    liste(); m.appendChild(l);
    if (D.erinnern) m.appendChild(el('div', 'karte', null, [el('div', '', D.erinnern === 1 ? '1 Person ist über dem Zahlungsziel.' : D.erinnern + ' sind über dem Zahlungsziel.'),
      el('div', 'knoepfe', null, [knopf('Erinnerung senden …', '', function () { menue('mrErinnern'); })])]));
  },
  klaeren: function (m) {
    m.appendChild(el('h2', '', 'Bitte kurz ansehen'));
    m.appendChild(el('p', '', D.klaeren.length ? 'Diese Anmeldungen werden erst aufgenommen, wenn die Frage beantwortet ist.' : 'Nichts zu klären.'));
    D.klaeren.forEach(function (z) {
      var k = el('div', 'karte', null, [el('div', 'name', z.name), el('div', 'klein', z.nr), el('div', '', z.text)]);
      k.appendChild(ablehnen(z.nr) || el('div', 'knoepfe', null, z.knoepfe.map(function (b) {
        return knopf(b[1], 'voll', function () { tue('mrAufgabeKlaeren', [z.nr, z.teil, b[0]]); });
      }).concat([knopf('Ablehnen', 'link', function () { auf('ab' + z.nr); }), zeigen(z.nr)])));
      m.appendChild(k);
    });
  },
  aufnehmen: function (m) {
    var n = D.aufnehmen.length;
    m.appendChild(el('h2', '', 'Neue Mitglieder aufnehmen'));
    m.appendChild(el('p', '', n ? 'Bezahlt und geklärt. Die Freigabe durch den Vorstand ist die Aufnahme.' : 'Gerade wartet niemand.'));
    if (n) {
      var los = {}; D.aufnehmen.forEach(function (z) { los[z.nr] = z.id; });
      if (offen === 'auf') m.appendChild(el('form', '', null, [el('div', '', 'Jede Person bekommt jetzt ihre Willkommensmail mit Mitgliedsnummer. Aufnehmen?'),
        el('div', 'knoepfe', null, [knopf(n === 1 ? 'Ja, aufnehmen' : 'Ja, alle ' + n + ' aufnehmen', 'voll', function () { tue('mrAufgabeAufnehmen', [los]); }),
          knopf('Abbrechen', 'link', function () { offen = ''; zeige(); })])]));
      else m.appendChild(knopf(n === 1 ? 'Mitglied aufnehmen …' : 'Alle ' + n + ' aufnehmen …', 'voll', function () { auf('auf'); }));
      m.appendChild(el('p'));
    } else if (D.nachtragen) m.appendChild(knopf('Abgebrochene Aufnahme abschließen (' + D.nachtragen + ')', 'voll', function () { tue('mrAufgabeAufnehmen', [{}]); }));
    D.aufnehmen.forEach(function (z) {
      var k = el('div', 'karte', null, [el('div', 'kopf', null, [el('span', 'name', z.name), el('span', '', z.id)]),
        el('div', 'klein', [z.art, z.zusatz, z.folge && 'dazu Zahlungsmail für ' + z.folge].filter(Boolean).join(' · '))]);
      k.appendChild(ablehnen(z.nr) || el('div', 'knoepfe', null, [knopf('Ablehnen', 'link', function () { auf('ab' + z.nr); }), zeigen(z.nr)]));
      m.appendChild(k);
    });
    if (D.mehr) m.appendChild(el('p', '', 'Weitere ' + D.mehr + ' folgen im nächsten Durchgang.'));
  },
  mitglieder: function (m) {
    m.appendChild(el('h2', '', 'Mitglied suchen'));
    var l = el('div');
    function liste() {
      l.textContent = '';
      var t = D.mitglieder.filter(passt);
      t.slice(0, 25).forEach(function (z) {
        var weg = z.status === 'ausgetreten';
        var k = el('div', 'karte', null, [el('div', 'kopf', null, [el('span', 'name', z.name), el('span', '', z.id)]), el('div', 'klein', z.email),
          el('div', 'klein', z.art + ' · ' + (weg ? 'ausgetreten' : z.bis === 'beitragsfrei' ? 'beitragsfrei' : z.bis ? 'bezahlt bis ' + z.bis : 'Beitrag offen')),
          z.austritt ? el('div', 'klein spaet', 'Austritt zum ' + z.austritt) : null]);
        if (offen === z.id) {
          var zum = feld('Austritt zum (laut Satzung)', 'date', D.heute.slice(0, 4) + '-12-31'), ein = feld('Kündigung eingegangen am', 'date', D.heute);
          k.appendChild(formular([zum, ein], 'Austritt eintragen', function () { tue('mrAufgabeAustritt', [z.id, zum.i.value, ein.i.value]); }));
        } else k.appendChild(el('div', 'knoepfe', null, [zeigen(z.id), weg ? null : knopf('Austritt eintragen', 'link', function () { auf(z.id); })]));
        l.appendChild(k);
      });
      if (!t.length) l.appendChild(el('p', '', D.mitglieder.length ? 'Niemand gefunden.' : 'Noch keine Mitglieder im Register.'));
      if (t.length > 25) l.appendChild(el('p', '', 'Und ' + (t.length - 25) + ' weitere. Bitte genauer suchen.'));
    }
    m.appendChild(suchfeld('Name, Nummer oder E-Mail', liste));
    liste(); m.appendChild(l);
  }
};
function zeige() {
  var nav = document.getElementById('nav'), m = document.getElementById('inhalt');
  nav.textContent = ''; m.textContent = '';
  BEREICHE.forEach(function (b) {
    var k = el('button', '', null, [el('b', '', D[b[0]].length), el('span', '', b[1])]);
    k.type = 'button'; k.setAttribute('role', 'tab'); k.setAttribute('aria-selected', String(b[0] === bereich));
    k.onclick = function () { bereich = b[0]; suche = ''; offen = ''; melde(''); zeige(); };
    nav.appendChild(k);
  });
  ANSICHT[bereich](m);
  m.appendChild(el('div', 'knoepfe', null, [knopf('Neu laden', 'link', lade)]));
}
lade();
<\/script></body></html>`;

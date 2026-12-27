/**
 * TNDD Mitgliederregister – 79 Mails im aktuellen Design (Version 1.0)
 *
 * Ersetzt drei Funktionen aus 72_Register_Eingang (mrMailBauen_, mrLogoBlob_, mrMailtextErinnerungAnmeldung_). Apps
 * Script nimmt bei gleichem Namen die Fassung aus der Datei, die in der Liste weiter unten steht: 79 gehört also ans Ende.
 * Betreff, Texte und Beträge kommen weiter aus 72 und 73, hier steht nur das Aussehen. Datei löschen = altes Aussehen.
 *
 * Nach dem Einfügen `mrProbeMails` ausführen: schickt zwei Beispiele an mail.verwaltung. Für Anträge von der Website
 * danach Bereitstellen → Bereitstellungen verwalten → Stift → Neue Version.
 *
 * Mailprogramme können wenig: Tabellen statt Flex, Stile am Element, keine Webschriften (Work Sans und JetBrains Mono
 * nur, wo sie installiert sind). Das Kopfbild hängt an der Mail und wird nirgends nachgeladen; `mail.logo_url` ist damit ohne Wirkung.
 */

var MR_MAIL = {
  lila: '#2E1A4D', magenta: '#DA1A6A', cyan: '#48C6D7', leise: '#5A4F70', linie: '#E5E2EC', flaeche: '#F4F2F7',
  titel: "'Work Sans',Calibri,Arial,Helvetica,sans-serif",
  text: "'Open Sans',Calibri,Arial,Helvetica,sans-serif",
  mono: "'JetBrains Mono',Consolas,Menlo,'Courier New',monospace"
};

/** Text- und HTML-Fassung. Parameter wie in 72: kasten = Zahlungsdaten, angaben = Zusammenfassung der Angaben. */
function mrMailBauen_(betreff, titel, absaetze, kasten, danach, angaben) {
  var verein = mrK_('verein.name', 'TanzNetzDresden e.V.');
  var website = mrK_('verein.website', '');
  var datenschutz = mrK_('verein.datenschutz_url', '');
  danach = danach || [];

  var zeilen = function (liste) { return liste.map(function (r) { return r[0] + ': ' + r[1]; }).join('\n'); };
  var text = absaetze.concat(kasten ? [zeilen(kasten)] : [], danach, angaben ? ['Deine Angaben:\n' + zeilen(angaben)] : [],
    [verein + (website ? '\n' + website : '')]).join('\n\n');

  var tabelle = '<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" ';
  var absatz = function (p) {
    // Die Mitgliedsnummer steht in den Texten als eigener Absatz und bekommt das Feld, das beim Beitrag der Verwendungszweck hat
    var nr = String(p).match(/^((?:Deine )?Mitgliedsnummer[^:]*): (M-\d+)$/);
    if (nr) return tabelle + 'style="margin:4px 0 20px">' + mrMailFeld_(nr[1], nr[2]) + '</table>';
    return '<p style="margin:0 0 16px;font-size:16px;line-height:1.6">' + mrHtml_(p) + '</p>';
  };
  var link = function (adresse, name) {
    return /^https?:\/\//.test(adresse) ? '<br><a href="' + mrHtml_(adresse) + '" style="color:' + MR_MAIL.cyan + ';text-decoration:underline">' + mrHtml_(name) + '</a>' : '';
  };
  var kennung = betreff.indexOf(' · ') >= 0 ? betreff.split(' · ').pop() : '';

  var h = [];
  h.push('<div lang="de" style="background:' + MR_MAIL.flaeche + ';padding:24px 0;font-family:' + MR_MAIL.text + ';color:' + MR_MAIL.lila + '">');
  // Vorschauzeile im Posteingang
  h.push('<div style="display:none;max-height:0;overflow:hidden">' + mrHtml_(absaetze[1] || titel) + '</div>');
  h.push(tabelle + 'align="center" style="max-width:600px;margin:0 auto;background:#FFFFFF">');
  h.push('<tr><td style="background:' + MR_MAIL.lila + ';font-size:0;line-height:0"><img src="cid:tnddlogo" alt="' + mrHtml_(verein) +
    '" width="600" style="display:block;width:100%;height:auto;border:0;color:#FFFFFF;font:700 20px/64px ' + MR_MAIL.titel + ';text-align:center"></td></tr>');
  h.push('<tr><td style="padding:32px 24px 16px">');
  if (kennung) {
    h.push('<p style="margin:0 0 12px;font:700 13px/1.4 ' + MR_MAIL.mono + ';letter-spacing:1px"><span style="color:' + MR_MAIL.magenta + '">&#9632;</span>&nbsp; ' + mrHtml_(kennung) + '</p>');
  }
  h.push('<h1 style="margin:0 0 20px;font:800 30px/1.15 ' + MR_MAIL.titel + ';letter-spacing:-0.6px">' + mrHtml_(titel) + '</h1><!--vorspann-->');
  h.push(absaetze.map(absatz).join(''));
  if (kasten) h.push(mrMailKasten_(kasten, tabelle));
  h.push(danach.map(absatz).join(''));
  if (angaben) {
    h.push('<h2 style="margin:28px 0 8px;font:700 16px/1.3 ' + MR_MAIL.titel + '">Deine Angaben</h2>');
    h.push(tabelle + 'style="margin:0 0 20px;font-size:14px;line-height:1.5">');
    angaben.forEach(function (r) {
      var rand = 'padding:7px 0;border-top:1px solid ' + MR_MAIL.linie + ';vertical-align:top';
      h.push('<tr><td width="34%" style="' + rand + ';padding-right:12px;color:' + MR_MAIL.leise + '">' + mrHtml_(r[0]) + '</td><td style="' + rand + ';word-break:break-word">' + mrHtml_(r[1]) + '</td></tr>');
    });
    h.push('</table>');
  }
  h.push('</td></tr>');
  h.push('<tr><td style="background:' + MR_MAIL.lila + ';padding:20px 24px;font-size:14px;line-height:1.8;color:#FFFFFF"><strong>' + mrHtml_(verein) + '</strong>' +
    link(website, website.replace(/^https?:\/\//, '').replace(/\/$/, '')) + link(datenschutz, 'Datenschutz') + '</td></tr>');
  h.push('</table></div>');
  return { betreff: betreff, text: text, html: h.join('') };
}

/** Zahlungsdaten: Beitrag und Frist groß nebeneinander, Bankdaten darunter, Verwendungszweck als dunkles Feld am Ende. */
function mrMailKasten_(kasten, tabelle) {
  var kopf = [], mitte = [], ende = '';
  kasten.forEach(function (r) {
    var schild = '<div style="font-size:13px;line-height:1.4;color:' + MR_MAIL.leise + '">' + mrHtml_(r[0]) + '</div>';
    if (/^Beitrag /.test(r[0])) {
      var teile = String(r[1]).match(/^(.*?) \((.*)\)$/) || [null, r[1], ''];
      kopf.unshift('<td style="padding:20px 12px 18px 20px;vertical-align:top">' + schild + '<div style="font:800 30px/1.2 ' + MR_MAIL.titel + ';letter-spacing:-0.6px;white-space:nowrap">' + mrHtml_(teile[1]) + '</div>' +
        (teile[2] ? '<div style="font-size:13px;line-height:1.4;color:' + MR_MAIL.leise + '">' + mrHtml_(teile[2]) + '</div>' : '') + '</td>');
    } else if (r[0] === 'Bitte bis') {
      kopf.push('<td style="padding:20px 20px 18px 12px;vertical-align:top">' + schild + '<div style="font:400 17px/36px ' + MR_MAIL.mono + ';white-space:nowrap">' + mrHtml_(r[1]) + '</div></td>');
    } else if (r[0] === 'Verwendungszweck') {
      ende = mrMailFeld_(r[0], r[1]);
    } else {
      var schrift = r[0] === 'IBAN' ? 'font:700 15px/1.5 ' + MR_MAIL.mono : r[0] === 'BIC' ? 'font:400 15px/1.5 ' + MR_MAIL.mono : 'font-size:16px;line-height:1.5';
      mitte.push('<tr><td style="padding:0 20px"><div style="border-top:1px solid ' + MR_MAIL.linie + ';padding:10px 0 12px">' + schild + '<div style="' + schrift + '">' + mrHtml_(r[1]) + '</div></div></td></tr>');
    }
  });
  return tabelle + 'style="margin:4px 0 24px;background:' + MR_MAIL.flaeche + '">' +
    (kopf.length ? '<tr><td>' + tabelle + '><tr>' + kopf.join('') + '</tr></table></td></tr>' : '') + mitte.join('') + ende + '</table>';
}

/** Dunkles Feld für das, was abgetippt oder aufgehoben wird. */
function mrMailFeld_(name, wert) {
  return '<tr><td style="background:' + MR_MAIL.lila + ';padding:14px 20px 16px;color:#FFFFFF"><div style="font-size:13px;line-height:1.4;color:' + MR_MAIL.cyan + '">' + mrHtml_(name) +
    '</div><div style="font:700 18px/1.5 ' + MR_MAIL.mono + '">' + mrHtml_(wert) + '</div></td></tr>';
}

function mrMailtextErinnerungAnmeldung_(z) {
  var satz = 'Kleine Erinnerung: Dein Beitrag ist noch nicht bei uns angekommen. Hast du schon überwiesen? Dann ist alles gut.';
  var m = mrMailtextBestaetigung_(z, mrHeute_());
  m.betreff = 'Erinnerung: ' + m.betreff;
  m.text = satz + '\n\n' + m.text;
  m.html = m.html.replace('<!--vorspann-->', '<p style="margin:0 0 20px;padding:14px 20px;background:#FCE4ED;font-size:16px;line-height:1.6">' + satz + '</p>');
  return m;
}

/** Schickt zwei Beispiele mit erfundenen Angaben an mail.verwaltung. Im Skripteditor oben auswählen und „Ausführen“. */
function mrProbeMails() {
  var an = mrK_('mail.verwaltung', '');
  if (!mrIstEmail_(an)) throw new Error('In den Stammdaten fehlt mail.verwaltung.');
  var z = [];
  for (var i = 0; i < MR_KOPF_ANMELDUNGEN.length; i++) z.push('');
  z[MR_AN.nr] = 'AN-' + Utilities.formatDate(new Date(), 'Europe/Berlin', 'yyyy') + '-0000';
  z[MR_AN.eingang] = new Date();
  z[MR_AN.art] = 'neu';
  z[MR_AN.vorname] = 'Ada';
  z[MR_AN.nachname] = 'Beispiel';
  z[MR_AN.email] = an;
  z[MR_AN.strasse] = 'Beispielweg 1';
  z[MR_AN.plz] = '01099';
  z[MR_AN.ort] = 'Dresden';
  z[MR_AN.beitragsart] = 'regulär';
  z[MR_AN.soll] = mrKZahl_('beitrag.regulär', 40);
  z[MR_AN.fotos] = 'ja';
  z[MR_AN.newsletter] = 'ja';
  [mrMailtextBestaetigung_(z), mrMailtextWillkommen_(z, 'M-0000')].forEach(function (m) {
    if (m.html.indexOf(MR_MAIL.lila) < 0) throw new Error('Das alte Aussehen ist noch aktiv: Datei 79 in der Dateiliste ganz nach unten schieben, speichern, noch einmal ausführen.');
    if (!mrMailSenden_(an, 'Probe: ' + m.betreff, m.text, m.html)) throw new Error('Nicht verschickt. Das Mail-Kontingent für heute ist aufgebraucht, oder der Grund steht im Blatt MR_Log.');
  });
  console.log('Zwei Probe-Mails sind an mail.verwaltung unterwegs.');
}

/** Kopfbild der Mails: Logo mit Netz, 1200 × 328 PNG (Vorlage und Erzeugung: mail-kopf.svg im selben Ordner des Repositorys). */
function mrLogoBlob_() {
  return Utilities.newBlob(Utilities.base64Decode(MR_MAIL_KOPF.join('')), 'image/png', 'tanznetzdresden.png');
}

var MR_MAIL_KOPF = [
  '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'
];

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

#!/usr/bin/env node
/**
 * Formatierung der übernommenen Beiträge aufräumen (src/content/news/de|en/*.md). Ändert nie den Wortlaut:
 *
 * - Sätze als Zwischentitel → fetter Absatz: Überschriften mit Link, mit mehr als 120 Zeichen oder ganze Sätze
 *   (mindestens acht Wörter und am Ende . ! oder :) waren in WordPress nur hervorgehobene Absätze; Fragen (Interviews)
 *   bleiben Zwischentitel. Sehr lange Sätze (über 160 Zeichen) werden einfache Absätze
 * - Adressen als Linktext → Name: Links auf eigene Beiträge zeigen den Titel des Beitrags, auf Seiten der Website
 *   deren Namen, alte Format-Seiten (tanznetzdresden.de/studio-round) das Kapitel auf /formate/, lange fremde Adressen
 *   nur die Website (z. B. „sveaduwe.de“ statt „https://www.sveaduwe.de/…“)
 * - Fett und Kursiv, die über einen Zeilenumbruch reichen („*Text:  ⏎*[Link]“), enden vor dem Umbruch;
 *   „**Name:**Text“ bekommt das fehlende Leerzeichen (sonst stünden die Sternchen auf der Seite)
 *
 * Geprüft von tests/site.spec.ts („übernommene Beiträge“: keine Sternchen auf der Seite, keine Adressen als Linktext, keine Sätze als
 * Zwischentitel).
 *
 *   node scripts/wordpress-import/aufraeumen.mjs [--schreiben] [--bericht <datei.md>]
 *
 * Ohne --schreiben nur der Bericht. Kann beliebig oft laufen (ein zweiter Lauf ändert nichts mehr).
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';

const WURZEL = 'src/content/news';
const args = process.argv.slice(2);
const schreiben = args.includes('--schreiben');
const berichtDatei = args.includes('--bericht') ? args[args.indexOf('--bericht') + 1] : '';

/** Seiten der Website (Adresse ohne /en/ → Name je Sprache), wie src/lib/i18n.ts */
const SEITEN = {
  termine: ['Tanzkalender', 'Dance calendar'], news: ['News', 'News'], profitraining: ['Profitraining KEEP UP', 'KEEP UP professional training'],
  netzwerk: ['Netzwerk', 'Network'], kooperationen: ['Kooperationen', 'Partnerships'], verein: ['Über uns', 'About us'],
  'mitglied-werden': ['Mitglied werden', 'Become a member'], kontakt: ['Kontakt', 'Contact'], spenden: ['Spenden', 'Donate'],
  formate: ['Formate', 'Formats'], transparenz: ['Transparenz', 'Transparency'],
};
const MAX_LINKTEXT = 40;
/** Formate der alten Website (tanznetzdresden.de/<name>) → Kapitel auf /formate/ */
const ALTE_FORMATE = { 'studio-round': 'studio-round', 'pop-up': 'pop-up', 'pop-up-exchange': 'pop-up', 'vision-danceable': 'vision-danceable' };
const formatTitel = new Map(
  readdirSync('src/content/formate').filter((n) => n.endsWith('.md')).map((n) => {
    const kopf = /^---\n([\s\S]*?)\n---/.exec(readFileSync(join('src/content/formate', n), 'utf8'))?.[1] ?? '';
    return [n.replace(/\.md$/, ''), String(parse(kopf)?.title ?? '')];
  }),
);

// Titel der Beiträge je Sprache (für Links auf eigene Beiträge)
const titel = { de: new Map(), en: new Map() };
for (const lang of ['de', 'en']) {
  for (const f of readdirSync(join(WURZEL, lang)).filter((n) => n.endsWith('.md'))) {
    const kopf = /^---\n([\s\S]*?)\n---/.exec(readFileSync(join(WURZEL, lang, f), 'utf8'))?.[1] ?? '';
    const t = parse(kopf)?.title;
    if (t) titel[lang].set(f.replace(/\.md$/, ''), String(t));
  }
}

const zaehler = {};
const funde = [];
const zaehle = (regel, datei, vorher, nachher) => {
  zaehler[regel] = (zaehler[regel] ?? 0) + 1;
  funde.push({ regel, datei, vorher, nachher });
};

/** Linktext, der eine Adresse ist (mit oder ohne https://, auch mit maskierten Zeichen) */
const istAdresse = (t) => /^(?:https?:\/\/|www\.)\S+$|^[a-z0-9-]+(?:\.[a-z0-9-]+)+\/\S*$/i.test(t.replace(/\\(.)/g, '$1').trim());
const markdownEsc = (t) => t.replace(/([\\`*_[\]])/g, '\\$1');

/** Link auf die eigene Website, dessen Text die Adresse ist (auch mit Datum dahinter): neues Ziel und Name */
function eigenerLink(text, ziel, lang) {
  const m = /^(?:https?:\/\/)?(?:www\.)?tanznetzdresden\.de\/(\S*?)\/?(\s.*)?$/.exec(text.replace(/\\(.)/g, '$1').trim());
  if (!m || !ziel.startsWith('/')) return null;
  const rest = m[2] ?? '';
  const format = ALTE_FORMATE[m[1]];
  if (format && formatTitel.get(format)) return { text: markdownEsc(formatTitel.get(format)) + markdownEsc(rest), ziel: lang === 'en' ? `/en/formats/#${format}` : `/formate/#${format}` };
  const name = linkName(m[0].replace(rest, ''), ziel, lang);
  return name ? { text: name + markdownEsc(rest), ziel } : null;
}

function linkName(text, ziel, lang) {
  const roh = text.replace(/\\(.)/g, '$1').trim();
  if (!istAdresse(roh)) return null;
  // eigener Beitrag: /news/<adresse>/ bzw. /en/news/<adresse>/
  const news = /^\/(?:en\/)?news\/([^/#?]+)\/?$/.exec(ziel);
  if (news) {
    const t = titel[lang].get(news[1]) ?? titel.de.get(news[1]);
    return t ? markdownEsc(t) : null;
  }
  // Seite der Website
  const seite = /^\/(?:en\/)?([a-z-]+)\/?$/.exec(ziel);
  if (seite && SEITEN[seite[1]]) return SEITEN[seite[1]][lang === 'en' ? 1 : 0];
  // fremde Website: kurze Adressen bleiben, lange zeigen nur die Website
  if (roh.length <= MAX_LINKTEXT) return null;
  const host = /^(?:https?:\/\/)?(?:www\.)?([^/\s]+)/i.exec(roh)?.[1];
  return host && host !== roh ? markdownEsc(host) : null;
}

/** Text ohne Markdown-Zeichen (für die Länge und das Satzende einer Überschrift) */
const klartext = (t) => t.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*_`]/g, '').replace(/\\(.)/g, '$1').trim();

function ueberschrift(zeile, datei) {
  const m = /^(#{2,6})\s+(.+?)\s*#*\s*$/.exec(zeile);
  if (!m) return zeile;
  const roh = m[2];
  const t = klartext(roh);
  const woerter = t.split(/\s+/).filter(Boolean).length;
  // Fragen (Interviews) bleiben Zwischentitel, „e. V.“ am Ende ist kein Satzende
  const satz = woerter >= 8 && /[.!:]$/.test(t) && !/\be\.\s?V\.$/.test(t);
  if (/\?$/.test(t) && !/\]\(/.test(roh)) return zeile;
  if (!(/\]\(/.test(roh) || t.length > 120 || satz)) return zeile;
  // ganz fett/kursiv gesetzt: Zeichen weg; sonst fett (bleibt hervorgehoben), sehr lange Sätze und Text mit
  // eigener Hervorhebung als einfacher Absatz
  const innen = roh.replace(/^(\*{1,3})([^*]+)\1$/, '$2');
  const neu = innen.includes('*') || t.length > 160 ? innen : `**${innen}**`;
  zaehle('Satz als Zwischentitel → Absatz', datei, zeile, neu);
  return neu;
}

function hervorhebung(text, datei) {
  let vorher;
  do {
    vorher = text;
    // „*Text:  ⏎*Weiter“ / „**Text:  ⏎**Weiter“: Hervorhebung endet vor dem Umbruch
    text = text.replace(/^(\*{1,3})(?=[^*\s])([^*\n]*?[^*\s])( {2}|\\)\n\1(?=\S)/gm, (ganz, z, innen, umbruch) => {
      const neu = `${z}${innen}${z}${umbruch}\n`;
      zaehle('Fett/Kursiv über den Zeilenumbruch', datei, ganz, neu);
      return neu;
    });
  } while (text !== vorher);
  // „**Ort:** Straße 59**  ⏎Gebühr:** 8 Euro“: das öffnende ** steht am Ende der Zeile davor
  const zeilen = text.split('\n');
  const anzahl = (z) => (z.match(/\*\*/g) ?? []).length;
  for (let k = 0; k < zeilen.length - 1; k++) {
    const a = zeilen[k];
    const b = zeilen[k + 1];
    if (/\S\*\*( {2}|\\)$/.test(a) && anzahl(a) % 2 === 1 && anzahl(b) % 2 === 1 && !b.startsWith('*')) {
      zeilen[k] = a.replace(/\*\*( {2}|\\)$/, '$1');
      zeilen[k + 1] = `**${b}`;
      zaehle('Fett/Kursiv über den Zeilenumbruch', datei, `${a}⏎${b}`, `${zeilen[k]}⏎${zeilen[k + 1]}`);
    }
  }
  text = zeilen.join('\n');
  // „Worten**:**“ → „Worten:“ (nur ein Satzzeichen fett)
  text = text.replace(/\*\*([:;.,])\*\*/g, (ganz, z) => {
    zaehle('Leerzeichen nach Fett/Kursiv', datei, ganz, z);
    return z;
  });
  // „**Name:**Text“ → „**Name:** Text“ (schließendes ** nach Satzzeichen braucht danach Leerraum)
  text = text.replace(/(^|[\s(])(\*\*|\*)(?!\s)([^*\n]*?[:.,;!?])\2(?=[\p{L}\p{N}[„»(])/gmu, (ganz, vor, z, innen) => {
    const neu = `${vor}${z}${innen}${z} `;
    zaehle('Leerzeichen nach Fett/Kursiv', datei, ganz, neu);
    return neu;
  });
  return text;
}

function datei(lang, name) {
  const pfad = join(WURZEL, lang, name);
  const alt = readFileSync(pfad, 'utf8');
  const kopf = /^---\n[\s\S]*?\n---\n/.exec(alt)?.[0] ?? '';
  const teile = alt.slice(kopf.length).split(/(^::: ?\w+[\s\S]*?\n:::[ \t]*$)/m);
  const neu = teile
    .map((t, i) => {
      if (i % 2 === 1) return t; // Bilder-, Schritte- und Hinweis-Abschnitte bleiben
      const zeilen = t.split('\n').map((z) => ueberschrift(z, `${lang}/${name}`));
      let x = zeilen.join('\n');
      x = x.replace(/(?<!!)\[([^\]\n]+)\]\(([^)\s]+)\)/g, (ganz, text, ziel) => {
        const eigen = eigenerLink(text, ziel, lang);
        const n = eigen?.text ?? linkName(text, ziel, lang);
        if (!n || (n === text && !eigen)) return ganz;
        const ersatz = `[${n}](${eigen?.ziel ?? ziel})`;
        if (ersatz === ganz) return ganz;
        zaehle('Adresse als Linktext → Name', `${lang}/${name}`, ganz, ersatz);
        return ersatz;
      });
      return hervorhebung(x, `${lang}/${name}`);
    })
    .join('');
  const ergebnis = kopf + neu;
  if (ergebnis !== alt && schreiben) writeFileSync(pfad, ergebnis);
  return ergebnis !== alt;
}

let geaendert = 0;
for (const lang of ['de', 'en']) {
  for (const f of readdirSync(join(WURZEL, lang)).filter((n) => n.endsWith('.md')).sort()) if (datei(lang, f)) geaendert++;
}

const zeilen = [`# Aufräumen der übernommenen Beiträge`, '', `${geaendert} Dateien ${schreiben ? 'geändert' : 'würden geändert'}.`, ''];
for (const [r, n] of Object.entries(zaehler)) zeilen.push(`- ${r}: ${n}`);
for (const r of Object.keys(zaehler)) {
  zeilen.push('', `## ${r}`, '');
  for (const f of funde.filter((x) => x.regel === r)) zeilen.push(`- \`${f.datei}\``, `  - vorher: ${f.vorher.replace(/\n/g, '⏎')}`, `  - nachher: ${f.nachher.replace(/\n/g, '⏎')}`);
}
if (berichtDatei) writeFileSync(berichtDatei, zeilen.join('\n') + '\n');
console.log(zeilen.slice(0, 8).join('\n'));

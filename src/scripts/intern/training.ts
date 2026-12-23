/**
 * Intern → Training (src/views/intern/TrainingView.astro): nächste Trainings, eigene An- und Abmeldung und die
 * Liste der Angemeldeten für Dozent:in, Presse, Vorstand und Admin; sie haken am Trainingstag und bis zu 7 Tage
 * danach ab, wer da war.
 */
import '../../styles/intern-bausteine.css';
import { errorText, initIntern, nochNichtEingerichtet, showMessage } from './session';
import { h } from './news/dom';
import { locale, t } from './sprache';
import { heute, ich } from './keep-up';
import { istVorbei, montag, plusTage, tagDatum, type OeffentlicherTermin } from '../../lib/keep-up-plan';

interface Anmeldung {
  id: string;
  datum: string;
  person: string | null;
  name: string;
  email: string;
  anwesend: boolean | null;
}
interface Tag {
  datum: string;
  /** leer = an dem Tag ist kein Training mehr geplant, es gibt aber Anmeldungen */
  trainings: OeffentlicherTermin[];
}

/** so viele Wochen voraus, die laufende eingeschlossen */
const WOCHEN = 6;
/** so viele Tage zurück lässt sich die Anwesenheit noch abhaken */
const ZURUECK = 7;

const FEHLT = nochNichtEingerichtet(
  t('Die Anmeldung zum Training ist noch nicht eingerichtet. Bitte gib dem Vorstand Bescheid.', 'Training registration is not set up yet. Please let the board know.'),
  'Migrationen supabase/migrations/20261222000000_training_anmeldung.sql und 20261224000000_training_ausbau.sql im SQL-Editor ausführen (docs/keep-up.md).',
);
const fehltNoch = (e: unknown) => /42P01|42703|42883|PGRST20[025]|does not exist|schema cache/i.test(`${(e as { code?: string })?.code} ${(e as { message?: string })?.message}`);

export async function initTraining() {
  const ctx = await initIntern(true);
  if (!ctx) return;
  const { sb, user, isRedaktion } = ctx;
  const $ = (s: string) => document.querySelector<HTMLElement>(s)!;
  const msg = $('[data-tr-msg]');
  const { namen, ort } = JSON.parse($('[data-tr-daten]').textContent ?? '{}') as { namen: Record<string, string>; ort: string };
  const h0 = heute();
  const ab = plusTage(h0, -ZURUECK);
  const datum = new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
  const datumText = (d: string) => datum.format(new Date(`${d}T00:00:00Z`));
  const kuerzel = await ich(sb);
  let plan: OeffentlicherTermin[] = [];
  let liste: Anmeldung[] = [];

  async function laden() {
    const [p, a] = await Promise.all([
      sb.from('public_keepup').select('id,art,dozent,woche,tage,zeit,ort').eq('art', 'training').gte('woche', montag(ab)).lt('woche', plusTage(montag(h0), 7 * WOCHEN)),
      sb.from('training_anmeldungen').select('id,datum,person,name,email,anwesend').gte('datum', ab).order('created_at'),
    ]);
    if (p.error) throw p.error;
    if (a.error) throw a.error;
    plan = p.data as OeffentlicherTermin[];
    liste = a.data as Anmeldung[];
  }

  function tage(): Tag[] {
    const m = new Map<string, OeffentlicherTermin[]>();
    for (const x of plan) for (const n of x.tage) {
      const d = tagDatum(x.woche, n);
      if (d >= ab) m.set(d, [...(m.get(d) ?? []), x]);
    }
    const bis = plusTage(montag(h0), 7 * WOCHEN);
    for (const a of liste) if (!m.has(a.datum) && a.datum < bis) m.set(a.datum, []);
    return [...m].map(([datum, trainings]) => ({ datum, trainings })).sort((a, b) => a.datum.localeCompare(b.datum));
  }

  /** ausführen, neu laden, zeigen; Fehler als Meldung. Danach steht der Fokus wieder am selben Tag bzw. Häkchen. */
  async function tun(datum: string, aktion: () => PromiseLike<{ error: unknown }>, fokus = `[data-tag="${datum}"] .tr-knopf`) {
    showMessage(msg, '');
    try {
      const { error } = await aktion();
      if (error) throw error;
      await laden();
    } catch (e) {
      const voll = (e as { hint?: string } | null)?.hint === 'voll';
      showMessage(msg, voll ? t('Dieses Training ist leider schon voll.', 'Sorry, this class is full.') : errorText(e));
    }
    zeigen();
    document.querySelector<HTMLElement>(fokus)?.focus({ preventScroll: true });
  }

  const siehtListe = (trainings: OeffentlicherTermin[]) => isRedaktion || trainings.some((x) => x.dozent === kuerzel);

  function karte({ datum, trainings }: Tag) {
    const da = liste.filter((a) => a.datum === datum);
    const meine = da.find((a) => a.person === user.id);
    const siehtAlle = siehtListe(trainings);
    const vorbei = datum < h0 || (trainings.length > 0 && trainings.every((x) => istVorbei(datum, x.zeit)));
    const warDa = da.filter((a) => a.anwesend).length;
    const knopf = h('button', {
      type: 'button', class: `${meine ? 'ku-ghost' : 'btn btn--primary btn--marker'} tr-knopf`,
      'aria-label': `${meine ? t('Abmelden', 'Cancel') : t('Anmelden', 'Sign up')}: ${datumText(datum)}`,
      onclick: (e: Event) => {
        (e.currentTarget as HTMLButtonElement).disabled = true;
        void tun(datum, () => (meine ? sb.from('training_anmeldungen').delete().eq('id', meine.id) : sb.rpc('training_anmelden', { p_datum: datum })));
      },
    }, meine ? t('Abmelden', 'Cancel') : t('Anmelden', 'Sign up'));
    const wer = trainings.length
      ? trainings.map((x) => [namen[x.dozent] ?? x.dozent, x.ort || ort].join(' · ')).join(' / ')
      : t('An diesem Tag ist kein Training mehr geplant. Bitte gib den Angemeldeten Bescheid.', 'No class is scheduled on this day any more.');
    return h('li', { class: `tr-tag${meine ? ' ist-dabei' : ''}`, 'data-tag': datum },
      h('div', { class: 'tr-kopf' },
        h('div', {},
          h('span', { class: 'tr-wann' }, datumText(datum), ...trainings.flatMap((x) => [' · ', h('span', { class: 'tr-zeit', text: x.zeit })])),
          h('span', { class: 'tr-wer', text: `${wer}${vorbei && datum === h0 ? t(' · vorbei', ' · finished') : meine && !vorbei ? t(' · Du bist angemeldet', ' · You are signed up') : ''}` })),
        !vorbei && (trainings.length || meine) ? knopf : null),
      siehtAlle && h('div', {},
        h('p', { class: 'tr-namen-k', text: da.length ? t(`${da.length} angemeldet`, `${da.length} signed up`) + (warDa ? t(` · ${warDa} da`, ` · ${warDa} attended`) : '') : t('Noch niemand angemeldet', 'Nobody signed up yet') }),
        da.length > 0 && h('ul', { class: 'tr-namen' }, ...da.map((a) => h('li', {},
          datum <= h0
            ? h('label', { class: 'tr-da' },
              h('input', {
                type: 'checkbox', checked: !!a.anwesend, 'data-da': a.id, 'aria-label': t(`${a.name} war da`, `${a.name} attended`),
                onchange: (e: Event) => {
                  const da = (e.currentTarget as HTMLInputElement).checked;
                  void tun(datum, () => sb.from('training_anmeldungen').update({ anwesend: da }).eq('id', a.id), `[data-da="${a.id}"]`);
                },
              }),
              h('span', { text: a.name }))
            : h('span', { text: a.name }),
          a.person ? h('span', { class: 'ku-badge ku-badge--outline', text: t('Mitglied', 'Member') }) : null,
          a.email ? h('a', { href: `mailto:${a.email}`, text: a.email }) : null,
          isRedaktion && a.id !== meine?.id && h('button', {
            type: 'button', class: 'ku-linie', text: t('Entfernen', 'Remove'), 'aria-label': `${t('Entfernen', 'Remove')}: ${a.name}`,
            onclick: (e: Event) => {
              const b = e.currentTarget as HTMLButtonElement;
              // erst nachfragen: Entfernen lässt sich nicht rückgängig machen
              if (!b.dataset.sicher) {
                b.dataset.sicher = '1';
                b.textContent = t('Wirklich entfernen?', 'Really remove?');
                b.setAttribute('aria-label', `${b.textContent} ${a.name}`);
                return;
              }
              void tun(datum, () => sb.from('training_anmeldungen').delete().eq('id', a.id));
            },
          }))))),
    );
  }

  function zeigen() {
    const alles = tage();
    const alle = alles.filter((x) => x.datum >= h0);
    // vergangene Tage nur, wenn es dort etwas abzuhaken gibt; der letzte zuerst
    const vorbei = alles.filter((x) => x.datum < h0 && siehtListe(x.trainings) && liste.some((a) => a.datum === x.datum)).reverse();
    $('[data-tr-vorbei]').hidden = !vorbei.length;
    $('[data-tr-vorbei-liste]').replaceChildren(...vorbei.map(karte));
    $('[data-tr-nichts]').hidden = alle.length > 0;
    $('[data-tr-liste]').replaceChildren(...alle.map(karte));
  }

  try {
    await laden();
    zeigen();
  } catch (e) {
    showMessage(msg, fehltNoch(e) ? FEHLT : errorText(e));
  }
}

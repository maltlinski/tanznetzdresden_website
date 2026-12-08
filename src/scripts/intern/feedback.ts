/**
 * Intern → Feedback (src/views/intern/FeedbackView.astro): Rückmeldung schicken (mit Bildschirmfoto), eigene
 * Rückmeldungen mit Status und Antwort, für Presse/Vorstand/Admin alle Rückmeldungen zum Beantworten.
 * Die Rechte prüft die Datenbank (Migration 20261208000000_feedback.sql); Texte der Mitglieder nur als Text ins DOM.
 */
import { ARTEN, STATUS, type Rueckmeldung, type Status } from '../../lib/feedback';
import { verkleinern } from './foto-datei';
import { errorText, initIntern, nochNichtEingerichtet, showMessage, type InternContext } from './session';
import { locale, sprache, t } from './sprache';

const BUCKET = 'feedback';
const base = import.meta.env.BASE_URL.replace(/\/?$/, '/');
const datum = (iso: string) => new Date(iso).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' });
const fehlt = (e: { code?: string; message?: string } | null) => !!e && (e.code === '42P01' || e.code === 'PGRST205' || /does not exist|schema cache/i.test(e.message ?? ''));

function el<K extends keyof HTMLElementTagNameMap>(tag: K, klasse = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (klasse) e.className = klasse;
  if (text) e.textContent = text;
  return e;
}

/** Name der Seite aus der Auswahl (Seitenplan) oder die Adresse selbst */
function seitenName(seite: string): string {
  if (!seite) return t('Allgemein', 'General');
  const opt = [...document.querySelectorAll<HTMLOptionElement>('[data-fb-seite] option')].find((o) => o.value === seite);
  return opt?.textContent ?? `/${seite}`;
}

export async function initFeedback(): Promise<void> {
  const ctx = await initIntern(true);
  if (!ctx) return;
  const form = document.querySelector<HTMLFormElement>('[data-fb-form]')!;
  const msg = document.querySelector<HTMLElement>('[data-fb-msg]');
  const auswahl = document.querySelector<HTMLSelectElement>('[data-fb-seite]')!;
  const fotoFeld = document.querySelector<HTMLInputElement>('[data-fb-foto]')!;
  const fotoName = document.querySelector<HTMLElement>('[data-fb-foto-name]')!;
  const fotoWeg = document.querySelector<HTMLButtonElement>('[data-fb-foto-weg]')!;

  // Seite aus „Feedback zu dieser Seite“ (?seite=…) vorauswählen; unbekannte Adressen kommen als eigener Eintrag dazu
  const vorgabe = new URLSearchParams(location.search).get('seite')?.replace(/^\/+/, '').slice(0, 300);
  if (vorgabe) {
    const ohneEn = vorgabe.replace(/^en\//, '');
    const da = [...auswahl.options].find((o) => o.value && (o.value === vorgabe || o.value === ohneEn));
    if (da) auswahl.value = da.value;
    else {
      const o = new Option(`${t('Diese Seite', 'This page')}: /${vorgabe}`, vorgabe, true, true);
      auswahl.insertBefore(o, auswahl.options[1] ?? null);
    }
  }

  const fotoZeigen = () => {
    const f = fotoFeld.files?.[0];
    fotoName.textContent = f?.name ?? '';
    fotoWeg.hidden = !f;
  };
  fotoFeld.addEventListener('change', fotoZeigen);
  fotoWeg.addEventListener('click', () => {
    fotoFeld.value = '';
    fotoZeigen();
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    const text = String(fd.get('text') ?? '').trim();
    if (text.length < 3) return showMessage(msg, t('Bitte schreib ein paar Worte dazu.', 'Please add a few words.'));
    const knopf = form.querySelector<HTMLButtonElement>('[data-fb-senden]')!;
    knopf.disabled = true;
    showMessage(msg, t('Wird geschickt …', 'Sending …'), 'ok');
    try {
      let foto: string | null = null;
      const datei = fotoFeld.files?.[0];
      if (datei) {
        const blob = await verkleinern(datei);
        foto = `${ctx.user.id}/${Date.now()}.jpg`;
        const up = await ctx.sb.storage.from(BUCKET).upload(foto, blob, { contentType: 'image/jpeg' });
        if (up.error) throw up.error;
      }
      const { error } = await ctx.sb.from('feedback').insert({ person: ctx.user.id, art: String(fd.get('art') ?? 'fehler'), seite: auswahl.value, text, foto });
      if (error) {
        if (foto) await ctx.sb.storage.from(BUCKET).remove([foto]);
        throw error;
      }
      form.reset();
      if (vorgabe) auswahl.value = [...auswahl.options].find((o) => o.value === vorgabe || o.value === vorgabe.replace(/^en\//, ''))?.value ?? '';
      fotoZeigen();
      showMessage(msg, t('Danke! Deine Rückmeldung ist angekommen. Unten siehst du, was daraus wird.', 'Thank you! Your feedback has arrived. You can follow it below.'), 'ok');
      await laden(ctx);
    } catch (err) {
      const m = (err as { message?: string })?.message ?? '';
      showMessage(msg, /^(Du hast|Das Foto)/.test(m) ? m : errorText(err));
    } finally {
      knopf.disabled = false;
    }
  });

  document.querySelector('[data-fb-f-status]')?.addEventListener('change', () => void alleLaden(ctx));
  document.querySelector('[data-fb-f-art]')?.addEventListener('change', () => void alleLaden(ctx));
  await laden(ctx);
}

async function laden(ctx: InternContext) {
  const { data, error } = await ctx.sb.from('feedback').select('*').eq('person', ctx.user.id).order('created_at', { ascending: false });
  if (fehlt(error)) {
    const hinweis = document.querySelector<HTMLElement>('[data-fb-fehlt]');
    showMessage(hinweis, nochNichtEingerichtet(
      t('Feedback ist noch nicht eingerichtet. Bis dahin schreib uns gern eine E-Mail.', 'Feedback is not set up yet. Until then, feel free to send us an email.'),
      'Migration supabase/migrations/20261208000000_feedback.sql im SQL-Editor einspielen, danach supabase/pruefen.sql.',
    ));
    document.querySelector<HTMLElement>('[data-fb]')!.hidden = true;
    return;
  }
  const liste = document.querySelector<HTMLElement>('[data-fb-meine]')!;
  const zeilen = (data ?? []) as Rueckmeldung[];
  document.querySelector<HTMLElement>('[data-fb-keine]')!.hidden = zeilen.length > 0;
  liste.replaceChildren(...zeilen.map((z) => eintrag(ctx, z, false)));
  if (ctx.isRedaktion) await alleLaden(ctx);
}

async function alleLaden(ctx: InternContext) {
  const liste = document.querySelector<HTMLElement>('[data-fb-alle]');
  const leer = document.querySelector<HTMLElement>('[data-fb-alle-leer]');
  if (!liste || !leer) return;
  const st = document.querySelector<HTMLSelectElement>('[data-fb-f-status]')?.value ?? 'offen';
  const art = document.querySelector<HTMLSelectElement>('[data-fb-f-art]')?.value ?? '';
  let q = ctx.sb.from('feedback').select('*').order('created_at', { ascending: false }).limit(300);
  if (st === 'offen') q = q.in('status', ['neu', 'in_arbeit']);
  else if (st) q = q.eq('status', st);
  if (art) q = q.eq('art', art);
  const { data, error } = await q;
  if (error) return showMessage(leer, errorText(error));
  const zeilen = (data ?? []) as Rueckmeldung[];
  // Namen der Personen (profiles lesen alle Angemeldeten)
  const ids = [...new Set(zeilen.map((z) => z.person))];
  const namen = new Map<string, string>();
  if (ids.length) {
    const p = await ctx.sb.from('profiles').select('id, display_name').in('id', ids);
    for (const r of (p.data ?? []) as { id: string; display_name: string | null }[]) namen.set(r.id, r.display_name ?? '');
  }
  leer.dataset.kind = '';
  leer.textContent = t('Keine Rückmeldungen mit dieser Auswahl.', 'No feedback for this selection.');
  leer.hidden = zeilen.length > 0;
  liste.replaceChildren(...zeilen.map((z) => eintrag(ctx, z, true, namen.get(z.person) || t('Unbekannt', 'Unknown'))));
}

/** Eine Rückmeldung als Karte; für die Redaktion mit Status und Antwort zum Bearbeiten */
function eintrag(ctx: InternContext, z: Rueckmeldung, bearbeiten: boolean, name = ''): HTMLLIElement {
  const li = el('li', `fb-eintrag fb-eintrag--${z.status}`);
  const kopf = el('div', 'fb-eintrag__kopf');
  kopf.append(el('span', 'fb-eintrag__art', ARTEN[z.art]?.[sprache] ?? z.art));
  if (name) kopf.append(el('span', 'fb-eintrag__wer', name));
  const wo = el('a', 'fb-eintrag__seite', seitenName(z.seite));
  wo.href = `${base}${z.seite}`;
  wo.target = '_blank';
  wo.rel = 'noopener';
  kopf.append(wo);
  const zeit = el('time', 'fb-eintrag__zeit', datum(z.created_at));
  zeit.dateTime = z.created_at;
  kopf.append(zeit);
  kopf.append(el('span', 'fb-eintrag__status', STATUS[z.status]?.[sprache] ?? z.status));
  li.append(kopf, el('p', 'fb-eintrag__text', z.text));

  if (z.foto) {
    const b = el('button', 'i-linkbtn', t('Bildschirmfoto ansehen', 'View screenshot'));
    b.type = 'button';
    b.addEventListener('click', async () => {
      const fenster = window.open('', '_blank');
      const { data, error } = await ctx.sb.storage.from(BUCKET).createSignedUrl(z.foto!, 60);
      if (error || !data) {
        fenster?.close();
        return alert(errorText(error));
      }
      if (fenster) fenster.location.href = data.signedUrl;
      else location.href = data.signedUrl;
    });
    li.append(b);
  }

  if (!bearbeiten) {
    if (z.antwort) {
      const a = el('div', 'fb-eintrag__antwort');
      const k = el('span', 'fb-eintrag__antwort-k', t('Antwort', 'Reply'));
      if (z.beantwortet_am) {
        const zt = el('time', '', ` · ${datum(z.beantwortet_am)}`);
        zt.dateTime = z.beantwortet_am;
        k.append(zt);
      }
      a.append(k, el('p', '', z.antwort));
      li.append(a);
    }
    if (z.status === 'neu') {
      const weg = el('button', 'i-linkbtn fb-eintrag__weg', t('Zurückziehen', 'Withdraw'));
      weg.type = 'button';
      weg.addEventListener('click', async () => {
        if (!confirm(t('Diese Rückmeldung zurückziehen? Sie wird gelöscht.', 'Withdraw this feedback? It will be deleted.'))) return;
        if (z.foto) await ctx.sb.storage.from(BUCKET).remove([z.foto]);
        const { error } = await ctx.sb.from('feedback').delete().eq('id', z.id);
        if (error) return alert(errorText(error));
        await laden(ctx);
      });
      li.append(weg);
    }
    return li;
  }

  // Redaktion: Status und Antwort
  const f = el('form', 'fb-antwort');
  const sId = `fb-s-${z.id}`;
  const aId = `fb-a-${z.id}`;
  const feldS = el('div', 'i-field');
  const lS = el('label', '', t('Status', 'Status'));
  lS.htmlFor = sId;
  const sel = el('select');
  sel.id = sId;
  for (const [wert, namen] of Object.entries(STATUS)) sel.append(new Option(namen[sprache], wert, false, wert === z.status));
  feldS.append(lS, sel);
  const feldA = el('div', 'i-field');
  const lA = el('label', '', t('Antwort an die Person', 'Reply to the person'));
  lA.htmlFor = aId;
  const ta = el('textarea');
  ta.id = aId;
  ta.maxLength = 4000;
  ta.value = z.antwort;
  ta.rows = 3;
  feldA.append(lA, ta);
  const m = el('p', 'i-msg');
  m.setAttribute('role', 'status');
  m.hidden = true;
  const knopf = el('button', 'btn btn--primary btn--sm', t('Speichern', 'Save'));
  knopf.type = 'submit';
  f.append(feldS, feldA, m, knopf);
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    knopf.disabled = true;
    const { error } = await ctx.sb.from('feedback').update({ status: sel.value as Status, antwort: ta.value.trim() }).eq('id', z.id);
    knopf.disabled = false;
    if (error) return showMessage(m, errorText(error));
    showMessage(m, t('Gespeichert. Die Person sieht es unter „Meine Rückmeldungen“.', 'Saved. The person sees it under “My feedback”.'), 'ok');
    li.className = `fb-eintrag fb-eintrag--${sel.value}`;
    li.querySelector('.fb-eintrag__status')!.textContent = STATUS[sel.value as Status][sprache];
  });
  li.append(f);
  return li;
}

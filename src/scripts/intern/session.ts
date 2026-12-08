/**
 * Gemeinsame Logik aller internen Seiten:
 * prüft die Anmeldung, lädt das eigene Profil und schaltet die Ansicht um.
 *
 * Zustände am Element [data-intern] → data-state:
 *   loading · setup (Supabase fehlt) · login (nicht angemeldet) · ready
 */
import type { EmailOtpType, SupabaseClient, User } from '@supabase/supabase-js';
import { getSupabase, type Profile } from '../../lib/supabase';
import { internPfad } from '../../lib/intern-sprache';
import { sprache, t } from './sprache';

export interface InternContext {
  sb: SupabaseClient;
  user: User;
  profile: Profile | null;
  isVorstand: boolean;
  /** darf News schreiben (Presse, Vorstand, Admin) */
  isRedaktion: boolean;
}

const base = import.meta.env.BASE_URL.replace(/\/?$/, '/');
/** Adresse einer internen Seite; auf englischen Seiten die englische, wenn es sie gibt */
export const internUrl = (path = '') => `${base}${internPfad(sprache, path)}`;

let meldeBereit: (ctx: InternContext) => void = () => {};
/** Erfüllt, sobald eine Seite initIntern() erfolgreich aufgerufen hat (z. B. für die Seitenleiste der Redaktion) */
export const bereit = new Promise<InternContext>((r) => (meldeBereit = r));

export const ROLLEN: Record<Profile['role'], string> = t(
  { mitglied: 'Mitglied', presse: 'Presse', vorstand: 'Vorstand', admin: 'Admin' },
  { mitglied: 'Member', presse: 'Press', vorstand: 'Board', admin: 'Admin' },
);

const root = () => document.querySelector<HTMLElement>('[data-intern]');
/** darf die Website bearbeiten? (nur ein Hinweis für den Knopf auf der Website, keine Berechtigung) */
const merken = (redaktion: boolean) => {
  try {
    if (redaktion) localStorage.setItem('tndd-redaktion', '1');
    else localStorage.removeItem('tndd-redaktion');
  } catch {
    /* privates Fenster: dann eben ohne Knopf */
  }
};
export const setState = (state: 'loading' | 'setup' | 'login' | 'ready') => {
  const el = root();
  if (el) el.dataset.state = state;
};

/** Verständliche Fehlermeldungen für die häufigsten Supabase-Fehler (Deutsch oder Englisch, je nach Seite). */
export function errorText(err: unknown): string {
  const msg = String((err as { message?: string })?.message ?? err ?? '');
  if (/invalid login credentials/i.test(msg)) return t('E-Mail oder Passwort stimmt nicht.', 'Email or password is incorrect.');
  if (/email not confirmed/i.test(msg)) return t('Bitte bestätige zuerst deine E-Mail-Adresse.', 'Please confirm your email address first.');
  // eigene Meldungen der Datenbank-Trigger (supabase/migrations) sind schon verständlich
  if (sprache === 'en' && /^Neue Fotos/.test(msg)) return 'New photos are approved by the press team or the board.';
  if (sprache === 'en' && /^Profil nicht gefunden/.test(msg)) return 'Profile not found.';
  if (/^(Nur der Vorstand|Nur Presse|Die Rolle Admin|Neue Fotos|Profil nicht gefunden)/.test(msg)) return msg;
  if (/rate limit|too many/i.test(msg)) return t('Zu viele Versuche. Bitte warte kurz und versuche es dann erneut.', 'Too many attempts. Please wait a moment and try again.');
  if (/password should be at least|weak password/i.test(msg)) return t('Das Passwort ist zu kurz oder zu schwach (mindestens 10 Zeichen).', 'The password is too short or too weak (at least 10 characters).');
  if (/signups not allowed|user not found/i.test(msg)) return t('Für diese Adresse gibt es kein Konto. Zugänge vergibt der Vorstand.', 'There is no account for this address. Access is granted by the board.');
  if (/network|fetch/i.test(msg)) return t('Keine Verbindung. Bitte prüfe deine Internetverbindung.', 'No connection. Please check your internet connection.');
  return t('Das hat nicht geklappt. Bitte versuche es erneut.', 'That did not work. Please try again.');
}

/** technische Hinweise zu Meldungen „noch nicht eingerichtet“ (nur für Vorstand und Admin) */
const technik = new Map<string, string>();

/**
 * Meldung, wenn in der Datenbank noch etwas fehlt (Migration nicht eingespielt): verständlich für alle; den
 * technischen Hinweis (welche Migration) hängt die Anzeige nur für Vorstand und Admin an – sie spielen sie ein.
 */
export function nochNichtEingerichtet(text: string, hinweis: string): string {
  technik.set(text, hinweis);
  return text;
}

/**
 * Text für die Anzeige: Programmfehler auf Englisch („Cannot read properties of undefined …“) werden zu einer
 * verständlichen Meldung (das Original steht in der Konsole); eigene deutsche Meldungen bleiben, wie sie sind.
 */
export function fuerAnzeige(text: string, kind: 'error' | 'ok' = 'error'): string {
  if (kind !== 'error' || !text) return text;
  const h = technik.get(text);
  if (h) return document.documentElement.dataset.technik === 'ja' ? `${text} ${t('Für die Technik', 'Technical note')}: ${h}` : text;
  if (/Cannot read|undefined|is not a function|is not defined|Failed to fetch|NetworkError|Load failed|Unexpected (token|end)|JSON|TypeError|SyntaxError|ReferenceError|status code|non-2xx|Edge Function|PGRST\d|violates|duplicate key|permission denied/i.test(text)) {
    console.error('[intern]', text);
    return t('Das hat nicht geklappt. Bitte versuche es erneut.', 'That did not work. Please try again.');
  }
  return text;
}

export function showMessage(el: HTMLElement | null, text: string, kind: 'error' | 'ok' = 'error') {
  if (!el) return;
  text = fuerAnzeige(text, kind);
  el.textContent = text;
  el.dataset.kind = kind;
  el.hidden = !text;
}

/**
 * Link aus einer E-Mail, den Supabase abgelehnt hat (abgelaufen, schon benutzt – oft hat ein Virenscanner
 * des Postfachs ihn vorher geöffnet). Supabase hängt den Fehler hinter # oder ? an.
 */
function linkFehler() {
  const p = new URLSearchParams(location.hash.slice(1));
  const q = new URLSearchParams(location.search);
  return Boolean(p.get('error_code') || p.get('error') || q.get('error_code') || q.get('error_description'));
}
const LINK_ABGELAUFEN = () =>
  t(
    'Der Link aus der E-Mail ist abgelaufen oder wurde schon benutzt. Trag deine E-Mail-Adresse ein und fordere über „Passwort vergessen?“ einen neuen an.',
    'The link from the email has expired or was already used. Enter your email address and request a new one with “Forgot your password?”.',
  );

/**
 * @param requireLogin true: ohne Anmeldung zur Login-Seite weiterleiten
 */
export async function initIntern(requireLogin = true): Promise<InternContext | null> {
  const sb = getSupabase();
  if (!sb) {
    setState('setup');
    return null;
  }
  let fehler = linkFehler();
  // Link im Format ?token_hash=…&type=… (eigene Mail-Vorlage, docs/intern.md): erst auf der Seite einlösen
  const q = new URLSearchParams(location.search);
  const tokenHash = q.get('token_hash');
  if (tokenHash && !fehler) {
    const { error } = await sb.auth.verifyOtp({ token_hash: tokenHash, type: (q.get('type') || 'email') as EmailOtpType });
    if (error) fehler = true;
    for (const k of ['token_hash', 'type']) q.delete(k);
    history.replaceState(null, '', location.pathname + (q.toString() ? `?${q}` : '') + location.hash);
  }
  const { data } = await sb.auth.getSession();
  const user = data.session?.user;
  if (!user) {
    if (requireLogin) {
      location.replace(`${internUrl()}?weiter=${encodeURIComponent(location.pathname + location.search)}${fehler ? '&link=abgelaufen' : ''}`);
    } else {
      setState('login');
      merken(false);
      if (fehler || q.get('link') === 'abgelaufen') showMessage(document.querySelector('[data-login-msg]'), LINK_ABGELAUFEN());
    }
    return null;
  }
  if (fehler) history.replaceState(null, '', location.pathname + location.search);
  const { data: profile } = await sb.from('profiles').select('*').eq('id', user.id).maybeSingle<Profile>();
  const isVorstand = profile?.role === 'vorstand' || profile?.role === 'admin';
  // für fuerAnzeige(): technische Hinweise nur für Vorstand und Admin (nicht data-intern-rolle: das füllt unten den Namen der Rolle)
  document.documentElement.dataset.technik = isVorstand ? 'ja' : 'nein';
  const isRedaktion = isVorstand || profile?.role === 'presse';
  // Merkzeichen für „Seite bearbeiten“ auf der Website (src/components/BearbeitenKnopf.astro)
  merken(isRedaktion);

  document.querySelectorAll<HTMLElement>('[data-intern-name]').forEach((el) => (el.textContent = profile?.display_name || user.email || ''));
  document.querySelectorAll<HTMLElement>('[data-intern-rolle]').forEach((el) => (el.textContent = profile ? ROLLEN[profile.role] ?? '' : ''));
  document.querySelectorAll<HTMLElement>('[data-vorstand-only]').forEach((el) => (el.hidden = !isVorstand));
  document.querySelectorAll<HTMLElement>('[data-redaktion-only]').forEach((el) => (el.hidden = !isRedaktion));
  document.querySelectorAll<HTMLButtonElement>('[data-logout]').forEach((btn) =>
    btn.addEventListener('click', async () => {
      merken(false);
      await sb.auth.signOut();
      location.href = internUrl();
    }),
  );
  sb.auth.onAuthStateChange((event) => {
    if (event === 'SIGNED_OUT') {
      merken(false);
      location.href = internUrl();
    }
  });
  setState('ready');
  const ctx = { sb, user, profile: profile ?? null, isVorstand, isRedaktion };
  meldeBereit(ctx);
  return ctx;
}

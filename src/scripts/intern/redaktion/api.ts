/**
 * Verbindung zur Edge Function „inhalte“ (supabase/functions/inhalte/index.ts).
 * Sie liest und speichert die Inhalte im GitHub-Repository; der Browser kennt keinen GitHub-Schlüssel.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { SUPABASE_ANON_KEY, SUPABASE_URL } from '../../../lib/supabase-config';

export interface DateiInfo {
  pfad: string;
  sha: string;
  groesse: number;
}
export interface Stand {
  head: string;
  rolle: 'presse' | 'vorstand' | 'admin';
  name: string;
  dateien: DateiInfo[];
}
export interface Gelesen {
  sha: string;
  text: string;
}
export interface Aenderung {
  pfad: string;
  text?: string;
  base64?: string;
  loeschen?: boolean;
  /** Stand beim Lesen; null = Datei ist neu */
  alt?: string | null;
}
export interface WebsiteStatus {
  website: { status: string; ergebnis: string | null; zeit: string; url: string; commit: string } | null;
  verlauf: { sha: string; url: string; zeit: string; titel: string; von: string | null }[];
}

/** Speicherung der Redaktion im Verlauf (Commit); dateien fehlen bei älteren Commits */
export interface VerlaufCommit {
  sha: string;
  zeit: string;
  titel: string;
  von: string;
  dateien: string[];
}
/** geänderte Datei eines Commits; patch = Zeilen vorher/nachher (nur bei Texten) */
export interface CommitDatei {
  pfad: string;
  status: string;
  patch: string | null;
  gekuerzt: boolean;
}

export class ApiFehler extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export function api(sb: SupabaseClient) {
  async function call<T>(aktion: string, daten: Record<string, unknown> = {}): Promise<T> {
    const { data } = await sb.auth.getSession();
    const token = data.session?.access_token;
    if (!token) throw new ApiFehler(401, 'Deine Anmeldung ist abgelaufen. Bitte melde dich neu an.');
    let res: Response;
    try {
      res = await fetch(`${SUPABASE_URL}/functions/v1/inhalte`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, apikey: SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ aktion, ...daten }),
      });
    } catch {
      throw new ApiFehler(0, 'Keine Verbindung zur Redaktion. Bitte prüfe deine Internetverbindung. Ist die Funktion „inhalte“ in Supabase eingerichtet?');
    }
    const body = (await res.json().catch(() => null)) as (T & { fehler?: string }) | null;
    if (!res.ok || !body) {
      if (res.status === 404 && !body?.fehler) throw new ApiFehler(404, 'Die Redaktion ist noch nicht eingerichtet: Die Supabase-Funktion „inhalte“ fehlt (docs/redaktion.md).');
      throw new ApiFehler(res.status, body?.fehler ?? `Die Redaktion antwortet mit Fehler ${res.status}.`);
    }
    return body;
  }
  return {
    stand: () => call<Stand>('stand'),
    lesen: (pfade: string[]) => call<{ head: string; dateien: Record<string, Gelesen | null> }>('lesen', { pfade }),
    datei: (pfad: string) => call<{ sha: string; base64: string }>('datei', { pfad }),
    speichern: (nachricht: string, aenderungen: Aenderung[]) => call<{ commit: string; url: string }>('speichern', { nachricht, aenderungen }),
    status: () => call<WebsiteStatus>('status'),
    /** Verlauf der Redaktion (ohne Commits der Entwicklung) im Zeitraum */
    verlauf: (seit: string, bis?: string) => call<{ eintraege: VerlaufCommit[]; mehr: boolean }>('verlauf', { seit, bis }),
    /** was eine Speicherung geändert hat */
    aenderung: (sha: string) => call<{ dateien: CommitDatei[] }>('aenderung', { sha }),
    /** Website neu bauen lassen (holt freigegebene Profile und News aus Supabase) */
    neuBauen: () => call<{ ok: true }>('neu_bauen'),
  };
}
export type Api = ReturnType<typeof api>;

/**
 * Website neu bauen lassen, z. B. nach einer Freigabe oder neuen News. true = läuft;
 * false = Redaktion nicht eingerichtet o. Ä., dann kommt die Änderung mit dem nächtlichen Update.
 */
export async function neuBauenLassen(sb: SupabaseClient): Promise<boolean> {
  try {
    await api(sb).neuBauen();
    return true;
  } catch {
    return false;
  }
}

/**
 * Prüfsumme einer Datei, wie GitHub sie führt (Blob-SHA). Nach dem Speichern rechnet die Redaktion damit selbst
 * weiter, statt die Datei gleich wieder zu lesen – direkt nach einem Commit liefert GitHub mitunter noch den alten
 * Stand, und die nächste Speicherung meldete dann „inzwischen geändert“.
 */
export async function blobSha(text: string): Promise<string> {
  const inhalt = new TextEncoder().encode(text);
  const kopf = new TextEncoder().encode(`blob ${inhalt.length}\0`);
  const alles = new Uint8Array(kopf.length + inhalt.length);
  alles.set(kopf);
  alles.set(inhalt, kopf.length);
  const h = new Uint8Array(await crypto.subtle.digest('SHA-1', alles));
  return [...h].map((x) => x.toString(16).padStart(2, '0')).join('');
}

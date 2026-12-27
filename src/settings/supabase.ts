/**
 * Verbindung zu Supabase (interner Bereich, News aus der Redaktion, selbst gepflegte Profile).
 *
 * Beide Werte stehen im Supabase-Dashboard unter *Project Settings → API* und sind öffentlich:
 * Sie landen ohnehin im Browser. Die Daten schützt Row Level Security (supabase/migrations).
 * Niemals den `service_role`-Schlüssel hier eintragen!
 *
 * - `url`: nur die Projekt-Adresse, ohne /rest/v1/ dahinter.
 * - Leer lassen (''), um den internen Bereich abzuschalten.
 * - Die Umgebungsvariablen PUBLIC_SUPABASE_URL / PUBLIC_SUPABASE_ANON_KEY (z. B. in `.env`
 *   für ein Testprojekt) haben Vorrang vor diesen Werten.
 */
export const supabase = {
  url: 'https://nfwbotgkvyysfemjwtem.supabase.co',
  anonKey:
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5md2JvdGdrdnl5c2ZlbWp3dGVtIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTE0Njc5MzIsImV4cCI6MjEwNzA0MzkzMn0.mCStH2bwMFjdfG_1sZzWThWF-HdGdeQPwwjizo7Bgus',
  /**
   * „Zu Google Wallet hinzufügen“ unter Intern → Mein Status zeigen. Erst auf true setzen, wenn die
   * Supabase-Funktion „ausweis“ mit der Tabelle „TNDD Vereinsausweise“ verbunden ist (docs/intern.md, „Google Wallet“).
   */
  wallet: false,
  /**
   * „Zu Apple Wallet hinzufügen“ unter Intern → Mein Status zeigen, nur auf iPhones. Erst auf true setzen, wenn die
   * Supabase-Funktion „ausweis-apple“ mit den Zertifikaten eines Apple-Entwicklerkontos läuft (docs/intern.md, „Apple Wallet“).
   */
  appleWallet: false,
  /**
   * „Erinnere mich per Mail“ bei Intern → Open Calls zeigen. Erst auf true setzen, wenn die Supabase-Funktion
   * „erinnerungen“ mit dem Mailserver und dem täglichen Aufruf eingerichtet ist (docs/open-calls.md).
   * Bis dahin gibt es die Erinnerung über die Kalenderdatei („In Kalender“).
   */
  erinnerungen: false,
  /**
   * Bestätigung und Erinnerung per Mail für die Anmeldung zum Training (Seite Profitraining). Erst auf true setzen,
   * wenn die Funktion „erinnerungen“ dafür eingerichtet ist (docs/keep-up.md, „Mails zur Anmeldung“). Der Schalter
   * ändert nur den Hinweis am Feld E-Mail und gibt die Sprache der Seite mit.
   */
  trainingMails: false,
  /**
   * Verbindung zum TNDD Mitgliederregister (Google-Tabelle). Erst auf true setzen, wenn die Funktion „register“
   * eingerichtet ist (docs/mitgliederregister.md). Der Schalter ändert den Dank nach dem Mitgliedsantrag (die Zahlungsmail
   * kommt dann von selbst) und zeigt unter Intern → Mitglieder den Knopf zum Abgleichen.
   */
  register: true,
};

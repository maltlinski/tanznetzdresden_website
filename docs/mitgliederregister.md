# Verbindung zum Mitgliederregister

Das **TNDD Mitgliederregister** ist eine Google-Tabelle mit eigenem Skript. Sie ist die eine Stelle, an der
Mitgliedsnummern entstehen und Beiträge abgehakt werden. Die Website ist die Tür davor (Antrag) und zeigt den Stand
danach (Mitgliedsausweis).

```
Mitglied werden → Supabase (mitgliedsantraege) → Funktion „register“ → Register: Anmeldung, Zahlungsmail
                                                                        ↓ Zahlung abhaken, Freigabe = Aufnahme
Ausweis, Karten  ← Supabase (mitgliedschaften)  ← Funktion „register“ ← Register: Nummer, Beitrag, Austritt
```

- **Hin:** Jeder Antrag geht gleich nach dem Absenden ins Register und durchläuft dort denselben Weg wie eine Antwort
  aus dem Google-Formular (Dubletten, Anmeldenummer `AN-…`, Zahlungsmail). Danach streicht die Website Anschrift und
  Telefon aus ihrer Kopie. Klappt es nicht, bleibt der Antrag stehen; der tägliche Lauf versucht es wieder.
- **Zurück:** Einmal am Tag und auf Knopfdruck (*Intern → Mitglieder → Mit dem Register abgleichen*) holt die Website
  Nummer, Art, Eintritt, bezahlt bis und Austritt, aber nur für E-Mail-Adressen, die ein Konto haben. Wer im Register nicht
  steht, bleibt unverändert. Von Hand geänderte Angaben auf den Karten überschreibt der nächste Abgleich.
- **Nicht dabei:** Organisationen bekommen keinen Ausweis und werden nicht zurückgespielt. Der freie Text („Wer bist
  du?“) bleibt auf der Website. Die Mails des Registers sind deutsch.
- **Google Wallet:** Die Karten stellt die Tabelle „TNDD Vereinsausweise“ aus; auch sie soll aus dem Register lesen
  ([intern.md](intern.md#google-wallet)).
- Das Google-Formular kann geschlossen bleiben. Ist es offen, landen beide Wege in derselben Liste.

## Warum so

Die Google-Sheets-Schnittstelle direkt anzusprechen braucht ein Dienstkonto mit Dauerschlüssel (neuere
Google-Organisationen [sperren das von Haus aus](https://cloud.google.com/resource-manager/docs/secure-by-default-organizations))
und würde Nummernvergabe, Dublettenprüfung und Mails umgehen. Ein eingebettetes Google-Formular braucht eine
Einwilligung und gibt es nur auf Deutsch. Der Dienst im Skript der Tabelle folgt dem Muster der Vereinsausweise: Er nimmt
nur zwei Fragen an, geschützt mit einem Dienstschlüssel, und gibt weder Anschrift noch Telefon noch Beträge heraus.

## Einrichten (einmalig)

Reihenfolge einhalten; bis Schritt 6 läuft die Website weiter wie bisher.

1. **Register fertig einrichten:** Im Blatt „Stammdaten“ `mail.verwaltung`, `konto.iban`, `verein.satzung_url` und
   `verein.datenschutz_url` ausfüllen (Satzung: `https://<website>/downloads/satzung.pdf`, Datenschutz:
   `https://<website>/datenschutz/`). Ohne sie lehnt das Register Anträge ab. *Einrichtung → Automatik einrichten*
   muss einmal gelaufen sein.
2. **Skript ergänzen:** In der Tabelle *Erweiterungen → Apps Script*. Neue Datei `77_Register_Website` mit dem Inhalt
   von `google/mitgliederregister/77_Register_Website.gs` anlegen, den Inhalt von `76_Register_Einstieg` durch die Fassung
   aus demselben Ordner ersetzen, speichern.
3. **Bereitstellen:** *Bereitstellen → Neue Bereitstellung → Web-App*, „Ausführen als: Ich“ (mit dem Funktionskonto,
   dem die Tabelle gehört), „Zugriff: Jeder“. Die Adresse (`…/exec`) kopieren. Nach jeder Änderung am Skript:
   *Bereitstellungen verwalten → Stift → Version: Neue Version*; die Adresse bleibt gleich.
4. **Schlüssel:** Tabelle neu laden, Menü *Website → Dienstschlüssel anzeigen …*.
5. **Supabase:** Migration `20261225000000_ausweis_frist.sql` (falls noch nicht geschehen), dann
   `20261226000000_antrag_register.sql` im SQL-Editor ausführen, danach `supabase/pruefen.sql`.
   *Edge Functions → Deploy a new function → Via Editor*, Name `register`, Inhalt von
   `supabase/functions/register/index.ts`. Unter *Secrets* `REGISTER_URL` (Adresse aus Schritt 3) und
   `REGISTER_SCHLUESSEL` (aus Schritt 4) eintragen.
6. **Von selbst laufen lassen:** *Database → Extensions* `pg_cron` und `pg_net` einschalten, dann im SQL-Editor
   (`service_role_key` nur, wenn er noch nicht im Vault liegt, siehe [open-calls.md](open-calls.md#erinnerungen-per-mail-optional)):

   ```sql
   -- select vault.create_secret('<service_role-Schlüssel>', 'service_role_key');
   select vault.create_secret('https://<projekt>.supabase.co/functions/v1/register', 'register_url');
   select cron.schedule('mitgliederregister', '30 3 * * *', $$
     select net.http_post(
       url := (select decrypted_secret from vault.decrypted_secrets where name = 'register_url'),
       body := '{"aktion": "abgleich"}'::jsonb,
       headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' ||
         (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key')),
       timeout_milliseconds := 60000
     );
   $$);
   ```

7. `register: true` in `src/settings/supabase.ts` setzen. Dann kündigt das Formular die Zahlungsmail an, und unter
   *Intern → Mitglieder* erscheint der Knopf zum Abgleichen.
8. **Ausprobieren:** Einen Antrag mit einer eigenen Adresse stellen. Er steht wenige Sekunden später im Blatt
   „Anmeldungen“, die Zahlungsmail kommt. Danach im Register *Anmeldung ablehnen / zurückziehen …* und den Antrag unter
   *Intern → Mitglieder* löschen.

## Einfache Ansicht

`78_Register_Ansicht.gs` ergänzt das Blatt „Übersicht“ (was ist zu tun, wie ist der Stand), räumt die Blätter auf und
bringt die Seitenleiste „Aufgaben“ mit: Zahlungen abhaken, Hinweise klären, aufnehmen, Austritte eintragen, ohne Nummern
abzutippen. Gebucht wird weiter mit den Funktionen aus 70–75; Blattnamen, Kopfzeilen und Spaltenfolge bleiben gleich.

Einrichten: Datei `78_Register_Ansicht` anlegen, `76_Register_Einstieg` durch die Fassung 1.2 ersetzen, speichern, Tabelle neu
laden, dann *Mitgliederregister → Einrichtung → Ansicht einrichten*. Das ändert nur Aussehen und Sichtbarkeit, keine
Datenzeile. Zurück zum alten Stand des Menüs: Datei 78 löschen und Tabelle neu laden.

## Mails im aktuellen Design

`79_Register_Mails.gs` gibt allen Mails des Registers (Zahlungsdaten, Erinnerung, Willkommen, Jahresbeitrag …) das Aussehen
der Website, mit Logo und Netz im Kopf. Das Bild steckt in der Datei; `mail.logo_url` hat dann keine Wirkung mehr. Texte und
Beträge kommen weiter aus 72 und 73.

Einrichten: Datei `79_Register_Mails` anlegen (muss in der Dateiliste unter 72 stehen), speichern, oben `mrProbeMails` auswählen
und *Ausführen*: Zwei Beispiele gehen an `mail.verwaltung`. Danach *Bereitstellen → Bereitstellungen verwalten → Stift → Version:
Neue Version*, sonst bekommen Anträge von der Website weiter die alte Mail. Zurück: Datei 79 löschen, wieder neue Version.

Anderes Kopfbild: `mail-kopf.svg` im selben Ordner, als PNG mit 1200 × 328 Pixeln in `MR_MAIL_KOPF` (Base64).

## Wenn es nicht klappt

Der Grund steht beim Antrag unter *Intern → Mitglieder* und beim Knopf zum Abgleichen.

| Meldung | Lösung |
|---|---|
| „… ist noch nicht eingerichtet“ | Secrets `REGISTER_URL` und `REGISTER_SCHLUESSEL` fehlen (Schritt 5). |
| „antwortet nicht“ | Web-App nicht bereitgestellt oder Zugriff nicht auf „Jeder“ (Schritt 3). Fehlt „Jeder“ in der Auswahl, erlaubt es die Admin-Konsole von Google Workspace nicht. |
| 401 „im Vault gilt nicht für dieses Projekt“ | Unter `service_role_key` im Vault den `service_role`-Schlüssel dieses Projekts eintragen (*Project Settings → API Keys*, „Legacy“, beginnt mit `eyJ`). |
| „nicht berechtigt“ | Schlüssel in Supabase passt nicht zu dem im Menü *Website*. |
| „unbekannter Dienst“ oder alte Antworten | Nach einer Änderung am Skript fehlt die neue Version der Bereitstellung. |
| „Stammdaten unvollständig“ | Schritt 1; die Meldung nennt, was fehlt. |
| Mitglied im Register, aber nicht auf der Karte | Die E-Mail-Adresse im Register und im Konto muss dieselbe sein. |

Tests: `tests/register.spec.ts` (Formular, Funktion, Skript des Registers im Nachbau).

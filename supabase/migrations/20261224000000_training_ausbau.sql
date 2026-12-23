-- =====================================================================
-- KEEP UP · Anmeldung zum Profitraining: Höchstzahl, Anwesenheit, Mails
--
-- Ergänzt 20261222000000_training_anmeldung.sql (muss vorher eingespielt sein):
--   - Höchstzahl: training_plaetze() je Training, zwei Trainings am selben Tag zählen zusammen. Ist es voll, lehnt
--     training_anmelden() mit dem Hinweis „voll“ ab. Andere Zahl: unten in training_plaetze() ändern und nur diese
--     Funktion neu ausführen; null = ohne Höchstzahl. Eine Warteliste gibt es bewusst nicht.
--   - anwesend: Dozent:in (eigene Tage), Presse, Vorstand und Admin haken unter Intern → Training ab, wer da war.
--   - Mails an Angemeldete ohne Konto, die eine E-Mail angegeben haben: Bestätigung gleich nach der Anmeldung,
--     Erinnerung am Vortag. Verschickt sie die Funktion „erinnerungen“ (docs/keep-up.md). Der Trigger stößt sie nur an,
--     wenn die beiden Einträge im Vault stehen; ohne sie passiert nichts, die Anmeldung klappt trotzdem.
--
-- Einspielen: nach den anderen Migrationen im SQL-Editor ausführen (Rolle oben rechts: postgres).
-- Mehrfaches Ausführen schadet nicht.
-- =====================================================================

alter table public.training_anmeldungen
  add column if not exists anwesend      boolean,
  add column if not exists sprache       text not null default 'de' check (sprache in ('de', 'en')),
  add column if not exists bestaetigt_am timestamptz,
  add column if not exists erinnert_am   timestamptz;

comment on column public.training_anmeldungen.anwesend is 'War die Person da? null = nicht abgehakt.';
comment on column public.training_anmeldungen.bestaetigt_am is 'Bestätigung per Mail verschickt (Funktion „erinnerungen“).';
comment on column public.training_anmeldungen.erinnert_am is 'Erinnerung per Mail verschickt (Funktion „erinnerungen“).';

-- ---------- Anwesenheit: dieselben Personen, die die Liste sehen; ändern lässt sich nur diese Spalte ----------
grant select (anwesend), update (anwesend) on public.training_anmeldungen to authenticated;

drop policy if exists "Anwesenheit abhaken" on public.training_anmeldungen;
create policy "Anwesenheit abhaken"
  on public.training_anmeldungen for update to authenticated
  using (public.is_redaktion() or (public.keepup_ich() is not null and public.training_am(datum, public.keepup_ich())))
  with check (public.is_redaktion() or (public.keepup_ich() is not null and public.training_am(datum, public.keepup_ich())));

-- ---------- Höchstzahl ----------
create or replace function public.training_plaetze()
returns int
language sql immutable set search_path = public
as $$ select 14 $$;
revoke all on function public.training_plaetze() from anon, public;

-- neu mit p_sprache (Sprache der Mails); die alte Fassung muss weg, sonst wäre der Aufruf mehrdeutig
drop function if exists public.training_anmelden(date, text, text);
create or replace function public.training_anmelden(p_datum date, p_name text default '', p_email text default '', p_sprache text default 'de')
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  heute constant date := (now() at time zone 'Europe/Berlin')::date;
  ich constant uuid := auth.uid();
  v_email constant text := lower(btrim(coalesce(p_email, '')));
  trainings int;
  mein_name text;
  neu uuid;
begin
  if p_datum is null or p_datum < heute or not public.training_am(p_datum) then
    raise exception 'An diesem Tag ist kein Training geplant.' using errcode = 'P0001';
  end if;
  delete from public.training_anmeldungen where datum < heute - 30;

  -- schon angemeldet: nichts zu tun, auch wenn es inzwischen voll ist
  if ich is not null then
    select schluessel into neu from public.training_anmeldungen where datum = p_datum and person = ich;
    if found then return neu; end if;
  end if;

  -- nacheinander, damit zwei gleichzeitige Anmeldungen nicht beide den letzten Platz bekommen
  perform pg_advisory_xact_lock(hashtext('training_anmelden'), p_datum - date '2000-01-01');
  select count(*) into trainings from public.keepup_termine k
    where k.art = 'training' and p_datum between k.woche and k.woche + 6 and extract(isodow from p_datum)::smallint = any (k.tage);
  if (select count(*) from public.training_anmeldungen where datum = p_datum) >= public.training_plaetze() * trainings then
    raise exception 'Dieses Training ist voll.' using errcode = 'P0001', hint = 'voll';
  end if;

  if ich is not null then
    select nullif(btrim(display_name), '') into mein_name from public.profiles where id = ich;
    insert into public.training_anmeldungen (datum, person, name)
      values (p_datum, ich, left(case when char_length(mein_name) >= 2 then mein_name else 'Mitglied' end, 80))
      on conflict (datum, person) where person is not null do nothing;
    select schluessel into neu from public.training_anmeldungen where datum = p_datum and person = ich;
    return neu;
  end if;

  -- Massen-Einsendungen bremsen; je Adresse strenger, damit niemand über das Formular mit Mails überhäuft wird
  if (select count(*) from public.training_anmeldungen where person is null and created_at > now() - interval '1 hour') >= 60
     or (v_email <> '' and (select count(*) from public.training_anmeldungen where email = v_email and created_at > now() - interval '1 hour') >= 10) then
    raise exception 'Zu viele Anmeldungen in kurzer Zeit. Bitte später noch einmal versuchen.' using errcode = 'P0001';
  end if;
  insert into public.training_anmeldungen (datum, name, email, sprache)
    values (p_datum, regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g'), v_email, case when p_sprache = 'en' then 'en' else 'de' end)
    returning schluessel into neu;
  return neu;
end;
$$;
revoke all on function public.training_anmelden(date, text, text, text) from public;
grant execute on function public.training_anmelden(date, text, text, text) to anon, authenticated;

-- ---------- Bestätigung per Mail anstoßen ----------
-- Vault: „erinnerungen_url“ (Adresse der Funktion) und „service_role_key“, dazu die Erweiterung pg_net (docs/keep-up.md).
-- pg_net schickt erst nach dem Speichern; geht hier etwas schief, holt der tägliche Lauf die Bestätigung nach.
create or replace function public.training_mail_anstossen()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  ziel text;
  schluessel_wert text;
begin
  select decrypted_secret into ziel from vault.decrypted_secrets where name = 'erinnerungen_url';
  select decrypted_secret into schluessel_wert from vault.decrypted_secrets where name = 'service_role_key';
  if ziel is not null and schluessel_wert is not null then
    perform net.http_post(
      url := ziel,
      body := jsonb_build_object('anmeldung', new.id),
      headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || schluessel_wert),
      timeout_milliseconds := 20000
    );
  end if;
  return null;
exception when others then
  raise warning 'Bestätigung nicht angestoßen: %', sqlerrm;
  return null;
end;
$$;
revoke all on function public.training_mail_anstossen() from anon, authenticated, public;

drop trigger if exists training_mail_anstossen on public.training_anmeldungen;
create trigger training_mail_anstossen after insert on public.training_anmeldungen
  for each row when (new.person is null and new.email <> '') execute function public.training_mail_anstossen();

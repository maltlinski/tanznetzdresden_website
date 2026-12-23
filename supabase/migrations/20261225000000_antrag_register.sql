-- =====================================================================
-- Mitgliedsantrag mit allen Angaben des Mitgliederregisters, Übergabe an das Register
--
-- Das Formular auf „Mitglied werden“ fragt jetzt dasselbe wie das Google-Formular des „TNDD Mitgliederregisters“
-- (Anschrift, Art der Mitgliedschaft, Satzung, Datenschutz …). mitgliedsantrag_stellen() nimmt die Angaben als ein
-- Objekt entgegen, prüft sie und legt den Antrag an.
--
-- angaben: alles, was über Name, E-Mail, Art und Text hinausgeht. Sobald der Antrag im Register steht, streicht die
--   Funktion „register“ (supabase/functions/register) Anschrift und Telefon daraus: Führend ist dann das Register.
-- register_*: Anmeldenummer (AN-…) und Stand im Register, oder warum die Übergabe noch nicht geklappt hat.
--
-- Übergabe sofort: Ein Trigger ruft die Funktion „register“ auf, wenn im Vault „register_url“ und „service_role_key“
-- stehen und pg_net eingeschaltet ist (docs/mitgliederregister.md). Ohne das bleibt der Antrag einfach unter
-- Intern → Mitglieder stehen; der tägliche Lauf holt Liegengebliebenes nach.
--
-- Einspielen: nach 20261224100000_absichern.sql im SQL-Editor ausführen (Rolle oben rechts: postgres), danach
-- supabase/pruefen.sql. Mehrfaches Ausführen schadet nicht.
-- =====================================================================

begin;

alter table public.mitgliedsantraege
  add column if not exists angaben          jsonb not null default '{}'::jsonb,
  add column if not exists register_nr      text,
  add column if not exists register_status  text,
  add column if not exists register_am      timestamptz,
  add column if not exists register_fehler  text;

alter table public.mitgliedsantraege drop constraint if exists mitgliedsantraege_art_check;
alter table public.mitgliedsantraege add constraint mitgliedsantraege_art_check
  check (art in ('Ordentliches Mitglied', 'Fördermitglied', 'Juristische Person', 'Ehrenmitglied'));
alter table public.mitgliedsantraege drop constraint if exists mitgliedsantraege_name_check;
alter table public.mitgliedsantraege add constraint mitgliedsantraege_name_check
  check (char_length(name) between 2 and 130);

comment on column public.mitgliedsantraege.angaben is 'Weitere Angaben aus dem Formular. Anschrift und Telefon werden gestrichen, sobald der Antrag im Mitgliederregister steht.';
comment on column public.mitgliedsantraege.register_nr is 'Anmeldenummer im TNDD Mitgliederregister (AN-JJJJ-NNNN).';
comment on column public.mitgliedsantraege.register_fehler is 'Warum die Übergabe an das Register zuletzt nicht geklappt hat. Leer, sobald sie geklappt hat.';

-- Antrag aus dem Formular eintragen (auch ohne Anmeldung). Die alte Fassung mit einzelnen Angaben entfällt.
drop function if exists public.mitgliedsantrag_stellen(text, text, text, text, text);

create or replace function public.mitgliedsantrag_stellen(antrag jsonb)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  -- Text aus dem Formular: Leerraum zusammengezogen
  t constant jsonb := (
    select coalesce(jsonb_object_agg(key, btrim(regexp_replace(value, '[[:space:]]+', ' ', 'g'))), '{}'::jsonb)
    from jsonb_each_text(antrag) where key <> 'nachricht'
  );
  arten constant jsonb := '{"regulär": "Ordentliches Mitglied", "fördernd": "Fördermitglied", "juristisch": "Juristische Person", "ehrenmitglied": "Ehrenmitglied"}';
  v_art constant text := arten ->> (t ->> 'beitragsart');
  v_bisher constant boolean := t ->> 'art' = 'bisher';
  v_email constant text := lower(t ->> 'email');
  feld record;
begin
  if (select count(*) from public.mitgliedsantraege where created_at > now() - interval '1 hour') >= 30
    or (select count(*) from public.mitgliedsantraege where email = v_email and created_at > now() - interval '1 day') >= 3 then
    raise exception 'Zu viele Anträge in kurzer Zeit. Bitte später noch einmal versuchen.' using errcode = 'P0001';
  end if;

  -- Pflichtfelder und Längen. Die Namen stehen in der Zahlungsmail des Registers: keine Adressen von Websites darin,
  -- sonst ließe sich darüber Werbung an Fremde verschicken.
  for feld in
    select * from (values
      ('vorname', 1, 60, true), ('nachname', 1, 60, true), ('email', 5, 200, false), ('strasse', 3, 120, true), ('plz', 3, 14, true),
      ('ort', 2, 80, true), ('telefon', 0, 40, true), ('nummer', 0, 20, true),
      ('organisation', case when t ->> 'beitragsart' = 'juristisch' then 2 else 0 end, 120, true)
    ) as f (name, von, bis, ohne_link)
  loop
    if char_length(coalesce(t ->> feld.name, '')) not between feld.von and feld.bis
      or (feld.ohne_link and coalesce(t ->> feld.name, '') ~* '([<>]|https?:|www\.)') then
      raise exception 'Bitte prüfe deine Angaben (%).', feld.name using errcode = 'P0001';
    end if;
  end loop;
  if v_art is null
    or coalesce(t ->> 'art', '') not in ('neu', 'bisher')
    or (v_art = 'Ehrenmitglied' and not v_bisher)                     -- wird man nur durch Beschluss, nicht per Formular
    or coalesce(t ->> 'seit', '') !~ '^((19|20)[0-9][0-9])?$'
    or t ->> 'satzung' is distinct from 'true' or t ->> 'datenschutz' is distinct from 'true' or t ->> 'volljaehrig' is distinct from 'true' then
    raise exception 'Bitte prüfe deine Angaben.' using errcode = 'P0001';
  end if;

  insert into public.mitgliedsantraege (name, email, art, nachricht, sprache, angaben)
  values (
    (t ->> 'vorname') || ' ' || (t ->> 'nachname'), v_email, v_art,
    left(btrim(coalesce(antrag ->> 'nachricht', '')), 2000),
    case when t ->> 'sprache' = 'en' then 'en' else 'de' end,
    jsonb_strip_nulls(jsonb_build_object(
      'art', t ->> 'art', 'vorname', t ->> 'vorname', 'nachname', t ->> 'nachname', 'beitragsart', t ->> 'beitragsart',
      'organisation', case when v_art = 'Juristische Person' then t ->> 'organisation' end,
      'nummer', case when v_bisher then nullif(t ->> 'nummer', '') end,
      'seit', case when v_bisher then nullif(t ->> 'seit', '') end,
      'telefon', nullif(t ->> 'telefon', ''), 'strasse', t ->> 'strasse', 'plz', t ->> 'plz', 'ort', t ->> 'ort',
      'satzung', true, 'datenschutz', true, 'volljaehrig', true,
      'fotos', coalesce(t ->> 'fotos', '') = 'true', 'newsletter', coalesce(t ->> 'newsletter', '') = 'true'
    ))
  );
end;
$$;

revoke all on function public.mitgliedsantrag_stellen(jsonb) from public, anon, authenticated;
grant execute on function public.mitgliedsantrag_stellen(jsonb) to anon, authenticated;

-- ---------- Übergabe an das Register anstoßen ----------
-- pg_net schickt erst nach dem Speichern; geht hier etwas schief, holt der tägliche Lauf den Antrag nach.
create or replace function public.antrag_ans_register()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  ziel text;
  schluessel_wert text;
begin
  select decrypted_secret into ziel from vault.decrypted_secrets where name = 'register_url';
  select decrypted_secret into schluessel_wert from vault.decrypted_secrets where name = 'service_role_key';
  if ziel is not null and schluessel_wert is not null then
    perform net.http_post(
      url := ziel,
      body := '{"aktion": "antraege"}'::jsonb,
      headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || schluessel_wert),
      timeout_milliseconds := 60000
    );
  end if;
  return null;
exception when others then
  raise warning 'Übergabe an das Register nicht angestoßen: %', sqlerrm;
  return null;
end;
$$;
revoke all on function public.antrag_ans_register() from public, anon, authenticated;

drop trigger if exists antrag_ans_register on public.mitgliedsantraege;
create trigger antrag_ans_register after insert on public.mitgliedsantraege
  for each row execute function public.antrag_ans_register();

-- Die Funktion „register“ arbeitet mit dem Service-Schlüssel
grant select, update on public.mitgliedsantraege to service_role;
grant select, insert, update on public.mitgliedschaften to service_role;
grant usage on sequence public.mitgliedsnummer_seq to service_role;

commit;

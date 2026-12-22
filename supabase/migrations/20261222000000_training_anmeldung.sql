-- =====================================================================
-- KEEP UP · Anmeldung zum Profitraining
--
-- training_anmeldungen: eine Zeile je Person und Trainingstag, von der Seite „Profitraining“ (ohne Konto: Name,
-- E-Mail freiwillig) oder von Intern → Training (mit Konto, ein Tipp). Bezahlt wird weiter bar vor Ort.
--
-- Anmelden läuft nur über training_anmelden(): Sie prüft, dass an dem Tag ein Training eingeplant ist
-- (keepup_termine), nimmt bei Mitgliedern den Namen aus dem Profil und bremst Massen-Einsendungen.
-- Wer ohne Konto kommt, erhält einen Schlüssel; nur damit lässt sich die Anmeldung zurückziehen
-- (training_abmelden(), der Browser merkt ihn sich).
--
-- Lesen: die Person selbst, die Dozent:in ihre Trainingstage, Presse, Vorstand und Admin alles.
-- Gespeichert wird der Tag, nicht die Einplanung: Wechselt die Dozent:in, bleiben die Anmeldungen stehen.
-- Gelöscht wird 30 Tage nach dem Training: täglich mit pg_cron, sonst mit der nächsten Anmeldung.
--
-- Die öffentliche Ansicht public_keepup bekommt die Spalte „anmeldung“. Daran erkennt die Website, dass diese
-- Migration eingespielt ist, und zeigt das Formular erst dann (beim nächsten Neubau).
--
-- Einspielen: nach den anderen Migrationen im SQL-Editor ausführen (Rolle oben rechts: postgres).
-- Mehrfaches Ausführen schadet nicht.
-- =====================================================================

create table if not exists public.training_anmeldungen (
  id          uuid primary key default gen_random_uuid(),
  datum       date not null,
  person      uuid references public.profiles (id) on delete cascade,
  name        text not null check (char_length(name) between 2 and 80),
  email       text not null default '' check (email = '' or (char_length(email) <= 200 and email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$')),
  schluessel  uuid not null default gen_random_uuid() unique,
  created_at  timestamptz not null default now()
);

create index if not exists training_anmeldungen_datum on public.training_anmeldungen (datum);
-- Mitglieder stehen je Tag höchstens einmal in der Liste
create unique index if not exists training_anmeldungen_person on public.training_anmeldungen (datum, person) where person is not null;

comment on table public.training_anmeldungen is 'Anmeldungen zum Profitraining. Schreiben nur über training_anmelden(), siehe docs/keep-up.md.';
comment on column public.training_anmeldungen.schluessel is 'Damit zieht eine Person ohne Konto ihre Anmeldung zurück; für niemanden lesbar.';

-- Ist an dem Tag ein Training eingeplant (auf Wunsch: bei dieser Dozent:in)?
create or replace function public.training_am(p_datum date, p_dozent text default null)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.keepup_termine k
    where k.art = 'training'
      and p_datum between k.woche and k.woche + 6
      and extract(isodow from p_datum)::smallint = any (k.tage)
      and (p_dozent is null or k.dozent = p_dozent)
  );
$$;
revoke all on function public.training_am(date, text) from anon, public;
grant execute on function public.training_am(date, text) to authenticated;

alter table public.training_anmeldungen enable row level security;

drop policy if exists "Anmeldungen lesen" on public.training_anmeldungen;
create policy "Anmeldungen lesen"
  on public.training_anmeldungen for select to authenticated
  using (
    person = auth.uid()
    or public.is_redaktion()
    or (public.keepup_ich() is not null and public.training_am(datum, public.keepup_ich()))
  );

drop policy if exists "Anmeldungen zurückziehen" on public.training_anmeldungen;
create policy "Anmeldungen zurückziehen"
  on public.training_anmeldungen for delete to authenticated
  using (person = auth.uid() or public.is_redaktion());

-- ohne „schluessel“: den kennt nur der Browser, der sich angemeldet hat
revoke all on public.training_anmeldungen from anon, authenticated, public;
grant select (id, datum, person, name, email, created_at), delete on public.training_anmeldungen to authenticated;

create or replace function public.training_anmelden(p_datum date, p_name text default '', p_email text default '')
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  heute constant date := (now() at time zone 'Europe/Berlin')::date;
  ich constant uuid := auth.uid();
  mein_name text;
  neu uuid;
begin
  if p_datum is null or p_datum < heute or not public.training_am(p_datum) then
    raise exception 'An diesem Tag ist kein Training geplant.' using errcode = 'P0001';
  end if;
  delete from public.training_anmeldungen where datum < heute - 30;

  if ich is not null then
    select nullif(btrim(display_name), '') into mein_name from public.profiles where id = ich;
    insert into public.training_anmeldungen (datum, person, name)
      values (p_datum, ich, left(case when char_length(mein_name) >= 2 then mein_name else 'Mitglied' end, 80))
      on conflict (datum, person) where person is not null do nothing;
    select schluessel into neu from public.training_anmeldungen where datum = p_datum and person = ich;
    return neu;
  end if;

  if (select count(*) from public.training_anmeldungen where person is null and created_at > now() - interval '1 hour') >= 60 then
    raise exception 'Zu viele Anmeldungen in kurzer Zeit. Bitte später noch einmal versuchen.' using errcode = 'P0001';
  end if;
  insert into public.training_anmeldungen (datum, name, email)
    values (p_datum, regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g'), lower(btrim(coalesce(p_email, ''))))
    returning schluessel into neu;
  return neu;
end;
$$;
revoke all on function public.training_anmelden(date, text, text) from public;
grant execute on function public.training_anmelden(date, text, text) to anon, authenticated;

create or replace function public.training_abmelden(p_schluessel uuid)
returns void
language sql security definer set search_path = public
as $$
  delete from public.training_anmeldungen where schluessel = p_schluessel;
$$;
revoke all on function public.training_abmelden(uuid) from public;
grant execute on function public.training_abmelden(uuid) to anon, authenticated;

create or replace view public.public_keepup
with (security_invoker = false) as
  select id, art, dozent, woche, tage, zeit, ort, veroeffentlicht, updated_at, (art = 'training') as anmeldung
  from public.keepup_termine;
grant select on public.public_keepup to anon, authenticated;

-- Täglich aufräumen, wenn pg_cron verfügbar ist (Supabase bringt es mit)
do $$
begin
  create extension if not exists pg_cron;
  perform cron.schedule('training-anmeldungen-loeschen', '30 3 * * *',
    'delete from public.training_anmeldungen where datum < current_date - 30');
exception when others then
  raise notice 'pg_cron nicht verfügbar (%): alte Anmeldungen löscht dann die nächste Anmeldung.', sqlerrm;
end;
$$;

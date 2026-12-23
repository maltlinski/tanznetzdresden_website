-- =====================================================================
-- Meldungen des Supabase-Advisors beheben (Dashboard → Advisors → Security / Performance)
--
-- 1. Öffentliche Ansichten (public_profiles, public_news, public_kalender, public_keepup): Supabase gibt neuen Tabellen
--    und Ansichten von selbst alle Rechte für „anon“ und „authenticated“. Bei einer Ansicht, die mit den Rechten der
--    Datenbank läuft, hieß das: Mit dem öffentlichen Schlüssel der Website ließen sich Beiträge, Termine und Profile
--    über die Ansicht ändern und löschen, an den Zugriffsregeln der Tabelle vorbei. Jetzt darf man sie nur noch lesen,
--    und die eigentliche Ansicht liegt im Schema „privat“, das die Schnittstelle nicht kennt. Name, Spalten und
--    Inhalt der öffentlichen Ansichten bleiben gleich.
-- 2. Trigger-Funktionen lassen sich nicht mehr von außen aufrufen, die Hilfsfunktionen der Zugriffsregeln nur noch
--    angemeldet. Trigger laufen weiter (Postgres prüft das Recht nur beim Anlegen des Triggers).
-- 3. Fester Suchpfad für zwei Trigger-Funktionen.
-- 4. Ohne Anmeldung gibt es auf Tabellen gar keine Rechte mehr, außer Lesen der Medienangaben. Neue Tabellen, Ansichten
--    und Funktionen bekommen keine Rechte mehr von selbst: Jede Migration vergibt sie ausdrücklich (grant …). Nur das
--    Ausführen neuer Funktionen erlaubt Postgres weiter allen – dort bleibt „revoke all … from public“ nötig.
-- 5. Zugriffsregeln werten auth.uid() einmal je Abfrage aus statt je Zeile; eine Regel statt zwei fürs Ändern von Profilen.
--
-- Bleibt mit Absicht als Warnung stehen („… Can Execute SECURITY DEFINER Function“): die Funktionen, die Website und
-- interner Bereich aufrufen. Jede prüft selbst, wer was darf (Liste in docs/intern.md#supabase-advisor).
--
-- Einspielen: nach den anderen Migrationen im SQL-Editor ausführen (Rolle oben rechts: postgres), danach
-- supabase/pruefen.sql. Mehrfaches Ausführen schadet nicht. Legt eine Migration (auch eine ältere, noch einmal
-- ausgeführte) eine öffentliche Ansicht neu an, danach diese Datei erneut ausführen.
-- =====================================================================

begin;

-- 1. Öffentliche Ansichten ----------------------------------------------

create schema if not exists privat;
comment on schema privat is 'Nicht über die Schnittstelle erreichbar (nie unter „Exposed schemas“ eintragen).';
revoke all on schema privat from public;
grant usage on schema privat to anon, authenticated, service_role;

do $$
declare
  v text;
begin
  for v in
    select c.relname from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'v'
      and c.relname in ('public_profiles', 'public_news', 'public_kalender', 'public_keepup')
      and not coalesce(c.reloptions, '{}') && array['security_invoker=true', 'security_invoker=on']
  loop
    execute format('drop view if exists privat.%I', v);
    execute format('alter view public.%I set schema privat', v);
    execute format('create view public.%I with (security_invoker = true) as select * from privat.%I', v, v);
    execute format('revoke all on privat.%I, public.%I from public, anon, authenticated', v, v);
    execute format('grant select on privat.%I, public.%I to anon, authenticated', v, v);
    execute format('grant select on privat.%I to service_role', v);
  end loop;
end;
$$;

-- 2. Funktionen ---------------------------------------------------------

do $$
declare
  f regprocedure;
begin
  for f in
    select p.oid from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.prorettype = 'trigger'::regtype
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
end;
$$;

revoke all on function public.is_vorstand(), public.is_redaktion(), public.keepup_ich() from public, anon;
grant execute on function public.is_vorstand(), public.is_redaktion(), public.keepup_ich() to authenticated, service_role;

-- 3. Suchpfad -----------------------------------------------------------

alter function public.profil_privat_before_write() set search_path = '';
alter function public.keepup_zeit_pruefen() set search_path = '';

-- 4. Rechte an Tabellen -------------------------------------------------

do $$
declare
  t regclass;
begin
  for t in
    select c.oid from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
  loop
    execute format('revoke all on %s from anon', t);
    execute format('revoke truncate, references, trigger on %s from authenticated', t);
  end loop;
end;
$$;
grant select on public.news_medien to anon;

alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on functions from anon, authenticated;

-- 5. Zugriffsregeln schneller -------------------------------------------

drop policy if exists "Vorstand bearbeitet alle Profile" on public.profiles;
drop policy if exists "Eigenes Profil bearbeiten" on public.profiles;
drop policy if exists "Eigenes Profil bearbeiten, Vorstand alle" on public.profiles;
create policy "Eigenes Profil bearbeiten, Vorstand alle"
  on public.profiles for update to authenticated
  using (id = (select auth.uid()) or public.is_vorstand())
  with check (id = (select auth.uid()) or public.is_vorstand());

do $$
declare
  p record;
  einmal constant text := '\(\s*select auth\.uid\(\) as uid\)';
begin
  for p in
    select tablename, policyname,
           regexp_replace(regexp_replace(qual, einmal, 'auth.uid()', 'gi'), 'auth\.uid\(\)', '(select auth.uid())', 'g') as q,
           regexp_replace(regexp_replace(with_check, einmal, 'auth.uid()', 'gi'), 'auth\.uid\(\)', '(select auth.uid())', 'g') as w
    from pg_policies
    where schemaname = 'public' and concat(qual, with_check) like '%auth.uid()%'
  loop
    execute format('alter policy %I on public.%I', p.policyname, p.tablename)
      || coalesce(' using (' || p.q || ')', '') || coalesce(' with check (' || p.w || ')', '');
  end loop;
end;
$$;

commit;

notify pgrst, 'reload schema';

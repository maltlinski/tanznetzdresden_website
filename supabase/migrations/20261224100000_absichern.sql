-- =====================================================================
-- Schutz, der von selbst greift: neue Ansichten, Trigger-Funktionen und Zugriffsregeln absichern
--
-- 20261223100000_advisor.sql hat die Meldungen des Supabase-Advisors einmal behoben. Legt danach eine Migration eine
-- öffentliche Ansicht neu an (auch eine ältere, noch einmal ausgeführte), war die Meldung „Security Definer View“ wieder
-- da. Ab jetzt räumt die Datenbank selbst auf: Nach jedem Anlegen oder Ändern einer Ansicht, Funktion oder
-- Zugriffsregel läuft privat.absichern() (Event-Trigger „absichern“):
--   - Ansicht in „public“, die Zugriffsregeln umgeht → Original nach „privat“, in „public“ nur eine Weiterleitung zum Lesen
--     (wer lesen darf, bleibt gleich; schreiben darf niemand)
--   - Trigger-Funktion in „public“ → nicht von außen aufrufbar
--   - Zugriffsregel mit auth.uid() je Zeile → einmal je Abfrage
-- Klappt das einmal nicht, bricht nichts ab: Es kommt eine Warnung, und supabase/pruefen.sql meldet es.
-- Abschalten (nur zur Fehlersuche): alter event trigger absichern disable;
--
-- Dazu stellt die Datei die Rechte für KEEP UP wieder her (Teil 2, unverändert aus 20261026000000_kalender.sql): Nach
-- einem zweiten Lauf von 20261025000000_keepup.sql galten alte und neue Regeln nebeneinander, planen durfte nur noch
-- der Vorstand statt der ganzen Redaktion.
--
-- Einspielen: nach 20261223100000_advisor.sql im SQL-Editor ausführen (Rolle oben rechts: postgres), danach
-- supabase/pruefen.sql. Mehrfaches Ausführen schadet nicht.
-- =====================================================================

begin;

-- 1. Absichern ----------------------------------------------------------

create or replace function privat.absichern()
returns void
language plpgsql set search_path = public
as $$
declare
  v text;
  leser text;
  f regprocedure;
  p record;
  einmal constant text := '\(\s*select auth\.uid\(\) as uid\)';
  je_zeile constant text := 'auth\.uid\(\)';
begin
  for v in
    select c.relname from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'v'
      and not coalesce(c.reloptions, '{}') && array['security_invoker=true', 'security_invoker=on']
      and not exists (select 1 from pg_depend d where d.classid = 'pg_class'::regclass and d.objid = c.oid and d.deptype = 'e')
  loop
    -- wer die Ansicht lesen durfte, darf es weiter; niemand bekommt hier neue Leserechte
    select string_agg(r, ', ') into leser from unnest(array['anon', 'authenticated', 'service_role']) r
      where has_table_privilege(r, format('public.%I', v), 'select');
    execute format('drop view if exists privat.%I', v);
    execute format('alter view public.%I set schema privat', v);
    execute format('create view public.%I with (security_invoker = true) as select * from privat.%I', v, v);
    execute format('revoke all on privat.%I, public.%I from public, anon, authenticated', v, v);
    execute format('grant select on privat.%I to anon, authenticated, service_role', v);   -- von außen nicht erreichbar
    if leser is not null then
      execute format('grant select on public.%I to %s', v, leser);
    end if;
  end loop;

  for f in
    select o.oid from pg_proc o
    where o.pronamespace = 'public'::regnamespace and o.prorettype = 'trigger'::regtype
      and (has_function_privilege('anon', o.oid, 'execute') or has_function_privilege('authenticated', o.oid, 'execute'))
      and not exists (select 1 from pg_depend d where d.classid = 'pg_proc'::regclass and d.objid = o.oid and d.deptype = 'e')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;

  for p in
    select tablename, policyname, regexp_replace(qual, einmal, '§', 'gi') as q, regexp_replace(with_check, einmal, '§', 'gi') as w
    from pg_policies
    where schemaname = 'public' and concat(qual, with_check) like '%auth.uid()%'
  loop
    continue when concat(p.q, p.w) !~ je_zeile;   -- schon erledigt
    p.q := replace(regexp_replace(p.q, je_zeile, '§', 'g'), '§', '(select auth.uid())');
    p.w := replace(regexp_replace(p.w, je_zeile, '§', 'g'), '§', '(select auth.uid())');
    execute format('alter policy %I on public.%I', p.policyname, p.tablename)
      || coalesce(' using (' || p.q || ')', '') || coalesce(' with check (' || p.w || ')', '');
  end loop;
end;
$$;

create or replace function privat.absichern_ereignis()
returns event_trigger
language plpgsql set search_path = public
as $$
begin
  perform privat.absichern();
exception when others then
  raise warning 'Automatisches Absichern fehlgeschlagen (%), bitte supabase/pruefen.sql ausführen.', sqlerrm;
end;
$$;

revoke all on function privat.absichern(), privat.absichern_ereignis() from public, anon, authenticated;

-- 2. KEEP UP: planen dürfen Presse, Vorstand und Admin -------------------

create or replace function public.keepup_before_write()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  new.schwerpunkte := array(select distinct trim(s) from unnest(new.schwerpunkte) s where trim(s) <> '');
  if tg_op = 'UPDATE' and not public.is_redaktion() and auth.uid() is not null then
    if (new.art, new.dozent, new.woche, new.tage, new.zeit, new.ort, new.notiz, new.erinnert_am, new.google_event_id)
       is distinct from (old.art, old.dozent, old.woche, old.tage, old.zeit, old.ort, old.notiz, old.erinnert_am, old.google_event_id) then
      raise exception 'Nur Redaktion und Vorstand ändern die Einplanung (Woche, Tage, Zeit, Ort, Notiz).';
    end if;
  end if;
  if new.veroeffentlicht is not null and (tg_op = 'INSERT' or old.veroeffentlicht is null
      or new.veroeffentlicht is distinct from old.veroeffentlicht) then
    if trim(new.titel) = '' or trim(new.kurz) = '' then
      raise exception 'Zum Veröffentlichen braucht es einen Titel und eine Kurzbeschreibung.';
    end if;
    new.veroeffentlicht := jsonb_build_object(
      'titel', new.titel, 'kurz', new.kurz, 'text', new.text, 'schwerpunkte', to_jsonb(new.schwerpunkte),
      'mitbringen', new.mitbringen, 'bild', new.bild, 'bild_alt', new.bild_alt);
    new.veroeffentlicht_am := now();
  end if;
  if new.veroeffentlicht is null then new.veroeffentlicht_am := null; end if;
  return new;
end;
$$;

drop policy if exists "KEEP UP lesen" on public.keepup_termine;
drop policy if exists "Vorstand plant KEEP UP" on public.keepup_termine;
drop policy if exists "KEEP UP bearbeiten" on public.keepup_termine;
drop policy if exists "Vorstand löscht KEEP UP" on public.keepup_termine;
drop policy if exists "Redaktion plant KEEP UP" on public.keepup_termine;
drop policy if exists "Redaktion löscht KEEP UP" on public.keepup_termine;
create policy "KEEP UP lesen"
  on public.keepup_termine for select to authenticated
  using (public.is_redaktion() or dozent = public.keepup_ich());
create policy "Redaktion plant KEEP UP"
  on public.keepup_termine for insert to authenticated
  with check (public.is_redaktion());
create policy "KEEP UP bearbeiten"
  on public.keepup_termine for update to authenticated
  using (public.is_redaktion() or dozent = public.keepup_ich())
  with check (public.is_redaktion() or dozent = public.keepup_ich());
create policy "Redaktion löscht KEEP UP"
  on public.keepup_termine for delete to authenticated
  using (public.is_redaktion());

create or replace function public.keepup_kontakte()
returns table (dozent text, name text, email text)
language sql stable security definer set search_path = public
as $$
  select p.slug, p.display_name, u.email::text
  from public.profiles p join auth.users u on u.id = p.id
  where public.is_redaktion() and p.verified and p.slug in (select distinct k.dozent from public.keepup_termine k);
$$;

drop policy if exists "KEEP UP-Bild hochladen" on storage.objects;
drop policy if exists "KEEP UP-Bild ersetzen" on storage.objects;
drop policy if exists "KEEP UP-Bild löschen" on storage.objects;
create policy "KEEP UP-Bild hochladen"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'keepup' and (public.is_redaktion() or (storage.foldername(name))[1] = public.keepup_ich()));
create policy "KEEP UP-Bild ersetzen"
  on storage.objects for update to authenticated
  using (bucket_id = 'keepup' and (public.is_redaktion() or (storage.foldername(name))[1] = public.keepup_ich()));
create policy "KEEP UP-Bild löschen"
  on storage.objects for delete to authenticated
  using (bucket_id = 'keepup' and (public.is_redaktion() or (storage.foldername(name))[1] = public.keepup_ich()));

-- einmal für alles, was schon da ist
select privat.absichern();

commit;

-- 3. Von selbst bei jeder Änderung ---------------------------------------

drop event trigger if exists absichern;
create event trigger absichern on ddl_command_end
  when tag in ('CREATE VIEW', 'ALTER VIEW', 'CREATE FUNCTION', 'CREATE POLICY', 'ALTER POLICY')
  execute function privat.absichern_ereignis();

notify pgrst, 'reload schema';

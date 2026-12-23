-- =====================================================================
-- KEEP UP: Rechte der Redaktion wiederherstellen
--
-- Wird 20261025000000_keepup.sql nach 20261026000000_kalender.sql noch einmal ausgeführt, gelten wieder die alten Regeln:
-- Planen, Ändern und Bilder nur für den Vorstand statt für Presse, Vorstand und Admin, dazu doppelte Regeln (Advisor:
-- „Multiple Permissive Policies“ für keepup_termine). Hier steht noch einmal der KEEP UP-Teil aus
-- 20261026000000_kalender.sql, unverändert.
--
-- Einspielen: im SQL-Editor ausführen (Rolle oben rechts: postgres), danach supabase/pruefen.sql.
-- Mehrfaches Ausführen schadet nicht.
-- =====================================================================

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

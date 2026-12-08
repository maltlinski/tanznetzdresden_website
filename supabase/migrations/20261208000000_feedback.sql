-- =====================================================================
-- Feedback der Mitglieder (Intern → Feedback)
--
-- feedback: eine Zeile je Rückmeldung (Fehler, Idee, Frage, Lob) zur Website oder zum internen Bereich.
-- Mitglieder schreiben Rückmeldungen und sehen nur ihre eigenen, mit Status und Antwort. Presse, Vorstand und
-- Admin (is_redaktion) sehen alle, setzen den Status und antworten. Den Text eines Mitglieds ändert niemand.
-- Ein Mitglied kann eine eigene Rückmeldung zurückziehen, solange sie noch „neu“ ist.
-- Bremse: höchstens 20 Rückmeldungen je Person und Stunde.
--
-- Bucket „feedback“ (nicht öffentlich): ein Bildschirmfoto je Rückmeldung unter <person>/<datei>. Hochladen nur in
-- den eigenen Ordner; sehen können es die Person selbst und die Redaktion (Links gelten kurz, wie bei Dokumente).
--
-- Ohne diese Migration zeigt Intern → Feedback einen Hinweis „noch nicht eingerichtet“.
-- Einspielen: nach den anderen Migrationen im SQL-Editor ausführen (Rolle oben rechts: postgres), danach
-- supabase/pruefen.sql. Mehrfaches Ausführen schadet nicht.
-- =====================================================================

create table if not exists public.feedback (
  id               uuid primary key default gen_random_uuid(),
  person           uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  art              text not null check (art in ('fehler', 'idee', 'frage', 'lob')),
  seite            text not null default '' check (char_length(seite) <= 300),
  text             text not null check (char_length(btrim(text)) between 3 and 4000),
  foto             text check (foto is null or char_length(foto) <= 300),
  status           text not null default 'neu' check (status in ('neu', 'in_arbeit', 'erledigt', 'nicht_geplant')),
  antwort          text not null default '' check (char_length(antwort) <= 4000),
  beantwortet_von  uuid references public.profiles (id) on delete set null,
  beantwortet_am   timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

comment on table public.feedback is 'Rückmeldungen der Mitglieder (Intern → Feedback). Mitglieder sehen ihre eigenen, Presse/Vorstand/Admin alle.';
comment on column public.feedback.seite is 'Seite, um die es geht (Adresse ohne Basis-Pfad, z. B. „termine/“), leer = allgemein.';
comment on column public.feedback.foto is 'Pfad des Bildschirmfotos im Bucket „feedback“ (<person>/<datei>), freiwillig.';

create index if not exists feedback_person_idx on public.feedback (person, created_at desc);
create index if not exists feedback_status_idx on public.feedback (status, created_at desc);

alter table public.feedback enable row level security;

drop policy if exists "Eigene Rückmeldungen und Redaktion lesen" on public.feedback;
create policy "Eigene Rückmeldungen und Redaktion lesen"
  on public.feedback for select to authenticated
  using (person = auth.uid() or public.is_redaktion());

drop policy if exists "Mitglieder schreiben eigene Rückmeldungen" on public.feedback;
create policy "Mitglieder schreiben eigene Rückmeldungen"
  on public.feedback for insert to authenticated
  with check (person = auth.uid());

drop policy if exists "Redaktion beantwortet Rückmeldungen" on public.feedback;
create policy "Redaktion beantwortet Rückmeldungen"
  on public.feedback for update to authenticated
  using (public.is_redaktion()) with check (public.is_redaktion());

drop policy if exists "Eigene neue Rückmeldung zurückziehen" on public.feedback;
create policy "Eigene neue Rückmeldung zurückziehen"
  on public.feedback for delete to authenticated
  using ((person = auth.uid() and status = 'neu') or public.is_redaktion());

revoke all on public.feedback from anon, public;
grant select, insert, update, delete on public.feedback to authenticated;

-- Neu: immer „neu“ ohne Antwort, Bremse. Ändern: nur Status und Antwort (der Text des Mitglieds bleibt).
create or replace function public.feedback_before_write()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    if (select count(*) from public.feedback where person = new.person and created_at > now() - interval '1 hour') >= 20 then
      raise exception 'Du hast in kurzer Zeit sehr viele Rückmeldungen geschickt. Bitte versuche es später noch einmal.' using errcode = 'P0001';
    end if;
    new.text := btrim(new.text);
    new.status := 'neu';
    new.antwort := '';
    new.beantwortet_von := null;
    new.beantwortet_am := null;
    new.created_at := now();
    new.updated_at := now();
    return new;
  end if;
  if new.person is distinct from old.person or new.art is distinct from old.art or new.seite is distinct from old.seite
     or new.text is distinct from old.text or new.foto is distinct from old.foto or new.created_at is distinct from old.created_at then
    raise exception 'Nur Status und Antwort lassen sich ändern.' using errcode = 'P0001';
  end if;
  new.antwort := btrim(new.antwort);
  if new.antwort is distinct from old.antwort then
    new.beantwortet_von := case when new.antwort = '' then null else auth.uid() end;
    new.beantwortet_am := case when new.antwort = '' then null else now() end;
  else
    new.beantwortet_von := old.beantwortet_von;
    new.beantwortet_am := old.beantwortet_am;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists feedback_before_write on public.feedback;
create trigger feedback_before_write
  before insert or update on public.feedback
  for each row execute function public.feedback_before_write();

-- Bildschirmfotos ------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('feedback', 'feedback', false)
on conflict (id) do update set public = false;

drop policy if exists "Feedback-Fotos: eigene und Redaktion sehen" on storage.objects;
create policy "Feedback-Fotos: eigene und Redaktion sehen"
  on storage.objects for select to authenticated
  using (bucket_id = 'feedback' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_redaktion()));

drop policy if exists "Feedback-Fotos: in den eigenen Ordner hochladen" on storage.objects;
create policy "Feedback-Fotos: in den eigenen Ordner hochladen"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'feedback' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "Feedback-Fotos: eigene und Redaktion löschen" on storage.objects;
create policy "Feedback-Fotos: eigene und Redaktion löschen"
  on storage.objects for delete to authenticated
  using (bucket_id = 'feedback' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_redaktion()));

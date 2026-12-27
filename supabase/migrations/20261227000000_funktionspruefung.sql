-- =====================================================================
-- Funktionsprüfung für das Adminpanel (Intern → Funktionen)
--
-- Die Seite prüft das meiste selbst, mit der Anmeldung des Vorstands. Was der Browser nicht sehen kann, sagt ihr
-- funktionspruefung(): tägliche Läufe (pg_cron) mit ihrem letzten Ergebnis, ob die nötigen Einträge im Vault stehen
-- (nur ob, nie der Inhalt), Speicher-Ordner und der Zustand der Schutzregeln. Die Funktion liest nur und antwortet nur
-- Vorstand und Admin. Bewertet wird im Browser (src/scripts/intern/funktionen.ts).
--
-- Einspielen: nach allen älteren Migrationen im SQL-Editor ausführen (Rolle oben rechts: postgres), danach
-- supabase/pruefen.sql. Mehrfaches Ausführen schadet nicht.
-- =====================================================================

create or replace function public.funktionspruefung()
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  frist boolean := false;
  laeufe jsonb;
  lauf jsonb;
  vault_namen jsonb;
  j record;
  antwort jsonb;
begin
  if not public.is_vorstand() then
    raise exception 'Die Funktionsprüfung ist nur für Vorstand und Admin.' using errcode = '42501';
  end if;

  -- Übergangsfrist des Ausweises (Migration 20261225000000): am 2. Januar gilt der Beitrag des Vorjahres noch
  begin
    select s.status = 'aktiv' into frist from privat.ausweis_stand(2026, null, date '2027-01-02') s;
  exception when others then frist := false;
  end;

  -- Tägliche Läufe; null = pg_cron ist nicht eingeschaltet. Den Befehl selbst gibt die Funktion nicht heraus.
  begin
    laeufe := '[]'::jsonb;
    for j in select jobid, jobname, active, command ~* 'net\.http_post' as ruft_auf from cron.job order by jobname loop
      select jsonb_build_object('start', d.start_time, 'status', d.status, 'meldung', left(d.return_message, 200)) into lauf
        from cron.job_run_details d where d.jobid = j.jobid order by d.runid desc limit 1;
      antwort := null;
      -- Antwort der aufgerufenen Funktion; pg_net hebt sie nur einige Stunden auf
      if j.ruft_auf and lauf is not null then
        begin
          select jsonb_build_object('status', r.status_code, 'fehler', left(r.error_msg, 200)) into antwort
            from net._http_response r
            where r.created between (lauf ->> 'start')::timestamptz and (lauf ->> 'start')::timestamptz + interval '3 minutes'
            order by r.created limit 1;
        exception when others then antwort := null;
        end;
      end if;
      laeufe := laeufe || jsonb_build_object('name', j.jobname, 'aktiv', j.active, 'zuletzt', lauf, 'antwort', antwort);
    end loop;
  exception when others then laeufe := null;
  end;

  begin
    select coalesce(jsonb_agg(name), '[]'::jsonb) into vault_namen
      from vault.secrets where name in ('service_role_key', 'register_url', 'erinnerungen_url');
  exception when others then vault_namen := null;
  end;

  return jsonb_build_object(
    'ausweis_frist', coalesce(frist, false),
    'kleine_fotos', exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'Redaktion legt kleine Porträts an'),
    'absichern', exists (select 1 from pg_event_trigger where evtname = 'absichern' and evtenabled <> 'D'),
    -- Ansichten, die Zugriffsregeln umgehen oder über die Schnittstelle beschreibbar sind
    'ansichten', (
      select coalesce(jsonb_agg(c.relname order by c.relname), '[]'::jsonb) from pg_class c
      where c.relnamespace = 'public'::regnamespace and c.relkind = 'v'
        and (not coalesce(c.reloptions, '{}') && array['security_invoker=true', 'security_invoker=on']
          or exists (select 1 from unnest(array['anon', 'authenticated']) rolle, unnest(array['INSERT', 'UPDATE', 'DELETE']) recht
                     where has_table_privilege(rolle, c.oid, recht)))
    ),
    -- Tabellen ohne Zugriffsregeln
    'ohne_regeln', (
      select coalesce(jsonb_agg(c.relname order by c.relname), '[]'::jsonb) from pg_class c
      where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and not c.relrowsecurity
    ),
    'ordner', (select coalesce(jsonb_agg(b.id order by b.id), '[]'::jsonb) from storage.buckets b),
    'pg_net', exists (select 1 from pg_extension where extname = 'pg_net'),
    'vault', vault_namen,
    'laeufe', laeufe
  );
end;
$$;

revoke all on function public.funktionspruefung() from public, anon, authenticated;
grant execute on function public.funktionspruefung() to authenticated;

notify pgrst, 'reload schema';

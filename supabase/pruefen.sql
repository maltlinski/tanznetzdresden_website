-- =====================================================================
-- Zugriffsregeln prüfen (Row Level Security, Fotos im Speicher)
--
-- Wozu: Die Tests der Website arbeiten mit einer nachgebauten Datenbank. Ob die echten Regeln stimmen, zeigt
-- nur dieser Lauf. Bitte nach jeder neuen Migration ausführen.
-- So geht's: Supabase-Dashboard → SQL Editor → diesen Inhalt einfügen → Run (Rolle oben rechts: postgres).
-- Ergebnis: eine Tabelle mit einer Zeile je Prüfung; in der Spalte „ergebnis“ muss überall „ok“ stehen.
-- Nichts bleibt zurück: Der Lauf legt zwei Testpersonen mit Foto, Mitgliedschaft und Antrag an, spielt ein
-- normales Mitglied, ein zweites Mitglied und einen Besuch ohne Anmeldung durch und nimmt danach alles
-- zurück. Die Prüffunktionen liegen nur in dieser Sitzung (pg_temp) und verschwinden von selbst.
-- Fotos: Supabase verbietet direktes Löschen im Speicher (auch zum Testen). Darum prüft der Lauf, ob die Regeln
-- Löschen oder Überschreiben erlauben würden, ohne es zu versuchen (speicher_darf).
-- =====================================================================

-- Wie viele der Fotos (Bucket „profilbilder“) dürfte die aktuelle Rolle löschen bzw. überschreiben?
-- Wertet die Regeln aus pg_policies so aus wie Postgres: mindestens eine erlaubende Regel, alle einschränkenden,
-- und die Zeile muss lesbar sein (das gilt von selbst, weil die Abfrage mit der Rolle des Mitglieds läuft).
create or replace function pg_temp.speicher_darf(befehl text, pfade text[])
returns int
language plpgsql
as $$
declare
  erlaubt text;
  pflicht text;
  n int;
begin
  select string_agg('(' || qual || ')', ' or ') filter (where permissive = 'PERMISSIVE'),
         string_agg('(' || qual || ')', ' and ') filter (where permissive = 'RESTRICTIVE')
    into erlaubt, pflicht
    from pg_policies
    where schemaname = 'storage' and tablename = 'objects' and cmd in (befehl, 'ALL') and qual is not null
      and roles && array['public', current_user]::name[];
  if erlaubt is null then
    return 0;
  end if;
  execute format('select count(*) from storage.objects where bucket_id = %L and name = any($1) and (%s) and (%s)',
                 'profilbilder', erlaubt, coalesce(pflicht, 'true'))
    into n using pfade;
  return n;
end;
$$;

create or replace function pg_temp.pruefen()
returns table (nr int, pruefung text, ergebnis text)
language plpgsql
as $$
declare
  a constant uuid := '00000000-0000-4000-8000-0000000000a1';   -- normales Mitglied
  b constant uuid := '00000000-0000-4000-8000-0000000000b2';   -- Mitglied mit freigegebenem Profil und Foto
  liste text[] := '{}';
  ergebnisse text[] := '{}';
  n int;
  ok boolean;
  wert text;

begin
  begin
    -- Testdaten -----------------------------------------------------------
    insert into auth.users (id, email, raw_user_meta_data) values
      (a, 'pruefung-a@example.invalid', '{"display_name": "Prüfung A"}'),
      (b, 'pruefung-b@example.invalid', '{"display_name": "Prüfung B"}');
    insert into public.profiles (id, display_name) values (a, 'Prüfung A'), (b, 'Prüfung B') on conflict (id) do nothing;
    update public.profiles set role = 'mitglied' where id in (a, b);
    update public.profiles set slug = 'pruefung-b-tndd', verified = true, public_listing = true, show_phone = false,
      photo_path = b || '/portraet.jpg',
      gallery = jsonb_build_array(jsonb_build_object('path', b || '/galerie-frei.jpg', 'frei', true))
      where id = b;
    insert into public.profil_privat (person, phone) values (b, '0351 000000');
    insert into storage.objects (bucket_id, name, owner) values
      ('profilbilder', b || '/portraet.jpg', b),
      ('profilbilder', b || '/galerie-frei.jpg', b),
      ('profilbilder', b || '/neu-verworfen.jpg', b);
    insert into public.mitgliedschaften (person, nummer, bezahlt_bis) values (b, 'PRUEFUNG-B', extract(year from current_date)::int);
    perform public.mitgliedsantrag_stellen('{"art": "neu", "vorname": "Prüfung", "nachname": "Antrag", "email": "pruefung-antrag@example.invalid",
      "strasse": "Prüfweg 1", "plz": "01099", "ort": "Dresden", "beitragsart": "regulär", "satzung": true, "datenschutz": true, "volljaehrig": true}');
    insert into public.training_anmeldungen (datum, person, name) values (current_date, b, 'Prüfung B');
    insert into public.training_anmeldungen (datum, name, email) values (current_date, 'Prüfung Gast', 'pruefung-gast@example.invalid');
    insert into public.feedback (person, art, seite, text, foto) values (b, 'fehler', 'termine/', 'Prüfung: Rückmeldung von B', b || '/bildschirm.jpg');
    insert into storage.objects (bucket_id, name, owner) values ('feedback', b || '/bildschirm.jpg', b);

    -- als Mitglied A ------------------------------------------------------
    perform set_config('request.jwt.claim.sub', a::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);

    select count(*) into n from public.profil_privat where person <> a;
    liste := liste || text 'Fremde Telefonnummern sind nicht lesbar';
    ergebnisse := ergebnisse || case when n = 0 then 'ok' else 'FEHLER: ' || n || ' fremde Nummern lesbar' end;

    select count(*) into n from public.profiles where phone is not null;
    liste := liste || text 'In der Profiltabelle (für alle lesbar) steht keine Telefonnummer';
    ergebnisse := ergebnisse || case when n = 0 then 'ok' else 'FEHLER: ' || n || ' Nummern in profiles' end;

    select d.phone into wert from public.member_directory() d where d.id = b;
    liste := liste || text 'Mitgliederliste: Telefon ohne Häkchen verborgen';
    ergebnisse := ergebnisse || case when wert is null then 'ok' else 'FEHLER: Nummer sichtbar ohne Häkchen' end;

    ok := false;
    begin
      update public.profiles set role = 'vorstand' where id = a;
    exception when others then ok := true;
    end;
    liste := liste || text 'Eigene Rolle lässt sich nicht ändern';
    ergebnisse := ergebnisse || case when ok then 'ok' else 'FEHLER: Mitglied hat sich selbst zum Vorstand gemacht' end;

    ok := false;
    begin
      update public.profiles set verified = true where id = a;
    exception when others then ok := true;
    end;
    liste := liste || text 'Eigenes Profil lässt sich nicht selbst freigeben';
    ergebnisse := ergebnisse || case when ok then 'ok' else 'FEHLER: Mitglied hat sich selbst freigegeben' end;

    update public.profiles set display_name = 'geändert' where id = b;
    get diagnostics n = row_count;
    liste := liste || text 'Fremdes Profil lässt sich nicht ändern';
    ergebnisse := ergebnisse || case when n = 0 then 'ok' else 'FEHLER: fremdes Profil geändert' end;

    n := pg_temp.speicher_darf('DELETE', array[b || '/neu-verworfen.jpg']);
    liste := liste || text 'Fremde Fotos lassen sich nicht löschen';
    ergebnisse := ergebnisse || case when n = 0 then 'ok' else 'FEHLER: fremdes Foto löschbar' end;

    ok := false;
    begin
      insert into storage.objects (bucket_id, name, owner) values ('profilbilder', a || '/portraet-klein.jpg', a);
    exception when others then ok := true;
    end;
    liste := liste || text 'Kleine Fassung des Porträts legt nur die Redaktion an';
    ergebnisse := ergebnisse || case when ok then 'ok' else 'FEHLER: Mitglied kann sie selbst hochladen (Migration 20261223000000 fehlt)' end;

    select count(*) into n from public.mitgliedschaften where person <> a;
    liste := liste || text 'Fremde Mitgliedschaften sind nicht lesbar';
    ergebnisse := ergebnisse || case when n = 0 then 'ok' else 'FEHLER: ' || n || ' fremde Mitgliedschaften lesbar' end;

    select count(*) into n from public.mitgliedsantraege;
    liste := liste || text 'Mitgliedsanträge sieht nur der Vorstand';
    ergebnisse := ergebnisse || case when n = 0 then 'ok' else 'FEHLER: ' || n || ' Anträge lesbar' end;

    select count(*) into n from public.training_anmeldungen;
    liste := liste || text 'Anmeldungen zum Training: ein Mitglied sieht keine fremden';
    ergebnisse := ergebnisse || case when n = 0 then 'ok' else 'FEHLER: ' || n || ' Anmeldungen lesbar' end;

    update public.training_anmeldungen set anwesend = true where person is distinct from a;
    get diagnostics n = row_count;
    liste := liste || text 'Anwesenheit beim Training hakt ein Mitglied nicht ab';
    ergebnisse := ergebnisse || case when n = 0 then 'ok' else 'FEHLER: ' || n || ' Anmeldungen geändert' end;

    select count(*) into n from public.news_posts;
    liste := liste || text 'Beiträge im internen Bereich sieht nur die Redaktion';
    ergebnisse := ergebnisse || case when n = 0 then 'ok' else 'FEHLER: ' || n || ' Beiträge lesbar' end;

    select count(*) into n from public.kalender_termine;
    liste := liste || text 'Termine im internen Bereich sieht nur die Redaktion';
    ergebnisse := ergebnisse || case when n = 0 then 'ok' else 'FEHLER: ' || n || ' Termine lesbar' end;

    -- Feedback (Migration 20261208000000) -----------------------------------
    select count(*) into n from public.feedback where person <> a;
    liste := liste || text 'Feedback: fremde Rückmeldungen sind nicht lesbar';
    ergebnisse := ergebnisse || case when n = 0 then 'ok' else 'FEHLER: ' || n || ' fremde Rückmeldungen lesbar' end;

    select count(*) into n from storage.objects where bucket_id = 'feedback' and name like b || '/%';
    liste := liste || text 'Feedback: fremde Bildschirmfotos sind nicht sichtbar';
    ergebnisse := ergebnisse || case when n = 0 then 'ok' else 'FEHLER: ' || n || ' fremde Fotos sichtbar' end;

    insert into public.feedback (art, text, status, antwort) values ('idee', 'Prüfung: Rückmeldung von A', 'erledigt', 'selbst beantwortet')
      returning status || '|' || antwort into wert;
    liste := liste || text 'Feedback: eigene Rückmeldung startet als „neu“ ohne Antwort';
    ergebnisse := ergebnisse || case when wert = 'neu|' then 'ok' else 'FEHLER: gespeichert als ' || wert end;

    ok := false;
    begin
      insert into public.feedback (person, art, text) values (b, 'lob', 'Prüfung: im Namen von B');
    exception when others then ok := true;
    end;
    liste := liste || text 'Feedback: nicht im Namen anderer schreiben';
    ergebnisse := ergebnisse || case when ok then 'ok' else 'FEHLER: Rückmeldung im Namen von B gespeichert' end;

    update public.feedback set status = 'erledigt' where person = a;
    get diagnostics n = row_count;
    liste := liste || text 'Feedback: Status setzt nur die Redaktion';
    ergebnisse := ergebnisse || case when n = 0 then 'ok' else 'FEHLER: Mitglied hat den Status gesetzt' end;

    -- Adminpanel (Migration 20261227000000) -----------------------------------
    begin
      perform public.funktionspruefung();
      wert := 'FEHLER: Mitglied kann sie aufrufen';
    exception
      when undefined_function then wert := 'FEHLER: Funktion fehlt (Migration 20261227000000 ausführen)';
      when insufficient_privilege then wert := 'ok';
    end;
    liste := liste || text 'Funktionsprüfung im Adminpanel: nur Vorstand und Admin';
    ergebnisse := ergebnisse || wert;

    -- als Mitglied B (freigegebenes Foto) -----------------------------------
    perform set_config('role', 'postgres', true);
    perform set_config('request.jwt.claim.sub', b::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);

    n := pg_temp.speicher_darf('UPDATE', array[b || '/portraet.jpg']);
    liste := liste || text 'Freigegebenes Porträt lässt sich nicht überschreiben';
    ergebnisse := ergebnisse || case when n = 0 then 'ok' else 'FEHLER: Porträt ohne Freigabe austauschbar' end;

    n := pg_temp.speicher_darf('DELETE', array[b || '/portraet.jpg', b || '/galerie-frei.jpg']);
    liste := liste || text 'Freigegebene Fotos lassen sich nicht löschen und neu hochladen';
    ergebnisse := ergebnisse || case when n = 0 then 'ok' else 'FEHLER: ' || n || ' freigegebene Fotos löschbar' end;

    n := pg_temp.speicher_darf('DELETE', array[b || '/neu-verworfen.jpg']);
    liste := liste || text 'Eigenes, nicht freigegebenes Foto lässt sich löschen („Foto verwerfen“)';
    ergebnisse := ergebnisse || case when n = 1 then 'ok' else 'FEHLER: eigenes Foto ließe sich nicht löschen' end;

    select count(*) into n from public.profil_privat where person = b;
    liste := liste || text 'Eigene Telefonnummer ist lesbar';
    ergebnisse := ergebnisse || case when n = 1 then 'ok' else 'FEHLER: eigene Nummer nicht lesbar' end;

    -- Mitgliederliste mit Häkchen
    perform set_config('role', 'postgres', true);
    update public.profiles set show_phone = true where id = b;
    perform set_config('request.jwt.claim.sub', a::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    select d.phone into wert from public.member_directory() d where d.id = b;
    liste := liste || text 'Mitgliederliste: Telefon mit Häkchen sichtbar';
    ergebnisse := ergebnisse || case when wert = '0351 000000' then 'ok' else 'FEHLER: Nummer fehlt trotz Häkchen' end;

    -- ohne Anmeldung --------------------------------------------------------
    perform set_config('role', 'postgres', true);
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
    perform set_config('role', 'anon', true);

    begin
      select count(*) into n from public.profiles;
    exception when insufficient_privilege then n := 0;
    end;
    liste := liste || text 'Ohne Anmeldung: keine Profile lesbar';
    ergebnisse := ergebnisse || case when n = 0 then 'ok' else 'FEHLER: ' || n || ' Profile lesbar' end;

    begin
      select count(*) into n from public.profil_privat;
    exception when insufficient_privilege then n := 0;
    end;
    liste := liste || text 'Ohne Anmeldung: keine Telefonnummern lesbar';
    ergebnisse := ergebnisse || case when n = 0 then 'ok' else 'FEHLER: ' || n || ' Nummern lesbar' end;

    begin
      select count(*) into n from public.mitgliedsantraege;
    exception when insufficient_privilege then n := 0;
    end;
    liste := liste || text 'Ohne Anmeldung: keine Mitgliedsanträge lesbar';
    ergebnisse := ergebnisse || case when n = 0 then 'ok' else 'FEHLER: ' || n || ' Anträge lesbar' end;

    begin
      select count(*) into n from public.feedback;
    exception when insufficient_privilege then n := 0;
    end;
    liste := liste || text 'Ohne Anmeldung: kein Feedback lesbar';
    ergebnisse := ergebnisse || case when n = 0 then 'ok' else 'FEHLER: ' || n || ' Rückmeldungen lesbar' end;

    begin
      select count(*) into n from public.training_anmeldungen;
    exception when insufficient_privilege then n := 0;
    end;
    liste := liste || text 'Ohne Anmeldung: keine Trainings-Anmeldungen lesbar';
    ergebnisse := ergebnisse || case when n = 0 then 'ok' else 'FEHLER: ' || n || ' Anmeldungen lesbar' end;

    -- Rechte der Schnittstelle (Migration 20261223100000) ----------------------
    perform set_config('role', 'postgres', true);
    select count(*), string_agg(distinct c.relname, ', ') into n, wert
      from pg_class c, unnest(array['anon', 'authenticated']) rolle, unnest(array['INSERT', 'UPDATE', 'DELETE']) recht
      where c.relnamespace = 'public'::regnamespace and c.relkind = 'v' and has_table_privilege(rolle, c.oid, recht);
    liste := liste || text 'Öffentliche Ansichten: nur lesen, nicht schreiben';
    ergebnisse := ergebnisse || case when n = 0 then 'ok' else 'FEHLER: beschreibbar: ' || wert || ' (Migration 20261223100000 ausführen)' end;

    select count(*), string_agg(c.relname, ', ') into n, wert
      from pg_class c
      where c.relnamespace = 'public'::regnamespace and c.relkind = 'v'
        and not coalesce(c.reloptions, '{}') && array['security_invoker=true', 'security_invoker=on'];
    liste := liste || text 'Öffentliche Ansichten umgehen keine Zugriffsregeln';
    ergebnisse := ergebnisse || case when n = 0 then 'ok' else 'FEHLER: ' || wert || ' (Migration 20261223100000 ausführen)' end;

    select count(*) into n from pg_event_trigger where evtname = 'absichern' and evtenabled <> 'D';
    liste := liste || text 'Neue Ansichten und Regeln werden von selbst abgesichert';
    ergebnisse := ergebnisse || case when n = 1 then 'ok' else 'FEHLER: Schutz fehlt oder ist aus (Migration 20261224100000 ausführen)' end;

    select count(*), string_agg(p.proname, ', ') into n, wert
      from pg_proc p
      where p.pronamespace = 'public'::regnamespace and p.prosecdef and has_function_privilege('anon', p.oid, 'EXECUTE')
        and p.proname not in ('ausweis_pruefen', 'mitgliedsantrag_stellen', 'training_anmelden', 'training_abmelden');
    liste := liste || text 'Ohne Anmeldung: nur die vorgesehenen Funktionen aufrufbar';
    ergebnisse := ergebnisse || case when n = 0 then 'ok' else 'FEHLER: auch ' || wert end;

    select count(*) into n from pg_policies
      where schemaname = 'public' and tablename = 'keepup_termine'
        and (policyname in ('Vorstand plant KEEP UP', 'Vorstand löscht KEEP UP') or concat(qual, with_check) like '%is_vorstand()%');
    liste := liste || text 'KEEP UP: Presse, Vorstand und Admin planen';
    ergebnisse := ergebnisse || case when n = 0 then 'ok' else 'FEHLER: alte Regeln nur für den Vorstand (Migration 20261224100000 ausführen)' end;

    -- Mitgliedsausweis zum Jahreswechsel (Migration 20261225000000) ------------
    begin
      select string_agg(s.status || ' ' || s.gueltig_bis, ', ' order by t.tag) into wert
        from (values (date '2026-12-31'), (date '2027-01-02'), (date '2027-03-31'), (date '2027-04-01')) t(tag),
             lateral privat.ausweis_stand(2026, null, t.tag) s;
    exception when undefined_function then wert := 'Regel fehlt (Migration 20261225000000 ausführen)';
    end;
    liste := liste || text 'Mitgliedsausweis gilt nach Neujahr bis 31. März weiter';
    ergebnisse := ergebnisse || case when wert = 'aktiv 2026-12-31, aktiv 2027-03-31, aktiv 2027-03-31, offen 2027-03-31' then 'ok' else 'FEHLER: ' || coalesce(wert, '?') end;

    -- KEEP UP-Uhrzeit (Migration 20261123000000) ------------------------------
    perform set_config('role', 'postgres', true);
    ok := false;
    begin
      insert into public.keepup_termine (dozent, woche, tage, zeit)
        values ('pruefung-b-tndd', date_trunc('week', current_date)::date, '{1}', '18 Uhr');
    exception when others then ok := true;
    end;
    liste := liste || text 'KEEP UP: Uhrzeit nur als „von–bis“';
    ergebnisse := ergebnisse || case when ok then 'ok' else 'FEHLER: „18 Uhr“ gespeichert' end;

    -- alles zurücknehmen
    raise exception using errcode = 'P0099';
  exception when sqlstate 'P0099' then
    null;
  end;
  perform set_config('role', 'postgres', true);
  return query select i::int, liste[i], ergebnisse[i] from generate_subscripts(liste, 1) i;
end;
$$;

select * from pg_temp.pruefen();

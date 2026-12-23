-- =====================================================================
-- Mitgliedsausweis: Übergangsfrist zum Jahreswechsel
--
-- Der Jahresbeitrag ist bis 31. März fällig. Bis dahin gilt der Ausweis des Vorjahres weiter; vorher meldete der
-- QR-Code ab dem 1. Januar „Beitrag offen“, solange der neue Beitrag nicht eingetragen war.
--
-- privat.ausweis_stand() enthält die Regel (dieselbe steht in src/lib/mitgliedschaft.ts und supabase/functions/ausweis):
--   abgelaufen  „Mitglied bis“ liegt vor heute
--   aktiv       Beitrag für das laufende Jahr bezahlt, oder für das Vorjahr und heute ist höchstens der 31. März
--   offen       sonst
-- „gültig bis“: 31.12. des bezahlten Jahres, danach 31.03. des Folgejahres; ein früheres „Mitglied bis“ geht vor.
--
-- Einspielen: nach den anderen Migrationen im SQL-Editor ausführen (Rolle oben rechts: postgres), danach
-- supabase/pruefen.sql. Mehrfaches Ausführen schadet nicht.
-- =====================================================================

create or replace function privat.ausweis_stand(bezahlt_bis int, ende date, heute date)
returns table (status text, gueltig_bis date)
language sql immutable set search_path = ''
as $$
  select case
           when $2 < $3 then 'abgelaufen'
           when $1 >= extract(year from $3)::int then 'aktiv'
           when $1 = extract(year from $3)::int - 1 and $3 <= make_date($1 + 1, 3, 31) then 'aktiv'
           else 'offen'
         end,
         case
           when $2 < $3 then $2
           when $1 >= extract(year from $3)::int then least($2, make_date($1, 12, 31))
           else least($2, make_date($1 + 1, 3, 31))
         end;
$$;
revoke all on function privat.ausweis_stand(int, date, date) from public, anon, authenticated;

create or replace function public.ausweis_pruefen(code uuid)
returns table (name text, nummer text, art text, status text, gueltig_bis date)
language sql stable security definer set search_path = public
as $$
  select p.display_name, m.nummer, m.art, s.status, s.gueltig_bis
  from public.mitgliedschaften m
  join public.profiles p on p.id = m.person
  cross join lateral privat.ausweis_stand(m.bezahlt_bis, m.ende, (now() at time zone 'Europe/Berlin')::date) s
  where m.pruefcode = code;
$$;
revoke all on function public.ausweis_pruefen(uuid) from public;
grant execute on function public.ausweis_pruefen(uuid) to anon, authenticated;

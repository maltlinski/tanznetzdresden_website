-- =====================================================================
-- Kleine Porträts für den internen Bereich („…-klein.jpg“ neben dem Original im Bucket „profilbilder“)
--
-- Mitgliederliste, Seitenleiste, Ausweis und Open Calls zeigen Porträts klein. Bisher luden sie das Original
-- (2–3 MB) – mit vielen Mitgliedern reicht dafür der Free Plan nicht („Cached Egress“, 5 GB im Monat).
--
-- Anlegen darf die kleine Fassung nur die Redaktion (bei der Freigabe, src/scripts/intern/kleines-foto.ts). Könnten
-- Mitglieder sie selbst hochladen, stünde im internen Bereich ein anderes Foto als das freigegebene.
--
-- Einspielen: nach den anderen Migrationen im SQL-Editor ausführen (Rolle oben rechts: postgres).
-- Mehrfaches Ausführen schadet nicht. Ohne diese Migration erscheinen wie bisher die Originale.
-- =====================================================================

drop policy if exists "Porträt hochladen (eigener Ordner)" on storage.objects;
create policy "Porträt hochladen (eigener Ordner)"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'profilbilder' and (storage.foldername(name))[1] = auth.uid()::text and name !~* '-klein\.[a-z]+$');

drop policy if exists "Redaktion legt kleine Porträts an" on storage.objects;
create policy "Redaktion legt kleine Porträts an"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'profilbilder' and public.is_redaktion() and name ~ '-klein\.jpg$');

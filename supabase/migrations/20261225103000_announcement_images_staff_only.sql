-- News images: only admins and moderators may add, change, delete or list files.
-- Public image URLs keep working, because the bucket itself is public.
DROP POLICY IF EXISTS "Authenticated users can upload announcement images" ON storage.objects;
DROP POLICY IF EXISTS "Users can update their own announcement images" ON storage.objects;
DROP POLICY IF EXISTS "Users can delete their own announcement images" ON storage.objects;

CREATE POLICY "Staff can view announcement images" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'announcement-images'
    AND (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'moderator')));

CREATE POLICY "Staff can upload announcement images" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'announcement-images'
    AND (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'moderator')));

CREATE POLICY "Staff can update announcement images" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'announcement-images'
    AND (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'moderator')))
  WITH CHECK (bucket_id = 'announcement-images'
    AND (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'moderator')));

CREATE POLICY "Staff can delete announcement images" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'announcement-images'
    AND (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'moderator')));

UPDATE storage.buckets
SET file_size_limit = 5242880,
    allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif']
WHERE id = 'announcement-images';

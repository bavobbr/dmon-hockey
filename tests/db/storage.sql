INSERT INTO storage.objects (bucket_id, name) VALUES
  ('announcement-images', 'nieuws.jpg'), ('sponsor-logos', 'logo.png');
SET ROLE authenticated;

SET test.uid = '00000000-0000-0000-0000-00000000000c';
SELECT test.fails($$INSERT INTO storage.objects (bucket_id, name) VALUES ('announcement-images', 'x.jpg')$$, '42501');
SELECT test.eq('member cannot see files', count(*), 0::bigint) FROM storage.objects;
SELECT test.eq('member cannot update', test.affected($$UPDATE storage.objects SET name = 'x'$$), 0::bigint);
SELECT test.eq('member cannot delete', test.affected($$DELETE FROM storage.objects$$), 0::bigint);

SET test.uid = '00000000-0000-0000-0000-00000000000b';
SELECT test.eq('moderator inserts', test.affected($$INSERT INTO storage.objects (bucket_id, name) VALUES ('announcement-images', 'm.jpg')$$), 1::bigint);
SELECT test.eq('moderator updates', test.affected($$UPDATE storage.objects SET name = 'm2.jpg' WHERE name = 'm.jpg'$$), 1::bigint);
SELECT test.fails($$UPDATE storage.objects SET bucket_id = 'sponsor-logos' WHERE name = 'm2.jpg'$$, '42501');
SELECT test.eq('moderator deletes', test.affected($$DELETE FROM storage.objects WHERE name = 'm2.jpg'$$), 1::bigint);
SELECT test.fails($$INSERT INTO storage.objects (bucket_id, name) VALUES ('sponsor-logos', 'x.png')$$, '42501');

SET test.uid = '00000000-0000-0000-0000-00000000000a';
SELECT test.eq('admin inserts', test.affected($$INSERT INTO storage.objects (bucket_id, name) VALUES ('announcement-images', 'a.jpg')$$), 1::bigint);
SELECT test.eq('admin deletes', test.affected($$DELETE FROM storage.objects WHERE bucket_id = 'announcement-images'$$), 2::bigint);
SELECT test.eq('admin still uploads sponsor logos', test.affected($$INSERT INTO storage.objects (bucket_id, name) VALUES ('sponsor-logos', 'n.png')$$), 1::bigint);

RESET ROLE;
SELECT test.eq('size limit', file_size_limit, 5242880::bigint) FROM storage.buckets WHERE id = 'announcement-images';
SELECT test.eq('file types', allowed_mime_types, ARRAY['image/jpeg','image/png','image/webp','image/gif'])
  FROM storage.buckets WHERE id = 'announcement-images';
SELECT test.eq('sponsor bucket unchanged', file_size_limit, NULL::bigint) FROM storage.buckets WHERE id = 'sponsor-logos';

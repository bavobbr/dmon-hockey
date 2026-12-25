INSERT INTO public.board_members (id, name, position, email, phone, active) VALUES
  ('10000000-0000-0000-0000-000000000001', 'Actief', 'Voorzitter', 'a@example.test', '1', true),
  ('10000000-0000-0000-0000-000000000002', 'Inactief', 'Oud-lid', 'b@example.test', '2', false);

-- Visitors and ordinary accounts: public columns only.
SET ROLE anon;
SELECT test.fails('SELECT email FROM public.board_members', '42501');
SELECT test.fails('SELECT phone FROM public.board_members', '42501');
SELECT test.fails('SELECT * FROM public.board_members', '42501');
SELECT test.fails($$SELECT id FROM public.board_members WHERE email LIKE 'a%'$$, '42501');
SELECT test.eq('public view works', string_agg(name, ','), 'Actief') FROM (SELECT * FROM public.board_members_public) v;
SELECT test.fails('SELECT * FROM public.admin_list_board_members()', '42501');

SET ROLE authenticated;
SET test.uid = '00000000-0000-0000-0000-00000000000c';
SELECT test.fails('SELECT email FROM public.board_members', '42501');
SELECT test.eq('member sees the public view', count(*), 1::bigint) FROM public.board_members_public;
SELECT test.fails('SELECT * FROM public.admin_list_board_members()', '42501');
SET test.uid = '00000000-0000-0000-0000-00000000000b';
SELECT test.fails('SELECT * FROM public.admin_list_board_members()', '42501');

-- Admins: everything, through the function; writes are unchanged.
SET test.uid = '00000000-0000-0000-0000-00000000000a';
SELECT test.eq('admin reads all contact details', string_agg(email || phone, ',' ORDER BY phone),
  'a@example.test1,b@example.test2') FROM public.admin_list_board_members();
SELECT test.eq('admin updates by id', test.affected(
  $$UPDATE public.board_members SET email = 'new@example.test', active = false WHERE id = '10000000-0000-0000-0000-000000000001'$$), 1::bigint);
SELECT test.eq('admin inserts', test.affected(
  $$INSERT INTO public.board_members (name, position, email, phone) VALUES ('Nieuw', 'Lid', 'c@example.test', '3')$$), 1::bigint);
SELECT test.eq('admin deletes', test.affected(
  $$DELETE FROM public.board_members WHERE id = '10000000-0000-0000-0000-000000000002'$$), 1::bigint);
SELECT test.eq('changes are visible', string_agg(email, ',' ORDER BY email), 'c@example.test,new@example.test')
  FROM public.admin_list_board_members();

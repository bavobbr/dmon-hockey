INSERT INTO public.twizzit_events (twizzit_id, name, groups, contacts, raw) VALUES
  (1, 'Match', '[{"id":7,"groupId":8,"groupName":"U14","groupShortName":"U","isHomeTeam":true,"eventId":1}]', '[{"contactId":5}]', '{"a":1}'),
  (2, 'Zonder groep', NULL, NULL, NULL), (3, 'Leeg', '[]', '[]', '{}');
\ir ../../supabase/migrations/20261225110000_drop_raw_twizzit_data.sql
SELECT test.eq('raw columns are gone', count(*), 0::bigint) FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name IN ('twizzit_events', 'teams') AND column_name IN ('raw', 'contacts', 'resources');
SET ROLE anon;
SELECT test.eq('groups keep only name and home flag', groups, '[{"groupName":"U14","isHomeTeam":true}]'::jsonb) FROM public.twizzit_events WHERE twizzit_id = 1;
SELECT test.eq('events without groups survive', count(*), 3::bigint) FROM public.twizzit_events;
SELECT test.eq('missing groups stay null', groups, NULL::jsonb) FROM public.twizzit_events WHERE twizzit_id = 2;
SELECT test.eq('empty groups stay empty', groups, '[]'::jsonb) FROM public.twizzit_events WHERE twizzit_id = 3;

INSERT INTO public.teams (name, twizzit_id) VALUES ('Oud 1', 1), ('Oud 2', 2);
SET ROLE service_role;

SELECT test.fails($$SELECT public.replace_teams('[]')$$, 'P0001');
SELECT test.fails($$SELECT public.replace_teams('null')$$, 'P0001');
SELECT test.eq('empty list keeps the old teams', count(*), 2::bigint) FROM public.teams;

SELECT test.fails($$SELECT public.replace_teams('[{"twizzit_id":3,"name":"Nieuw"},{"twizzit_id":4,"name":null}]')$$, '23502');
SELECT test.eq('invalid row keeps the old teams', string_agg(name, ',' ORDER BY name), 'Oud 1,Oud 2') FROM public.teams;

SELECT test.eq('returns the row count', public.replace_teams('[
  {"twizzit_id":1,"name":"U14G1","age_group":"U14","season":"2026-2027","description":"d","image_url":"i","active":true,"coach":"C","team_manager":"T"},
  {"twizzit_id":5,"name":"Dames 1","active":true},{"twizzit_id":6,"name":"Heren 1","active":true}]'), 3);
SELECT test.eq('only the new teams remain', string_agg(name, ',' ORDER BY name), 'Dames 1,Heren 1,U14G1') FROM public.teams;
SELECT test.eq('all fields are stored', concat_ws('|', twizzit_id, age_group, season, description, image_url, active, coach, team_manager),
  '1|U14|2026-2027|d|i|t|C|T') FROM public.teams WHERE name = 'U14G1';

SET ROLE anon;
SELECT test.fails($$SELECT public.replace_teams('[{"twizzit_id":9,"name":"x"}]')$$, '42501');
SET ROLE authenticated;
SET test.uid = '00000000-0000-0000-0000-00000000000a';
SELECT test.fails($$SELECT public.replace_teams('[{"twizzit_id":9,"name":"x"}]')$$, '42501');

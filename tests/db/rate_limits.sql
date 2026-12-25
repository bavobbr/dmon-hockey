SET ROLE service_role;
SELECT test.eq('first', public.consume_rate_limit('a', 2, 600), true);
SELECT test.eq('second', public.consume_rate_limit('a', 2, 600), true);
SELECT test.eq('third is refused', public.consume_rate_limit('a', 2, 600), false);
SELECT test.eq('another key is unaffected', public.consume_rate_limit('b', 2, 600), true);

RESET ROLE;
UPDATE public.rate_limits SET window_start = window_start - interval '1 hour' WHERE key = 'a';
INSERT INTO public.rate_limits (key, window_start, hits) VALUES ('oud', now() - interval '3 days', 1);
SET ROLE service_role;
SELECT test.eq('a new window starts again', public.consume_rate_limit('a', 2, 600), true);
RESET ROLE;
SELECT test.eq('old rows are removed', count(*), 0::bigint) FROM public.rate_limits WHERE key = 'oud';

SET ROLE anon;
SELECT test.fails('SELECT * FROM public.rate_limits', '42501');
SELECT test.fails($$SELECT public.consume_rate_limit('a', 1000, 1)$$, '42501');
SET ROLE authenticated;
SET test.uid = '00000000-0000-0000-0000-00000000000a';
SELECT test.fails('DELETE FROM public.rate_limits', '42501');
SELECT test.fails($$SELECT public.consume_rate_limit('a', 1000, 1)$$, '42501');

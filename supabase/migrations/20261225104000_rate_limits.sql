-- Counts requests per key and time window for public edge functions that cost money.
-- Keys hold a hash of the visitor's address, never the address itself.
CREATE TABLE public.rate_limits (
  key text NOT NULL,
  window_start timestamptz NOT NULL,
  hits integer NOT NULL,
  PRIMARY KEY (key, window_start)
);
ALTER TABLE public.rate_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.rate_limits FROM PUBLIC, anon, authenticated;

-- Count one request; false means the limit for this window is used up.
CREATE OR REPLACE FUNCTION public.consume_rate_limit(_key text, _max integer, _window_seconds integer)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  current_hits integer;
BEGIN
  DELETE FROM public.rate_limits WHERE window_start < now() - interval '2 days';

  INSERT INTO public.rate_limits AS r (key, window_start, hits)
  VALUES (_key, to_timestamp(floor(extract(epoch FROM now()) / _window_seconds) * _window_seconds), 1)
  ON CONFLICT (key, window_start) DO UPDATE SET hits = r.hits + 1
  RETURNING r.hits INTO current_hits;

  RETURN current_hits <= _max;
END;
$$;

REVOKE ALL ON FUNCTION public.consume_rate_limit(text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_rate_limit(text, integer, integer) TO service_role;

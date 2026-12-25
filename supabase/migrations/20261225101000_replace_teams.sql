-- Replace all teams in one transaction. An empty or invalid list raises an error
-- and leaves the current teams untouched.
CREATE OR REPLACE FUNCTION public.replace_teams(_rows jsonb)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  inserted integer;
BEGIN
  IF _rows IS NULL OR jsonb_typeof(_rows) <> 'array' OR jsonb_array_length(_rows) = 0 THEN
    RAISE EXCEPTION 'replace_teams needs at least one team';
  END IF;

  DELETE FROM public.teams WHERE true;

  INSERT INTO public.teams
    (twizzit_id, name, description, age_group, season, image_url, active, team_manager, coach)
  SELECT r.twizzit_id, r.name, r.description, r.age_group, r.season, r.image_url,
         COALESCE(r.active, true), r.team_manager, r.coach
  FROM jsonb_to_recordset(_rows) AS r(
    twizzit_id bigint, name text, description text, age_group text, season text,
    image_url text, active boolean, team_manager text, coach text);

  GET DIAGNOSTICS inserted = ROW_COUNT;
  RETURN inserted;
END;
$$;

REVOKE ALL ON FUNCTION public.replace_teams(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.replace_teams(jsonb) TO service_role;

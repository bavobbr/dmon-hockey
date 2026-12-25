-- The website never used these columns, but every visitor could read them.
-- IRREVERSIBLE: make a backup first, and deploy the new sync functions first,
-- because the old ones still write these columns.
ALTER TABLE public.twizzit_events
  DROP COLUMN IF EXISTS raw,
  DROP COLUMN IF EXISTS contacts,
  DROP COLUMN IF EXISTS resources;
ALTER TABLE public.teams DROP COLUMN IF EXISTS raw;

-- Keep only what the site shows of each group, without internal Twizzit ids.
UPDATE public.twizzit_events e
SET groups = (
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'groupName', g.item -> 'groupName', 'isHomeTeam', g.item -> 'isHomeTeam') ORDER BY g.pos), '[]'::jsonb)
  FROM jsonb_array_elements(e.groups) WITH ORDINALITY AS g(item, pos))
WHERE jsonb_typeof(e.groups) = 'array';

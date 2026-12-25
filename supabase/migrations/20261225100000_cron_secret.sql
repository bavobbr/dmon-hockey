-- Scheduled jobs identify themselves with a shared secret, because the edge
-- functions they call no longer accept anonymous requests.
-- Before running this: store the value in Vault under the name 'cron_secret' and
-- set the same value as the edge function secret CRON_SECRET. Never write it here.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'cron_secret' AND decrypted_secret <> '') THEN
    RAISE EXCEPTION 'Vault secret cron_secret is missing';
  END IF;
END;
$$;

-- Scheduling under an existing name replaces that job.
SELECT cron.schedule(
  'sync-twizzit-events-weekly',
  '0 6 * * 0',
  $$
  SELECT net.http_post(
    url := 'https://rtvcsywkkcgakfzsuxgz.supabase.co/functions/v1/sync-twizzit-events',
    body := '{"name": "Functions"}'::jsonb,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_secret')
    )
  );
  $$
);

SELECT cron.schedule(
  'refresh-instagram-token-monthly',
  '0 3 1 * *',
  $$
  SELECT net.http_post(
    url := 'https://rtvcsywkkcgakfzsuxgz.supabase.co/functions/v1/refresh-instagram-token',
    body := '{}'::jsonb,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_secret')
    )
  );
  $$
);

-- Unused: no job or code calls it.
DROP FUNCTION IF EXISTS public.call_sync_twizzit_events();

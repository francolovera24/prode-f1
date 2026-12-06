-- Sincroniza la temporada activa con OpenF1 sola:
-- cada 3 horas viernes, sábados y domingos, y una vez por día (12:00 UTC) de lunes a jueves.
-- Antes: definí el secreto de la función (npx supabase secrets set CRON_SECRET=un-texto-largo-al-azar)
-- y reemplazá TU-PROYECTO y TU-SECRETO acá abajo. Se puede correr más de una vez.

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

do $$
begin
  perform cron.unschedule(jobname) from cron.job where jobname in ('prode-sync-openf1', 'prode-sync-finde', 'prode-sync-semana');
end $$;

select cron.schedule('prode-sync-finde', '0 */3 * * 5,6,0', $job$
  select net.http_post(
    url := 'https://TU-PROYECTO.supabase.co/functions/v1/sync',
    headers := '{"Content-Type": "application/json", "x-cron-secret": "TU-SECRETO"}'::jsonb,
    body := '{}'::jsonb,
    timeout_milliseconds := 150000
  );
$job$);

select cron.schedule('prode-sync-semana', '0 12 * * 1-4', $job$
  select net.http_post(
    url := 'https://TU-PROYECTO.supabase.co/functions/v1/sync',
    headers := '{"Content-Type": "application/json", "x-cron-secret": "TU-SECRETO"}'::jsonb,
    body := '{}'::jsonb,
    timeout_milliseconds := 150000
  );
$job$);

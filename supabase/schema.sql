-- F1 PRODE · esquema completo para Supabase.
-- Pegalo entero en Supabase → SQL Editor → Run. Se puede correr más de una vez (no borra datos cargados).

create extension if not exists pgcrypto;

-- ============ Perfiles ============
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 30),
  created_at timestamptz not null default now()
);
alter table public.profiles add column if not exists avatar_url text;
alter table public.profiles add column if not exists favorite_team text;
alter table public.profiles add column if not exists favorite_driver text;
alter table public.profiles add column if not exists tagline text;
alter table public.profiles add column if not exists bio text;
alter table public.profiles add column if not exists chart_color text not null default '#F12C38';
alter table public.profiles add column if not exists race_number int;
alter table public.profiles add column if not exists role text not null default 'user';
alter table public.profiles add column if not exists theme text not null default 'dark';
alter table public.profiles add column if not exists trophy_hidden boolean not null default false;
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('admin', 'user'));
alter table public.profiles drop constraint if exists profiles_theme_check;
alter table public.profiles add constraint profiles_theme_check check (theme in ('dark', 'light', 'auto'));
alter table public.profiles drop constraint if exists profiles_fields_check;
alter table public.profiles add constraint profiles_fields_check check (
  (tagline is null or char_length(tagline) <= 140)
  and (bio is null or char_length(bio) <= 800)
  and (race_number is null or race_number between 0 and 999)
  and chart_color ~ '^#[0-9A-Fa-f]{6}$'
);

-- ============ Temporadas ============
create table if not exists public.seasons (
  year int primary key check (year between 2023 and 2100),
  name text not null,
  status text not null default 'pretemporada'
    check (status in ('pretemporada', 'inscripciones', 'cerrada', 'en_curso', 'finalizada')),
  is_active boolean not null default false,
  enrollment_open_date timestamptz,
  enrollment_close_date timestamptz,
  scoring_locked boolean not null default false,
  notes text,
  conceal_finale boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.seasons add column if not exists conceal_finale boolean not null default false;
create unique index if not exists seasons_one_active on public.seasons (is_active) where is_active;

-- Inscripción: borrador (arma la predicción) → pendiente (la envió, espera al admin) → confirmada; o rechazada
create table if not exists public.enrollments (
  season int not null references public.seasons (year) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'borrador',
  confirmed_at timestamptz,
  predictions_updated_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (season, user_id)
);
alter table public.enrollments add column if not exists reviewed_at timestamptz;
alter table public.enrollments add column if not exists reviewed_by uuid;
alter table public.enrollments add column if not exists review_note text;
alter table public.enrollments alter column status set default 'borrador';
alter table public.enrollments drop constraint if exists enrollments_status_check;
alter table public.enrollments add constraint enrollments_status_check
  check (status in ('pendiente', 'borrador', 'confirmada', 'rechazada'));
alter table public.enrollments drop column if exists invitation_code;
drop table if exists public.invitations;

create table if not exists public.rule_configs (
  season int primary key references public.seasons (year) on delete cascade,
  position_exact int not null default 3,
  position_near int not null default 1,
  wins_exact int not null default 5,
  wins_near int not null default 2,
  x2_required boolean not null default false,
  enforce_team_wins boolean not null default true,
  tiebreakers text default 'Puntos totales; posiciones exactas; victorias acertadas; menor error en posiciones; menor error en victorias',
  locked boolean not null default false
);

-- ============ Datos de F1 (los llena la función sync) ============
create table if not exists public.races (
  session_key int primary key,
  season int not null,
  name text not null,
  location text not null,
  date_start timestamptz not null,
  kind text not null check (kind in ('Race', 'Sprint'))
);
alter table public.races add column if not exists round int;
alter table public.races add column if not exists circuit text;
alter table public.races add column if not exists country text;
alter table public.races add column if not exists date_end timestamptz;
alter table public.races add column if not exists sprint boolean not null default false;
alter table public.races add column if not exists status text not null default 'programada';
alter table public.races drop constraint if exists races_status_check;
alter table public.races add constraint races_status_check check (status in ('programada', 'disputada', 'cancelada'));
create index if not exists races_season_idx on public.races (season);

create table if not exists public.drivers (
  season int not null,
  driver_number int not null,
  acronym text not null,
  full_name text not null,
  team_name text,
  team_colour text,
  country_code text,
  primary key (season, driver_number)
);
alter table public.drivers add column if not exists country_code text;

create table if not exists public.teams (
  season int not null,
  name text not null,
  colour text,
  active boolean not null default true,
  primary key (season, name)
);
-- Equipos de las temporadas que ya tenían pilotos cargados
insert into public.teams (season, name, colour)
select distinct on (season, team_name) season, team_name, team_colour
from public.drivers where team_name is not null
on conflict do nothing;

create table if not exists public.results (
  session_key int primary key references public.races (session_key) on delete cascade,
  p1 int not null,
  p2 int not null,
  p3 int not null,
  dnfs int not null,
  winner_team text,
  fetched_at timestamptz not null default now()
);
alter table public.results add column if not exists winner_team text;
-- Orden de llegada: [{ position, driver_number, dnf, dns, dsq }, ...]
alter table public.results add column if not exists classification jsonb;
-- Resultado tipeado por el admin cuando OpenF1 todavía no publicó la carrera.
alter table public.results add column if not exists manual boolean not null default false;

-- Campeonato real (pilotos: entry = número; constructores: entry = nombre)
create table if not exists public.standings (
  season int not null,
  kind text not null check (kind in ('driver', 'team')),
  entry text not null,
  position int not null,
  points numeric not null default 0,
  updated_at timestamptz not null default now(),
  primary key (season, kind, entry)
);
alter table public.standings add column if not exists wins int not null default 0;
alter table public.standings add column if not exists round int not null default 0;

-- Correcciones excepcionales del admin (se aplican encima de cada sincronización)
create table if not exists public.standing_corrections (
  season int not null,
  kind text not null check (kind in ('driver', 'team')),
  entry text not null,
  position int,
  wins int,
  reason text not null,
  created_by uuid,
  created_at timestamptz not null default now(),
  primary key (season, kind, entry)
);

-- ============ Prode ============
-- Predicción por jugador y temporada. drivers/teams: { "order": [...], "wins": {...}, "x2": id | null }
create table if not exists public.season_predictions (
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  season int not null check (season between 2023 and 2100),
  drivers jsonb not null check (jsonb_typeof(drivers) = 'object'),
  teams jsonb not null check (jsonb_typeof(teams) = 'object'),
  updated_at timestamptz not null default now(),
  primary key (user_id, season)
);

create table if not exists public.prode_standings (
  season int not null references public.seasons (year) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  position int,
  driver_points int not null default 0,
  team_points int not null default 0,
  total_points int not null default 0,
  exact_positions int not null default 0,
  exact_wins int not null default 0,
  position_error int not null default 0,
  wins_error int not null default 0,
  movement int not null default 0,
  x2_hits int not null default 0,
  races_counted int not null default 0,
  updated_at timestamptz not null default now(),
  primary key (season, user_id)
);

create table if not exists public.standing_history (
  season int not null references public.seasons (year) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  round int not null,
  race_name text,
  position int,
  total_points int,
  driver_points int,
  team_points int,
  snapshot_at timestamptz not null default now(),
  primary key (season, user_id, round)
);

create table if not exists public.sync_state (
  season int primary key references public.seasons (year) on delete cascade,
  status text not null default 'never' check (status in ('never', 'ok', 'error')),
  last_success_at timestamptz,
  last_error text,
  last_error_at timestamptz,
  last_processed_round int not null default 0,
  last_processed_race text,
  next_race text,
  next_race_date timestamptz,
  provisional boolean not null default false
);
alter table public.sync_state add column if not exists standings_manual boolean not null default false;

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  season int,
  actor_id uuid,
  actor_email text,
  action text not null,
  details text,
  created_at timestamptz not null default now()
);
create index if not exists audit_logs_created_idx on public.audit_logs (created_at desc);

-- ============ Roles: las cuentas @admin.com con el mail confirmado son administradoras ============
create or replace function public.role_for(p_email text, p_confirmed timestamptz)
returns text language sql immutable as $$
  select case when p_confirmed is not null and lower(coalesce(p_email, '')) like '%@admin.com' then 'admin' else 'user' end
$$;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name, role)
  values (
    new.id,
    left(coalesce(nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''), split_part(new.email, '@', 1)), 30),
    public.role_for(new.email, new.email_confirmed_at)
  )
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.sync_user_role()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.profiles set role = public.role_for(new.email, new.email_confirmed_at) where id = new.id;
  return new;
end $$;

drop trigger if exists on_auth_user_updated on auth.users;
create trigger on_auth_user_updated
  after update of email, email_confirmed_at on auth.users
  for each row execute function public.sync_user_role();

update public.profiles p set role = public.role_for(u.email, u.email_confirmed_at)
from auth.users u where u.id = p.id;

-- ============ Helpers de permisos ============
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin')
$$;

-- Cierre efectivo: la fecha que puso el admin o la largada de la primera carrera, lo que pase antes
create or replace function public.season_close_at(s int)
returns timestamptz language sql stable security definer set search_path = public as $$
  select least(
    (select enrollment_close_date from public.seasons where year = s),
    (select min(date_start) from public.races where season = s and status <> 'cancelada')
  )
$$;

-- ¿La temporada acepta cambios de predicciones? Lo decide el reloj del servidor.
create or replace function public.season_open(s int)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.seasons where year = s and status in ('pretemporada', 'inscripciones'))
    and coalesce(now() < public.season_close_at(s), true)
$$;

-- Participaciones confirmadas por un admin, visibles para todos (borrador, pendiente y rechazada solo las ve el admin)
create or replace function public.public_enrollments(p_season int)
returns table (user_id uuid, status text, confirmed_at timestamptz)
language sql stable security definer set search_path = public as $$
  select e.user_id, e.status, e.confirmed_at from public.enrollments e
  where e.season = p_season and e.status = 'confirmada'
$$;

-- ============ Row Level Security ============
alter table public.profiles enable row level security;
alter table public.seasons enable row level security;
alter table public.enrollments enable row level security;
alter table public.rule_configs enable row level security;
alter table public.races enable row level security;
alter table public.drivers enable row level security;
alter table public.teams enable row level security;
alter table public.results enable row level security;
alter table public.standings enable row level security;
alter table public.standing_corrections enable row level security;
alter table public.season_predictions enable row level security;
alter table public.prode_standings enable row level security;
alter table public.standing_history enable row level security;
alter table public.sync_state enable row level security;
alter table public.audit_logs enable row level security;

-- Lectura pública (visitantes anónimos incluidos). La escritura pasa por las Edge Functions.
do $$
declare t text;
begin
  foreach t in array array['profiles','seasons','rule_configs','races','drivers','teams','results','standings',
                           'prode_standings','standing_history','sync_state'] loop
    execute format('drop policy if exists "lectura publica" on public.%I', t);
    execute format('create policy "lectura publica" on public.%I for select to anon, authenticated using (true)', t);
  end loop;
end $$;

-- Políticas viejas (versión anterior del prode)
drop policy if exists "perfiles visibles" on public.profiles;
drop policy if exists "leer carreras" on public.races;
drop policy if exists "leer pilotos" on public.drivers;
drop policy if exists "leer resultados" on public.results;
drop policy if exists "leer campeonato" on public.standings;
drop policy if exists "ver predicciones de temporada" on public.season_predictions;
drop policy if exists "cargar mi prediccion de temporada" on public.season_predictions;
drop policy if exists "cambiar mi prediccion de temporada" on public.season_predictions;

-- Perfil: cada uno edita el suyo (el admin, cualquiera). El rol no se puede tocar desde la web.
drop policy if exists "editar mi perfil" on public.profiles;
create policy "editar mi perfil" on public.profiles for update to authenticated
  using (id = auth.uid() or public.is_admin()) with check (id = auth.uid() or public.is_admin());

drop policy if exists "ver inscripciones" on public.enrollments;
create policy "ver inscripciones" on public.enrollments for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

-- Predicciones: la tuya siempre; las de los demás cuando cierran las inscripciones. Se escriben solo por la función prode.
drop policy if exists "ver predicciones" on public.season_predictions;
create policy "ver predicciones" on public.season_predictions for select to anon, authenticated
  using (user_id = auth.uid() or public.is_admin() or not public.season_open(season));

drop policy if exists "admin ve auditoria" on public.audit_logs;
create policy "admin ve auditoria" on public.audit_logs for select to authenticated using (public.is_admin());
drop policy if exists "admin ve correcciones" on public.standing_corrections;
create policy "admin ve correcciones" on public.standing_corrections for select to authenticated using (public.is_admin());

-- ============ Permisos ============
grant usage on schema public to anon, authenticated, service_role;
revoke insert, update, delete on all tables in schema public from anon, authenticated;
grant select on public.profiles, public.seasons, public.rule_configs, public.races, public.drivers, public.teams,
  public.results, public.standings, public.prode_standings, public.standing_history, public.sync_state,
  public.season_predictions to anon, authenticated;
grant select on public.enrollments, public.audit_logs, public.standing_corrections to authenticated;
grant update (display_name, avatar_url, favorite_team, favorite_driver, tagline, bio, chart_color, race_number, theme)
  on public.profiles to authenticated;
grant all on all tables in schema public to service_role;

-- ============ Salón de la fama ============
create table if not exists public.hall_champions (
  year int primary key check (year between 1990 and 2100),
  champion text not null check (char_length(trim(champion)) between 1 and 40),
  photo_path text,
  focus_x numeric not null default 50 check (focus_x between 0 and 100),
  focus_y numeric not null default 50 check (focus_y between 0 and 100),
  zoom numeric not null default 1 check (zoom between 1 and 3),
  updated_at timestamptz not null default now()
);
alter table public.hall_champions enable row level security;
drop policy if exists "lectura campeones" on public.hall_champions;
create policy "lectura campeones" on public.hall_champions for select to anon, authenticated using (true);
drop policy if exists "admin crea campeones" on public.hall_champions;
create policy "admin crea campeones" on public.hall_champions for insert to authenticated with check (public.is_admin());
drop policy if exists "admin edita campeones" on public.hall_champions;
create policy "admin edita campeones" on public.hall_champions for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "admin borra campeones" on public.hall_champions;
create policy "admin borra campeones" on public.hall_champions for delete to authenticated using (public.is_admin());
grant select on public.hall_champions to anon, authenticated;
grant insert, update, delete on public.hall_champions to authenticated;
grant all on public.hall_champions to service_role;
insert into public.hall_champions (year, champion) values
  (2026, 'Ferra'), (2025, 'Piña'), (2024, 'Juampi'), (2023, 'Churri')
on conflict (year) do nothing;

alter table public.hall_champions add column if not exists team_name text;
alter table public.hall_champions add column if not exists points int;
alter table public.hall_champions add column if not exists finish_position int;

-- Un título por cuenta y año. Varias cuentas en el mismo año = campeonato compartido.
-- Solo un administrador puede escribir. La corona vigente es el año más reciente de esta tabla.
create table if not exists public.champion_links (
  year int not null references public.hall_champions (year) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (year, user_id)
);
alter table public.champion_links enable row level security;
drop policy if exists "lectura titulos" on public.champion_links;
create policy "lectura titulos" on public.champion_links for select to anon, authenticated using (true);
drop policy if exists "admin escribe titulos" on public.champion_links;
create policy "admin escribe titulos" on public.champion_links for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
grant select on public.champion_links to anon, authenticated;
grant insert, update, delete on public.champion_links to authenticated;
grant all on public.champion_links to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('champions', 'champions', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists "champions lectura" on storage.objects;
create policy "champions lectura" on storage.objects for select to anon, authenticated using (bucket_id = 'champions');
drop policy if exists "champions subir" on storage.objects;
create policy "champions subir" on storage.objects for insert to authenticated with check (bucket_id = 'champions' and public.is_admin());
drop policy if exists "champions cambiar" on storage.objects;
create policy "champions cambiar" on storage.objects for update to authenticated using (bucket_id = 'champions' and public.is_admin());
drop policy if exists "champions borrar" on storage.objects;
create policy "champions borrar" on storage.objects for delete to authenticated using (bucket_id = 'champions' and public.is_admin());
-- Consenso del Paddock: solo inscripciones confirmadas, y solo cuando la temporada ya cerró.
-- Mientras está abierta devuelve cero filas, también para un admin, para que el grupo no se copie.
create or replace function public.paddock_board(p_season int)
returns table (user_id uuid, drivers jsonb, teams jsonb)
language sql stable security definer set search_path = public as $$
  select sp.user_id, sp.drivers, sp.teams
  from public.season_predictions sp
  join public.enrollments e on e.user_id = sp.user_id and e.season = sp.season
  where sp.season = p_season
    and e.status = 'confirmada'
    and not public.season_open(p_season)
$$;

-- Predicciones confirmadas para el cara a cara. Se pueden leer aunque las inscripciones sigan abiertas.
create or replace function public.h2h_board(p_season int)
returns table (user_id uuid, drivers jsonb, teams jsonb)
language sql stable security definer set search_path = public as $$
  select sp.user_id, sp.drivers, sp.teams
  from public.season_predictions sp
  join public.enrollments e on e.user_id = sp.user_id and e.season = sp.season
  where sp.season = p_season
    and e.status = 'confirmada'
$$;

grant execute on function public.is_admin(), public.season_open(int), public.season_close_at(int), public.public_enrollments(int), public.paddock_board(int), public.h2h_board(int)
  to anon, authenticated, service_role;

-- El administrador cierra los puntos de las últimas carreras sin tocar el puntaje real.
create or replace function public.set_conceal_finale(p_year int, p_on boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'Solo el administrador puede ocultar el cierre.';
  end if;
  update public.seasons set conceal_finale = coalesce(p_on, false) where year = p_year;
  if not found then
    raise exception 'La temporada no existe.';
  end if;
end;
$$;

revoke all on function public.set_conceal_finale(int, boolean) from public, anon;
grant execute on function public.set_conceal_finale(int, boolean) to authenticated, service_role;

-- El administrador saca cuentas de prueba de la lista para asignar trofeos. El resto del sitio no cambia.
create or replace function public.set_trophy_hidden(p_user uuid, p_on boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'Solo el administrador puede ocultar cuentas de la lista de trofeos.';
  end if;
  update public.profiles set trophy_hidden = coalesce(p_on, false) where id = p_user;
  if not found then
    raise exception 'Esa cuenta no existe.';
  end if;
end;
$$;

revoke all on function public.set_trophy_hidden(uuid, boolean) from public, anon;
grant execute on function public.set_trophy_hidden(uuid, boolean) to authenticated, service_role;

-- ============ Fotos de perfil (Storage) ============
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 2097152, array['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "avatars lectura" on storage.objects;
create policy "avatars lectura" on storage.objects for select to anon, authenticated using (bucket_id = 'avatars');
drop policy if exists "avatars subir" on storage.objects;
create policy "avatars subir" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "avatars cambiar" on storage.objects;
create policy "avatars cambiar" on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "avatars borrar" on storage.objects;
create policy "avatars borrar" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- ============ Limpieza de la versión por carrera ============
drop table if exists public.predictions;
drop function if exists public.season_prediction_count(int);
drop function if exists public.prediction_counts(int);
drop function if exists public.race_open(int);
delete from public.races where kind = 'Sprint';

-- ============ Datos iniciales: temporada 2027 ============
insert into public.seasons (year, name, status, is_active)
values (2027, 'Temporada 2027', 'inscripciones', true)
on conflict (year) do nothing;
insert into public.rule_configs (season) values (2027) on conflict do nothing;
insert into public.sync_state (season) values (2027) on conflict do nothing;

-- ============ Diario ============
create table if not exists public.news_desk (
  season int primary key references public.seasons(year) on delete cascade,
  tone text not null default 'equilibrado' check (tone in ('tradicional', 'equilibrado', 'dramatico', 'brainrot')),
  variant int not null default 0 check (variant between 0 and 999),
  phrases jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);
create table if not exists public.news_edits (
  season int not null references public.seasons(year) on delete cascade,
  story_id text not null check (char_length(story_id) between 1 and 80),
  headline text not null check (char_length(headline) between 1 and 140),
  body text not null check (char_length(body) between 1 and 1200),
  primary key (season, story_id)
);
alter table public.news_desk enable row level security;
alter table public.news_edits enable row level security;
drop policy if exists "leer redaccion" on public.news_desk;
create policy "leer redaccion" on public.news_desk for select to anon, authenticated using (true);
drop policy if exists "admin escribe redaccion" on public.news_desk;
create policy "admin escribe redaccion" on public.news_desk for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "leer notas editadas" on public.news_edits;
create policy "leer notas editadas" on public.news_edits for select to anon, authenticated using (true);
drop policy if exists "admin edita notas" on public.news_edits;
create policy "admin edita notas" on public.news_edits for all to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on public.news_desk, public.news_edits from public, anon, authenticated;
grant select on public.news_desk, public.news_edits to anon, authenticated;
grant insert, update, delete on public.news_desk, public.news_edits to authenticated;
grant all on public.news_desk, public.news_edits to service_role;

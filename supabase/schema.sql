-- Halde Dublaj — Supabase şeması
-- Bu dosya tekrar çalıştırılabilir; mevcut tablolara dokunmaz.

create table if not exists public.catalog_clips (
  id text primary key,
  title text not null,
  category text not null,
  description text not null default '',
  video_url text not null,
  background_url text,
  cover_url text not null,
  duration double precision not null,
  difficulty text not null,
  lines jsonb not null default '[]'::jsonb,
  origin text not null default 'kullanici',
  credit text,
  segment_count integer,
  speaker_count integer,
  analyzed_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.dub_rooms (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z2-9]{6}$'),
  clip_id text,
  password_hash text,
  password_salt text,
  failed_attempts integer not null default 0,
  locked_until timestamptz,
  max_members integer not null default 4 check (max_members between 1 and 8),
  started_at timestamptz,
  merged_at timestamptz,
  expires_at timestamptz not null default (now() + interval '24 hours'),
  created_at timestamptz not null default now()
);

create index if not exists dub_rooms_expires_at_idx on public.dub_rooms (expires_at);

create table if not exists public.dub_room_members (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.dub_rooms(id) on delete cascade,
  name text not null,
  characters text[] not null default '{}',
  ready boolean not null default false,
  token_hash text not null,
  joined_at timestamptz not null default now()
);

create index if not exists dub_room_members_room_idx on public.dub_room_members (room_id, joined_at);
create unique index if not exists dub_room_members_token_idx on public.dub_room_members (room_id, token_hash);

create table if not exists public.dub_room_takes (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.dub_rooms(id) on delete cascade,
  member_id uuid not null references public.dub_room_members(id) on delete cascade,
  line_id text not null,
  start_offset double precision not null default 0,
  storage_path text not null,
  mime_type text not null default 'audio/webm',
  created_at timestamptz not null default now(),
  unique (room_id, line_id)
);

create index if not exists dub_room_takes_member_idx on public.dub_room_takes (member_id);

-- Odaya katılma: kapasite ve süre kontrolünü kilit altında yapar.
create or replace function public.dub_join_room(p_room uuid, p_token_hash text, p_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room public.dub_rooms%rowtype;
  v_count integer;
  v_id uuid;
begin
  select * into v_room from public.dub_rooms where id = p_room for update;
  if not found then
    raise exception 'room_not_found';
  end if;
  if v_room.expires_at <= now() then
    raise exception 'room_expired';
  end if;
  if v_room.started_at is not null then
    raise exception 'room_started';
  end if;
  -- Dublaj başlayana kadar oda sahibinin seçtiği kişi sayısına kadar katılım olur.
  select count(*) into v_count from public.dub_room_members where room_id = p_room;
  if v_count >= v_room.max_members then
    raise exception 'room_full';
  end if;
  if exists (
    select 1 from public.dub_room_members where room_id = p_room and token_hash = p_token_hash
  ) then
    raise exception 'token_exists';
  end if;
  insert into public.dub_room_members (room_id, name, token_hash)
  values (p_room, p_name, p_token_hash)
  returning id into v_id;
  return v_id;
end;
$$;

-- Karakter seçimi: aynı odada başkasının aldığı karakteri vermez.
create or replace function public.dub_claim_characters(p_member uuid, p_characters text[])
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room uuid;
  v_clean text[];
  v_taken boolean;
begin
  select room_id into v_room from public.dub_room_members where id = p_member;
  if v_room is null then
    return false;
  end if;
  perform 1 from public.dub_rooms where id = v_room for update;
  select coalesce(array_agg(distinct c), '{}'::text[])
    into v_clean
    from unnest(coalesce(p_characters, '{}'::text[])) as c
    where c is not null and length(c) between 1 and 120;
  if cardinality(v_clean) = 0 then
    return false;
  end if;
  select exists (
    select 1 from public.dub_room_members m
    where m.room_id = v_room and m.id <> p_member and m.characters && v_clean
  ) into v_taken;
  if v_taken then
    return false;
  end if;
  update public.dub_room_members
    set characters = v_clean, ready = false
    where id = p_member;
  return true;
end;
$$;

-- Tablolar yalnızca sunucu tarafından (service_role) kullanılır; tarayıcı rolleri için tamamen kapalıdır.
alter table public.catalog_clips enable row level security;
alter table public.dub_rooms enable row level security;
alter table public.dub_room_members enable row level security;
alter table public.dub_room_takes enable row level security;

revoke all on table public.catalog_clips, public.dub_rooms, public.dub_room_members, public.dub_room_takes
  from public, anon, authenticated;

grant select, insert, update, delete on table
  public.catalog_clips, public.dub_rooms, public.dub_room_members, public.dub_room_takes
  to service_role;

revoke all on function public.dub_join_room(uuid, text, text) from public, anon, authenticated;
revoke all on function public.dub_claim_characters(uuid, text[]) from public, anon, authenticated;

grant execute on function public.dub_join_room(uuid, text, text) to service_role;
grant execute on function public.dub_claim_characters(uuid, text[]) to service_role;

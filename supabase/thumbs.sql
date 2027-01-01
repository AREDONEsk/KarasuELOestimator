-- Player thumbs (thumbs.js): the whole database. Paste it into Supabase > SQL Editor and press Run. Running it again is safe.
-- The extension's public key can call the three functions in "public" below and nothing else: the tables are in a schema the API
-- doesn't show. What is kept: a scrambled random ID of the voter's browser (never their Steam ID), the public Steam ID voted on, up or
-- down, the match and the time. Scrambled IP addresses, for the limits, are deleted after a day.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists private.votes (
  voter bytea not null, target text not null, up boolean not null, match_id uuid not null, at timestamptz not null default now(),
  primary key (voter, target)
);
create index if not exists votes_target on private.votes (target);
create index if not exists votes_match on private.votes (match_id);
create table if not exists private.recent (ip bytea not null, voter bytea not null, target text not null, at timestamptz not null default now(), primary key (ip, voter, target));
create index if not exists recent_at on private.recent (at);
create table if not exists private.removed (target text primary key, at timestamptz not null default now());
create table if not exists private.salt (one boolean primary key default true check (one), v text not null);
insert into private.salt (v) values (gen_random_uuid()::text || gen_random_uuid()::text) on conflict do nothing;
alter table private.votes enable row level security;
alter table private.recent enable row level security;
alter table private.removed enable row level security;
alter table private.salt enable row level security;

create or replace function private.hash(p text) returns bytea language sql stable set search_path = '' as
$$ select sha256(convert_to((select v from private.salt) || p, 'UTF8')) $$;

-- Thumbs up are always told. Thumbs down only when they are the majority of at least 5 votes; until then the answer has no "down"
-- at all, so nobody can read it from the API either.
create or replace function public.thumbs_get(p_voter uuid, p_ids text[])
returns table (id text, up int, down int, mine int) language sql stable security definer set search_path = '' as $$
  select i.id, coalesce(s.u, 0), case when s.d > s.u and s.u + s.d >= 5 then s.d end, coalesce(m.v, 0)
  from (select distinct x as id from unnest(p_ids[1:20]) x) i
  left join lateral (select count(*) filter (where v.up)::int u, count(*) filter (where not v.up)::int d from private.votes v where v.target = i.id) s on true
  left join lateral (select case when v.up then 1 else -1 end v from private.votes v where p_voter is not null and v.target = i.id and v.voter = private.hash(p_voter::text)) m on true
  where i.id ~ '^7656119[0-9]{10}$' and not exists (select 1 from private.removed r where r.target = i.id)
$$;

-- p_vote: 1 up, -1 down, 0 takes the vote back. Answers 'ok', 'limit' or 'removed'.
create or replace function public.thumbs_vote(p_voter uuid, p_match uuid, p_target text, p_vote int)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare
  me bytea; addr text; ip_h bytea;
  hdr json := nullif(current_setting('request.headers', true), '')::json;
begin
  if p_voter is null or p_match is null or p_target is null or p_target !~ '^7656119[0-9]{10}$' or p_vote is null or p_vote not in (-1, 0, 1) then
    raise exception 'bad vote' using errcode = '22023';
  end if;
  me := private.hash(p_voter::text);
  if p_vote = 0 then delete from private.votes where voter = me and target = p_target; return 'ok'; end if;
  if exists (select 1 from private.removed where target = p_target) then return 'removed'; end if;
  -- One vote at a time, so many sent at once can't slip past the limits.
  perform pg_advisory_xact_lock(7461);
  -- A match has 10 players: at most 10 voters, and 9 others to vote on.
  if (select count(*) from private.votes where voter = me and match_id = p_match and target <> p_target) >= 9
    or (select count(distinct voter) from private.votes where match_id = p_match and voter <> me) >= 10 then return 'limit'; end if;
  delete from private.recent where at < now() - interval '1 day';
  addr := coalesce(hdr->>'cf-connecting-ip', split_part(hdr->>'x-forwarded-for', ',', 1));
  if addr <> '' then
    -- From one internet connection, in a day: at most 2 browsers on the same player, and 200 votes.
    ip_h := private.hash('ip' || addr);
    if (select count(*) from private.recent r where r.ip = ip_h and r.target = p_target and r.voter <> me) >= 2
      or (select count(*) from private.recent r where r.ip = ip_h and not (r.voter = me and r.target = p_target)) >= 200 then return 'limit'; end if;
    insert into private.recent (ip, voter, target) values (ip_h, me, p_target) on conflict do nothing;
  end if;
  insert into private.votes as v (voter, target, up, match_id) values (me, p_target, p_vote = 1, p_match)
  on conflict (voter, target) do update set up = excluded.up, match_id = excluded.match_id, at = now();
  return 'ok';
end $$;

-- "Delete my votes" in the popup.
create or replace function public.thumbs_forget(p_voter uuid) returns int language plpgsql volatile security definer set search_path = '' as $$
declare n int; me bytea := private.hash(p_voter::text);
begin
  delete from private.recent where voter = me;
  delete from private.votes where voter = me;
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on all functions in schema private from public, anon, authenticated;
revoke all on function public.thumbs_get(uuid, text[]), public.thumbs_vote(uuid, uuid, text, int), public.thumbs_forget(uuid) from public;
grant execute on function public.thumbs_get(uuid, text[]), public.thumbs_vote(uuid, uuid, text, int), public.thumbs_forget(uuid) to anon;

-- A player asks to be taken out: deletes their thumbs and refuses new ones.
--   select private.remove_player('76561198000000000');
create or replace function private.remove_player(p_target text) returns void language sql volatile set search_path = '' as $$
  insert into private.removed (target) values (p_target) on conflict do nothing;
  delete from private.recent where target = p_target;
  delete from private.votes where target = p_target;
$$;
revoke all on function private.remove_player(text) from public, anon, authenticated;

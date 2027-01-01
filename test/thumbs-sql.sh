#!/bin/bash
# supabase/thumbs.sql on a throwaway local Postgres, called as Supabase's "anon" role. Usage: bash test/thumbs-sql.sh
set -euo pipefail
here=$(cd "$(dirname "$0")/.." && pwd); bin=$(ls -d /usr/lib/postgresql/*/bin | tail -1); d=$(mktemp -d); chmod 755 "$d"; mkdir "$d/db"
run() { if [ "$(id -u)" = 0 ]; then runuser -u postgres -- "$@"; else "$@"; fi; }
[ "$(id -u)" = 0 ] && chown postgres "$d/db"
trap 'run "$bin/pg_ctl" -D "$d/db" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$d"' EXIT
run "$bin/initdb" -D "$d/db" -A trust -U postgres >/dev/null
run "$bin/pg_ctl" -D "$d/db" -o "-k $d/db -c listen_addresses=" -l "$d/db/log" -w start >/dev/null
q() { psql -h "$d/db" -U postgres -qAtX -v ON_ERROR_STOP=1 "$@"; }
q -c "create role anon; create role authenticated"
cat "$here/supabase/thumbs.sql" | q; cat "$here/supabase/thumbs.sql" | q 2>/dev/null # twice: running it again is safe
q <<'S'
create function u(n int) returns uuid language sql immutable as $$ select ('00000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
create function s(n int) returns text language sql immutable as $$ select '7656119' || lpad(n::text, 10, '0') $$;
create function ip(a text) returns void language sql as $$ select set_config('request.headers', json_build_object('cf-connecting-ip', a)::text, false) $$;
create function eq(what text, got anyelement, want anyelement) returns void language plpgsql as $$ begin if got is distinct from want then raise exception '%: got %, want %', what, got, want; end if; end $$;
grant execute on all functions in schema public to anon;
set role anon;
do $$ declare r record; i int; begin
  perform ip('1.1.1.1');
  perform eq('vote', thumbs_vote(u(1), u(900), s(1), -1), 'ok');
  select * into r from thumbs_get(u(1), array[s(1)]);
  perform eq('own down is told to its voter', r.mine, -1); perform eq('down hidden', r.down, null); perform eq('no up', r.up, 0);
  for i in 2..4 loop perform ip('1.1.1.' || i); perform eq('v', thumbs_vote(u(i), u(900), s(1), case when i < 4 then -1 else 1 end), 'ok'); end loop;
  select * into r from thumbs_get(null, array[s(1)]);
  perform eq('3 down of 4: still hidden', r.down, null); perform eq('1 up shown', r.up, 1); perform eq('nobody asked', r.mine, 0);
  perform ip('1.1.1.5'); perform thumbs_vote(u(5), u(900), s(1), 1);
  select * into r from thumbs_get(null, array[s(1)]); perform eq('3 of 5: shown', r.down, 3);
  perform ip('1.1.1.6'); perform thumbs_vote(u(6), u(900), s(1), 1);
  select * into r from thumbs_get(null, array[s(1)]); perform eq('3 of 6, a tie: hidden', r.down, null); perform eq('3 up', r.up, 3);
  perform ip('1.1.1.1'); perform thumbs_vote(u(1), u(901), s(1), 1);
  select * into r from thumbs_get(u(1), array[s(1)]); perform eq('changed, not added', r.up, 4); perform eq('mine', r.mine, 1);
  perform thumbs_vote(u(1), u(901), s(1), 0);
  select * into r from thumbs_get(u(1), array[s(1)]); perform eq('taken back', r.up, 3); perform eq('mine gone', r.mine, 0);
  perform ip('2.2.2.2');
  for i in 1..9 loop perform eq('9 others', thumbs_vote(u(20), u(902), s(100 + i), 1), 'ok'); end loop;
  perform eq('a 10th', thumbs_vote(u(20), u(902), s(110), 1), 'limit');
  perform eq('same connection, 2nd browser', thumbs_vote(u(21), u(903), s(101), 1), 'ok');
  perform eq('3rd browser', thumbs_vote(u(22), u(904), s(101), 1), 'limit');
  for i in 1..10 loop perform ip('3.3.3.' || i); perform eq('10 voters', thumbs_vote(u(30 + i), u(905), s(200), 1), 'ok'); end loop;
  perform ip('3.3.3.11'); perform eq('an 11th voter', thumbs_vote(u(41), u(905), s(200), 1), 'limit');
  perform eq('forget', thumbs_forget(u(20)), 9);
  perform eq('not a Steam ID', (select count(*)::int from thumbs_get(null, array['1', 'x', s(1)])), 1);
  begin perform thumbs_vote(u(1), u(1), 'x', 1); raise exception 'took a bad ID'; exception when invalid_parameter_value then null; end;
  begin execute 'select count(*) from private.votes'; raise exception 'anon reads votes'; exception when insufficient_privilege then null; end;
  begin execute 'select private.remove_player(''x'')'; raise exception 'anon removes'; exception when insufficient_privilege then null; end;
end $$;
set request.headers = '';
select eq('no headers', thumbs_vote(u(50), u(906), s(300), 1), 'ok');
reset role;
select private.remove_player(s(1));
set role anon;
select eq('removed', thumbs_vote(u(7), u(907), s(1), 1), 'removed');
select eq('removed: no score', (select count(*)::int from thumbs_get(null, array[s(1)])), 0);
S
echo "thumbs.sql: all good"

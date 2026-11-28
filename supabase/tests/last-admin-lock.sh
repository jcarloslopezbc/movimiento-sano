#!/usr/bin/env bash
# Two admins step down at the same time: set_role must let only one of them go, so the
# project keeps one admin (odd/tasks/e1-roles.md L11, L16). pgTAP runs in one session and
# cannot prove the row lock, so this runs two psql sessions against local Supabase.
# The second session starts only once the first holds the lock, and must be seen waiting
# on it, so the result does not depend on timing.
# Needs a database with no admins (CI runs it right after `supabase test db`).
set -euo pipefail

DB_CONTAINER="${SUPABASE_DB_CONTAINER:-supabase_db_movimiento-sano}"
ADMIN_A="00000000-0000-0000-0000-0000000000f1"
ADMIN_B="00000000-0000-0000-0000-0000000000f2"

psql_db() {
  docker exec -i "$DB_CONTAINER" psql -U postgres -tA -v ON_ERROR_STOP=1 "$@"
}

out_a="$(mktemp)"
out_b="$(mktemp)"
cleanup() {
  rm -f "$out_a" "$out_b"
  psql_db -c "delete from auth.users where id in ('$ADMIN_A', '$ADMIN_B');" >/dev/null
}
trap cleanup EXIT

if [ "$(psql_db -c "select count(*) from public.profiles where role = 'admin';")" != "0" ]; then
  echo "::error::last-admin-lock needs a database with no admins"
  exit 1
fi

psql_db -v a="$ADMIN_A" -v b="$ADMIN_B" >/dev/null <<'SQL'
insert into auth.users (id, email) values
  (:'a', 'lock-a@test.local'), (:'b', 'lock-b@test.local');
update public.profiles set role = 'admin' where user_id in (:'a', :'b');
SQL

# An admin demotes themselves inside a transaction that stays open for a moment.
# The session is tagged (application_name) so pg_stat_activity can find it.
step_down() {
  docker exec -i -e PGAPPNAME="$2" "$DB_CONTAINER" \
    psql -U postgres -tA -v ON_ERROR_STOP=1 -v sub="$1" <<'SQL'
begin;
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'sub', 'role', 'authenticated')::text, true);
select public.set_role(:'sub', 'coach');
select pg_sleep(3);
commit;
SQL
}

# Polls pg_stat_activity until the condition holds for the tagged session (10 s at most).
wait_for() {
  for _ in $(seq 1 100); do
    if [ "$(psql_db -c "select count(*) from pg_stat_activity where application_name = '$1' and $2;")" != "0" ]; then
      return 0
    fi
    sleep 0.1
  done
  return 1
}

step_down "$ADMIN_A" lock-a >"$out_a" 2>&1 &
pid_a=$!
if ! wait_for lock-a "query like '%pg_sleep%'"; then
  echo "::error::the first admin never reached pg_sleep"
  cat "$out_a"
  exit 1
fi

step_down "$ADMIN_B" lock-b >"$out_b" 2>&1 &
pid_b=$!
b_waited=no
if wait_for lock-b "wait_event_type = 'Lock'"; then
  b_waited=yes
fi

status_a=0
wait "$pid_a" || status_a=$?
status_b=0
wait "$pid_b" || status_b=$?

admins="$(psql_db -c "select count(*) from public.profiles where role = 'admin' and user_id in ('$ADMIN_A', '$ADMIN_B');")"

echo "first admin: exit $status_a; second admin: exit $status_b, waited on the lock: $b_waited; admins left: $admins"
if [ "$status_a" -ne 0 ] || [ "$status_b" -eq 0 ] || [ "$admins" != "1" ] || [ "$b_waited" != "yes" ] \
  || ! grep -q "the last admin cannot lose the admin role" "$out_b"; then
  echo "::error::set_role did not keep the last admin while two admins stepped down at once"
  cat "$out_a" "$out_b"
  exit 1
fi
echo "ok: the second admin waited for the lock and was refused"

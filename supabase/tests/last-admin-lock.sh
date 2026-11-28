#!/usr/bin/env bash
# Two admins step down at the same time: set_role must let only one of them go, so the
# project keeps one admin (odd/tasks/e1-roles.md L11, L16). pgTAP runs in one session and
# cannot prove the row lock, so this runs psql sessions against local Supabase.
# The result does not depend on timing: the first admin keeps its transaction (and the row
# lock) open until a controller session lets it finish, and the controller is released
# only after the second admin is seen waiting on the lock.
# Needs a database with no admins (CI runs it right after `supabase test db`).
set -euo pipefail

DB_CONTAINER="${SUPABASE_DB_CONTAINER:-supabase_db_movimiento-sano}"
ADMIN_A="00000000-0000-0000-0000-0000000000f1"
ADMIN_B="00000000-0000-0000-0000-0000000000f2"
# Advisory lock key the controller holds while the first admin's transaction stays open.
HOLD_KEY=4242

if ! docker inspect --format '{{.State.Running}}' "$DB_CONTAINER" 2>/dev/null | grep -qx true; then
  echo "::error::database container \"$DB_CONTAINER\" is not running (start local Supabase, or set SUPABASE_DB_CONTAINER)"
  exit 1
fi

psql_db() {
  docker exec -i "$DB_CONTAINER" psql -U postgres -tA -v ON_ERROR_STOP=1 "$@"
}

out_a="$(mktemp)"
out_b="$(mktemp)"
out_hold="$(mktemp)"
pid_hold=""
cleanup() {
  psql_db -c "select pg_terminate_backend(pid) from pg_stat_activity where application_name like 'lock-%';" >/dev/null || true
  if [ -n "$pid_hold" ]; then wait "$pid_hold" 2>/dev/null || true; fi
  rm -f "$out_a" "$out_b" "$out_hold"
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

fail() {
  echo "::error::$1"
  cat "$out_hold" "$out_a" "$out_b"
  exit 1
}

# Controller: holds the advisory lock until the script terminates it (60 s at most).
docker exec -i -e PGAPPNAME=lock-hold "$DB_CONTAINER" \
  psql -U postgres -tA -v ON_ERROR_STOP=1 -v key="$HOLD_KEY" >"$out_hold" 2>&1 <<'SQL' &
select pg_advisory_lock(:key);
select pg_sleep(60);
SQL
pid_hold=$!
wait_for lock-hold "query like '%pg_sleep%'" || fail "the controller session never took the advisory lock"

# An admin demotes themselves. With hold=on the transaction then waits on the controller's
# advisory lock, so the row lock taken by set_role stays held until the script releases it.
step_down() {
  docker exec -i -e PGAPPNAME="$2" "$DB_CONTAINER" \
    psql -U postgres -tA -v ON_ERROR_STOP=1 -v sub="$1" -v hold="$3" -v key="$HOLD_KEY" <<'SQL'
begin;
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'sub', 'role', 'authenticated')::text, true);
select public.set_role(:'sub', 'coach');
\if :hold
reset role;
select pg_advisory_xact_lock(:key);
\endif
commit;
SQL
}

step_down "$ADMIN_A" lock-a on >"$out_a" 2>&1 &
pid_a=$!
wait_for lock-a "wait_event_type = 'Lock' and wait_event = 'advisory'" \
  || fail "the first admin never reached the hold point after set_role"

step_down "$ADMIN_B" lock-b off >"$out_b" 2>&1 &
pid_b=$!
b_waited=no
if wait_for lock-b "wait_event_type = 'Lock'"; then
  b_waited=yes
fi

# Let the first admin commit; the second one then resumes and runs the last-admin check.
psql_db -c "select pg_terminate_backend(pid) from pg_stat_activity where application_name = 'lock-hold';" >/dev/null

status_a=0
wait "$pid_a" || status_a=$?
status_b=0
wait "$pid_b" || status_b=$?

admins="$(psql_db -c "select count(*) from public.profiles where role = 'admin' and user_id in ('$ADMIN_A', '$ADMIN_B');")"

echo "first admin: exit $status_a; second admin: exit $status_b, waited on the lock: $b_waited; admins left: $admins"
if [ "$status_a" -ne 0 ] || [ "$status_b" -eq 0 ] || [ "$admins" != "1" ] || [ "$b_waited" != "yes" ] \
  || ! grep -q "the last admin cannot lose the admin role" "$out_b"; then
  fail "set_role did not keep the last admin while two admins stepped down at once"
fi
echo "ok: the second admin waited for the lock and was refused"

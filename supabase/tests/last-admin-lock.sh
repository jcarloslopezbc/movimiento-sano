#!/usr/bin/env bash
# Two admins step down at the same time: set_role must let only one of them go, so the
# project keeps one admin (odd/tasks/e1-roles.md L11, L16). pgTAP runs in one session and
# cannot prove the row lock, so this runs two psql sessions against local Supabase.
# Needs a database with no admins (CI runs it right after `supabase test db`).
set -euo pipefail

DB_CONTAINER="${SUPABASE_DB_CONTAINER:-supabase_db_movimiento-sano}"
ADMIN_A="00000000-0000-0000-0000-0000000000f1"
ADMIN_B="00000000-0000-0000-0000-0000000000f2"

psql_db() {
  docker exec -i "$DB_CONTAINER" psql -U postgres -tA -v ON_ERROR_STOP=1 "$@"
}

cleanup() {
  psql_db -c "delete from auth.users where id in ('$ADMIN_A', '$ADMIN_B');" >/dev/null
}
trap cleanup EXIT

if [ "$(psql_db -c "select count(*) from public.profiles where role = 'admin';")" != "0" ]; then
  echo "::error::last-admin-lock needs a database with no admins"
  exit 1
fi

psql_db >/dev/null <<SQL
insert into auth.users (id, email) values
  ('$ADMIN_A', 'lock-a@test.local'), ('$ADMIN_B', 'lock-b@test.local');
update public.profiles set role = 'admin' where user_id in ('$ADMIN_A', '$ADMIN_B');
SQL

# Each admin demotes themselves inside a transaction that stays open for a moment.
step_down() {
  psql_db <<SQL
begin;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "$1", "role": "authenticated"}', true);
select public.set_role('$1', 'coach');
select pg_sleep(3);
commit;
SQL
}

out_a="$(mktemp)"
out_b="$(mktemp)"
trap 'rm -f "$out_a" "$out_b"; cleanup' EXIT

step_down "$ADMIN_A" >"$out_a" 2>&1 &
pid_a=$!
sleep 1
status_b=0
step_down "$ADMIN_B" >"$out_b" 2>&1 || status_b=$?
status_a=0
wait "$pid_a" || status_a=$?

admins="$(psql_db -c "select count(*) from public.profiles where role = 'admin' and user_id in ('$ADMIN_A', '$ADMIN_B');")"

echo "first admin: exit $status_a; second admin: exit $status_b; admins left: $admins"
if [ "$status_a" -ne 0 ] || [ "$status_b" -eq 0 ] || [ "$admins" != "1" ] \
  || ! grep -q "the last admin cannot lose the admin role" "$out_b"; then
  echo "::error::set_role let both admins step down at once"
  cat "$out_a" "$out_b"
  exit 1
fi
echo "ok: the second admin waited for the lock and was refused"

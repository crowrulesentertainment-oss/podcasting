#!/usr/bin/env bash
set -euo pipefail
: "${PGPASSWORD:?PGPASSWORD must be set by disposable CI}"
export PGHOST="${PGHOST:-localhost}" PGPORT="${PGPORT:-5432}" PGUSER="${PGUSER:-postgres}" PGDATABASE="${PGDATABASE:-postgres}"
OWNER="15200000-0000-4000-8000-000000000001"
PLAYLIST="15210000-0000-4000-8000-000000000001"
AUTH="set role authenticated; select set_config('request.jwt.claim.sub','${OWNER}',false);"
psql -v ON_ERROR_STOP=1 -f supabase/tests/phase-3.152-stress-fixture.sql
call_op() {
 local op="$1" rev="$2" out="$3"
 psql -X -qAt -v ON_ERROR_STOP=1 -c "${AUTH} select phase3152.apply_operation('${op}','${PLAYLIST}',${rev});" > "${out}.raw" 2> "${out}.err" || return 1
 tail -n 1 "${out}.raw" > "${out}"
}
wait_workers() {
 local failed=0 pid
 for pid in "$@"; do
  wait "$pid" || failed=1
 done
 if [[ "$failed" == "1" ]]; then
  find /tmp -maxdepth 1 -type f -path '/tmp/phase3152-*.err' -size +0c -print -exec cat {} \;
  return 1
 fi
}
# Eight contention rounds: 16 independent sessions compete for each revision.
for round in $(seq 1 8); do
 rev="$round"
 pids=()
 for worker in $(seq 1 16); do
  op=$(printf '15220000-0000-4000-8000-%012d' "$((round*100+worker))")
  call_op "$op" "$rev" "/tmp/phase3152-r${round}-w${worker}.json" &
  pids+=("$!")
 done
 wait_workers "${pids[@]}"
 cat /tmp/phase3152-r${round}-w*.json > "/tmp/phase3152-r${round}-all.json"
 acks=$(grep -Eo '"status"[[:space:]]*:[[:space:]]*"acknowledged"' "/tmp/phase3152-r${round}-all.json" | wc -l | tr -d ' ')
 conflicts=$(grep -Eo '"status"[[:space:]]*:[[:space:]]*"conflict"' "/tmp/phase3152-r${round}-all.json" | wc -l | tr -d ' ')
 [[ "$acks" == "1" && "$conflicts" == "15" ]] || { echo "round $round: expected 1 ack/15 conflicts, got $acks/$conflicts"; exit 1; }
 actual=$(psql -X -qAt -c "select revision from phase3152.playlists where id='${PLAYLIST}';")
 [[ "$actual" == "$((round+1))" ]] || { echo "round $round revision mismatch: $actual"; exit 1; }
done
# Duplicate replay burst: 12 sessions, same operation/request, one ledger row.
DUP="15220000-0000-4000-8000-000000000900"
pids=()
for worker in $(seq 1 12); do
 call_op "$DUP" 9 "/tmp/phase3152-dup-${worker}.json" &
 pids+=("$!")
done
wait_workers "${pids[@]}"
for worker in $(seq 2 12); do cmp /tmp/phase3152-dup-1.json "/tmp/phase3152-dup-${worker}.json"; done
ledger=$(psql -X -qAt -c "select count(*) from phase3152.operations where operation_id='${DUP}';")
[[ "$ledger" == "1" ]] || { echo "duplicate burst ledger rows: $ledger"; exit 1; }
# Terminate a backend after its function call but before COMMIT.
INTERRUPTED="15220000-0000-4000-8000-000000000901"
PIDFILE=/tmp/phase3152-backend.pid
rm -f "$PIDFILE"
(PGOPTIONS="-c application_name=phase3152_interrupted" psql -X -qAt -v ON_ERROR_STOP=1 <<SQL
${AUTH}
begin;
select pg_backend_pid() \g $PIDFILE
select phase3152.apply_operation('${INTERRUPTED}','${PLAYLIST}',10);
select pg_sleep(20);
commit;
SQL
) >/tmp/phase3152-interrupted.out 2>&1 &
CLIENT=$!
for attempt in $(seq 1 100); do [[ -s "$PIDFILE" ]] && break; sleep 0.05; done
[[ -s "$PIDFILE" ]] || { echo "interrupted transaction backend PID was not captured"; kill "$CLIENT" || true; exit 1; }
BACKEND="$(cat "$PIDFILE")"
TERMINATED=$(psql -X -qAt -v ON_ERROR_STOP=1 -c "select pg_terminate_backend($BACKEND);")
[[ "$TERMINATED" == "t" ]] || { echo "could not terminate test backend $BACKEND"; exit 1; }
wait "$CLIENT" && { echo "terminated client unexpectedly committed"; exit 1; } || true
REV=$(psql -X -qAt -c "select revision from phase3152.playlists where id='${PLAYLIST}';")
LEDGER=$(psql -X -qAt -c "select count(*) from phase3152.operations where operation_id='${INTERRUPTED}';")
[[ "$REV" == "10" && "$LEDGER" == "0" ]] || { echo "interrupted transaction was not rolled back: revision=$REV ledger=$LEDGER"; exit 1; }
# Retrying the same stable operation ID after rollback must commit exactly once.
RETRY=$(call_op "$INTERRUPTED" 10 /tmp/phase3152-retry.json && cat /tmp/phase3152-retry.json)
printf '%s\n' "$RETRY" | grep -Eq '"status"[[:space:]]*:[[:space:]]*"acknowledged"' || { echo "retry after interrupted transaction did not acknowledge: $RETRY"; exit 1; }
REV=$(psql -X -qAt -c "select revision from phase3152.playlists where id='${PLAYLIST}';")
LEDGER=$(psql -X -qAt -c "select count(*) from phase3152.operations where operation_id='${INTERRUPTED}';")
[[ "$REV" == "11" && "$LEDGER" == "1" ]] || { echo "recovery retry invariant failed: revision=$REV ledger=$LEDGER"; exit 1; }
echo "Phase 3.152 passed: 8x16 contention rounds, 12-session idempotent replay, interrupted transaction rollback, and retry recovery."

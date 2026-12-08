#!/usr/bin/env bash
set -euo pipefail
: "${PGPASSWORD:?PGPASSWORD must be set by disposable CI}"
export PGHOST="${PGHOST:-localhost}" PGPORT="${PGPORT:-5432}" PGUSER="${PGUSER:-postgres}" PGDATABASE="${PGDATABASE:-postgres}"
OWNER="15200000-0000-4000-8000-000000000001"
PLAYLIST="15210000-0000-4000-8000-000000000001"
AUTH="set role authenticated; select set_config('request.jwt.claim.sub','${OWNER}',false);"
psql -v ON_ERROR_STOP=1 -f supabase/tests/phase-3.152-stress-fixture.sql
call_op() {
 local op="$1" rev="$2"
 psql -X -qAt -v ON_ERROR_STOP=1 -c "${AUTH} select phase3152.apply_operation('${op}','${PLAYLIST}',${rev});" | tail -n 1
}
# Eight contention rounds: 16 separate sessions compete for each revision.
for round in $(seq 1 8); do
 rev="$round"
 for worker in $(seq 1 16); do
  op=$(printf '15220000-0000-4000-8000-%012d' "$((round*100+worker))")
  call_op "$op" "$rev" > "/tmp/phase3152-r${round}-w${worker}.json" &
 done
 wait
 cat /tmp/phase3152-r${round}-w*.json > "/tmp/phase3152-r${round}-all.json"
 acks=$(grep -o '"status":"acknowledged"' "/tmp/phase3152-r${round}-all.json" | wc -l | tr -d ' ')
 conflicts=$(grep -o '"status":"conflict"' "/tmp/phase3152-r${round}-all.json" | wc -l | tr -d ' ')
 [[ "$acks" == "1" && "$conflicts" == "15" ]] || { echo "round $round: expected 1 ack/15 conflicts, got $acks/$conflicts"; exit 1; }
 actual=$(psql -X -qAt -c "select revision from phase3152.playlists where id='${PLAYLIST}';")
 [[ "$actual" == "$((round+1))" ]] || { echo "round $round revision mismatch: $actual"; exit 1; }
done
# Duplicate replay burst: 12 clients, same operation/request, one ledger row.
DUP="15220000-0000-4000-8000-000000000900"
for worker in $(seq 1 12); do call_op "$DUP" 9 > "/tmp/phase3152-dup-${worker}.json" & done
wait
for worker in $(seq 2 12); do cmp /tmp/phase3152-dup-1.json "/tmp/phase3152-dup-${worker}.json"; done
ledger=$(psql -X -qAt -c "select count(*) from phase3152.operations where operation_id='${DUP}';")
[[ "$ledger" == "1" ]] || { echo "duplicate burst ledger rows: $ledger"; exit 1; }
# Simulate a client disconnect after function success but before transaction commit.
INTERRUPTED="15220000-0000-4000-8000-000000000901"
PIDFILE=/tmp/phase3152-backend.pid
rm -f "$PIDFILE"
(psql -X -qAt -v ON_ERROR_STOP=1 -c "${AUTH} begin; select phase3152.apply_operation('${INTERRUPTED}','${PLAYLIST}',10); select pg_sleep(20); commit;" >/tmp/phase3152-interrupted.out 2>&1) &
CLIENT=$!
for attempt in $(seq 1 100); do
 if [[ -s "$PIDFILE" ]]; then break; fi
 psql -X -qAt -c "select pg_backend_pid();" >/dev/null
 # identify the transaction holding the playlist row by its application_name
 sleep 0.05
done
# Use a dedicated application_name and discover its backend deterministically.
# The transaction client is launched below with that application_name in PGOPTIONS.

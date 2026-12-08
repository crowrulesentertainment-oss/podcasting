#!/usr/bin/env bash
set -euo pipefail
: "${PGPASSWORD:?PGPASSWORD must be set by the disposable CI workflow}"
PGHOST="${PGHOST:-localhost}"
PGPORT="${PGPORT:-5432}"
PGUSER="${PGUSER:-postgres}"
PGDATABASE="${PGDATABASE:-postgres}"
export PGHOST PGPORT PGUSER PGDATABASE
OWNER="15100000-0000-4000-8000-000000000001"
PLAYLIST="15110000-0000-4000-8000-000000000001"
AUTH_SQL="set role authenticated; select set_config('request.jwt.claim.sub','${OWNER}',false);"
psql -v ON_ERROR_STOP=1 -f supabase/tests/phase-3.151-concurrency-fixture.sql

call_op() {
  local op="$1" revision="$2"
  psql -X -qAt -v ON_ERROR_STOP=1 -c "${AUTH_SQL} select phase3151.apply_operation('${op}','${PLAYLIST}',${revision},false);" | grep '^{' | tail -n 1
}

# Two sessions, same owner + operation UUID + request: exact replay, one revision increment.
OP_DUP="15120000-0000-4000-8000-000000000010"
call_op "$OP_DUP" 1 > /tmp/phase3151-duplicate-a.json & A=$!
call_op "$OP_DUP" 1 > /tmp/phase3151-duplicate-b.json & B=$!
wait "$A"; wait "$B"
cmp /tmp/phase3151-duplicate-a.json /tmp/phase3151-duplicate-b.json
DUPLICATE_RESULT="$(cat /tmp/phase3151-duplicate-a.json)"
[[ "$DUPLICATE_RESULT" == *'"status": "acknowledged"'* ]]
REV="$(psql -X -qAt -v ON_ERROR_STOP=1 -c "select revision from phase3151.playlists where id='${PLAYLIST}';")"
[[ "$REV" == "2" ]] || { echo "duplicate race incremented revision more than once: $REV"; exit 1; }
LEDGER="$(psql -X -qAt -v ON_ERROR_STOP=1 -c "select count(*) from phase3151.operations where operation_id='${OP_DUP}';")"
[[ "$LEDGER" == "1" ]] || { echo "duplicate race produced $LEDGER ledger rows"; exit 1; }

# Two distinct operations race on the same expected revision: exactly one ack, one conflict.
call_op "15120000-0000-4000-8000-000000000011" 2 > /tmp/phase3151-race-a.json & A=$!
call_op "15120000-0000-4000-8000-000000000012" 2 > /tmp/phase3151-race-b.json & B=$!
wait "$A"; wait "$B"
cat /tmp/phase3151-race-a.json /tmp/phase3151-race-b.json > /tmp/phase3151-race-results.txt
ACKS="$(grep -c '"status": "acknowledged"' /tmp/phase3151-race-results.txt || true)"
CONFLICTS="$(grep -c '"status": "conflict"' /tmp/phase3151-race-results.txt || true)"
[[ "$ACKS" == "1" && "$CONFLICTS" == "1" ]] || { echo "expected one ack and one conflict; got $ACKS/$CONFLICTS"; cat /tmp/phase3151-race-results.txt; exit 1; }
REV="$(psql -X -qAt -v ON_ERROR_STOP=1 -c "select revision from phase3151.playlists where id='${PLAYLIST}';")"
[[ "$REV" == "3" ]] || { echo "competing revision race ended at unexpected revision $REV"; exit 1; }

# Different owner cannot see or mutate this playlist.
OTHER="15100000-0000-4000-8000-000000000002"
if psql -X -qAt -v ON_ERROR_STOP=1 -c "set role authenticated; select set_config('request.jwt.claim.sub','${OTHER}',false); select phase3151.apply_operation('15120000-0000-4000-8000-000000000020','${PLAYLIST}',3,false);" >/dev/null 2>&1; then
 echo "cross-owner mutation unexpectedly succeeded"; exit 1
fi
echo "Phase 3.151 passed: duplicate replay race, competing revision race, rollback, and owner isolation."

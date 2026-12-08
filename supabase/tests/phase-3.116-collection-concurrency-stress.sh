#!/usr/bin/env bash
set -euo pipefail
: "${PGHOST:=localhost}"; : "${PGPORT:=5432}"; : "${PGUSER:=postgres}"; : "${PGDATABASE:=postgres}"
export PGHOST PGPORT PGUSER PGDATABASE
psqlq(){ psql -X -q -A -t -v ON_ERROR_STOP=1 "$@"; }
SCHEMA=phase3115; OWNER=11520000-0000-4000-8000-000000000001; BOB=11520000-0000-4000-8000-000000000002
COLLECTION=11530000-0000-4000-8000-000000000001; BOB_COLLECTION=11530000-0000-4000-8000-000000000002
SHOW_A=11510000-0000-4000-8000-000000000001; SHOW_B=11510000-0000-4000-8000-000000000002
A_OUT="$(mktemp)"; B_OUT="$(mktemp)"
cleanup(){ psqlq -c "drop schema if exists phase3115_auth cascade; drop schema if exists $SCHEMA cascade" >/dev/null 2>&1 || true; rm -f "$A_OUT" "$B_OUT"; }; trap cleanup EXIT
psqlq -v phase3115_stress_mode=1 -f supabase/tests/phase-3.115-synthetic-collection-schema-rpc.sql >/dev/null
call(){ local owner="$1" collection="$2" op="$3" rev="$4" action="$5" payload="$6"; psqlq -c "set role authenticated; select set_config('request.jwt.claim.sub','$owner',false); select phase3115.apply_operation('$collection','$op',$rev,'$action','$payload'::jsonb)"; }
call_locked(){ local owner="$1" collection="$2" op="$3" rev="$4" action="$5" payload="$6"; psqlq -c "begin; set role authenticated; select set_config('request.jwt.claim.sub','$owner',false); select pg_advisory_xact_lock(hashtextextended('$owner:$op',0)); select id from phase3115.collections where id='$collection' for update; select pg_sleep(1); select phase3115.apply_operation('$collection','$op',$rev,'$action','$payload'::jsonb); commit"; }
# Exact duplicate request in two independent sessions.
OP=11540000-0000-4000-8000-000000000011
call_locked "$OWNER" "$COLLECTION" "$OP" 1 item.add "{\"show_id\":\"$SHOW_A\",\"position\":0}" >"$A_OUT" & A=$!; sleep .2
call "$OWNER" "$COLLECTION" "$OP" 1 item.add "{\"show_id\":\"$SHOW_A\",\"position\":0}" >"$B_OUT" & B=$!; wait "$A"; wait "$B"
grep -q acknowledged "$A_OUT"; grep -q acknowledged "$B_OUT"
[[ "$(psqlq -c "select count(*) from phase3115.collection_shows where collection_id='$COLLECTION' and show_id='$SHOW_A'")" == 1 ]]
[[ "$(psqlq -c "select revision from phase3115.collections where id='$COLLECTION'")" == 2 ]]
# Simulated lost response and retry from a fresh connection.
grep -q acknowledged <(call "$OWNER" "$COLLECTION" "$OP" 1 item.add "{\"show_id\":\"$SHOW_A\",\"position\":0}")
[[ "$(psqlq -c "select revision from phase3115.collections where id='$COLLECTION'")" == 2 ]]
echo "PASS concurrent duplicate and reconnect retry commit exactly once"
# Two distinct operations compete on the same revision.
call_locked "$OWNER" "$COLLECTION" 11540000-0000-4000-8000-000000000012 2 item.add "{\"show_id\":\"$SHOW_B\",\"position\":1}" >"$A_OUT" & A=$!; sleep .2
call "$OWNER" "$COLLECTION" 11540000-0000-4000-8000-000000000013 2 collection.rename '{"name":"Racing rename"}' >"$B_OUT" & B=$!; wait "$A"; wait "$B"
ACK="$(grep -h -o acknowledged "$A_OUT" "$B_OUT"|wc -l|tr -d ' ')"; CON="$(grep -h -o conflict "$A_OUT" "$B_OUT"|wc -l|tr -d ' ')"
[[ "$ACK" == 1 && "$CON" == 1 && "$(psqlq -c "select revision from phase3115.collections where id='$COLLECTION'")" == 3 ]]
echo "PASS same-revision race yields one commit and one conflict"
# Same operation UUID is independent across owner namespaces.
SHARED=11540000-0000-4000-8000-000000000020
call "$OWNER" "$COLLECTION" "$SHARED" 3 collection.rename '{"name":"Alice key"}' >"$A_OUT" & A=$!
call "$BOB" "$BOB_COLLECTION" "$SHARED" 1 collection.rename '{"name":"Bob key"}' >"$B_OUT" & B=$!; wait "$A"; wait "$B"
grep -q acknowledged "$A_OUT"; grep -q acknowledged "$B_OUT"
[[ "$(psqlq -c "select count(*) from phase3115.operations where operation_id='$SHARED'")" == 2 ]]
echo "PASS owner-scoped idempotency key namespace"
# Changed payload under a committed key is rejected.
if call "$OWNER" "$COLLECTION" "$OP" 1 item.add "{\"show_id\":\"$SHOW_B\",\"position\":0}" >/dev/null 2>&1; then echo "FAIL changed payload accepted"; exit 1; fi
echo "PASS changed-payload replay rejected"
# Inject failure after the RPC inside the same transaction; all effects roll back.
ROLLBACK_OP=11540000-0000-4000-8000-000000000030
if psql -X -q -v ON_ERROR_STOP=1 -c "begin; set role authenticated; select set_config('request.jwt.claim.sub','$OWNER',false); select phase3115.apply_operation('$COLLECTION','$ROLLBACK_OP',4,'item.add','{\"show_id\":\"$SHOW_A\",\"position\":2}'::jsonb); select 1/0; commit" >/dev/null 2>&1; then echo "FAIL injected failure did not abort"; exit 1; fi
[[ "$(psqlq -c "select count(*) from phase3115.operations where operation_id='$ROLLBACK_OP'")" == 0 ]]
[[ "$(psqlq -c "select revision from phase3115.collections where id='$COLLECTION'")" == 4 ]]
[[ "$(psqlq -c "select count(*) from phase3115.collection_shows where collection_id='$COLLECTION' and show_id='$SHOW_A'")" == 1 ]]
echo "PASS injected transaction error rolls back all RPC effects"
# Delete versus add race on a fresh collection.
DEL=11530000-0000-4000-8000-000000000003
psqlq -c "insert into phase3115.collections(id,owner_id,name) values('$DEL','$OWNER','Delete race')"
call_locked "$OWNER" "$DEL" 11540000-0000-4000-8000-000000000040 1 collection.delete '{}' >"$A_OUT" & A=$!; sleep .2
call "$OWNER" "$DEL" 11540000-0000-4000-8000-000000000041 1 item.add "{\"show_id\":\"$SHOW_A\",\"position\":0}" >"$B_OUT" 2>&1 || true
wait "$A"
[[ "$(psqlq -c "select revision from phase3115.collections where id='$DEL'")" == 2 ]]
[[ "$(psqlq -c "select deleted_at is not null from phase3115.collections where id='$DEL'")" == t ]]
[[ "$(psqlq -c "select count(*) from phase3115.collection_shows where collection_id='$DEL'")" == 0 ]]
echo "PASS delete/add race preserves tombstone without membership"
echo "Phase 3.116 multi-session stress integration passed."

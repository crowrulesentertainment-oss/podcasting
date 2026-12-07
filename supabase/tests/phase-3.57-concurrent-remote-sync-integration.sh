#!/usr/bin/env bash
set -euo pipefail

: "${PGHOST:=localhost}"
: "${PGPORT:=5432}"
: "${PGUSER:=postgres}"
: "${PGDATABASE:=postgres}"
export PGHOST PGPORT PGUSER PGDATABASE

psqlq() { psql -X -q -A -t -v ON_ERROR_STOP=1 "$@"; }
SCHEMA="phase357"
OWNER="35700000-0000-4000-8000-0000000000a1"
COLLECTION="35700000-0000-4000-8000-000000000001"
A_OUT="$(mktemp)"
B_OUT="$(mktemp)"
cleanup() {
  psqlq -c "drop schema if exists $SCHEMA cascade" >/dev/null 2>&1 || true
  rm -f "$A_OUT" "$B_OUT"
}
trap cleanup EXIT

psqlq <<'SQL'
drop schema if exists phase357 cascade;
create schema phase357;
create table phase357.collections (
 id uuid primary key, owner_id uuid not null, revision integer not null default 0
);
create table phase357.items (
 collection_id uuid not null references phase357.collections(id),
 show_id text not null, primary key(collection_id,show_id)
);
create table phase357.operations (
 owner_id uuid not null, operation_id text not null, request_hash text not null,
 response jsonb not null, primary key(owner_id,operation_id)
);
insert into phase357.collections(id,owner_id,revision)
values ('35700000-0000-4000-8000-000000000001','35700000-0000-4000-8000-0000000000a1',0);

create function phase357.apply(p_owner uuid,p_collection uuid,p_operation text,p_expected integer,p_show text,p_pause boolean default false)
returns jsonb language plpgsql set search_path=pg_catalog,phase357 as $$
declare c phase357.collections%rowtype; old phase357.operations%rowtype;
        fingerprint text; result jsonb;
begin
 if p_owner is null or p_operation is null or p_show is null then raise exception 'invalid request'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_owner::text||':'||p_operation,0));
 fingerprint:=md5(jsonb_build_object('collection',p_collection,'expected',p_expected,'show',p_show)::text);
 select * into old from phase357.operations where owner_id=p_owner and operation_id=p_operation;
 if found then
   if old.request_hash<>fingerprint then raise exception 'idempotency key mismatch'; end if;
   return old.response;
 end if;
 select * into c from phase357.collections where id=p_collection and owner_id=p_owner for update;
 if not found then raise exception 'not found'; end if;
 if p_pause then perform pg_sleep(1); end if;
 if c.revision<>p_expected then
   result:=jsonb_build_object('status','conflict','revision',c.revision);
 else
   insert into phase357.items(collection_id,show_id) values(p_collection,p_show);
   update phase357.collections set revision=revision+1 where id=p_collection returning * into c;
   result:=jsonb_build_object('status','acknowledged','revision',c.revision,'show',p_show);
 end if;
 insert into phase357.operations(owner_id,operation_id,request_hash,response)
 values(p_owner,p_operation,fingerprint,result);
 return result;
end $$;
SQL

# Same principal + operation key in two independent sessions: exactly one mutation,
# and the waiting session receives the persisted acknowledgement.
psqlq -c "select phase357.apply('$OWNER','$COLLECTION','same-op-357',0,'show-replay',true)" >"$A_OUT" &
A_PID=$!
sleep 0.15
psqlq -c "select phase357.apply('$OWNER','$COLLECTION','same-op-357',0,'show-replay',false)" >"$B_OUT" &
B_PID=$!
wait "$A_PID"
wait "$B_PID"
grep -q '"status": "acknowledged"' "$A_OUT"
grep -q '"status": "acknowledged"' "$B_OUT"
COUNT="$(psqlq -c "select count(*) from phase357.items where collection_id='$COLLECTION' and show_id='show-replay'")"
REVISION="$(psqlq -c "select revision from phase357.collections where id='$COLLECTION'")"
[[ "$COUNT" == "1" && "$REVISION" == "1" ]] || { echo "FAIL: concurrent replay duplicated mutation (count=$COUNT revision=$REVISION)"; exit 1; }
echo "PASS: concurrent duplicate requests returned acknowledgements but committed one mutation"

# Two different operations based on the same revision race for the collection row.
# The row lock serializes them; exactly one wins and the other sees a conflict.
psqlq -c "select phase357.apply('$OWNER','$COLLECTION','race-op-alpha',1,'show-alpha',true)" >"$A_OUT" &
A_PID=$!
sleep 0.15
psqlq -c "select phase357.apply('$OWNER','$COLLECTION','race-op-bravo',1,'show-bravo',false)" >"$B_OUT" &
B_PID=$!
wait "$A_PID"
wait "$B_PID"
ACKS="$(grep -h -o '"status": "acknowledged"' "$A_OUT" "$B_OUT" | wc -l | tr -d ' ')"
CONFLICTS="$(grep -h -o '"status": "conflict"' "$A_OUT" "$B_OUT" | wc -l | tr -d ' ')"
[[ "$ACKS" == "1" && "$CONFLICTS" == "1" ]] || { echo "FAIL: expected one ack and one conflict (ack=$ACKS conflict=$CONFLICTS)"; cat "$A_OUT" "$B_OUT"; exit 1; }
REVISION="$(psqlq -c "select revision from phase357.collections where id='$COLLECTION'")"
ITEMS="$(psqlq -c "select count(*) from phase357.items where collection_id='$COLLECTION'")"
[[ "$REVISION" == "2" && "$ITEMS" == "2" ]] || { echo "FAIL: competing revision race produced unexpected state"; exit 1; }
echo "PASS: competing stale-revision requests produced exactly one commit and one conflict"

# Reusing a committed key with a changed payload is rejected.
if psqlq -c "select phase357.apply('$OWNER','$COLLECTION','same-op-357',0,'different-show',false)" >/dev/null 2>&1; then
  echo "FAIL: idempotency key accepted a different request"; exit 1
fi
echo "PASS: operation key cannot be replayed with a different payload"
echo "Phase 3.57 concurrent PostgreSQL multi-session sync integration passed."

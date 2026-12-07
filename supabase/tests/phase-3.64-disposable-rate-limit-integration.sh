#!/usr/bin/env bash
set -euo pipefail

: "${PGHOST:=localhost}"
: "${PGPORT:=5432}"
: "${PGUSER:=postgres}"
: "${PGDATABASE:=postgres}"
export PGHOST PGPORT PGUSER PGDATABASE

psqlq() { psql -X -q -A -t -v ON_ERROR_STOP=1 "$@"; }
SCHEMA="phase364"
ALICE="36400000-0000-4000-8000-0000000000a1"
BOB="36400000-0000-4000-8000-0000000000b2"
OUT_DIR="$(mktemp -d)"
cleanup() {
  psqlq -c "drop schema if exists $SCHEMA cascade" >/dev/null 2>&1 || true
  rm -rf "$OUT_DIR"
}
trap cleanup EXIT

psqlq -f supabase/tests/phase-3.64-disposable-rate-limit.sql

call_as() {
  local principal="$1" bucket="$2" limit="$3" window="$4"
  psqlq -c "set role authenticated; set request.jwt.claim.sub='$principal'; select phase364.consume('$bucket',$limit,$window);"
}

# API roles can call the narrowly granted function but cannot inspect or mutate
# the private backing counter table directly.
if psqlq -c "set role authenticated; select * from phase364.rate_limit_buckets" >/dev/null 2>&1; then
  echo "FAIL: authenticated role can read the backing rate-limit table"; exit 1
fi
if psqlq -c "set role authenticated; insert into phase364.rate_limit_buckets values('$ALICE','direct.write',now(),1)" >/dev/null 2>&1; then
  echo "FAIL: authenticated role can write the backing rate-limit table"; exit 1
fi
echo "PASS: backing counters are inaccessible directly to authenticated clients"

# Exact boundary under concurrent independent sessions: 32 requests against
# a quota of 7 must produce exactly seven grants and 25 denials.
for i in $(seq 1 32); do
  (call_as "$ALICE" "sync.concurrent" 7 3600 >"$OUT_DIR/$i.out") &
done
wait
ALLOWED="$(grep -h -o '"allowed": true' "$OUT_DIR"/*.out | wc -l | tr -d ' ')"
DENIED="$(grep -h -o '"allowed": false' "$OUT_DIR"/*.out | wc -l | tr -d ' ')"
[[ "$ALLOWED" == "7" && "$DENIED" == "25" ]] || {
  echo "FAIL: expected 7 allowed and 25 denied (allowed=$ALLOWED denied=$DENIED)"
  cat "$OUT_DIR"/*.out; exit 1;
}
COUNT="$(psqlq -c "select request_count from phase364.rate_limit_buckets where principal_id='$ALICE' and bucket_key='sync.concurrent'")"
[[ "$COUNT" == "7" ]] || { echo "FAIL: stored count is $COUNT, expected 7"; exit 1; }
echo "PASS: 32 concurrent sessions enforced exactly seven grants"

# Quotas are isolated by verified principal and by server-selected route bucket.
ALICE_OTHER="$(call_as "$ALICE" "sync.other-route" 1 3600)"
BOB_SAME="$(call_as "$BOB" "sync.concurrent" 1 3600)"
grep -q '"allowed": true' <<<"$ALICE_OTHER"
grep -q '"allowed": true' <<<"$BOB_SAME"
echo "PASS: principal and route-bucket isolation"

# Denial includes a bounded positive retry countdown.
DENIAL="$(call_as "$ALICE" "sync.concurrent" 7 3600)"
RETRY="$(sed -n 's/.*"retry_after_seconds": *\([0-9][0-9]*\).*/\1/p' <<<"$DENIAL")"
[[ -n "$RETRY" && "$RETRY" -ge 1 && "$RETRY" -le 3600 ]] || {
  echo "FAIL: invalid retry-after value: $DENIAL"; exit 1;
}
echo "PASS: exhausted quota returns a bounded retry countdown"

# Window rollover: the first request in a new two-second bucket is allowed.
call_as "$ALICE" "sync.rollover" 1 2 >/dev/null
sleep 2.2
ROLLOVER="$(call_as "$ALICE" "sync.rollover" 1 2)"
grep -q '"allowed": true' <<<"$ROLLOVER"
echo "PASS: fixed window resets after its boundary"

# A surrounding transaction rollback must undo the counter increment.
psqlq <<SQL
begin;
set role authenticated;
set request.jwt.claim.sub='$ALICE';
select phase364.consume('sync.rollback',5,3600);
rollback;
SQL
ROLLBACK_ROWS="$(psqlq -c "select count(*) from phase364.rate_limit_buckets where principal_id='$ALICE' and bucket_key='sync.rollback'")"
[[ "$ROLLBACK_ROWS" == "0" ]] || { echo "FAIL: rolled-back quota increment persisted"; exit 1; }
echo "PASS: transaction rollback removes the quota increment"

# Expired bucket cleanup is bounded and leaves current-window counters intact.
psqlq -c "insert into phase364.rate_limit_buckets values('$ALICE','sync.expired',now()-interval '3 hours',1)"
DELETED="$(psqlq -c "with expired as (select ctid from phase364.rate_limit_buckets where window_start < now()-interval '2 hours' limit 100) delete from phase364.rate_limit_buckets b using expired e where b.ctid=e.ctid returning 1" | wc -l | tr -d ' ')"
REMAINING="$(psqlq -c "select count(*) from phase364.rate_limit_buckets where bucket_key='sync.expired'")"
[[ "$DELETED" == "1" && "$REMAINING" == "0" ]] || { echo "FAIL: bounded expiry cleanup failed"; exit 1; }
echo "PASS: bounded cleanup removes expired buckets"

echo "Phase 3.64 disposable PostgreSQL rate-limiter integration passed."

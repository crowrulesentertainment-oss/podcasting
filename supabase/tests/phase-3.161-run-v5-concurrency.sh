#!/usr/bin/env bash
set -euo pipefail
: "${PGPASSWORD:?PGPASSWORD must be set by disposable CI}"
export PGHOST="${PGHOST:-localhost}" PGPORT="${PGPORT:-5432}" PGUSER="${PGUSER:-postgres}" PGDATABASE="${PGDATABASE:-postgres}"
OWNER="16100000-0000-4000-8000-000000000001"
OTHER="16100000-0000-4000-8000-000000000002"
RACE_PLAYLIST="16110000-0000-4000-8000-000000000001"
DELETE_PLAYLIST="16110000-0000-4000-8000-000000000002"
CAPACITY_PLAYLIST="16110000-0000-4000-8000-000000000003"
AUTH="set role authenticated; select set_config('request.jwt.claim.sub','${OWNER}',false);"
psql -v ON_ERROR_STOP=1 -f supabase/tests/phase-3.161-v5-concurrency-fixture.sql >/tmp/phase3161-setup.log
call_add() {
 local op="$1" playlist="$2" rev="$3" episode="$4" owner="$5" out="$6"
 psql -X -qAt -v ON_ERROR_STOP=1 -c "set role authenticated; select set_config('request.jwt.claim.sub','${owner}',false); select phase3160.apply_operation('${op}','${playlist}',${rev},'episode.add',jsonb_build_object('episode_id','${episode}'));" >"${out}" 2>"${out}.err"
}
wait_all() {
 local failed=0 pid
 for pid in "$@"; do wait "$pid" || failed=1; done
 if [[ "$failed" == "1" ]]; then cat /tmp/phase3161-*.err 2>/dev/null || true; return 1; fi
}
# 12 independent writers race the same expected revision; exactly one should win.
pids=()
for worker in $(seq 1 12); do
 op=$(printf '16130000-0000-4000-8000-%012d' "$worker")
 episode=$(printf '16120000-0000-4000-8000-%012d' "$worker")
 call_add "$op" "$RACE_PLAYLIST" 1 "$episode" "$OWNER" "/tmp/phase3161-race-$worker.out" &
 pids+=("$!")
done
wait_all "${pids[@]}"
cat /tmp/phase3161-race-*.out >/tmp/phase3161-race-all.out
acks=$(grep -Eo '"status"[[:space:]]*:[[:space:]]*"acknowledged"' /tmp/phase3161-race-all.out | wc -l | tr -d ' ')
conflicts=$(grep -Eo '"status"[[:space:]]*:[[:space:]]*"conflict"' /tmp/phase3161-race-all.out | wc -l | tr -d ' ')
[[ "$acks" == "1" && "$conflicts" == "11" ]] || { echo "revision race expected 1 ack/11 conflicts, got $acks/$conflicts"; exit 1; }
rev=$(psql -X -qAt -c "select revision from phase3160.cr_podcast_playlists_v5 where id='${RACE_PLAYLIST}';")
members=$(psql -X -qAt -c "select count(*) from phase3160.cr_podcast_playlist_items_v5 where playlist_id='${RACE_PLAYLIST}';")
[[ "$rev" == "2" && "$members" == "1" ]] || { echo "revision race invariant failed: revision=$rev members=$members"; exit 1; }
# Twelve identical simultaneous calls must return byte-identical acknowledgements and one ledger row.
DUP="16130000-0000-4000-8000-000000000100"
DUP_EP="16120000-0000-4000-8000-000000000100"
pids=()
for worker in $(seq 1 12); do
 call_add "$DUP" "$RACE_PLAYLIST" 2 "$DUP_EP" "$OWNER" "/tmp/phase3161-dup-$worker.out" &
 pids+=("$!")
done
wait_all "${pids[@]}"
for worker in $(seq 2 12); do cmp "/tmp/phase3161-dup-1.out" "/tmp/phase3161-dup-$worker.out"; done
ledger=$(psql -X -qAt -c "select count(*) from phase3160_private.operations where user_id='${OWNER}' and operation_id='${DUP}';")
[[ "$ledger" == "1" ]] || { echo "duplicate replay ledger count=$ledger"; exit 1; }
# Same operation UUID is isolated by owner scope, so another owner can use it independently.
psql -X -qAt -v ON_ERROR_STOP=1 -c "set role authenticated; select set_config('request.jwt.claim.sub','${OWNER}',false); select phase3160.create_playlist('16130000-0000-4000-8000-000000000101','{\"name\":\"Owner one\",\"description\":null,\"is_public\":false}'::jsonb);" >/tmp/phase3161-owner1.out
psql -X -qAt -v ON_ERROR_STOP=1 -c "set role authenticated; select set_config('request.jwt.claim.sub','${OTHER}',false); select phase3160.create_playlist('16130000-0000-4000-8000-000000000101','{\"name\":\"Owner two\",\"description\":null,\"is_public\":false}'::jsonb);" >/tmp/phase3161-owner2.out
owner_rows=$(psql -X -qAt -c "select count(*) from phase3160_private.operations where operation_id='16130000-0000-4000-8000-000000000101';")
[[ "$owner_rows" == "2" ]] || { echo "owner-scoped idempotency rows expected 2 for shared create key, got $owner_rows"; exit 1; }
# Concurrent update/delete: regardless of lock order, deletion wins or follows a revision conflict.
( psql -X -qAt -v ON_ERROR_STOP=1 -c "set role authenticated; select set_config('request.jwt.claim.sub','${OWNER}',false); select phase3160.apply_operation('16130000-0000-4000-8000-000000000201','${DELETE_PLAYLIST}',1,'playlist.update','{\"name\":\"Updated\",\"description\":null,\"is_public\":false}'::jsonb);" >/tmp/phase3161-update-delete.out 2>/tmp/phase3161-update-delete.err ) &
U_PID=$!
( psql -X -qAt -v ON_ERROR_STOP=1 -c "set role authenticated; select set_config('request.jwt.claim.sub','${OWNER}',false); select phase3160.apply_operation('16130000-0000-4000-8000-000000000202','${DELETE_PLAYLIST}',1,'playlist.delete','{}'::jsonb);" >/tmp/phase3161-delete.out 2>/tmp/phase3161-delete.err ) &
D_PID=$!
wait "$U_PID" || true
wait "$D_PID" || true
deleted=$(psql -X -qAt -c "select (deleted_at is not null)::text from phase3160.cr_podcast_playlists_v5 where id='${DELETE_PLAYLIST}';")
if [[ "$deleted" != "true" ]]; then
 current_rev=$(psql -X -qAt -c "select revision from phase3160.cr_podcast_playlists_v5 where id='${DELETE_PLAYLIST}';")
 psql -X -qAt -v ON_ERROR_STOP=1 -c "set role authenticated; select set_config('request.jwt.claim.sub','${OWNER}',false); select phase3160.apply_operation('16130000-0000-4000-8000-000000000204','${DELETE_PLAYLIST}',${current_rev},'playlist.delete','{}'::jsonb);" >/tmp/phase3161-delete-retry.out
fi
deleted=$(psql -X -qAt -c "select (deleted_at is not null)::text from phase3160.cr_podcast_playlists_v5 where id='${DELETE_PLAYLIST}';")
[[ "$deleted" == "true" ]] || { echo "delete/update race did not end tombstoned"; cat /tmp/phase3161-update-delete.err /tmp/phase3161-delete.err; exit 1; }
# A fresh delayed mutation after deletion must fail with playlist_deleted.
if psql -X -qAt -v ON_ERROR_STOP=1 -c "set role authenticated; select set_config('request.jwt.claim.sub','${OWNER}',false); select phase3160.apply_operation('16130000-0000-4000-8000-000000000203','${DELETE_PLAYLIST}',2,'episode.add',jsonb_build_object('episode_id','16120000-0000-4000-8000-000000000001'));" >/tmp/phase3161-delayed.out 2>/tmp/phase3161-delayed.err; then
 echo "delayed post-delete mutation unexpectedly succeeded"; exit 1
fi
grep -q "playlist_deleted" /tmp/phase3161-delayed.err
# Inject failure after membership/revision work but before ledger insert; PostgreSQL must roll back all changes.
cat > /tmp/phase3161-fail-trigger.sql <<'SQL'
create function phase3160.fail_selected_operation() returns trigger language plpgsql as $$
begin
 if new.operation_id='16130000-0000-4000-8000-000000000301'::uuid then raise exception 'injected pre-commit failure'; end if;
 return new;
end $$;
create trigger phase3160_injected_failure before insert on phase3160_private.operations
for each row execute function phase3160.fail_selected_operation();
SQL
psql -v ON_ERROR_STOP=1 -f /tmp/phase3161-fail-trigger.sql >/dev/null
if psql -X -qAt -v ON_ERROR_STOP=1 -c "set role authenticated; select set_config('request.jwt.claim.sub','${OWNER}',false); select phase3160.apply_operation('16130000-0000-4000-8000-000000000301','${RACE_PLAYLIST}',3,'episode.add',jsonb_build_object('episode_id','16120000-0000-4000-8000-000000000301'));" >/tmp/phase3161-failure.out 2>/tmp/phase3161-failure.err; then
 echo "injected transaction failure unexpectedly committed"; exit 1
fi
psql -v ON_ERROR_STOP=1 -c "drop trigger phase3160_injected_failure on phase3160_private.operations; drop function phase3160.fail_selected_operation();" >/dev/null
rev=$(psql -X -qAt -c "select revision from phase3160.cr_podcast_playlists_v5 where id='${RACE_PLAYLIST}';")
members=$(psql -X -qAt -c "select count(*) from phase3160.cr_podcast_playlist_items_v5 where playlist_id='${RACE_PLAYLIST}';")
ledger=$(psql -X -qAt -c "select count(*) from phase3160_private.operations where user_id='${OWNER}' and operation_id='16130000-0000-4000-8000-000000000301';")
[[ "$rev" == "3" && "$members" == "2" && "$ledger" == "0" ]] || { echo "rollback invariant failed: revision=$rev members=$members ledger=$ledger"; exit 1; }
call_add "16130000-0000-4000-8000-000000000301" "$RACE_PLAYLIST" 3 "16120000-0000-4000-8000-000000000301" "$OWNER" /tmp/phase3161-retry.out
rev=$(psql -X -qAt -c "select revision from phase3160.cr_podcast_playlists_v5 where id='${RACE_PLAYLIST}';")
ledger=$(psql -X -qAt -c "select count(*) from phase3160_private.operations where user_id='${OWNER}' and operation_id='16130000-0000-4000-8000-000000000301';")
[[ "$rev" == "4" && "$ledger" == "1" ]] || { echo "retry after rollback invariant failed"; exit 1; }
# A 501st membership must fail without changing the revision or consuming an operation ID.
if psql -X -qAt -v ON_ERROR_STOP=1 -c "set role authenticated; select set_config('request.jwt.claim.sub','${OWNER}',false); select phase3160.apply_operation('16130000-0000-4000-8000-000000000401','${CAPACITY_PLAYLIST}',1,'episode.add',jsonb_build_object('episode_id','16120000-0000-4000-8000-000000000501'));" >/tmp/phase3161-capacity.out 2>/tmp/phase3161-capacity.err; then
 echo "501st playlist membership unexpectedly succeeded"; exit 1
fi
grep -q "playlist_capacity_reached" /tmp/phase3161-capacity.err
rev=$(psql -X -qAt -c "select revision from phase3160.cr_podcast_playlists_v5 where id='${CAPACITY_PLAYLIST}';")
members=$(psql -X -qAt -c "select count(*) from phase3160.cr_podcast_playlist_items_v5 where playlist_id='${CAPACITY_PLAYLIST}';")
ledger=$(psql -X -qAt -c "select count(*) from phase3160_private.operations where user_id='${OWNER}' and operation_id='16130000-0000-4000-8000-000000000401';")
[[ "$rev" == "1" && "$members" == "500" && "$ledger" == "0" ]] || { echo "capacity guard changed state: revision=$rev members=$members ledger=$ledger"; exit 1; }
echo "Phase 3.161 passed: 12-session revision race, 12-way idempotent replay, owner-scoped key reuse, delete/update race, injected rollback/retry, and 500-item capacity guard."

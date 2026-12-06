#!/usr/bin/env bash
set -euo pipefail

: "${DATABASE_URL:?Set DATABASE_URL to a disposable PostgreSQL database}"
: "${CROWRULES_DISPOSABLE_DB:?Set CROWRULES_DISPOSABLE_DB=1 only for a disposable candidate database}"
if [[ "$CROWRULES_DISPOSABLE_DB" != "1" ]]; then
  echo "Refusing database integration: CROWRULES_DISPOSABLE_DB must equal 1." >&2
  exit 1
fi
if [[ "$DATABASE_URL" =~ (supabase\.co|supabase\.com) ]]; then
  echo "Refusing database integration against a Supabase-hosted database." >&2
  exit 1
fi

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
PSQL=(psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1)

echo "[0/16] Verify static production activation safeguards"
bash "$ROOT/tests/postgres/phase-2-30-static-preflight.sh"

echo "[1/16] Bootstrap disposable auth, episode, and permission fixtures"
"${PSQL[@]}" -f "$ROOT/tests/postgres/bootstrap.sql"

echo "[1A] Run Phase 2.46 Guest Lounge owner authorization regression"
"${PSQL[@]}" -f "$ROOT/tests/postgres/phase-2-46-guest-lounge-regression.sql"

echo "[1B] Run Phase 2.35 synthetic public-data, private-audio, and RPC access matrix"
"${PSQL[@]}" -f "$ROOT/tests/postgres/phase-2-35-security-remediation-matrix.sql"

echo "[1C] Run Phase 2.57 two-account listener saved/queue isolation regression"
"${PSQL[@]}" -f "$ROOT/tests/postgres/phase-2-57-listener-isolation.sql"

echo "[1D] Run Phase 2.74 live-presence session ownership regression"
"${PSQL[@]}" -f "$ROOT/tests/postgres/phase-2-74-live-presence-ownership.sql"

echo "[2/16] Apply the draft migration to this disposable database only"
"${PSQL[@]}" -f "$ROOT/supabase/drafts/20261203_episode_drafts.sql"

echo "[3/16] Apply Phase 2.25 team activity and notification preferences draft"
"${PSQL[@]}" -f "$ROOT/supabase/drafts/20261203_phase_2_25_team_activity.sql"

echo "[4/16] Apply Phase 2.26 workspace role administration draft"
"${PSQL[@]}" -f "$ROOT/supabase/drafts/20261203_phase_2_26_workspace_roles.sql"

echo "[5/16] Apply Phase 2.27 role-based permission enforcement draft"
"${PSQL[@]}" -f "$ROOT/supabase/drafts/20261203_phase_2_27_role_enforcement.sql"

echo "[6/16] Apply Phase 2.28 team invitation and membership lifecycle draft"
"${PSQL[@]}" -f "$ROOT/supabase/drafts/20261203_phase_2_28_team_invitations.sql"

echo "[7/16] Apply Phase 2.29 workspace audit and access review draft"
"${PSQL[@]}" -f "$ROOT/supabase/drafts/20261203_phase_2_29_workspace_audit.sql"

echo "[8/16] Run read-only workspace activation preflight against the disposable candidate schema"
"${PSQL[@]}" -f "$ROOT/supabase/drafts/20261203_phase_2_30_activation_preflight.sql"

echo "[9/16] Verify RPC grants, RLS, and direct-table isolation"
"${PSQL[@]}" -f "$ROOT/tests/postgres/verify-acl.sql"

echo "[10/16] Run transactional role, validation, version, and isolation regression"
"${PSQL[@]}" -f "$ROOT/supabase/drafts/20261203_episode_drafts.regression.sql"

echo "[11/16] Run Phase 2.25 activity, mention, and preference regression"
"${PSQL[@]}" -f "$ROOT/supabase/drafts/20261203_phase_2_25_team_activity.regression.sql"

echo "[12/16] Verify inactive creator is denied"
"${PSQL[@]}" -f "$ROOT/tests/postgres/inactive-creator.sql"

echo "[13/16] Verify Supabase JWT claim-context compatibility"
"${PSQL[@]}" -f "$ROOT/tests/postgres/jwt-claim-context.sql"

echo "[14/16] Run two-session concurrent version conflict test"
"${PSQL[@]}" -f "$ROOT/tests/postgres/seed-concurrency.sql"
A_LOG="$(mktemp)"
B_LOG="$(mktemp)"
cleanup() { rm -f "$A_LOG" "$B_LOG"; }
trap cleanup EXIT
"${PSQL[@]}" -f "$ROOT/tests/postgres/session-a.sql" >"$A_LOG" 2>&1 &
A_PID=$!
sleep 0.35
set +e
"${PSQL[@]}" -f "$ROOT/tests/postgres/session-b.sql" >"$B_LOG" 2>&1
B_STATUS=$?
set -e
wait "$A_PID"
if [[ "$B_STATUS" -ne 0 ]] || ! grep -q "EXPECTED_CONFLICT_40001" "$B_LOG"; then
  cat "$A_LOG" "$B_LOG"
  echo "Concurrent stale writer did not produce the expected 40001 conflict." >&2
  exit 1
fi
"${PSQL[@]}" -f "$ROOT/tests/postgres/verify-concurrency.sql"

echo "[15/16] Verify Phase 2.29, Phase 2.28, Phase 2.27 permissions and roll back each draft layer"
"${PSQL[@]}" -f "$ROOT/tests/postgres/phase-2-29-acl.sql"
"${PSQL[@]}" -f "$ROOT/supabase/drafts/20261203_phase_2_29_workspace_audit.regression.sql"
"${PSQL[@]}" -f "$ROOT/supabase/drafts/20261203_phase_2_29_workspace_audit.rollback.sql"
"${PSQL[@]}" -f "$ROOT/tests/postgres/phase-2-28-acl.sql"
"${PSQL[@]}" -f "$ROOT/supabase/drafts/20261203_phase_2_28_team_invitations.regression.sql"
"${PSQL[@]}" -f "$ROOT/supabase/drafts/20261203_phase_2_28_team_invitations.rollback.sql"
"${PSQL[@]}" -f "$ROOT/tests/postgres/phase-2-27-acl.sql"
"${PSQL[@]}" -f "$ROOT/supabase/drafts/20261203_phase_2_27_role_enforcement.regression.sql"
"${PSQL[@]}" -f "$ROOT/supabase/drafts/20261203_phase_2_27_role_enforcement.rollback.sql"
"${PSQL[@]}" -f "$ROOT/tests/postgres/phase-2-26-acl.sql"
"${PSQL[@]}" -f "$ROOT/supabase/drafts/20261203_phase_2_26_workspace_roles.regression.sql"
"${PSQL[@]}" -f "$ROOT/supabase/drafts/20261203_phase_2_26_workspace_roles.rollback.sql"
"${PSQL[@]}" -f "$ROOT/supabase/drafts/20261203_phase_2_25_team_activity.rollback.sql"
"${PSQL[@]}" -f "$ROOT/supabase/drafts/20261203_episode_drafts.rollback.sql"
if "${PSQL[@]}" -Atc "select
  to_regclass('private.cr_episode_drafts') is null
  and to_regclass('private.cr_episode_draft_versions') is null
  and to_regclass('private.cr_episode_draft_reviews') is null
  and to_regclass('private.cr_episode_draft_review_comments') is null
  and to_regclass('private.cr_episode_production_tasks') is null
  and to_regclass('private.cr_episode_production_task_events') is null
  and to_regclass('private.cr_episode_production_task_comments') is null
  and to_regclass('private.cr_episode_production_notifications') is null
  and to_regclass('private.cr_episode_production_task_comment_mentions') is null
  and to_regclass('private.cr_episode_production_notification_preferences') is null
  and to_regclass('private.cr_podcast_workspace_roles') is null
  and to_regclass('private.cr_podcast_workspace_role_events') is null
  and to_regclass('private.cr_podcast_workspace_invitations') is null
  and to_regclass('private.cr_podcast_workspace_membership_events') is null
  and to_regprocedure('public.cr_list_podcast_workspace_audit_events(uuid,timestamptz,text,text,integer)') is null
  and to_regprocedure('public.cr_get_podcast_workspace_access_review(uuid)') is null
  and to_regprocedure('private.cr_podcast_workspace_has_permission(uuid,uuid,text)') is null
  and to_regprocedure('public.cr_create_podcast_workspace_invitation(uuid,text,text)') is null
  and to_regprocedure('public.cr_list_podcast_workspace_invitations(uuid)') is null
  and to_regprocedure('public.cr_cancel_podcast_workspace_invitation(uuid,uuid)') is null
  and to_regprocedure('public.cr_accept_podcast_workspace_invitation(uuid)') is null
  and to_regprocedure('public.cr_revoke_podcast_workspace_member(uuid,uuid)') is null
  and to_regprocedure('public.cr_list_podcast_workspace_roles(uuid)') is null
  and to_regprocedure('public.cr_set_podcast_workspace_role(uuid,uuid,text)') is null
  and to_regprocedure('public.cr_get_episode_draft(uuid)') is null
  and to_regprocedure('public.cr_list_episode_draft_versions(uuid)') is null
  and to_regprocedure('public.cr_restore_episode_draft_version(uuid,bigint,bigint,timestamptz)') is null
  and to_regprocedure('public.cr_list_episode_draft_reviewers(uuid)') is null
  and to_regprocedure('public.cr_request_episode_draft_review(uuid,uuid,bigint)') is null
  and to_regprocedure('public.cr_list_episode_draft_reviews(uuid)') is null
  and to_regprocedure('public.cr_list_my_episode_draft_reviews()') is null
  and to_regprocedure('public.cr_add_episode_draft_review_comment(uuid,text)') is null
  and to_regprocedure('public.cr_decide_episode_draft_review(uuid,text,text)') is null
  and to_regprocedure('public.cr_cancel_episode_draft_review(uuid)') is null
  and to_regprocedure('public.cr_list_episode_production_tasks(uuid)') is null
  and to_regprocedure('public.cr_list_my_episode_production_tasks()') is null
  and to_regprocedure('public.cr_create_episode_production_task(uuid,uuid,text,text,text,text,timestamptz,uuid)') is null
  and to_regprocedure('public.cr_update_episode_production_task_status(uuid,bigint,text)') is null
  and to_regprocedure('public.cr_reassign_episode_production_task(uuid,bigint,uuid)') is null
  and to_regprocedure('public.cr_list_episode_production_task_comments(uuid)') is null
  and to_regprocedure('public.cr_add_episode_production_task_comment(uuid,text)') is null
  and to_regprocedure('public.cr_list_my_episode_production_notifications()') is null
  and to_regprocedure('public.cr_mark_episode_production_notification_read(bigint)') is null
  and to_regprocedure('public.cr_list_episode_production_task_members(uuid)') is null
  and to_regprocedure('public.cr_list_episode_production_activity(uuid,timestamptz,text,integer)') is null
  and to_regprocedure('public.cr_get_my_episode_production_notification_preferences()') is null
  and to_regprocedure('public.cr_update_my_episode_production_notification_preferences(boolean,boolean,boolean,boolean)') is null
  and to_regprocedure('public.cr_add_episode_production_task_comment_with_mentions(uuid,text,uuid[])') is null
  and to_regprocedure('public.cr_list_episode_production_task_comments_with_mentions(uuid)') is null
  and to_regprocedure('private.cr_notify_episode_production_task_event()') is null
  and to_regprocedure('private.cr_log_episode_production_task_event()') is null
  and to_regprocedure('private.cr_is_podcast_team_member(uuid,uuid)') is null
  and to_regprocedure('private.cr_supersede_episode_draft_reviews()') is null" | grep -qx t; then
  echo "PASS: isolated draft objects rolled back."
else
  echo "FAIL: draft objects remain after rollback." >&2
  exit 1
fi

echo "[16/16] Re-run static production activation safeguards after rollback"
bash "$ROOT/tests/postgres/phase-2-30-static-preflight.sh"

echo "PASS: PostgreSQL draft integration suite completed."

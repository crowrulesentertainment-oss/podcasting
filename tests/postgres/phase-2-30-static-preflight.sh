#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
CONFIG="$ROOT/assets/js/config.js"
PREFLIGHT="$ROOT/supabase/drafts/20261203_phase_2_30_activation_preflight.sql"

required=(
  "20261203_phase_2_26_workspace_roles"
  "20261203_phase_2_27_role_enforcement"
  "20261203_phase_2_28_team_invitations"
  "20261203_phase_2_29_workspace_audit"
)
for migration in "${required[@]}"; do
  [[ -f "$ROOT/supabase/drafts/$migration.sql" ]] || { echo "Missing draft: $migration.sql" >&2; exit 1; }
  [[ -f "$ROOT/supabase/drafts/$migration.rollback.sql" ]] || { echo "Missing rollback: $migration.rollback.sql" >&2; exit 1; }
done

[[ -f "$PREFLIGHT" ]] || { echo "Read-only SQL preflight is missing." >&2; exit 1; }
grep -Eq 'enableRemoteEpisodeDrafts:false' "$CONFIG" || {
  echo "Remote episode drafts must remain disabled during readiness review." >&2
  exit 1
}

if grep -RniE 'service_role|SUPABASE_SERVICE_ROLE_KEY|sb_secret_' "$ROOT/assets/js"; then
  echo "Potential privileged Supabase secret found in browser JavaScript." >&2
  exit 1
fi

if grep -Eiq '^[[:space:]]*(create|alter|drop|insert|update|delete|grant|revoke|truncate|refresh)[[:space:]]' "$PREFLIGHT"; then
  echo "Activation preflight must remain read-only." >&2
  exit 1
fi

echo "PASS: draft/rollback pairs exist, remote feature flag is off, browser secrets absent, and preflight contains no write statements."

#!/usr/bin/env bash
set -euo pipefail
psql -v ON_ERROR_STOP=1 -f supabase/tests/phase-3.60-disposable-collection-sync-migration.sql
remaining="$(psql -Atqc "select to_regnamespace('phase360') is null")"
if [[ "$remaining" != "t" ]]; then
  echo "Phase 3.60 rollback failed: disposable schema remains" >&2
  exit 1
fi
echo "Phase 3.60 disposable migration, RLS, RPC, and rollback rehearsal passed."

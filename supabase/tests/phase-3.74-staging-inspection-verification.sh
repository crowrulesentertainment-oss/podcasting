#!/usr/bin/env bash
set -euo pipefail
: "${PGHOST:=localhost}"
: "${PGPORT:=5432}"
: "${PGUSER:=postgres}"
: "${PGDATABASE:=postgres}"
psql -v ON_ERROR_STOP=1 -f supabase/tests/phase-3.74-staging-inspection-verification.sql
remaining="$(psql -Atqc "select to_regnamespace('phase374') is null")"
if [[ "$remaining" != "t" ]]; then
  echo "Phase 3.74 rollback failed: disposable schema remains" >&2
  exit 1
fi
echo "Phase 3.74 disposable catalog, grants, RLS, invoker RPC, and rollback checks passed."

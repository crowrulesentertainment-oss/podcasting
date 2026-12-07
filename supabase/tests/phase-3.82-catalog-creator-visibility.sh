#!/usr/bin/env bash
set -euo pipefail
: "${PGHOST:=localhost}"
: "${PGPORT:=5432}"
: "${PGUSER:=postgres}"
: "${PGDATABASE:=postgres}"
psql -v ON_ERROR_STOP=1 -f supabase/tests/phase-3.82-catalog-creator-visibility.sql
remaining="$(psql -Atqc "select to_regnamespace('phase382') is null")"
if [[ "$remaining" != "t" ]]; then
 echo "Phase 3.82 rollback failed: disposable schema remains" >&2; exit 1
fi
echo "Phase 3.82 public catalog, creator ownership, private profile, and rollback checks passed."

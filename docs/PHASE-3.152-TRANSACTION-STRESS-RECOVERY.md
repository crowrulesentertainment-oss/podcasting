# Phase 3.152 — Transaction Stress Testing & Recovery

Disposable PostgreSQL 17 only; synthetic IDs and isolated `phase3152` schemas.

## Planned verification
- Eight rounds of 16 independent clients competing at one expected revision: one acknowledgement, fifteen conflicts, one revision increment per round.
- Twelve simultaneous copies of one operation: byte-identical replay and one ledger row.
- Interrupted transaction simulation and safe retry after server-side rollback.
- RLS owner isolation and SECURITY INVOKER privileges.

This is a synthetic transaction model, not production RPC parity or evidence of production readiness. No hosted Supabase resources or Listener Studio production code are modified.

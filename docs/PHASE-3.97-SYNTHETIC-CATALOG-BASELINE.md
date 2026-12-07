# Phase 3.97 — Synthetic catalog and collection referential-integrity baseline

**Status: CI-only synthetic PostgreSQL fixture. Not a production migration.**

## Purpose

Earlier collection-sync fixtures stored `show_id` as text and tested ownership, ordering, idempotency, and rollback. That was useful for transaction behavior, but did not prove that a saved collection item references an actual catalog show.

Phase 3.97 adds a disposable PostgreSQL 17 fixture that explicitly models the minimum parent-child relationship needed for that contract:

- `podcasts.id` is the synthetic show-catalog primary key (UUID in this fixture only).
- `episodes.podcast_id` references the synthetic show catalog.
- `collection_shows.show_id` references the same catalog.
- A listener can save a published show, but not a draft or non-existent show.
- A listener can only read/write their own collection.
- Duplicate show membership is rejected.
- A show with dependent episodes or saved memberships cannot be physically deleted.

## Security and test coverage

The fixture uses isolated `phase397` tables, synthetic identities, RLS, and transaction rollback. It verifies anonymous published-catalog visibility, excludes draft shows and episodes under draft shows, verifies owner isolation, and exercises FK and RLS rejection cases.

## Important limits

This is a test contract, not a claim that the live Supabase `public.podcasts.id` column is UUID or that live episode and collection tables have these exact names, constraints, or policies. Application mapping found in repository records is not a substitute for inspecting authoritative database catalog metadata.

The fixture does not alter or connect to any hosted Supabase project. It does not replace the existing episode playlist model or introduce a production migration. No collection-sync feature is activated.

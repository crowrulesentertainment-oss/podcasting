# Phase 3.157 — Production Read-Only Playlist Security Inventory

**Inventory result: NO-GO for production sync integration.** This report records a read-only inspection of the connected production Supabase project `crowrulesentertainment` (PostgreSQL 17.11). No database writes, DDL, grants, policy changes, migrations, or production data reads were performed. Queries were limited to catalog metadata and security-advisor findings.

## Scope and method

Inspected catalog metadata for playlist-related relations, columns, foreign keys, RLS flags and policies, table grants, candidate playlist RPCs, and the `podcast_public_episodes` view options. Also queried the Supabase Security Issues panel. No row contents were selected.

The Supabase project is `ACTIVE_HEALTHY`. The generic verbose table-listing endpoint timed out; targeted catalog queries succeeded. The PostgREST exposed-schema setting was not readable through `current_setting('pgrst.db_schemas', true)`, which returned NULL. Therefore, the effective API-exposed schema list remains unverified and must be confirmed from project API configuration before any deployment.

## Important finding: multiple playlist generations coexist

The public schema contains several distinct playlist families:

| Relations | Shape / apparent purpose | RLS |
|---|---|---|
| `podcast_playlists` + `podcast_playlist_items` | Current-looking user-owned episode playlists with collaborator support | Enabled |
| `cr_podcast_playlists_v5` + `cr_podcast_playlist_items_v5` | Separate v5 episode playlist model | Enabled |
| `podcast_episode_playlist_items` | Separate playlist-item relation referencing `podcast_playlists` | Enabled |
| `cr_playlists` + `cr_playlist_items` | Channel-based media playlists, not the same user episode playlist model | Enabled |

These families must not be treated as interchangeable. The repository's Listener Studio direct-write paths must be mapped to the exact deployed pair before a server contract or migration is proposed.

## Relevant schema and relationship facts

- `podcast_playlists` contains UUID `id`, UUID `user_id`, `name`, nullable `description`, `is_public`, timestamps.
- `podcast_playlist_items` contains UUID playlist and episode references, integer `position`, and `added_at`.
- `podcast_episode_playlist_items` contains UUID playlist and episode references, integer `position`, and `created_at`.
- `cr_podcast_playlists_v5` contains UUID `id`, UUID `user_id`, name/description/public flag/timestamps.
- `cr_podcast_playlist_items_v5` contains playlist UUID, episode UUID, position, and added timestamp.
- The item relations above have cascading foreign keys to their playlist parent and to `podcast_episodes`. Deleting an episode or playlist can therefore remove related playlist-item rows.
- `podcast_episodes.podcast_id` references `podcasts.id` with ON DELETE CASCADE.
- No revision/version, tombstone, or idempotency-ledger columns were found in these playlist tables. The proposed Phase 3.149 protocol therefore does not yet exist in production schema.

## RLS policy observations

- `podcast_playlists`: owner ALL policy uses `auth.uid() = user_id`; public SELECT is conditioned on `is_public`; collaborator SELECT is delegated to `private.podcast_is_playlist_collaborator`.
- `podcast_playlist_items`: owner and editor ALL policies; collaborator SELECT; public SELECT when parent playlist is public.
- `podcast_episode_playlist_items`: authenticated owner-scoped INSERT and SELECT policies were observed; no UPDATE or DELETE policy was returned for this relation.
- `cr_podcast_playlists_v5`: authenticated owner ALL policy and public read policy.
- `cr_podcast_playlist_items_v5`: owner ALL policy through the parent v5 playlist and a separate public read policy.
- `cr_playlists` / `cr_playlist_items`: owner-scoped policies use `owner_id = auth.uid()`.

RLS policies constrain rows, but they do not replace least-privilege SQL grants. Policy predicates and helper functions require a dedicated authorization review before choosing a production write path.

## Table-grant concern

The catalog reports `anon` table-level grants beyond SELECT on several playlist relations, including DELETE, INSERT, REFERENCES, TRIGGER, TRUNCATE, and UPDATE for `podcast_playlists`, `podcast_playlist_items`, and the v5 relations. The `cr_playlists` and `cr_playlist_items` relations also show broad `anon` grants. The `podcast_episode_playlist_items` relation shows anon SELECT plus ancillary grants.

No anon write policies were observed on these owner-scoped relations, so this metadata alone does **not** establish that anonymous row mutations succeed. It does establish an unnecessary privilege surface that should be reviewed and reduced to the minimum required grants in a separately approved security change. Do not revoke anything as part of this inventory: other clients, public reads, or legacy integrations may rely on existing privileges.

## RPC and server implementation

The read-only search of public routines by playlist-related name found only `notify_podcast_playlist_collaboration()`, a SECURITY DEFINER trigger-style function with no EXECUTE privilege for anon or authenticated roles. No episode-playlist mutation RPC implementing the proposed six-operation protocol was found.

Accordingly, the Phase 3.149–3.156 server contract and disposable SQL engine remain test fixtures and design artifacts, not a deployed production service.

## Project-wide Security Advisor observations

The Supabase security advisor currently reports:
- 9 SECURITY DEFINER views (critical).
- 37 SECURITY DEFINER functions executable by `anon` (warning).
- 72 SECURITY DEFINER functions executable by `authenticated` (warning).
- 91 tables with RLS enabled and no policies (informational).

These are project-wide findings, not proof of a playlist-specific exploit. They need independent owner and intent review; this phase made no attempt to modify them. Review details in the Supabase dashboard and the linked [Supabase Database Linter documentation](https://supabase.com/docs/guides/database/database-linter).

## Release decision

**NO-GO for production Listener Studio integration.**

Before any implementation proposal:
1. Confirm the actual Listener Studio playlist and item tables from its deployed six write paths and map them to one (not several) of the deployed schema families.
2. Confirm effective PostgREST exposed schemas and Data API settings in the Supabase project configuration.
3. Review and approve a least-privilege grant plan for the selected relations, preserving explicitly required public read behavior.
4. Review exact RLS helper-function definitions, owner/collaborator semantics, and cascade behavior.
5. Design a production migration and RPC against the verified schema; add revisions, idempotency, and tombstone semantics only through a separately reviewed migration.
6. Run disposable migration, concurrency, security, rollback, and browser tests before presenting a separate production change plan for explicit approval.

## Safety boundary

This phase performed catalog-only SELECTs and read-only security-advisor retrieval. No production row data was queried. No migration, SQL write, grant/revoke, policy change, function deployment, storage operation, or feature activation occurred.

# Phase 2.33 — Production Supabase Security Inventory & Compatibility Audit

**Status:** Fresh read-only inventory completed; compatibility/security review remains open.
**Branch:** `podcasting-2027`
**Supabase project:** `cevylpnoexugwgygvtgu` (`crowrulesentertainment`, us-west-2)
**Inventory observation:** 2026-12-04 UTC
**Production impact:** Read-only catalog queries and Supabase metadata/advisor reads only. No DDL, DML, migration, grant, RLS, Storage, Auth, or configuration changes were made.

## Executive summary

The current production project is active and reports PostgreSQL 17.11.0. The Supabase migration-history endpoint returned **1,736 migration records**, with the newest listed record dated 2026-12-03. This is a large, shared CrowRules backend; the Podcasting work must not treat it as a standalone database or replay its migration history into production.

A focused SQL catalog snapshot reported:
- 1,383 tables in the `public` schema.
- RLS enabled on all 1,383 of those tables.
- No public-schema tables had FORCE ROW LEVEL SECURITY enabled in that snapshot.
- 2,845 policies in `public`.
- 683 SECURITY DEFINER functions in `public`.
- The targeted Podcasting tables all had RLS enabled and existing policies.
- Anonymous SELECT grants remain on sensitive columns in `public.podcasts` and `public.podcast_episodes`.
- The `podcast-audio` bucket remains configured private, but an object SELECT policy grants both anon and authenticated access to every object in that bucket.

The Supabase security advisor returned four lint categories:
- 91 tables with RLS enabled but no policies (INFO).
- 9 SECURITY DEFINER views (ERROR).
- 37 SECURITY DEFINER functions executable by anon (WARN).
- 72 SECURITY DEFINER functions executable by authenticated (WARN).

These are project-wide counts, not all Podcasting-specific vulnerabilities. Policyless RLS tables can be intentionally deny-by-default; SECURITY DEFINER functions/views require function-by-function review rather than bulk revocation.

## Project and migration inventory

| Item | Observed value |
|---|---|
| Project | `crowrulesentertainment` |
| Project ref | `cevylpnoexugwgygvtgu` |
| Region | `us-west-2` |
| Status | `ACTIVE_HEALTHY` |
| PostgreSQL | 17.11.0.011 |
| Migration records | 1,736 |
| Latest returned migration | `20261203203040` — `documentary_festival_budget_cost_tracking` |

**Compatibility consequence:** the migration history covers the wider CrowRules platform, not just Podcasting. Any future migration proposal must be reconciled against the exact production migration state and the repository's intended migration lineage. Never replay the full history or apply old draft SQL as a production shortcut.

## Schema and RLS inventory

The focused catalog query found 1,383 public tables, all with RLS enabled. It found 2,845 public-schema policies. FORCE RLS was not enabled on any of those 1,383 public tables in this snapshot; this is an observation, not a blanket defect, because table owners and trusted server roles may require distinct behavior.

Targeted Podcasting objects:

| Table | RLS | Policy count | anon table SELECT |
|---|---:|---:|---:|
| `podcasts` | Yes | 5 | Yes |
| `podcast_episodes` | Yes | 7 | Yes |
| `creators` | Yes | 2 | Yes |
| `members` | Yes | 6 | No |
| `podcasting_profiles` | Yes | 4 | Yes |
| `podcast_rankings` | Yes | 1 | Yes |
| `podcast_ranking_chart_history` | Yes | 2 | Yes |

A verbose table-list request timed out, so this phase does not claim a complete column/foreign-key inventory for every schema. The focused catalog query is the current reliable evidence for the items above.

## Confirmed high-priority column exposure

The current catalog still reports anon SELECT privileges on these columns:

| Table | Column |
|---|---|
| `podcasts` | `author_email` |
| `podcasts` | `social_links` |
| `podcast_episodes` | `audio_url` |
| `podcast_episodes` | `production_stage` |
| `podcast_episodes` | `youtube_processing_status` |

RLS controls row visibility; it does not make a granted table's individual columns private. These grants remain a production security blocker until a compatibility-preserving public projection and verified privilege contract are designed. Do not issue a blanket revoke without mapping existing consumers, owner workflows, and service integrations.

## Confirmed `podcast-audio` Storage policy mismatch

The bucket metadata reports:
- Bucket `podcast-audio`: `public = false`.
- Upload size limit: 524,288,000 bytes.
- Allowed MIME types include MPEG, MP4/M4A, WAV, OGG, and WebM audio.
- A SELECT policy named `podcast_audio_public_read` applies to bucket ID `podcast-audio` with roles `anon` and `authenticated` and predicate only `bucket_id = 'podcast-audio'`.

Owner-scoped and admin-scoped policies also exist. The broad SELECT policy means the private bucket flag alone does not establish private object access. This remains a blocker for placing drafts, scheduled content, or premium audio in this bucket.

Other inspected private bucket metadata:

| Bucket | Private | Size limit |
|---|---:|---:|
| `podcast-premium` | Yes | Not set |
| `podcast-live-recordings` | Yes | 524,288,000 bytes |
| `guest-lounge-private` | Yes | 10,485,760 bytes |
| `podcast-guest-recordings` | Yes | 104,857,600 bytes |
| `crowrules-podcast-studio` | Yes | 524,288,000 bytes |
| `cr-podcast-media` | Yes | 10,737,418,240 bytes |

Bucket metadata does not prove object-level authorization. Inspect policies, object key conventions, signed URL issuance, and all upload/download clients before changing any bucket.

## Security advisor findings

The current advisor snapshot returned:

| Lint | Level | Count | Interpretation |
|---|---|---:|---|
| RLS enabled, no policy | INFO | 91 | Deny-by-default may be intentional; classify table-by-table |
| SECURITY DEFINER view | ERROR | 9 | Inspect view definitions and invoker semantics |
| Anon can execute SECURITY DEFINER function | WARN | 37 | Inspect public RPC surface and internal authorization |
| Authenticated can execute SECURITY DEFINER function | WARN | 72 | Verify role checks and data boundaries |

Remediation references:
- [RLS enabled without policies](https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy)
- [SECURITY DEFINER view](https://supabase.com/docs/guides/database/database-linter?lint=0010_security_definer_view)
- [Anon-executable SECURITY DEFINER functions](https://supabase.com/docs/guides/database/database-linter?lint=0028_anon_security_definer_function_executable)
- [Authenticated-executable SECURITY DEFINER functions](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable)

Do not bulk-revoke EXECUTE privileges. Public RPCs may intentionally expose narrow aggregate or ingestion operations; inspect function bodies, ownership, fixed search_path, input validation, auth.uid()/role checks, and dependent frontend/worker calls individually.

## Compatibility and dependency requirements

Before any remediation proposal:
1. Search all CrowRules repositories and deployed clients for reads/writes to `podcasts`, `podcast_episodes`, `creators`, `members`, `podcasting_profiles`, rankings, and Podcasting RPCs.
2. Map each caller to anonymous listener, signed-in listener, creator, collaborator, premium subscriber, guest, moderator, admin, or trusted worker.
3. Identify every Storage object-key convention and every use of public URLs, signed URLs, upload upsert, and delete.
4. Inspect all Podcasting SECURITY DEFINER functions and views, starting with public functions exposed to anon/authenticated and the previously observed private authorization helpers.
5. Verify that any proposed safe public view uses `security_invoker = true` where supported, or is protected by a reviewed non-exposed schema/grant contract.
6. Preserve existing Auth identities, member/creator relationships, podcast/episode rows, RSS feeds, Storage objects, Edge Functions, and RLS ownership rules.
7. Test anonymous, authenticated, creator, collaborator, premium subscriber, guest, admin, and worker behavior against a production-shaped isolated clone.

## Tooling and inventory limitations

- The verbose Supabase table listing timed out; the targeted SQL catalog query completed and supplied the scoped facts in this report.
- The Supabase migration listing returned 1,736 entries; this phase did not download or diff every historical migration file.
- Advisor counts are project-wide and should not be treated as a count of confirmed Podcasting vulnerabilities.
- No production backup or restore was tested in this phase.
- No attempt was made to call privileged production RPCs or access user content.

## Decision

**Production activation remains NO-GO.** The fresh inspection confirms the sensitive column grants and broad audio object read policy remain active. The next safe task is to map the existing consumers and authorization contracts, then design narrowly scoped remediation in disposable candidate environments. No production change is authorized by this inventory.

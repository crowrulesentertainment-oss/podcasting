# Phase 2.72 — Read-only production readiness audit

**Audit date:** 2026-12-06  
**Project:** CrowRules Entertainment Supabase project `cevylpnoexugwgygvtgu`  
**Environment:** Existing production project, inspected read-only  
**Result:** Candidate CI is green, but production activation is **not approved**. The audit found security-advisor items requiring review before any production change.

## Scope and safety

This was a read-only inspection using project metadata, migration history, extension inventory, Supabase security/performance/health advisors, and targeted SELECT queries against PostgreSQL catalogs and policy metadata. No migration, DDL, DML, Auth configuration, Storage policy, Edge Function, secret, or feature-flag change was made.

The broad Supabase table inventory endpoint timed out twice. To avoid repeated load, table checks were narrowed to targeted catalog queries.

## Project baseline

- Supabase project status: `ACTIVE_HEALTHY`.
- PostgreSQL: `17.11.0.011` (PostgreSQL 17).
- Applied migration history returned: **1,736** entries; latest listed migration version: `20261203203040` (`documentary_festival_budget_cost_tracking`).
- Installed extensions include `pgcrypto`, `pg_cron`, `pg_net`, `pg_graphql`, `vector`, and `supabase_vault`.
- Supabase health advisor returned no findings at audit time.

## Podcasting table RLS baseline

A targeted catalog query counted **386 public-schema tables with names beginning `podcast` or `podcasting`**:

- 386 have RLS enabled.
- 0 have RLS disabled.
- 24 have RLS enabled but no policies.

The 24 no-policy tables are:

- `podcast_creator_daily_brevo_webhook_events`
- `podcast_creator_daily_consent_events`
- `podcast_creator_daily_consents`
- `podcast_creator_daily_content`
- `podcast_creator_daily_editions`
- `podcast_creator_daily_schedule_settings`
- `podcast_creator_daily_unsubscribe_tokens`
- `podcast_email_campaign_deliveries`
- `podcast_email_campaigns`
- `podcast_marketing_unsubscribe_tokens`
- `podcast_rss_growth_campaigns`
- `podcast_rss_growth_deliveries`
- `podcast_rss_growth_settings`
- `podcast_rss_growth_social_drafts`
- `podcasting_auth_failure_events`
- `podcasting_newsletter_subscribers`
- `podcasting_newsletter_unsubscribe_tokens`
- `podcasting_security_alerts`
- `podcasting_security_incidents`
- `podcasting_security_notification_outbox`
- `podcasting_visitor_daily_rollups`
- `podcasting_visitor_daily_sessions`
- `podcasting_visitor_daily_uniques`
- `podcasting_visitor_locations`

RLS enabled with no policies is fail-closed for ordinary roles, not evidence of public access. These tables appear operational, security, email, or analytics oriented; confirm that they are intentionally server-only and that only trusted backend roles need access. Do not add broad policies merely to clear the advisor.

## Security advisor findings

The production security advisor returned:

| Finding | Level | Count |
|---|---:|---:|
| Security Definer views | ERROR | 9 |
| Anonymous can execute SECURITY DEFINER functions | WARN | 37 |
| Authenticated users can execute SECURITY DEFINER functions | WARN | 72 |
| RLS enabled, no policy | INFO | 91 |

The nine flagged views include:

- `public.podcast_public_member_profiles`
- `public.podcast_rankings_period_live`
- `public.crowrules_public_profiles`
- `public.corporate_divisions_public`
- `public.recruitment_public_positions`
- Four Tacoma Nights pick'em views.

For the two Podcasting views inspected, `security_barrier=true` is set but `security_invoker=true` is not present in `reloptions`. The member-profile view selects only discoverable profiles, and the rankings view filters to published podcasts. Those filters are useful, but they do not replace a deliberate decision about view execution privileges and underlying RLS. Review and test the view behavior with anon and authenticated roles before deciding whether to convert to security-invoker views or move the views behind a restricted schema/RPC. Do not change them automatically.

The anonymous SECURITY DEFINER function warnings include Podcasting functions such as:

- `get_podcast_episode_download_counts`
- `get_podcast_listener_achievement_badges`
- `get_public_podcast_follow_counts`
- `get_public_podcast_listener_badges`
- `get_public_podcast_listener_leaderboard`
- `get_podcasting_weekly_visitor_pulse`
- `podcasting_get_live_counts`
- `podcasting_touch_live_presence`
- `podcasting_record_login_failure`
- `podcast_launch_interest_count` and `set_podcast_launch_interest`

A targeted function review showed examples using an empty `search_path` and delegating to private implementation functions; the admin audit-list function also performs an explicit `auth.uid()` and admin check. This is a positive hardening signal, but it does not establish that every implementation validates caller input, exposes only intended data, or applies suitable rate limits. Review each wrapper and private implementation, its grants, and its data contract. For public counters/leaderboards, confirm that only aggregate or intentionally public data is returned. For presence and launch-interest functions, review abuse resistance and identifier ownership.

## Policy overlap observation

The performance advisor reports multiple permissive policies on Podcasting tables. The inspected `podcast_sponsorship_applications` policies use `auth.uid() = user_id` or a membership in the admin table; anon has a null user ID, so those predicates do not by themselves grant anonymous access. The public-role label on a policy is not proof of a bypass. Preserve these ownership checks and test actual anon/authenticated behavior rather than removing policies based on the warning alone.

## Performance advisor snapshot

The performance advisor also reports broad project-wide items:

- 1,289 unindexed foreign keys.
- 174 RLS policies that may re-evaluate auth/current_setting expressions per row.
- 1,447 unused indexes.
- 429 multiple-permissive-policy findings.
- 7 duplicate indexes.
- Auth uses a fixed maximum of 10 database connections.

These counts span the shared CrowRules Supabase project and are not Podcasting-only. They should be triaged by workload and table ownership; do not run mass index or policy changes as part of this candidate release.

## Current Supabase platform changes to account for

Supabase's changelog says that from **2026-10-30**, public-schema tables are no longer automatically exposed to the Data API; exposure must be opted into. Verify the project's Data API exposed-schema/table configuration and the required role grants for each Podcasting table used by the site. RLS and API exposure are separate controls.

Supabase also announced removal of a subset of older TLS 1.2 CBC cipher suites from project HTTP APIs beginning **2026-11-10**. The candidate should use modern TLS-capable browsers/runtimes; no legacy client compatibility test was performed in this audit.

Sources:
- [Supabase breaking changes](https://supabase.com/changelog?types=breaking-change)
- [Data API table exposure change](https://supabase.com/changelog?tags=data+apis)
- [TLS cipher change](https://supabase.com/changelog/cbc-tls-ciphers-deprecated)
- [Security Definer view advisor](https://supabase.com/docs/guides/database/database-linter?lint=0010_security_definer_view)
- [Anonymous SECURITY DEFINER function advisor](https://supabase.com/docs/guides/database/database-linter?lint=0028_anon_security_definer_function_executable)
- [Authenticated SECURITY DEFINER function advisor](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable)

## Production readiness decision

**Do not activate production changes yet.** The CI candidate is validated, but the live project has unresolved advisor findings and Data API exposure must be confirmed.

Recommended next steps, in order:

1. Review the nine SECURITY DEFINER views and decide which are safe as invoker views versus restricted server-side views.
2. Review each Podcasting SECURITY DEFINER wrapper and private implementation, especially public-facing identifiers, leaderboard/profile data, presence, login-failure recording, and launch-interest state.
3. Verify Data API exposed schemas/tables and explicit grants against the actual site queries. Do not expose operational tables just because they have RLS.
4. Verify storage bucket policies, OAuth providers/redirect URLs, Auth signup/email settings, and deployed Edge Function inventory in a separate read-only pass.
5. Run a production-shaped, disposable integration suite and obtain explicit approval before any production migration or configuration change.

The next phase is a focused review of Podcasting's public SECURITY DEFINER views/functions and API exposure contract. No production mutation is authorized by this report.

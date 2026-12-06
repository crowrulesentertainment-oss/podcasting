# Phase 2.73 — Public SECURITY DEFINER and view review

**Audit date:** 2026-12-06  
**Environment:** Read-only inspection of the live Supabase project  
**Code branch:** `podcasting-2027`  
**Result:** Several public RPCs need explicit product/security decisions before production activation. No database or configuration changes were made.

## Scope

Inspected live PostgreSQL definitions, function ACLs, SECURITY DEFINER settings, view options, and the private implementation functions behind selected public Podcasting RPCs. Queries were limited to catalog metadata and function definitions; no user records, secrets, or raw analytics payload values were read.

Supabase's current documentation says SECURITY DEFINER functions run as their owner and bypass ordinary RLS protections; public execution grants can expose them as PostgREST RPC endpoints. Supabase recommends per-function review and restricting grants or using SECURITY INVOKER where appropriate. Views also run with owner privileges by default unless configured with `security_invoker=true`.

References:
- [Supabase advisor: anonymous SECURITY DEFINER functions](https://supabase.com/docs/guides/observability/advisors?queryGroups=lint&lint=0028_anon_security_definer_function_executable)
- [Supabase advisor: authenticated SECURITY DEFINER functions](https://supabase.com/docs/guides/observability/advisors?queryGroups=lint&lint=0029_authenticated_security_definer_function_executable)
- [Supabase database functions](https://supabase.com/docs/guides/database/functions)
- [Supabase views and view security](https://supabase.com/docs/guides/database/views)
- [Supabase breaking-change changelog](https://supabase.com/changelog?types=breaking-change)

## A. Podcasting public views

Two of the nine advisor-flagged views are Podcasting-specific and both currently have `security_barrier=true`, but neither has `security_invoker=true`. Both are selectable by anon and authenticated.

### `public.podcast_public_member_profiles`

- Returns user ID, display name, username, headline, bio, avatar, skills, interests, and creation timestamp.
- Filters to `creator_profiles.is_discoverable = true` and non-null user ID.
- The discoverability predicate is useful, but this view runs with owner privileges and does not itself apply underlying table RLS.
- Review whether `is_discoverable` is the complete and current consent signal for every returned field. Consider a security-invoker view with tested underlying policies, or a deliberately curated public projection with restricted access.

### `public.podcast_rankings_period_live`

- Returns published podcast ranking data, including follower/listen/completion totals, episode plays, score, and rank movement.
- Filters source podcasts to `status = 'published'`.
- This appears to be an intentional public ranking surface, but it bypasses underlying RLS by default.
- Confirm all metrics are approved for public display, then use a security-invoker view with suitable policies or a narrowly scoped public RPC/projection. Do not simply toggle security-invoker without checking dependencies and anon behavior.

The remaining advisor-flagged views are shared CrowRules/Tacoma Nights views rather than Podcasting views; they are listed here only as project-wide context and should be owned by their respective applications.

## B. Public SECURITY DEFINER RPCs — findings

The following functions were confirmed executable by `anon` in the live database. Their private implementations were inspected where applicable.

| Function | Observed behavior | Assessment |
|---|---|---|
| `get_podcast_episode_download_counts(uuid)` | Returns counts for published podcast episodes; owner/admin can see managed unpublished items | Likely intentional public aggregate; retain only if published counts are approved |
| `get_podcast_episode_media_download_counts(uuid)` | Returns media ID, episode ID, original filename, media type, and download count | **Review required:** original filenames may reveal uploader/internal metadata; public result should likely be minimized |
| `get_podcast_listener_achievement_badges(uuid)` | Returns a user's badge achievements if self or profile is public and network sharing enabled | Privacy-aware check observed; test against current profile settings |
| `get_public_podcast_follow_counts(uuid[])` | Counts followers for published podcasts | Likely intentional public aggregate; consider input array size/rate limits |
| `get_public_podcast_listener_badges(uuid[])` | Returns badges for profiles with public and network-public flags; limit 100 | Privacy-aware check observed; test bulk identifier abuse and result cap |
| `get_public_podcast_listener_featured_badge(uuid)` | Returns featured badge if self or profile is public and network sharing enabled | Privacy-aware check observed |
| `get_public_podcast_listener_leaderboard()` | Returns top 10 listeners, requiring public, network-public, and activity-public profile flags | Privacy-aware check observed |
| `get_public_podcast_listener_play_leaderboard()` | Returns play leaderboard for public, network-public, activity-public profiles | Privacy-aware check observed |
| `get_podcast_membership_growth()` | Returns total members/creators/listeners/guests and seven-day joins/departures | **High priority:** internal growth/business metrics are callable without authentication |
| `get_podcast_monthly_reviewer_leaderboard(date)` | Returns reviewer names, avatars, review counts, helpful votes, and ranks; joins the shared `crowrules_public_profiles` view | **High priority:** does not check Podcasting's own `podcast_member_profiles` privacy flags; confirm explicit consent or change the source/filters |
| `get_podcasting_weekly_visitor_pulse()` | Returns latest full visitor-pulse report and 12-week history; report contains city, region, country, and weekday groupings | **High priority:** aggregated location analytics are exposed to anonymous callers; confirm public disclosure is intended and ensure no small-cell/re-identification risk |
| `podcasting_touch_live_presence(uuid,text,text)` and overload with country | Calls a private implementation that computes role from auth state and upserts presence by client-supplied session UUID | **High priority:** conflict update replaces role/user/page values without verifying the existing row belongs to the same caller; a known session UUID could be overwritten |
| `podcasting_touch_live_presence_geo(...)` | Updates a presence session only when its stored user ID matches `auth.uid()`; validates and rounds location inputs | Stronger ownership check observed; still validate consent, location precision, and retention |
| `set_podcast_launch_interest(uuid,boolean)` | Upserts interest using caller-supplied visitor UUID and returns total interested count | **Review required:** a caller who knows another visitor UUID can change that visitor's interest; bind identity to a server-verifiable token or use a non-transferable design |
| `cr_podcast_recovery_evidence_trust_badge_v850(text)` and `cr_podcast_recovery_evidence_trust_public_verify_v848(text)` | Return public trust metadata and verify a deterministic hash; do not return forensic evidence | Likely intentional public verification endpoints; keep outputs limited to explicitly public certificate metadata |

All inspected SECURITY DEFINER functions set an empty search path and qualify referenced objects. This is good hardening, but does not replace authorization checks, output minimization, or abuse controls.

## C. Additional notes

- The listener badge and leaderboard implementations explicitly check public/network/activity preference flags. Preserve these checks in any refactor.
- The monthly reviewer leaderboard uses the broader shared CrowRules public-profile view instead of the Podcasting-specific profile privacy table. Treat this as a consent-contract mismatch until the product owner confirms otherwise.
- The live-presence implementation derives the role from the authenticated session rather than trusting the supplied role parameter. However, the upsert conflict path does not enforce session ownership.
- The trust verification endpoints return hashes and public trust metadata only; do not expand them to expose underlying evidence or private recovery artifacts.
- Public function execution is a product/API decision, not merely a linter cleanup. Do not revoke all functions globally: some public RPCs appear intentionally used by the public site.

## D. Data API exposure remains unverified

The live database catalog and grants confirm some views and functions are callable by `anon`, but they do not establish the project's complete Data API exposed-schema/table configuration. The Supabase management tool available for this audit did not expose a read-only view of that exact setting. Verify it in the Supabase Dashboard at **Project → Integrations → Data API** and reconcile it with the application's actual REST/RPC usage.

Supabase's October 30, 2026 change means public-schema table exposure must be explicitly opted into; RLS and API exposure are separate controls.

## E. Recommended remediation order

1. Restrict or redesign `get_podcast_membership_growth` and `get_podcasting_weekly_visitor_pulse` unless public analytics are an explicit product requirement.
2. Fix the live-presence session ownership invariant before enabling any related new functionality.
3. Decide the consent contract for `get_podcast_monthly_reviewer_leaderboard`; use Podcasting privacy flags or obtain explicit opt-in.
4. Minimize public media download metadata; remove original filenames from the public return contract unless demonstrably required.
5. Review `set_podcast_launch_interest` against visitor identity generation and abuse controls.
6. Test the two Podcasting views under anon/authenticated roles with security-invoker behavior and the intended RLS policies.
7. Inventory actual site RPC/table calls and confirm Data API exposure/grants in the dashboard.
8. Add disposable PostgreSQL tests for anonymous access, authenticated cross-account attempts, opt-out profiles, and session-ID collision behavior.

## Production decision

**Not ready for production activation.** This review identified concrete public RPC and view decisions that need owner approval and tests. No live database object, privilege, policy, API setting, secret, Auth setting, Storage policy, Edge Function, or feature flag was changed. Any remediation must be implemented on the candidate branch first, validated in disposable CI, and separately approved before production deployment.

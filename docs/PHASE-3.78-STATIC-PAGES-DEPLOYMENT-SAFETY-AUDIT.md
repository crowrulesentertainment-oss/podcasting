# Phase 3.78 — Static Pages Deployment Safety Audit

**Status:** Repository-level audit and regression test added  
**Live GitHub Pages settings:** NOT VERIFIED  
**Production activation:** NOT AUTHORIZED / NOT PERFORMED

## Scope and evidence

Reviewed the canonical `main` branch repository root and `.github/workflows` directory.

Observed:
- The only checked-in workflow is `.github/workflows/editorial-notification-contract.yml`.
- That workflow runs contract tests and disposable PostgreSQL integration checks. It does not contain a Pages deployment action, artifact upload, or a production Supabase deployment step.
- The root `index.html` is the existing December 10, 2026 countdown landing page.
- `home.html` is a separate future homepage file. It is not the root entry document and must not be renamed, copied over `index.html`, or activated by a redirect without explicit approval.
- The repository tree does not show a checked-in `package.json`, `vercel.json`, `netlify.toml`, `wrangler.toml`, or other common static-host deployment manifest at the root.

## Findings and limitations

| Area | Repository finding | Status |
|---|---|---|
| Root entry page | Countdown remains in `index.html` | Verified |
| Future homepage | `home.html` remains separate | Verified |
| Checked-in deployment workflow | No Pages deploy action or artifact publication in the checked-in workflow | Verified |
| Checked-in Supabase secrets | No Supabase deployment secrets are referenced by the checked-in workflow | Verified |
| GitHub Pages source setting | Requires repository Settings / Pages evidence | Unknown |
| GitHub Pages build/deploy environment | GitHub-generated Pages workflow runs exist, but its configuration and environment settings were not available in the repository workflow file | Unknown |
| GitHub environment approvals/secrets | Repository settings not inspected | Unknown |
| Branch protection / rulesets | Repository settings not inspected | Unknown |
| Deployed artifact contents | No artifact download or live-site inspection performed in this audit | Unknown |

The GitHub Pages Actions runs labelled `pages build and deployment` are platform-generated. Their existence alone does not prove the configured source branch/folder, protection rules, or environment secrets. This audit does not claim to have verified those settings.

## Safety controls added

A Deno contract test checks the repository-level invariants:
1. `index.html` still contains the countdown landing page title and December 10, 2026 countdown.
2. `index.html` does not redirect or automatically navigate to `home.html`.
3. `home.html` remains a separate file with its own CrowRules Podcasting homepage title.
4. The checked-in workflow does not include `actions/deploy-pages`, Pages artifact upload, or Supabase secret references.
5. The audit keeps the distinction between checked-in workflow evidence and unverified repository settings.

The test is a regression guard, not a control over GitHub repository settings or the GitHub-hosted Pages deployment service.

## Required manual settings review before any launch

Before activating the new homepage or changing the Pages source:
- Inspect Settings → Pages and record the exact build/deployment source (branch and folder, or workflow).
- Inspect Settings → Environments for Pages and production environment protection rules.
- Inspect repository Actions permissions and deployment branch restrictions.
- Confirm no production Supabase secret is exposed to a static Pages build. Browser code may use only the publishable key; service-role/secret keys must remain server-side.
- Confirm the Pages artifact includes the intended `index.html` and does not replace it with `home.html`.
- Require explicit approval before changing the Pages source, renaming/copying homepage files, adding redirects, or activating the future homepage.

## Explicit non-actions

No repository settings were changed. No GitHub Pages source/environment settings were modified. No branch protection or secrets were inspected or altered. No deploy was triggered manually. No production Supabase credential was read. Neither `index.html` nor `home.html` was modified.

## Phase conclusion

**Repository-level safety audit: COMPLETE. Live Pages settings verification: OPEN. Homepage activation: NOT AUTHORIZED / NOT PERFORMED.**

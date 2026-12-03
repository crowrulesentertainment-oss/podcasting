# CrowRules Podcasting 2027

A cinematic, creator-first podcast platform built with multi-page HTML, CSS, and JavaScript and the existing CrowRules Entertainment Supabase project.

## Current branch

- Branch: `podcasting-2027`
- Current state: clean-rebuild landing page and Phase 1 documentation
- Backend: existing Supabase project `cevylpnoexugwgygvtgu`
- Design direction: photorealistic ravens, real-world scenery, cinematic black, crimson, silver, and gold

## Non-negotiable rebuild rules

- Preserve existing Supabase Auth users, database records, Storage objects, Edge Functions, and RLS policies.
- Do not perform production schema changes as part of frontend-only work.
- Do not replay historical migrations without checking migration history and dependencies.
- Never expose service-role or secret keys in browser code.
- Use one shared Supabase browser client and modular page entry points.
- Reuse existing Groups, badges, creator, catalog, listening, RSS, and admin systems after their access contracts are verified.
- Keep paid infrastructure and monetization inactive until separately reviewed and approved.

## Phase 1

Read [the Phase 1 Foundation Audit](docs/PHASE-1-AUDIT.md) before implementing features. It records the current branch state, recoverable parent-commit implementation, Supabase inventory, advisor findings, proposed architecture, and remaining verification tasks.

## Planned experience

- Public discovery and podcast directory
- Creator Studio and episode publishing
- Free hosting and automatic RSS feeds
- Listener Studio and persistent player
- Guest Lounge
- Existing Groups and community
- Seasonal challenges and achievements
- Rankings and analytics
- Administration and platform operations

## Local development

The frontend is intended to remain deployable as a static multi-page site. Keep environment-specific public configuration separate from application modules. Only a Supabase publishable key may be used in browser code; never commit privileged secrets.

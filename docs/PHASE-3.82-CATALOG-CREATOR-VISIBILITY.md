# Phase 3.82 — Public catalog, creator ownership, and profile privacy

**Status: synthetic disposable PostgreSQL acceptance fixture added.** It does not assert that the live Supabase project has these policies.

## Coverage
- Anonymous catalog reads return published shows only.
- Anonymous episode reads exclude unpublished episodes and episodes under drafts.
- Public views project only safe display columns and use invoker permissions.
- Creators can read their own draft and published content.
- Creator A cannot see or modify Creator B's private show or draft content.
- Creator ID spoofing on insert and ownership transfer on update are rejected.
- Public profiles are readable anonymously; private profiles are not.
- Owners can update their own profile privacy setting.
- Fixture runs in a transaction and the shell runner verifies rollback removes its schema.

## Execution
GitHub Actions runs the fixture only against its disposable PostgreSQL 17 service after the CI Supabase-compatible role bootstrap. It creates synthetic schema `phase382`; no hosted Supabase connection is made.

## Limits
This is a representative policy simulation, not verification of the deployed `podcasts`, `podcast_public_episodes`, creator, or profile policies. The production database was not queried or changed. Live RLS, view definitions, grants, and profile exposure remain **NOT VERIFIED** until a dedicated staging project is available.

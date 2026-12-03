# Phase 2.10 — Creator Studio Automated Browser Tests

**Status:** Browser-test harness and initial workflow suite committed; execution remains pending in a Node/Playwright environment.
**Branch:** `podcasting-2027`
**Production changes:** none. No Supabase project, authentication settings, schema, RLS, storage, or member records were changed.

## Harness

- Playwright runs desktop Chromium and mobile Chromium projects.
- A minimal static server binds only to `127.0.0.1:4173`.
- The Supabase browser SDK module is intercepted in each test. The fixture supplies deterministic sign-in state, creator membership, one show, and one episode.
- Tests use the real Creator Studio page and its real browser-local draft implementation.
- CI installs Node.js 22 and Chromium, then runs `npm run test:e2e` for pull requests and pushes to this branch.

## Initial coverage

1. Signed-out visitor sees the sign-in prompt and not creator records.
2. Authenticated creator opens the editor, sees live preview updates, saves a browser-local draft, reloads, and recovers it.
3. Blank episode titles and malformed chapter JSON are rejected.
4. Discard removes the local recovery copy and resets the editor without server writes.
5. Draft status uses polite, atomic live announcements; mobile editor controls remain visible.

## Run locally

```sh
npm install
npx playwright install chromium
npm run test:e2e
```

The test server is started automatically by Playwright. It serves repository files locally and does not require a Supabase account or network access to production data. CI installs Chromium with system dependencies using `npx playwright install --with-deps chromium`.

## Boundaries and remaining verification

- The remote-draft feature flag remains disabled.
- These initial tests deliberately exercise the local-draft path; remote RPC conflict and recovery behavior remains covered by the SQL regression design and manual checklist, not by this browser fixture.
- The harness has been committed, but tests have not been executed in this authoring environment. The first CI run is the runtime verification gate.
- A passing browser suite does not replace isolated PostgreSQL role/RLS/concurrency tests or the pending production security review.

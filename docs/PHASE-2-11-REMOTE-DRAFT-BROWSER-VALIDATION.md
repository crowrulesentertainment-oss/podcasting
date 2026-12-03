# Phase 2.11 — Remote Draft Browser Testing & Recovery Validation

**Status:** Mocked RPC browser scenarios committed; first GitHub Actions run passed on commit `7b4195cf831d6a9127a444e9454ce82b8b01bbdf`.
**Branch:** `podcasting-2027`
**Production changes:** none. The test suite intercepts the Supabase SDK module and overrides the browser feature flag only within the test page.

## Scenarios added

1. Load a remote draft and save an updated draft using the returned optimistic version.
2. Assert the save RPC receives exactly the six approved editorial fields: title, description, show notes, transcript, tags, and chapters.
3. When the browser recovery copy is newer, require an explicit choice between loading the server copy and keeping the browser copy; prevent saving before the choice.
4. Simulate SQLSTATE `40001`; verify local recovery remains intact, repeated stale saves are blocked, and a page refresh restores the comparison between the browser copy and the latest server draft.
5. Simulate remote deletion failure; verify the local recovery record is not removed.

## Isolation

- Tests use deterministic fixture identities and episode/show data.
- RPC responses are mocked in the browser. No real Supabase project or member account is contacted.
- The remote-draft production feature flag remains `false`.
- No migration, RLS policy, Auth setting, Storage object, or production row is changed.

## Verification boundary

The GitHub Actions workflow runs the browser suite on Chromium desktop and mobile emulation. A green run validates browser-side integration behavior against the mocked RPC contract only. It does not establish PostgreSQL transaction, RLS, role-isolation, or real concurrent-write correctness; those still require an isolated disposable database and controlled JWT-role tests.

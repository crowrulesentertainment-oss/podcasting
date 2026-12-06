# Phase 2.58 — Authenticated Account Lifecycle Verification

## Scope
Exercise the browser account lifecycle using isolated mocked Supabase Auth responses, and retain the disposable PostgreSQL invitation/membership regression as the server-side candidate authorization gate.

## New browser coverage
Added `tests/e2e/auth-lifecycle.spec.js`:
- New registration returns an immediately active session; the browser follows only the validated internal destination and the next page sees the persisted authenticated state.
- Sign-out clears the mock persisted session; after the page reloads, signed-in navigation is absent and signed-out navigation returns.
- An absent/expired browser session does not reveal the private Creator Studio workspace.
- A password-recovery service error is surfaced without displaying a false success message.

The auth flow suite also now targets the visible signup link inside the login card instead of the hidden mobile navigation link when asserting the return URL.

## Existing server-side candidate coverage retained
The disposable PostgreSQL integration runner already executes the Phase 2.28 invitation regression, which verifies:
- Only the intended account can accept an invitation.
- A wrong account is denied.
- Accepted membership receives the assigned role.
- Cancelled and expired invitations cannot be accepted.
- Non-managers cannot invite, list, cancel or revoke.
- Revocation removes active workspace membership and records an audit event.

The Phase 2.57 two-account listener saved/queue isolation test remains in the same disposable PostgreSQL runner.

## Security boundaries and limitations
- Browser tests mock Supabase Auth; they do not create or alter real user accounts.
- The absent-session case models an expired/invalid session as observed by the client. It is not a cryptographic JWT expiry or token-refresh integration test.
- Invitation and revocation checks run against disposable candidate PostgreSQL objects, not the live Supabase project.
- No production Auth settings, user records, database schema, RLS policies, grants, Edge Functions, Storage, secrets or feature flags were changed.
- Listener account sync remains unwired and inactive. Production activation remains a separately approved release decision.

## Validation status
The previous commit's PostgreSQL integration workflow passed, including the Phase 2.57 regression. The previous browser workflow had 95 passing tests and 11 failures in existing Listener Studio, permission-boundary, PWA, shared-navigation/player and authentication assertions. Phase 2.58 adds lifecycle coverage and corrects one auth-test selector, but the complete browser suite must be rerun and all remaining failures triaged before the platform can be called browser-validated.

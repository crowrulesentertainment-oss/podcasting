# Phase 2.45 — Account Identity Review & Sign-in Safety

**Status:** Candidate account identity management and isolated regression coverage implemented; live provider credentials and real OAuth sign-in remain externally gated.
**Branch:** `podcasting-2027`
**Production impact:** No Supabase Auth settings, provider credentials, account identities, or production data changed.

## Account Security page

- Added account-security.html for signed-in users.
- Displays the authenticated user's connected sign-in methods using getUserIdentities().
- Shows only provider name, optional identity email, and connection date; it does not expose raw provider metadata.
- Supports removing a connected identity only when another identity remains.
- Requires an explicit confirmation before unlinking.
- Uses the current authenticated user's session; it does not accept a user ID from the URL or trust provider metadata for authorization.
- Added an Account Security link to the shared signed-in navigation.

## Corrected identity-linking behavior

The earlier Phase 2.44 note that identities would not be automatically linked was incorrect and has been corrected. Supabase Auth can automatically link identities using the same email address, subject to its email verification and uniqueness safeguards. Supabase documents that an unverified email can create account-takeover risk and describes its safeguards.

Manual identity linking is a separate beta capability and is not enabled by this candidate frontend. No dashboard setting was changed. Users should sign in to an existing account before using any future manual-link workflow.

## Security rules

- Authorization continues to depend on the authenticated Supabase user, RLS, and server-side role checks—not user-editable provider metadata.
- Client ID and Client Secret values remain in provider configuration in Supabase, never in browser files.
- The page cannot remove the last remaining identity.
- No automatic account merge code or custom email-based account matching was added.
- No provider linking or unlinking is performed without the user's explicit click and confirmation.

## Validation and limitations

- Added unit tests for private-page metadata, session verification, identity APIs, final-identity protection, confirmation, and role-metadata isolation.
- Added browser tests for signed-out gating, listing connected identities, and refusing to remove the final identity.
- Candidate CI will run the full unit, desktop/mobile browser, disposable PostgreSQL, catalog rollback, and PostgREST test suite.
- These mocked browser tests do not authenticate against Discord, Twitch, Google, Microsoft, or production Supabase.
- Live sign-in still requires provider application credentials, Supabase provider enablement, the Supabase callback allowlist, and website redirect allowlisting.
- No production settings or records were modified.

## Supabase references

- Identity linking: https://supabase.com/docs/guides/auth/auth-identity-linking
- Auth identities: https://supabase.com/docs/guides/auth/identities

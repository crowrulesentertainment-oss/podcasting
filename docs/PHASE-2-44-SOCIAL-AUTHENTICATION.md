# Phase 2.44 — Social Authentication: Discord, Twitch, Google & Microsoft

**Status:** Candidate UI/client integration and isolated desktop/mobile browser validation passed; provider-console setup and live OAuth verification remain pending.
**Branch:** `podcasting-2027`
**Production impact:** No Supabase Auth settings, provider credentials, user records, or production configuration were changed.

## Implemented

- Added social sign-in buttons to both `login.html` and `signup.html`.
- Added Supabase Auth OAuth initiation for:
  - Discord (`discord`, scopes `identify email`)
  - Twitch (`twitch`, scope `user:read:email`)
  - Google (`google`, scopes `openid email profile`)
  - Microsoft / Azure (`azure`, scope `email`)
- All four providers use the shared Supabase browser client and publishable key.
- OAuth returns through a dedicated `auth-callback.html` page, which completes the shared client's PKCE/session exchange before redirecting to the validated same-origin `next` page; untrusted absolute paths and traversal paths fall back to `discover.html`.
- Added provider-specific error feedback and disabled buttons while the redirect is starting.
- Added responsive provider-button styling.
- Password sign-in, email signup, password reset, and existing safe redirect behavior remain available.

## Required external configuration

The client-side integration does not create OAuth applications or configure provider secrets. Before a provider can complete sign-in, an administrator must configure it in the Supabase Dashboard:

1. Open Authentication → Sign In / Providers.
2. Enable Discord, Twitch, Google, and Azure (Microsoft) as desired.
3. Add each provider's Client ID and Client Secret in the Supabase Dashboard only. Never add these secrets to GitHub or browser configuration.
4. Register this Supabase callback URL with each identity provider:

   `https://cevylpnoexugwgygvtgu.supabase.co/auth/v1/callback`

5. In Authentication → URL Configuration, set the production Site URL and add the exact deployed website origin plus the permitted `auth-callback.html` redirect path. Add local development URLs only if needed.
6. Verify provider-specific consent screens, email scopes, and redirect URI settings in each provider console.

Provider application setup:
- Discord Developer Portal: create an OAuth2 application and register the Supabase callback.
- Twitch Developer Console: register an OAuth redirect URL matching the Supabase callback.
- Google Cloud Console: configure an OAuth consent screen and Web application client.
- Microsoft Entra admin center: register an application and create a client secret; use the Supabase Azure provider.

## Account linking and safety

- Supabase Auth may automatically link identities that use the same email address, subject to its email verification and uniqueness safeguards. Users should sign in to an existing account before any manual identity-linking workflow. Manual linking is a separate beta feature and is not enabled by this candidate frontend.
- Do not trust provider profile metadata for admin, creator, or other authorization decisions. Existing RLS and server-side role checks remain authoritative.
- No provider client secret, service-role key, or secret key is shipped to the browser.
- The current implementation does not silently merge accounts that happen to share an email address.

## Validation and release gate

- Added unit contract tests for the four provider IDs/scopes, login/signup controls, safe same-origin redirects, and absence of browser secrets.
- The canonical candidate CI workflow passed all four jobs on commit `7d0d7412619ec56394f0d901db4146bccd0aa77c`: unit/security contracts, desktop/mobile browser suite, disposable PostgreSQL integration/rollback, catalog migration/rollback, and isolated PostgREST HTTP authorization. Run: https://github.com/crowrulesentertainment-oss/podcasting/actions/runs/47558872072.
- The standalone Creator Studio browser workflow also passed: https://github.com/crowrulesentertainment-oss/podcasting/actions/runs/47558872111.
- Live end-to-end OAuth cannot be certified until provider applications, secrets, callback URLs, and Supabase redirect allowlists are configured. Do not describe OAuth as production-live before that verification.
- No production Auth configuration was changed as part of this phase.

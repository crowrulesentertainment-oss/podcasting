# Phase 3.187 — Queue Staging Harness & Environment Guard

## Purpose
Prepare a safe harness for eventual staging integration without connecting to any Supabase project.

## Implemented
- Explicit `environment: "staging"` is mandatory.
- The declared staging project reference must be valid and different from the production project reference.
- The HTTPS Supabase URL hostname must exactly match the declared staging project.
- Only a user-session credential mode is accepted; privileged credential properties are rejected.
- Writes and live server-read integration must both remain disabled.
- The runner accepts an injected synthetic read adapter and synthetic test cases only. It creates no Supabase client and performs no network/database requests.
- Results disclose only test names and pass counts.

## Automated coverage
- Valid isolated target accepted.
- Production environment and production project rejected.
- URL mismatch, non-HTTPS URL, and unexpected URL path rejected.
- Service-role credential mode and privileged credential property rejected.
- Writes or live integration enabled rejected.
- Synthetic contract cases pass/fail closed as expected.

## Not yet tested
This is not an actual staging integration, live JWT verification, PostgREST/RLS test, Edge Function deployment, rate-limit test, or browser bundle scan. A separate staging Supabase project and independently verified endpoint are still prerequisites. No production or staging credentials are requested or stored.

## Safety boundary
No Supabase project was connected. No database, Auth, Storage, schema, policy, grant, migration, Edge Function, production write, or feature flag was changed. Production remains excluded.

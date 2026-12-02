# CrowRules Podcasting — Clean Rebuild

This repository has been reset for a clean rebuild of the CrowRules Podcasting platform.

## Rebuild principles
- Preserve the existing Supabase project, authentication, database, and Row Level Security policies.
- Keep secrets and service-role keys out of the repository and browser code.
- Rebuild the public website and member experience in clearly separated modules.
- Reconnect existing backend data only after the new frontend structure is ready.

No Supabase data, storage objects, users, or database policies are changed by this repository reset.

# Phase 3.46 — Listener Collection Backup, Import & Restore

## Scope

This phase adds portable backups for custom Listener Studio collections. It is intentionally browser-local and does not add cloud synchronization or alter the existing account-storage boundary.

## Features

- Export all custom collections in a versioned `crowrules-listener-collections` JSON envelope.
- Import the versioned envelope and legacy single-collection exports created by earlier Listener Studio versions.
- Validate file size, JSON shape, collection count, name and description bounds, supported artwork styles, and show identifier types before changing local state.
- Merge mode combines collections with matching names (case-insensitive) and de-duplicates show IDs.
- Replace mode asks for explicit confirmation before replacing the current custom collection set.
- Failed storage writes restore the in-memory collection set and report that nothing was saved.

## Privacy and safety

- Files are read locally in the browser; they are not uploaded to a server.
- Imported URLs are not trusted or executed. Show identifiers are treated as plain strings and rendered through existing catalog lookups.
- Data remains in the existing account-scoped localStorage key. It does not synchronize across devices.
- No Supabase tables, migrations, RLS policies, grants, secrets, notification delivery, or production settings are changed.
- The protected root `index.html` remains untouched.

## Verification

GitHub Actions type-checks Listener Studio and runs source-contract regression tests. These checks do not replace interactive browser testing with real backup files and multiple accounts.

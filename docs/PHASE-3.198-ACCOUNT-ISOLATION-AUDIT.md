# Phase 3.198 — Account Isolation and Queue Ownership Audit

## Scope

Synthetic account-isolation tests for the composed authenticated queue runtime. No production Supabase project, production queue, real browser storage, or real user data is used.

## Code correction

The audit identified a stale-read exposure: `diagnostics()` awaited the queue adapter and then returned its counts without checking whether the authenticated owner had changed during the read.

The runtime now snapshots the verified owner and lifecycle generation before reading. After the asynchronous read, it returns only a locked/empty result if sign-out, stop, or an Auth lifecycle event changed the generation or owner. This prevents a delayed result for account A from being displayed after account B becomes active.

## Automated scenarios

Six synthetic tests cover:
1. Two independent runtimes share a test store but see only records matching their own owner ID.
2. A changed Auth identity is re-verified before subsequent queue reads.
3. Sign-out during a pending diagnostics read suppresses stale account data.
4. Account switching during a pending read suppresses the previous owner's result.
5. Sign-out followed by sign-in binds the new owner rather than reusing the previous account.
6. Verification failure after an account switch leaves diagnostics locked.

## Limits and integration requirements

The owner filter is passed to the injected queue adapter. These tests verify the runtime's requested owner scope and a correctly scoped mock adapter; they do not prove that any production IndexedDB/localStorage adapter correctly enforces ownership. The actual storage implementation must be separately audited to ensure every record is partitioned by immutable owner ID, and that query, update, delete, and recovery operations enforce the same boundary.

This does not provide cross-tab coordination or protect against arbitrary same-origin malicious script execution. Server authorization and Supabase RLS remain required for network access.

## Release decision

The stale asynchronous diagnostics result is fixed in the prototype and six synthetic tests are added. No Listener Studio integration, production Supabase changes, database/schema/RLS/grant changes, or queue activation is included. Synchronization remains disabled by default.

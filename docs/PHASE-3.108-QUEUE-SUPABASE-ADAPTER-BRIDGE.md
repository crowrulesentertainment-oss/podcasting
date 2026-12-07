# Phase 3.108 — Queue-to-Supabase adapter bridge

## Delivered

Adds `prototypes/collection-sync-supabase-bridge.js`, a strict adapter between:
- the persistent queue contract: `applyOperation(operation, authenticatedUserId)`;
- the repository contract: `applyOperation({ principalId, accessToken, request })`.

The bridge:
- rejects account mismatch before requesting a token or calling the repository;
- requests a fresh access token through an injected authenticated-session provider and never stores it;
- maps the queue operation ID, collection, revision, action, and payload to protocol version 1;
- binds a successful repository acknowledgement to the exact submitted operation ID;
- converts the repository's `current` conflict snapshot into the queue's `snapshot` field;
- maps permanent outcomes to a terminal `permanent` result without exposing raw database details;
- treats session, repository, and malformed response failures as retryable.

## Queue safety change

The queue now marks permanent adapter outcomes as failed and stops at failed or conflicted items. It will not automatically retry a permanent failure or allow later ordered operations to pass the unresolved item. This also fixes repeated sends of items that already reached the maximum retry count.

## Tests

`supabase/tests/phase-3.108-queue-supabase-bridge.test.ts` covers request mapping, exact acknowledgement binding, account isolation, conflict mapping, permanent outcomes, retryable failures, malformed operations, and terminal queue behavior.

These are synthetic Deno contract tests. They do not contact Supabase or establish deployed schema/RLS/grants.

## Not included

- No production Listener Studio wiring.
- No production Supabase changes or migrations.
- No credential persistence.
- No hosted staging or paid services.
- No automatic retry scheduler; failed items remain quarantined pending a separately designed user-reviewed recovery action.


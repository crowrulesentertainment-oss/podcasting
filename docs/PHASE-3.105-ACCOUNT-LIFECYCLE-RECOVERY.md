# Phase 3.105 — Authenticated account lifecycle and safe queue recovery

## Implementation

- Persistent queue restore now requires the authenticated account ID and rejects missing or mismatched identity before reading the account's queue.
- Flush checks the authenticated account before acquiring a cross-tab lock or invoking the adapter.
- Sign-out pauses the local sync client and persists its state. Pending operations remain stored under the original account key; they are not rebound to another account or automatically deleted.
- Reauthentication as the same owner can restore and resume that account's queue.
- Invalid or cross-account snapshots return `recovery-required`. The original stored record is left untouched and is not overwritten by an empty snapshot.
- Recovery data can be exported through the in-memory wrapper. Deletion requires the explicit `discardRecoverySnapshot()` call.
- The in-memory sync client now exposes an explicit pause method.

## Safety boundaries

- A different account gets a separate wrapper and separate owner-keyed queue. It cannot flush, restore, or resume the previous account's operations.
- Sign-out retains pending local work. This avoids silent loss but means shared-device users should understand that local queue records remain in browser storage.
- Recovery export may contain user-generated operation payloads. Treat it as private data and do not send it to analytics or logs.
- IndexedDB is not encrypted. Do not store credentials, access tokens, or unnecessary personal information in queue operations.
- This is a client-side lifecycle contract. It does not change Supabase Auth, RLS, server idempotency, production UI, or any hosted project.

## Verification

Deno contract tests cover auth-gated restore, account mismatch before lock acquisition, sign-out retention, corrupt-record preservation, explicit discard, and same-account reauthentication. These tests use synthetic in-memory storage; real browser persistence remains a separate manual/browser-runner validation task.

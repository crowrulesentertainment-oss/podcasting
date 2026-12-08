# Phase 3.122 — Real Browser Integration and Recovery Validation

## Purpose

Provide a manual browser harness that composes the actual connectivity monitor, IndexedDB persistence, persistent queue, and Web Locks using synthetic operations and a fake adapter. It does not contact Supabase.

## Run

1. Serve the repository's `prototypes/` directory from localhost or HTTPS.
2. Open `listener-sync-browser-validation.html`.
3. Confirm the browser signal is displayed. Remember that an ONLINE browser signal does not prove the remote API is reachable.
4. Select **Queue synthetic operation**. Confirm the adapter is not invoked.
5. In DevTools Network settings, select **Offline**. Confirm the page reports OFFLINE.
6. Select **Sync now** while offline. Confirm it is blocked and the queued operation remains.
7. Restore **Online**. Confirm the page says the queue is waiting and does not automatically invoke the adapter.
8. Select **Sync now**. Confirm the same queued operation ID is sent and acknowledged.
9. Queue another operation, select **Reload persistence proof**, then reload the page. Confirm IndexedDB restores the pending operation.
10. Open a second tab at the same URL. In tab A select **Hold lock**; while the lock is held, select **Test lock contention** in tab B. Confirm tab B cannot acquire it.
11. Select **Clear synthetic queue** when finished.

## Browser matrix

Run the procedure in current Chrome, Edge, Firefox, Safari, and mobile Safari/Chrome where available. Record browser/version, OS, date, each test outcome, and any console errors in the release evidence. A browser without Web Locks must fail closed rather than attempt an unlocked sync.

## Acceptance gates

- Offline blocks adapter invocation.
- Online recovery never initiates a send without a user action.
- Explicit Sync now resumes the same queued operation ID.
- IndexedDB state survives reload and restores under the same synthetic owner.
- A second tab cannot acquire an account lock already held by the first.
- Clearing the synthetic queue removes its stored snapshot.

## Limits and safety

This is a manual real-browser test harness plus automated deterministic unit coverage. It is not a cross-browser CI farm and does not constitute actual Chrome/Firefox/Safari execution evidence until someone runs and records the matrix. No production Listener Studio wiring, live Supabase request, production data, DDL, grant, policy, credential, or deployment change is part of this phase.

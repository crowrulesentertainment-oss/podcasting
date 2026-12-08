# Phase 3.121 — Browser Offline Detection and Network Recovery

## Scope

Adds a framework-neutral browser connectivity monitor and wires it into the isolated Listener Studio sync runtime. The monitor listens for browser `online` and `offline` events. Its signal is advisory: `navigator.onLine` and browser events do not prove that Supabase or any other endpoint is reachable.

## Safety behavior

- Offline state blocks queue sends before the adapter is called.
- The queue checks connectivity before each ordered operation. If connectivity drops during an in-flight request, that request is allowed to settle; later queue items are not sent.
- Pending operations retain their operation IDs, retry metadata, and account scope in IndexedDB.
- A transition back online changes status to `online-awaiting-user`; it never schedules or triggers a flush.
- The user must explicitly select Sync now. The existing runtime revalidates the authenticated account and the persistent client still requires Web Locks.
- A request that fails after a connection drop remains governed by the existing bounded retry policy and retains its original idempotency ID.
- Connectivity does not replace actual adapter success/failure results.

## Verification

Focused Deno tests cover initial offline state, event transitions/disposal, blocked adapter calls, recovery without automatic sends, an offline transition during an in-flight request, explicit resumption, persistence/restore, and status copy.

This remains a prototype-only change. No production Listener Studio files, hosted Supabase schema, grants, policies, records, credentials, or settings are changed. Browser-specific manual validation across Chrome, Firefox, Safari, and mobile remains a separate release gate.

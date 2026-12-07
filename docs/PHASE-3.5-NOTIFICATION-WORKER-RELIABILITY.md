# Phase 3.5 — Notification Worker Reliability & Concurrency

## Source changes

- Each successful claim receives a fresh UUID lease token. Suppression, retry, and completion updates must match the active token, preventing a worker with an expired/reclaimed lease from overwriting the current owner's state.
- Expired and malformed processing leases (including a null `locked_at`) are requeued and have their old token cleared.
- Retry accounting uses the attempt count returned by the successful compare-and-set claim, so the fifth claimed attempt is terminal.
- The outbox now stores `lock_token`; the notification table receives a partial unique expression index on `metadata->>'editorial_outbox_id'`. This database uniqueness constraint is the final guard against duplicate notifications when a stale worker and a replacement overlap.
- Duplicate-key error `23505` is treated as evidence that the notification was already inserted; other insert errors use the retry path.
- Worker response includes bounded counts for recovered, selected, sent, failed, skipped, and lease-lost jobs. It does not expose recipient data or error payloads.

## Safety and compatibility

- The change is source-only. The migration remains unapplied and the Edge Function remains undeployed.
- No service-role key, worker secret, or credentials are stored in the repository.
- Missing preference rows retain the existing enabled-by-default behavior; this remains a product decision to confirm before release.
- The unique index assumes the confirmed JSONB `metadata` column on `podcast_creator_notifications`. Staging preflight must verify the index can be created and that existing editorial outbox IDs contain no duplicates before migration.
- This worker uses the existing `publishing` notification type and existing preference fields.

## Validation boundary

GitHub Actions runs a Deno type-check of the Edge Function and the Deno source-contract suite. It does not prove PostgreSQL concurrency, index creation, Edge Function runtime behavior, or actual RLS. Those still require an isolated healthy staging project. Production activation remains blocked pending staging validation and explicit approval.

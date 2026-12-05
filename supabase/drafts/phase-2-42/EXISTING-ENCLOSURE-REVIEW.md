# Existing RSS enclosure endpoint review

The production `podcast-rss-enclosure` function is active at version 4 with JWT verification disabled because it is a public RSS media endpoint. Its source was inspected read-only on December 5, 2026.

It already enforces:
- episode `status=published`, `is_published=true`, `is_active=true`, and `access_level=free`
- parent podcast `status=published`
- media asset type `audio` and expected private bucket
- asset owner must be a manager of the parent show
- normalized derivative must be complete and scoped under the owner's asset directory
- short-lived signed Storage URL, GET/HEAD support, and byte-range forwarding

The candidate RSS feed now emits only this endpoint as the enclosure URL. This avoids placing raw database audio URLs into feed XML and centralizes public/private media checks.

No production Edge Function was changed.

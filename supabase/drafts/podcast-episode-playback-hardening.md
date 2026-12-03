# Draft — Harden podcast-episode-playback before enabling public playback

**Status:** Review-only patch note. Not deployed.
**Current deployment:** `podcast-episode-playback` v5, `verify_jwt = false`.

The current privileged episode lookup filters by ID, `status = 'published'`, and `is_published = true`, but does not check `is_active` or `access_level` in the query.

Update the lookup chain to include both predicates:

```ts
const { data: episode, error: episodeError } = await admin
  .from("podcast_episodes")
  .select("id,podcast_id,title,status,access_level,audio_url,media_asset_id")
  .eq("id", episodeId)
  .eq("status", "published")
  .eq("is_published", true)
  .eq("is_active", true)
  .eq("access_level", "free")
  .maybeSingle();
```

The existing parent podcast published check, private derivative ownership check, caller token validation, and signed URL creation should remain unchanged.

After deployment, verify:
- Published + active + free public audio resolves anonymously.
- Published + active + free private derivative requires a valid signed-in user and authorized creator-media ownership.
- Draft, unpublished, inactive, premium, and missing episodes return 404 or 403 without a signed URL.
- An unpublished parent show blocks playback.
- No secret key or service-role credential is exposed to the browser.

Do not change `verify_jwt = false` without reviewing the anonymous public-free playback contract; the function manually validates a real user token before issuing private derivative URLs.

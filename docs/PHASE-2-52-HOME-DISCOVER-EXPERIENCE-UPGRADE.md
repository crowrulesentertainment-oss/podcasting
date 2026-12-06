# Phase 2.52 — Home and Discover Experience Upgrade

**Branch:** `podcasting-2027`  
**Status:** Implemented and statically reviewed.  
**Production impact:** No production activation, Supabase schema, RLS, Auth, or Edge Function changes.

## User-facing changes

- Added a catalog sort selector to the Home and Discover pages.
- Added three options: Featured first, Newest first, and Title A–Z.
- Show sorting uses existing public catalog fields only.
- Episode results are consistently sorted newest-first.
- Episode result status now reports the number of matching results.
- Clear filters also restores the default Featured first sort.
- Refined catalog toolbar, card, episode-row and mobile control styling.
- Removed the duplicate Product Launch Day badge from the Home page body; the shared footer remains the single site-wide badge location.

## Data and security

No new database fields or queries were introduced. The existing published-show and published, active, free-episode filters remain unchanged. The browser continues to request playback through the existing `podcast-episode-playback` Edge Function and does not read raw audio URLs from catalog tables.

## Files updated

- `index.html`
- `discover.html`
- `assets/js/catalog.js`
- `assets/css/catalog.css`

## Validation

Static inspection confirms the sort controls are present on both pages, change events re-render the catalog, and clearing filters restores the default sort. GitHub Actions browser and PostgreSQL workflows were still running or pending when checked; this is not a claim that those workflows passed. Manual desktop/mobile browser validation remains outstanding.

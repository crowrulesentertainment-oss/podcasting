# Phase 2.43 — Local Page and Asset Integrity

**Status:** Implemented; all unit tests and the full candidate workflow passed December 5, 2026.
**Branch:** `podcasting-2027`
**Production impact:** None.

## Finding and fix

A repository-wide scan of all 14 HTML pages found two stale script references on the December 7 transition page:
- `assets/js/product-launch-badge.js`
- `assets/js/transitions.js`

Neither file existed in the branch. The dead script tags were removed. The page already renders its countdown and launch badge markup without these scripts, so no working page behavior was removed.

## Regression protection

Added `tests/unit/local-asset-links.test.js`:
- Recursively discovers every HTML page in the repository.
- Checks local `href` and `src` targets.
- Ignores external schemes, protocol-relative URLs, and in-page anchors.
- Fails the unit suite with the exact page and broken reference when a local file is missing.

The check runs through the existing `npm run test:unit` step in the Creator Studio and canonical candidate workflows.

## Validation

- Unit suite passed on the latest candidate commit.
- Desktop/mobile browser suite: 86 passed.
- All four canonical candidate jobs passed in [run #47555656974](https://github.com/crowrulesentertainment-oss/podcasting/actions/runs/47555656974).

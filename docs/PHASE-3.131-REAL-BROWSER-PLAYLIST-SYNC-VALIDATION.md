# Phase 3.131 — Real browser playlist sync validation

## Purpose
Provide a browser-run validation surface for the assembled Phase 3.130 workflow. It uses actual IndexedDB and Web Locks with synthetic identifiers and fake create/apply adapters.

## Run
1. Serve the repository's `prototypes` directory over localhost or HTTPS (for example, `python -m http.server 8000` from that directory).
2. Open `playlist-full-sync-browser-validation.html` in a current Chromium-based browser.
3. Select **Run end-to-end test**. A passing result verifies IndexedDB writes, close/reopen recovery, dependent-operation blocking until the canonical playlist UUID is acknowledged, and explicit queue sync/acknowledgement.
4. Select **Simulate offline gate** to disable the injected send gate; the workflow must not send. **Restore online state** does not trigger automatic sync.
5. For actual two-tab lock contention, follow the page's two-tab DevTools instructions. Keep both tabs in the same browser profile.
6. Record browser/version, date, PASS/FAIL output, and any console errors. Clear only the two named Phase 3.131 validation databases when finished.

## Boundaries
- Databases: `crowrules-phase3131-playlist-validation` and `crowrules-phase3131-sync-validation` only.
- Owner and episode IDs are synthetic.
- Playlist creation and operation apply adapters are local fake functions.
- No Supabase URL, key, auth session, production storage, or Listener Studio production page is loaded.
- GitHub Actions cannot substitute for manual browser verification. No claim of browser execution is made by adding this harness.
- This page is intentionally separate from the earlier Phase 3.128 IndexedDB recovery page.

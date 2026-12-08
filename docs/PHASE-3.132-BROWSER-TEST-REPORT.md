# Phase 3.132 — Browser test results and sync reliability

## Purpose
Add a portable, user-controlled report to the Phase 3.131 real-browser harness. The report captures the actual single-tab browser run, browser capability metadata, the separately observed two-tab Web Locks result, and console errors supplied by the tester.

## Run and report
1. Serve the repository's `prototypes` directory over localhost or HTTPS (for example, `python -m http.server 8000` from that directory).
2. Open `playlist-full-sync-browser-validation.html` in a current browser and select **Run end-to-end test**.
3. Confirm the output reports PASS. This exercises actual IndexedDB persistence/reopen, canonical playlist ID recovery, dependent-operation blocking, offline gating, and explicit sync using synthetic data and fake adapters.
4. Open the page in a second tab in the same browser profile and perform the DevTools Web Locks contention steps on the page. Enter the observed PASS/FAIL result in **Two-tab lock result**.
5. Enter any relevant browser console errors, or write that none were observed.
6. Select **Copy test report** or **Download test report**. The JSON report includes browser user-agent, report timestamp, single-tab test result, manual two-tab result, console notes, and the two validation database names.
7. Share the copied/downloaded report in the development conversation for review.

## Reliability coverage and limits
- Single-tab browser path: IndexedDB persistence and close/reopen recovery; dependent operation remains blocked until the canonical server-generated playlist UUID is acknowledged; offline gate; explicit sync and acknowledgement.
- Two-tab path: Web Locks contention is still a manual DevTools check. The report does not infer success; it records only the tester's entry.
- The report is generated locally on demand. It is not automatically uploaded, emailed, or persisted by the harness.
- A PASS from the single-tab run does not mean the two-tab check passed. Browser metadata is descriptive, not a cross-browser certification.
- Automated Deno contract tests verify the report controls/schema hooks exist; they do not execute a browser.

## Safety boundaries
- Uses only synthetic owner/episode identifiers and fake local adapters.
- Validation databases: `crowrules-phase3131-playlist-validation` and `crowrules-phase3131-sync-validation`.
- No Supabase endpoint, credential, auth session, production storage, production Listener Studio page, or live user data is accessed.
- No production migration, grants, RLS changes, activation, or paid resources.

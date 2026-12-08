# Phase 3.166 — Cross-Browser Compatibility and Accessibility

**Scope:** Chromium, Firefox, and WebKit browser automation against local synthetic prototypes.

## Browser matrix
- GitHub Actions matrix installs and runs each engine independently.
- Smoke tests open both synthetic prototype pages, inspect core controls, and create a local queued operation.
- The Phase 3.165 suite remains available as the deeper Chromium regression suite.

## Accessibility checks
- axe-core scans both prototype pages against WCAG 2.1 A/AA rule tags.
- Keyboard smoke test confirms focus can move to controls and the focus indicator is visible.
- Simulation event log and validation feedback expose polite live regions.
- Form labels were associated with their controls; status messages are announced; the manual checklist save action now records its selected state.

## Evidence
Each browser job uploads its Playwright report, traces, screenshots, and video evidence for 14 days.

## Interpretation and limitations
- Automated axe checks are a useful regression gate, not a formal accessibility conformance audit.
- Keyboard automation is not a substitute for screen-reader testing with NVDA, VoiceOver, or TalkBack.
- Desktop browser engines do not replace testing on physical iOS/Android devices.
- No production Supabase, network backend, credentials, or production Listener Studio writes are used.
- Production remains NO-GO until production schema/RPC/security verification, staging rehearsal, manual assistive-technology and device testing, and explicit cutover approval.

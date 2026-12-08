# Phase 3.167 — Real-Device and Assistive-Technology Readiness

## Purpose
Adds a manual validation center for human testing on physical devices and with assistive technologies. This closes the process gap between automated browser-engine checks and real-world accessibility/device verification.

## Test center
Open: `/prototypes/phase-3.167-device-a11y-readiness.html`

The page captures:
- Device/model, operating-system version, browser, assistive technology, viewport and orientation.
- Android phone/tablet checks.
- iPhone/iPad checks.
- TalkBack, VoiceOver, NVDA, keyboard, focus order, live announcements, and zoom checks.
- Touch operation, orientation, interruption, reduced motion, and evidence references.
- Tester-reported outcomes and a downloadable JSON report.

## Automation
The Phase 3.167 Playwright suite runs on Chromium, Firefox, and WebKit and verifies the checklist structure, progress counter, report download, safety boundary, and axe-core WCAG 2.1 A/AA scan.

## Manual work still required
No physical Android/iOS device or real assistive-technology session is simulated by CI. The tester must perform those checks and attach their own evidence. A checked item means tester-reported completion only.

## Safety
The readiness page is static and local-test-oriented. It does not call Supabase, production APIs, or production Listener Studio. Do not enter passwords, personal information, real creator data, or account identifiers. No production schema, RLS, RPC, grants, or data are changed.

## Release gate
This phase does not constitute WCAG certification, device signoff, staging approval, or production authorization. Production remains NO-GO pending reviewed hosted RPC/schema/security verification, a staging rehearsal, actual device and assistive-technology evidence, and explicit cutover approval.

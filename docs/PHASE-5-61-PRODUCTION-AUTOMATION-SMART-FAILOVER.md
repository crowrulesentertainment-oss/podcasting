# Phase 5.61 — Production Automation, Smart Failover & Recovery Orchestration

Adds a lead-only emergency console to the festival Network Master Control page.

- A 0–100 readiness heuristic uses endpoint state/freshness, open incidents, archive failures and whether a passed Phase 5.60 rehearsal exists.
- Production leads can acknowledge incidents and escalate them through three levels. Escalation records severity, timestamp, note and recommended action.
- The console supplies guided standby steps for connectivity, incident and archive issues.
- It does not send SMS/email, switch OBS scenes automatically or guarantee uptime. Destination operators must select a pre-tested local standby scene and verify program audio/output.

## Security correction
The migration corrects the existing incident staff RLS predicates that compared s.festival_id to itself. The corrected policy scopes staff membership to the incident's festival ID. Incident management is limited to the festival owner and designated production leads; festival staff can read incidents within their own festival.

## Validation boundary
No active festival, studios, routes or recordings currently exist. The readiness score and real-world failover must be exercised with actual test data before production use.

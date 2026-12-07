# Phase 3.39 — Listener Discovery Controls & Transparency

## Listener-facing changes
- Expandable per-show explanation lists the recommendation signals that apply: saved interests, category feedback, listening activity, show-level feedback, network rankings, and discovery freshness.
- Reset feedback clears liked/disliked show and category signals without changing saved topic interests or dismissed suggestions.
- Clear discovery history removes the Recently Recommended list.
- Clear topic interests empties the listener's saved category preferences.
- Privacy copy explains that recommendation signals and discovery history remain browser-local and account-scoped.

## Storage and safety
These controls update only browser localStorage for the active account. No server-side profile changes, database migrations, RLS/grants, or notification delivery changes are made.

## Validation
Regression tests cover controls, explanatory disclosure, and privacy messaging. PostgreSQL CI uses disposable test resources.

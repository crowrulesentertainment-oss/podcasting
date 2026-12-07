# Phase 3.45 — Listener Collection Discovery and Management

## Management controls
- Search custom collections by name, description, or included show title.
- Filter to all, collections with shows, or empty collections.
- Sort by most recently updated, name A–Z, or show count.
- Duplicate a custom collection, preserving show order, artwork, and description.
- Export collection metadata and show links as JSON.

## Storage
The existing account-scoped browser storage remains authoritative. An optional updatedAt field is added as collections are edited; older records without it remain supported and sort after records with a timestamp when using recent-first order. Export is user-initiated and downloads a local JSON file. It does not publish a collection or change visibility.

## Empty states
The studio distinguishes a genuinely empty library from a search/filter result with no matches and gives a clear next action.

## Validation
Regression tests cover the management controls, search/filter/sort contracts, duplicate/export actions, and responsive styling. No database schema, RLS, grants, production secrets, or production activation changes.

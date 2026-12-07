# Phase 3.36 — Personalized Listener Dashboard

## Overview
Listener Studio now opens with a compact dashboard summarizing the listener's current activity and providing direct navigation to frequently used areas.

## Dashboard metrics
- Continue listening: current unfinished playback progress entries.
- Shows you follow: the existing account-scoped followed-show list.
- Saved episodes: the existing browser-local saved episode collection.
- Unread alerts: the current account-scoped browser-local unread episode alerts.

## Navigation
Dashboard cards link to Continue Listening, Following, Saved Episodes, and the Notification Center. Additional shortcuts lead to Listening History, Playlists, personalized Recommendations, and Listener Profile.

## Data and safety boundaries
The dashboard reuses existing Listener Studio data and does not introduce database queries, tables, migrations, RLS changes, or grants. Saved episode and notification counts retain their existing browser-local behavior. No email, push, or server-side notification delivery is enabled. The protected countdown landing page and production activation state remain unchanged.

## Validation
The sitewide regression suite checks dashboard metrics, shortcut destinations, and responsive dashboard styling. GitHub Actions also runs the existing disposable PostgreSQL integration job; it does not touch production resources.

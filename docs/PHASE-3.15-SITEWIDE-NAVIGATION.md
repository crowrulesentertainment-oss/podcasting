# Phase 3.15 — Sitewide Navigation Organization

## Navigation structure

The shared app shell now presents a consistent information architecture across all functional Podcasting pages:

- **Home** — platform landing page.
- **Discover** — podcast discovery and directory.
- **Our network** — the network overview section on the home page.
- **Community** — member directory, activity feed, circles, and notifications.
- **Studios** — Listener Studio and Creator Studio.
- **Account** — a compact signed-in menu with Listener Studio, Creator Studio, Notifications, and Sign out; signed-out visitors see Sign in and Join.

The footer mirrors the same destinations in clear Explore, Community, and Your spaces groups, with a separate launch-countdown link.

## Interaction and accessibility

- Shared navigation is rendered by `assets/js/app-shell.js`; styling is in `assets/css/shell.css`.
- Current-page links receive `aria-current="page"`, and the containing group is marked active.
- Mobile navigation has an explicit expanded state, supports Escape to close, closes after navigation, and closes when clicking outside the header.
- Native `details/summary` controls provide keyboard-operable Community, Studios, and Account menus.
- Focus-visible styling is provided for header and footer navigation.
- Signed-in email text is HTML-escaped before rendering.
- Sign out continues to use Supabase Auth.

## Sitewide coverage

All 15 functional HTML pages use the shared header, footer, and app-shell module. The root `index.html` December 10 countdown page is intentionally separate and unchanged. Detail pages such as podcast and episode pages remain directly addressable from content links rather than being exposed as generic navigation destinations without their required item context.

## Validation

The Phase 3.15 Deno regression suite checks navigation destinations, accessible/mobile interaction contracts, account sign-out wiring, shared-shell coverage across functional pages, and isolation of the countdown landing page.

No database schema, RLS, Auth settings, player behavior, production hosting settings, or notification delivery behavior is changed in this phase.

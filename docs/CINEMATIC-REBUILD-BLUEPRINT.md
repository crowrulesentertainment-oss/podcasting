# CrowRules Podcasting — Cinematic Rebuild Blueprint

## Creative direction

- Visual direction: hybrid cinematic Pacific Northwest + premium broadcasting.
- Raven identity: authentic raven photography paired with the silver/crimson raven emblem.
- Homepage: streaming discovery + professional broadcasting network.
- Scope: complete public website, creator tools, listener experience, community, and administration.
- Intro: full cinematic raven-flight introduction.
- Canonical development branch: `main`. All future implementation commits go directly to `main` unless the owner explicitly changes this instruction.
- Countdown protection: root `index.html` remains the December 10, 2026 countdown page until an explicitly approved launch transition.

## Brand system

### Palette
- Midnight: `#090B10`
- Charcoal: `#12151C`
- Raised surface: `#1A1E27`
- Crimson: `#8F172B`
- Crimson highlight: `#B3263D`
- Raven silver: `#BFC4CC`
- Soft silver: `#E0E3E8`
- Heritage gold: `#B99A62`
- White: `#F7F8FA`
- Muted text: `#A7ADB7`

Crimson is the primary action accent. Silver belongs to the raven mark and structural details. Gold is reserved for heritage, Founding 50, and premium editorial accents.

### Photography and art direction
Use authentic, high-quality photographic imagery depicting:
- Ravens in natural environments, in flight, perched, and in close-up.
- Pacific Northwest evergreen forests, mountain ranges, coastlines, mist, rain, and dawn.
- Tacoma and South Sound city environments where relevant.
- Real recording studios, microphones, headphones, mixing desks, and broadcast control rooms.

Avoid cartoon ravens, generic vector birds, repeated hero images, obvious synthetic imagery, and stock-photo repetition. Use descriptive alt text, responsive crops, optimized image formats, and a consistent dark overlay where text must sit over photography. Verify image licensing and hotlink permissions before production use.

## Homepage experience

1. Full-bleed cinematic landscape hero with an authentic raven visual.
2. Brand emblem and concise navigation.
3. Headline: “Your Voice. Your Story. Your Network.”
4. Primary actions: Explore Podcasts and Start Your Podcast.
5. Featured and trending podcast shelves.
6. New releases and recently updated episodes.
7. CrowRules Originals and network programming.
8. Creator spotlight and Founding 50 recognition.
9. Community and creator recruitment call-to-action.
10. Footer with company links, policies, and social destinations.

The homepage should feel like a streaming service while retaining clear broadcast-network identity and creator onboarding.

## Cinematic introduction

- Full-screen, skippable raven-flight sequence.
- Authentic raven imagery/video over a Pacific Northwest landscape.
- Restrained sound design; audio must never autoplay without a clear user gesture.
- Silver/crimson emblem reveal and “TIME TO SOAR” title.
- Smooth transition into the homepage.
- Persistent skip control, keyboard accessibility, reduced-motion alternative, mobile-safe performance, and session-aware replay behavior.
- Never block direct navigation, authentication callbacks, or accessibility preferences.

## Site architecture

### Public discovery
- Home / Discover
- Podcast directory
- Search and category results
- Featured, trending, and new releases
- Show detail
- Episode detail
- Creator profile
- CrowRules Originals
- About, contact, help, policies

### Creator experience
- Creator dashboard
- Show management
- Episode management
- Drafts and episode editor
- Artwork and media library
- Publishing readiness
- RSS feed management
- Analytics and audience insights
- Creator profile and settings

### Listener experience
- Listener Studio
- Following and saved shows
- Listening history
- Queue and playlists
- Continue listening
- Playback preferences
- Recommendations

### Community and network
- Guest Lounge
- Groups
- Founding 50
- Badges and achievements
- Challenges
- Collaborations
- Creator spotlights
- Network programming

### Administration
- Admin dashboard
- Creator and show review
- Episode moderation
- Featured placements
- Community moderation
- Reports and audit history
- Platform configuration

## Shared experience requirements

- One responsive site-wide navigation system.
- Consistent account/session state across all pages.
- Persistent audio player that survives page navigation where technically supported.
- Keyboard-accessible menus, dialogs, forms, and player controls.
- WCAG-conscious contrast, visible focus, semantic headings, and reduced-motion support.
- Mobile-first layouts and touch-friendly controls.
- Search, empty, loading, error, and offline states designed consistently.
- No false “live” counts, ratings, analytics, or playback claims.

## Supabase preservation contract

Project: `cevylpnoexugwgygvtgu`.

Preserve existing Auth users, sessions, database records, Storage objects, Edge Functions, and RLS policies. Reuse existing data models only after verifying access contracts. Keep one shared browser client and centralized public configuration. Browser code may contain only the publishable/anon key. Never expose service-role or secret keys.

This visual foundation does not authorize production schema changes, migration replay, policy changes, storage changes, or changes to authentication behavior. Existing security findings and draft migrations must remain documented and separately reviewed before any backend action.

## Countdown and activation gate

The existing root `index.html` is the December 10, 2026 countdown landing page and is protected. New design-system files and future application pages must be developed separately. Do not replace the countdown, change its date, redirect it, or activate the new homepage without explicit approval.

## Delivery sequence

1. Phase 1 — creative foundation, design tokens, accessibility and preservation contracts.
2. Phase 2 — cinematic homepage and introduction, developed outside root `index.html`.
3. Phase 3 — shared navigation, responsive shell, account state, and global player.
4. Phase 4 — discovery, directory, search, show and episode pages.
5. Phase 5 — Creator Studio and publishing workflows.
6. Phase 6 — Listener Studio and playback experience.
7. Phase 7 — community, network, rankings, and achievements.
8. Phase 8 — administration and moderation.
9. Phase 9 — integration, security review, performance, accessibility, and regression testing.
10. Phase 10 — launch-readiness review; production activation requires separate approval.

## Phase 1 acceptance criteria

- Countdown page remains byte-for-byte unchanged.
- Design tokens and shared CSS foundations are committed on `podcasting-2027`.
- No production Supabase changes occur.
- No privileged secrets are introduced.
- Reduced-motion and keyboard-focus foundations exist.
- Future homepage and intro are specified but not activated.

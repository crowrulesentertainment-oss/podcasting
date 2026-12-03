# CrowRules Podcasting 2027 — Design System

## Direction

A premium, cinematic podcast network with a recognizable CrowRules identity. The interface combines streaming-service discovery with the practical clarity of a professional creator platform.

## Brand palette

- Near-black and charcoal foundations.
- Crimson as the primary action and energy color.
- Metallic silver for secondary UI and neutral hierarchy.
- Restrained gold for premium editorial accents, Founding 50 recognition, and key highlights.
- White and muted gray for readable text.

The canonical CSS variables live in `assets/css/tokens.css`.

## Photography

Use authentic, photorealistic imagery rather than illustrated or synthetic-looking generic artwork:

- Ravens in real natural environments as a recurring brand signature.
- Pacific Northwest forests, mountains, coastlines, rain, mist, and city scenes.
- Real podcast studios, microphones, headphones, mixing desks, and recording environments.
- Seasonal scenery for holiday and challenge experiences.

Do not reuse the same raven photo across every page. Build a curated image library with distinct hero, category, show, creator, and seasonal artwork. Prefer wide 16:9 hero imagery and consistent artwork crops. Use dark gradients over images to preserve text contrast.

## Typography

- Barlow Condensed: brand wordmark, display headlines, section headings, and show titles.
- Inter: body text, navigation, labels, forms, and controls.
- Cormorant Garamond: optional editorial accents and feature storytelling.

## Shared component classes

- Layout: `.cr-container`, `.cr-section`, `.cr-grid`
- Navigation: `.cr-site-header`, `.cr-nav-inner`, `.cr-nav-links`
- Hero: `.cr-hero`, `.cr-hero__image`, `.cr-hero__content`, `.cr-hero__title`
- Content: `.cr-card`, `.cr-card__image`, `.cr-card__body`, `.cr-section-heading`
- Controls: `.cr-button`, `.cr-input`, `.cr-select`, `.cr-textarea`
- Status: `.cr-badge`, `.cr-panel`
- Playback: `.cr-audio-dock`

## Accessibility and responsive behavior

- Keyboard-visible focus rings.
- Semantic headings and landmarks.
- Meaningful image alt text.
- Text contrast over imagery through gradients and surface layers.
- Responsive navigation and card grids.
- Reduced-motion support through `prefers-reduced-motion`.
- Controls must have accessible names and visible disabled states.

## Loading order

Include the stylesheets in this order on new application pages:

```html
<link rel="stylesheet" href="assets/css/base.css">
<link rel="stylesheet" href="assets/css/components.css">
<link rel="stylesheet" href="assets/css/shell.css">
```

`base.css` imports `tokens.css`, so pages should not need a separate token import. Load `assets/js/config.js` as a classic script before any module entry point; the shared `supabase-client.js` module then creates the single browser client.

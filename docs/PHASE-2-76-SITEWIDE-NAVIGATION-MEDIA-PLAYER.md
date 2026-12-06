# Phase 2.76 — Sitewide navigation and audio/video player

**Status:** Implemented on the candidate branch; browser CI pending.  
**Branch:** `podcasting-2027`  
**Production:** No deployment or production configuration changes.

## Shared navigation

The existing application shell now includes a clearer sitewide Watch & Listen route to the Discover episode area. The shared header continues to provide Home, Discover, Listen, Create, Guest Lounge, Community, Challenges, Rankings, All Areas, account actions and PWA installation. Active-page indication, keyboard dismissal, mobile menu state and shared footer remain centralized in `assets/js/app-shell.js`.

The shell mounts one shared media dock on every page that loads the application shell. The standalone authentication callback and offline fallback pages remain intentionally independent.

## Shared audio/video player

The shared dock now supports:
- Audio and video playback through one player surface.
- Play/pause, seek, elapsed and total time.
- Audio skip-back 15 seconds and forward 30 seconds.
- Playback speed selection (0.75× to 2×) and volume.
- A session-memory queue, queue display, next item and close/clear.
- Responsive video display with native browser video controls.
- HTTPS-only media URLs; optional video poster URL must also be HTTPS.

The player is initialized by the shared app shell and exposes a small page integration API:

```js
window.CrowRulesMediaPlayer.playAudio({
  title: "Episode title",
  url: "https://media.example/episode.mp3"
});

window.CrowRulesMediaPlayer.playVideo({
  title: "Video title",
  url: "https://media.example/video.mp4",
  poster: "https://media.example/poster.jpg"
});

window.CrowRulesMediaPlayer.addToQueue([
  { title: "Next episode", url: "https://media.example/next.mp3" }
]);
```

The existing `cr:play-public-episode` event remains supported. Video can also be started with `cr:play-public-video`.

## Scope and behavior notes

- Queue contents and media URLs are memory-only; they are not written to local storage or the database.
- Standard multi-page navigation reloads the document, so uninterrupted playback across a full page reload is not promised. The shared player is available consistently on each application-shell page.
- Video playback requires an HTTPS media URL that the browser can access. No new video hosting, upload, transcoding, or streaming backend was introduced.
- The existing sitewide shell does not load on the standalone auth callback and offline fallback pages by design.
- Service worker cache version incremented to refresh the updated shell assets.

## Regression coverage

`tests/e2e/sitewide-media-shell.spec.js` covers:
- Shared header/footer shell and Watch & Listen route.
- One media dock on public information pages.
- Audio event playback, queue, speed and volume controls.
- Video playback mode and poster/video source handling.
- Mobile menu open/close and Escape-key behavior.

## Validation

The candidate-branch GitHub Actions workflows are the verification authority. Do not claim a green browser suite until the corresponding Actions run completes successfully.

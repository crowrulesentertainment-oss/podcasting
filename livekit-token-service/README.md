# CrowRules LiveKit Token Service

This Node.js web service runs on Render and issues short-lived LiveKit access tokens.

## Render configuration

- Runtime: Node
- Root directory: repository root
- Build command: `cd livekit-token-service && npm install`
- Start command: `cd livekit-token-service && npm start`
- Health check path: `/health`
- Node: 20 or newer

## Required Render environment variables

- `LIVEKIT_API_KEY`
- `LIVEKIT_API_SECRET`
- `LIVEKIT_URL` (the LiveKit server URL, normally `wss://...`)
- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `ALLOWED_ORIGINS` (comma-separated exact browser origins)

Optional:
- `LIVEKIT_ALLOWED_ROLES` (defaults to `admin,producer,host`)
- `LIVEKIT_TOKEN_TTL_SECONDS` (defaults to 600; clamped to 60–1800)

## Authorization

The caller sends a Supabase access token as `Authorization: Bearer <access-token>`.
The service verifies it with Supabase Auth on the server. Authorization is deny-by-default:
the user's Supabase `app_metadata.role` or `app_metadata.user_role` must match
`LIVEKIT_ALLOWED_ROLES`, or `app_metadata.livekit_access` must be `true`.
A role-authorized user may join requested rooms. A user authorized only by
`livekit_rooms` must have that exact room in the array. Set
`app_metadata.livekit_can_publish=false` to issue a listen-only token.

Only server environment variables hold LiveKit credentials. Never put the LiveKit
API secret in browser code or repository files.

## API

- `GET /health` — Render health check.
- `POST /api/token` (also `POST /token`) — accepts JSON:
  `{ "roomName": "tacoma-live", "participantName": "Host" }`

Successful response contains `token`, `serverUrl`, `roomName`, `identity`,
and `expiresIn`. Tokens are short-lived and scoped to one room.

## Important production gate

This service does not decide whether a broadcast is approved or on-air. The application
must enforce its producer-preview / approval / handoff workflow before requesting a
publish-capable token. Use a separate, narrowly scoped Supabase role/claim for hosts;
do not grant broad access to ordinary listener accounts.

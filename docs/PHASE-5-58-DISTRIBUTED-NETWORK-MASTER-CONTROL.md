# Phase 5.58 — Distributed Network Master Control

## What this phase provides

- Private, point-to-point WebRTC media routes between an approved source studio and destination studio.
- Source capture from either the source event's director-selected remote contributor or the source workstation's OBS Virtual Camera.
- Destination playback in an OBS Browser Source.
- Destination OBS scene control from the Network Master Control dashboard.
- Endpoint telemetry: connection state, ICE state, RTT, bitrate, packet loss, decoded video frames, and last heartbeat.
- Automatic connectivity incident creation for failed or stale endpoints on active routes.
- Automatic private archive-copy handoff for eligible festival recordings while the Network workspace remains open.

## Prerequisites

1. Create a festival and at least two studios in its Distributed Production Network.
2. Assign the source and destination operators to the matching studios in Network Crew Assignments. The festival owner and production leads can operate both sides.
3. Add the source and destination event schedules.
4. Create a camera route between the studios and approve it. Set its status to `active` before opening bridge endpoints.
5. Use a current browser with camera/microphone permissions on the source workstation.
6. Enable OBS WebSocket v5 on the destination OBS workstation and protect it with a password.

## Source studio setup

1. Open the Network workspace for the festival and select the approved route.
2. Copy the source relay link and open it on the source workstation. The link contains a short-lived access token in its URL fragment; treat it like a password.
3. For a complete OBS program feed, start **OBS Virtual Camera** in OBS on the source workstation.
4. In the source relay page, choose **Load camera and audio devices**.
5. Select **OBS Virtual Camera** as the video device. If program audio is required, select a loopback/virtual audio input carrying OBS audio monitoring. OBS Virtual Camera carries video; it does not itself provide audio.
6. Choose **Use selected device as studio program**. The source relay page previews the capture and sends it over the private WebRTC route.
7. Alternatively, leave device capture off and have the source event director take a remote contributor in the event's production room. That selected contribution is forwarded instead.

TURN credentials can be entered in the source relay page. They remain in browser memory and are not stored by CrowRules.

## Destination studio setup

1. On the destination workstation, open the same Network workspace and select the route.
2. In Network Master Control, enter the destination OBS WebSocket address (usually `ws://127.0.0.1:4455`) and password, then connect.
3. Choose the destination scene and select **Create / refresh network feed source**. This creates or updates a Browser Source named `CrowRules Network <studio>`.
4. Wait until the destination endpoint reports a connected route and decoded video frames.
5. Select the destination scene and choose **Take destination program**. The control refuses the handoff until both endpoints are reporting healthy connection telemetry and the destination has decoded a video frame.
6. Enable OBS Browser Source audio capture / monitoring as needed for your audio workflow.

To configure TURN on the destination Browser Source, open its OBS **Interact** window and press **Ctrl+Shift+T** to reveal the temporary TURN settings panel. Credentials are not persisted. Refresh the Browser Source URL from Network Master Control after the embedded access token expires.

## Network monitoring

The Network Master Control dashboard polls endpoint telemetry and shows:

- source and destination connection state;
- ICE state and round-trip time;
- estimated video bitrate;
- packet loss and decoded frame count;
- last heartbeat time.

A failed route or endpoint heartbeat missing for more than 30 seconds can create a network incident. Incident creation is limited to approved/active routes and deduplicates open incidents for the same studio and issue.

## Automatic recording archive handoff

When the Network workspace synchronizes new festival recording metadata, eligible recordings are queued. While the Network workspace is open, it checks the queue and copies source objects in the private `crowrules-podcast-studio` bucket to:

`festival-archive/<festival-id>/<recording-id>/<filename>`

The destination object is checked against the source by size and ETag when both ETags are exposed by Storage metadata; otherwise it checks size and MIME type. The verification method, byte count, ETag, transfer time, and any error are recorded on the archive handoff row.

**Current scope and limitations:**
- This archive worker is browser-driven. The Network workspace must remain open for automatic queue processing; it is not a persistent server-side background worker.
- Automatic copying currently supports source recordings in `crowrules-podcast-studio`. Other buckets are reported as unsupported rather than silently moved.
- Metadata verification is not a cryptographic SHA-256 checksum.
- The archive copy stays in the same private bucket under a separate archive path; it is not a separate cold-storage bucket.

## Security and operations notes

- Bridge pages use private Realtime channels and database RLS. No public video route is created.
- Access tokens are placed in URL fragments, which are not sent in HTTP requests, but anyone who obtains a still-valid link can use it. Regenerate links after expiration or if a link is exposed.
- Do not expose OBS WebSocket publicly. Use a password and a trusted network/VPN for remote control.
- In Supabase Dashboard, verify **Realtime → Settings → Allow public access** is disabled so private-channel enforcement is unambiguous.
- TURN provider credentials are not provisioned by this phase. Supply credentials from a TURN provider if direct ICE connectivity fails behind restrictive NATs/firewalls.
- The transport is direct point-to-point WebRTC for one source-to-destination route. It is not a multi-party SFU or mesh routing fabric.

## Validation status

The database schema, RLS policies, storage policies, JavaScript syntax, and local HTML asset references are checked by automated validation. No festival, studio, route, or recording records existed in the project during implementation, so real multi-user WebRTC, OBS hardware, audio loopback, and recording-copy end-to-end tests remain to be run after the first production route is configured.

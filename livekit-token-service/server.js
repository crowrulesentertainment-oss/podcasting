const express = require("express");
const cors = require("cors");
const { createClient } = require("@supabase/supabase-js");
const { AccessToken } = require("@livekit/server-sdk");

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "16kb" }));

const required = ["LIVEKIT_API_KEY", "LIVEKIT_API_SECRET", "LIVEKIT_URL", "SUPABASE_URL", "SUPABASE_ANON_KEY"];
for (const key of required) {
  if (!process.env[key]) {
    console.error(`Missing required environment variable: ${key}`);
    process.exit(1);
  }
}

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY, {
  auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false }
});
const allowedOrigins = (process.env.ALLOWED_ORIGINS || "")
  .split(",").map((value) => value.trim()).filter(Boolean);
const allowedRoles = (process.env.LIVEKIT_ALLOWED_ROLES || "admin,producer,host")
  .split(",").map((value) => value.trim().toLowerCase()).filter(Boolean);
const tokenTtl = Math.min(Math.max(Number(process.env.LIVEKIT_TOKEN_TTL_SECONDS || 600), 60), 1800);
const port = Number(process.env.PORT || 10000);

app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
    return callback(new Error("Origin is not allowed"));
  },
  methods: ["GET", "POST", "OPTIONS"],
  allowedHeaders: ["Authorization", "Content-Type"],
  maxAge: 600
}));

app.get("/health", (_req, res) => res.status(200).json({ ok: true, service: "crowrules-livekit-token-service" }));
app.get("/", (_req, res) => res.status(200).json({ service: "CrowRules LiveKit Token Service", status: "ok" }));

async function authenticate(req, res, next) {
  const header = req.headers.authorization || "";
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match) return res.status(401).json({ error: "A valid Supabase access token is required." });

  const { data, error } = await supabase.auth.getUser(match[1]);
  if (error || !data?.user) return res.status(401).json({ error: "Authentication failed." });

  const metadata = data.user.app_metadata || {};
  const role = String(metadata.role || metadata.user_role || "").toLowerCase();
  const explicitAccess = metadata.livekit_access === true;
  const roleAccess = allowedRoles.includes(role);
  const roomScopedAccess = Array.isArray(metadata.livekit_rooms) && metadata.livekit_rooms.length > 0;
  if (!explicitAccess && !roleAccess && !roomScopedAccess) {
    return res.status(403).json({ error: "Your account is not authorized for LiveKit hosting." });
  }

  req.user = data.user;
  req.livekitMetadata = metadata;
  next();
}

function validRoomName(value) {
  return typeof value === "string" && value.length >= 3 && value.length <= 120 &&
    /^[a-zA-Z0-9][a-zA-Z0-9._:-]*$/.test(value);
}

async function issueToken(req, res) {
  const roomName = req.body?.roomName;
  const participantName = String(req.body?.participantName || req.user.user_metadata?.full_name || req.user.email || req.user.id)
    .trim().slice(0, 80);
  if (!validRoomName(roomName)) {
    return res.status(400).json({ error: "A valid roomName (3–120 safe characters) is required." });
  }

  const roomAllowlist = req.livekitMetadata.livekit_rooms;
  const hasGlobalRoomAccess = req.livekitMetadata.livekit_access === true ||
    allowedRoles.includes(String(req.livekitMetadata.role || req.livekitMetadata.user_role || "").toLowerCase());
  if (!hasGlobalRoomAccess && (!Array.isArray(roomAllowlist) || !roomAllowlist.includes(roomName))) {
    return res.status(403).json({ error: "Your account is not authorized for this room." });
  }

  const canPublish = req.livekitMetadata.livekit_can_publish !== false;
  const token = new AccessToken(process.env.LIVEKIT_API_KEY, process.env.LIVEKIT_API_SECRET, {
    identity: req.user.id,
    name: participantName,
    ttl: tokenTtl
  });
  token.addGrant({
    roomJoin: true,
    room: roomName,
    canSubscribe: true,
    canPublish,
    canPublishData: true
  });

  const jwt = await token.toJwt();
  return res.status(200).json({
    token: jwt,
    serverUrl: process.env.LIVEKIT_URL,
    roomName,
    identity: req.user.id,
    expiresIn: tokenTtl
  });
}

app.post("/api/token", authenticate, issueToken);
app.post("/token", authenticate, issueToken);

app.use((err, _req, res, _next) => {
  if (err?.message === "Origin is not allowed") return res.status(403).json({ error: err.message });
  console.error("LiveKit token service error:", err?.message || err);
  return res.status(500).json({ error: "Unable to issue a LiveKit token." });
});

app.listen(port, "0.0.0.0", () => {
  console.log(`CrowRules LiveKit token service listening on ${port}`);
});

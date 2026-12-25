import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { Webhook } from "npm:svix@1.66.0";

type HookPayload = {
  user?: { email?: string; new_email?: string; user_metadata?: Record<string, unknown> };
  email_data?: {
    token?: string;
    token_hash?: string;
    redirect_to?: string;
    email_action_type?: string;
    site_url?: string;
    token_new?: string;
    token_hash_new?: string;
    old_email?: string;
  };
};

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const esc = (value: unknown) => String(value ?? "").replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!
);

function actionLabel(type: string) {
  const labels: Record<string, string> = {
    signup: "Confirm your email address",
    invite: "Accept your invitation",
    magiclink: "Sign in to CrowRules Podcasting",
    recovery: "Reset your password",
    email_change: "Confirm your email change",
    reauthentication: "Confirm your identity",
  };
  return labels[type] ?? "Account security notification";
}

function authUrl(tokenHash: string, type: string, redirectTo: string) {
  const projectUrl = Deno.env.get("SUPABASE_URL")!;
  const url = new URL("/auth/v1/verify", projectUrl);
  url.searchParams.set("token", tokenHash);
  url.searchParams.set("type", type);
  url.searchParams.set("redirect_to", redirectTo);
  return url.toString();
}

async function sendBrevo(to: string, type: string, token: string, tokenHash: string, redirectTo: string) {
  const apiKey = Deno.env.get("BREVO_API_KEY") ?? "";
  const fromEmail = Deno.env.get("PODCAST_EMAIL_FROM") ??
    Deno.env.get("HUB_EMAIL_FROM") ??
    Deno.env.get("DREAMSCAPES_EMAIL_FROM") ?? "";
  if (!apiKey || !fromEmail) throw new Error("Brevo auth email configuration is incomplete (BREVO_API_KEY and a verified sender are required).");

  const label = actionLabel(type);
  const link = authUrl(tokenHash, type, redirectTo);
  const subject = type === "signup" ? "Confirm your CrowRules Podcasting email" :
    type === "recovery" ? "Reset your CrowRules Podcasting password" :
    type === "email_change" ? "Confirm your CrowRules account email change" :
    type === "magiclink" ? "Your CrowRules Podcasting sign-in link" :
    type === "invite" ? "Your CrowRules Podcasting invitation" :
    "CrowRules Podcasting account verification";
  const intro = type === "signup" ? "Thanks for creating a CrowRules Podcasting account. Confirm your email address to activate it." :
    type === "recovery" ? "We received a request to reset your CrowRules Podcasting password. If you made this request, use the secure link below." :
    type === "email_change" ? "Confirm this email change using the secure link below." :
    type === "magiclink" ? "Use this one-time link to sign in to CrowRules Podcasting." :
    type === "invite" ? "You have been invited to join CrowRules Podcasting. Use the secure link below to continue." :
    "Use the secure link below to continue with your CrowRules Podcasting account.";
  const html = '<!doctype html><html lang="en"><head><meta charset="utf-8"></head><body style="margin:0;background:#090a0e;color:#f4f4f5;font:16px Arial,sans-serif;padding:28px 16px"><main style="max-width:560px;margin:auto;background:#15161b;border:1px solid #38313a;border-radius:16px;padding:30px"><p style="color:#d7a94e;font-size:12px;letter-spacing:2px;font-weight:700">CROWRULES PODCASTING</p><h1 style="font-size:25px">' + esc(label) + '</h1><p style="line-height:1.65;color:#d4d4d8">' + esc(intro) + '</p><p style="margin:28px 0"><a href="' + esc(link) + '" style="display:inline-block;padding:14px 20px;border-radius:9px;background:#d7a94e;color:#090a0e;text-decoration:none;font-weight:700">' + esc(label) + '</a></p>' +
    (token ? '<p style="color:#a1a1aa;font-size:13px">Or enter this one-time code: <strong style="color:#fff;letter-spacing:3px;font-size:20px">' + esc(token) + '</strong></p>' : '') +
    '<p style="color:#a1a1aa;font-size:12px;line-height:1.5">If you did not request this message, you can safely ignore it. For your security, do not share this link or code.</p><p style="margin-top:26px;text-align:center"><a href="https://crowrulesentertainment-oss.github.io/podcasting/" style="color:#d7a94e;font-weight:700;text-decoration:none">Visit CrowRules Podcasting</a></p><p style="text-align:center;color:#a1a1aa;font-size:11px">CrowRules Podcasting · Tacoma, Washington<br>One company. One universe.</p></main></body></html>';
  const text = label + "\n\n" + intro + "\n\n" + link + (token ? "\n\nOne-time code: " + token : "") + "\n\nIf you did not request this message, you can safely ignore it.";
  const response = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": apiKey, "accept": "application/json", "content-type": "application/json" },
    body: JSON.stringify({
      sender: { email: fromEmail, name: "CrowRules Podcasting" },
      to: [{ email: to }],
      subject,
      textContent: text,
      htmlContent: html,
    }),
    signal: AbortSignal.timeout(20000),
  });
  const responseText = await response.text();
  if (!response.ok) throw new Error("Brevo rejected the authentication email (" + response.status + "): " + responseText.slice(0, 400));
  let messageId: string | null = null;
  try { messageId = JSON.parse(responseText)?.messageId ?? null; } catch { /* Brevo may return an empty response body. */ }
  return messageId;
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);
  const hookSecret = Deno.env.get("SEND_EMAIL_HOOK_SECRET") ?? "";
  if (!hookSecret) return json({ error: "Send Email Hook secret is not configured." }, 503);
  const rawBody = await req.text();
  let payload: HookPayload;
  try {
    const secret = hookSecret.replace("v1,whsec_", "");
    const webhook = new Webhook(secret);
    payload = webhook.verify(rawBody, Object.fromEntries(req.headers)) as HookPayload;
  } catch {
    return json({ error: "Auth hook signature verification failed." }, 401);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  if (!supabaseUrl) return json({ error: "Supabase URL is not configured." }, 503);
  const brevoKey = Deno.env.get("BREVO_API_KEY");
  const sender = Deno.env.get("PODCAST_EMAIL_FROM") ?? Deno.env.get("HUB_EMAIL_FROM") ?? Deno.env.get("DREAMSCAPES_EMAIL_FROM");
  if (!brevoKey || !sender) return json({ error: "Brevo sender configuration is incomplete." }, 503);

  const user = payload.user ?? {};
  const emailData = payload.email_data ?? {};
  const action = String(emailData.email_action_type ?? "");
  const allowed = new Set(["signup", "invite", "magiclink", "recovery", "email_change", "reauthentication"]);
  if (!allowed.has(action)) {
    // Auth notification events that do not require an action link are intentionally acknowledged.
    return new Response(null, { status: 200 });
  }

  const siteUrl = "https://crowrulesentertainment-oss.github.io/podcasting/";
  const candidate = String(emailData.redirect_to ?? "");
  let redirectTo = siteUrl + "auth/";
  try {
    const parsed = new URL(candidate);
    if (parsed.origin === "https://crowrulesentertainment-oss.github.io" && parsed.pathname.startsWith("/podcasting/")) {
      redirectTo = parsed.toString();
    }
  } catch { /* Use the fixed Podcasting auth destination. */ }

  try {
    if (action === "email_change" && emailData.token_hash_new && emailData.token_hash && emailData.token && emailData.token_new) {
      if (!user.email || !user.new_email) throw new Error("Email change hook is missing one of the recipient addresses.");
      await sendBrevo(String(user.email), action, String(emailData.token), String(emailData.token_hash_new), redirectTo);
      await sendBrevo(String(user.new_email), action, String(emailData.token_new), String(emailData.token_hash), redirectTo);
    } else {
      const recipient = action === "email_change" ? String(user.new_email ?? user.email ?? "") : String(user.email ?? "");
      const tokenHash = String(emailData.token_hash ?? emailData.token_hash_new ?? "");
      const token = String(emailData.token ?? emailData.token_new ?? "");
      if (!recipient || !tokenHash) throw new Error("Auth hook payload is missing the recipient or token hash.");
      await sendBrevo(recipient, action, token, tokenHash, redirectTo);
    }
    return new Response(null, { status: 200 });
  } catch (error) {
    console.error("CrowRules Podcasting Brevo auth email failed:", error instanceof Error ? error.message : String(error));
    return json({ error: "Authentication email delivery failed." }, 500);
  }
});

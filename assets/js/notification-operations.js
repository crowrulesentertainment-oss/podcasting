import { supabase } from "./supabase-client.js";

const signIn = document.querySelector("[data-ops-signin]");
const access = document.querySelector("[data-ops-access]");
const dashboard = document.querySelector("[data-ops-dashboard]");
const statusNode = document.querySelector("[data-ops-status]");
const metricsNode = document.querySelector("[data-ops-metrics]");
const healthNode = document.querySelector("[data-ops-health]");
const refreshButton = document.querySelector("[data-ops-refresh]");

const node = (tag, className, value) => {
  const item = document.createElement(tag);
  if (className) item.className = className;
  if (value !== undefined) item.textContent = String(value);
  return item;
};
const formatAge = (seconds) => {
  if (seconds === null || seconds === undefined) return "—";
  if (seconds < 60) return seconds + " sec";
  if (seconds < 3600) return Math.floor(seconds / 60) + " min";
  if (seconds < 86400) return Math.floor(seconds / 3600) + " hr";
  return Math.floor(seconds / 86400) + " days";
};

async function loadMetrics() {
  refreshButton.disabled = true;
  statusNode.textContent = "Refreshing aggregate queue metrics…";
  metricsNode.replaceChildren();
  healthNode.replaceChildren();
  try {
    const { data, error } = await supabase.functions.invoke("podcast-editorial-notification-operations", { body: {} });
    if (error) throw error;
    if (!data?.ok) throw new Error(data?.error || "operations_unavailable");
    if (data.availability === "migration_pending") {
      statusNode.textContent = "Notification metrics are not available yet. The outbox migration has not been applied to this environment.";
      healthNode.append(node("p", "cr-ops-note", "No queue counts are reported because the outbox table does not exist here. This is an expected pre-deployment state."));
      return;
    }
    const m = data.metrics || {};
    statusNode.textContent = "Live aggregate snapshot · " + new Date(data.generated_at).toLocaleString();
    const cards = [
      ["Queued", m.queued, "Waiting for a worker"],
      ["Processing", m.processing, "Currently leased"],
      ["Sent", m.sent, "Delivered in-app"],
      ["Failed", m.failed, "Exhausted or terminal"],
      ["Suppressed", m.suppressed, "Preferences disabled"],
      ["Created · 24h", m.created_last_24h, "New outbox events"],
      ["Failed · 24h", m.failed_last_24h, "Recently marked failed"],
      ["Oldest queued", formatAge(m.oldest_queued_age_seconds), "Queue wait age"],
      ["Oldest lease", formatAge(m.oldest_processing_lease_age_seconds), "Processing lease age"]
    ];
    for (const [label, value, detail] of cards) {
      const card = node("article", "cr-ops-metric");
      card.append(node("span", "cr-ops-metric__label", label), node("strong", "cr-ops-metric__value", value ?? "—"), node("small", "cr-muted", detail));
      metricsNode.append(card);
    }
    const delivery = node("div", "cr-ops-delivery");
    delivery.append(node("h3", "", "Delivery channels"));
    for (const [label, state] of [["In-app", data.delivery?.in_app || "status unavailable"], ["Email", data.delivery?.email || "status unavailable"], ["Push", data.delivery?.push || "status unavailable"]]) {
      const row = node("div", "cr-ops-delivery__row");
      row.append(node("strong", "", label), node("span", "cr-status-pill", state.replaceAll("_", " ")));
      delivery.append(row);
    }
    healthNode.append(delivery);
  } catch (error) {
    statusNode.textContent = "Live metrics are unavailable. The operations endpoint may not be deployed or may need configuration.";
    healthNode.append(node("p", "cr-ops-note", "No operational counts are being inferred. Ask a platform administrator to verify the staging deployment and Edge Function logs."));
    console.warn("Notification operations metrics unavailable:", error);
  } finally {
    refreshButton.disabled = false;
  }
}

async function init() {
  const { data } = await supabase.auth.getSession();
  const user = data.session?.user;
  if (!user) {
    signIn.hidden = false;
    return;
  }
  const { data: admin, error } = await supabase.from("cr_admins")
    .select("user_id").eq("user_id", user.id).eq("is_active", true).maybeSingle();
  if (error || !admin) {
    access.hidden = false;
    return;
  }
  dashboard.hidden = false;
  await loadMetrics();
}
refreshButton?.addEventListener("click", loadMetrics);
init().catch(error => {
  console.error("Notification operations initialization failed:", error);
  access.hidden = false;
});

import { supabase } from "./supabase-client.js";

const root = document.querySelector("[data-challenge-hub]");
if (root) {
  const list = root.querySelector("[data-challenge-list]");
  const status = root.querySelector("[data-challenge-status]");
  const signIn = root.querySelector("[data-challenge-signin]");
  const refresh = root.querySelector("[data-challenge-refresh]");
  let user = null;
  let challenges = [];
  let participation = new Map();
  const make = (tag, cls, value) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (value !== undefined) el.textContent = value;
    return el;
  };
  const announce = (value, error = false) => {
    status.textContent = value;
    status.dataset.error = String(error);
  };
  const labels = {
    completed_episodes: "completed episodes",
    unique_shows: "different shows",
    listening_minutes: "listening minutes",
    unique_categories: "podcast categories"
  };
  const date = (value) => {
    if (!value) return "";
    const parsed = new Date(value);
    return Number.isNaN(parsed.valueOf()) ? "" : new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(parsed);
  };
  function render() {
    list.replaceChildren();
    if (!challenges.length) {
      list.append(make("p", "cr-muted", "There are no active challenges right now. Check back soon for the next community event."));
      return;
    }
    challenges.forEach((challenge) => {
      const part = participation.get(challenge.id);
      const card = make("article", "cr-challenge-card");
      const header = make("div", "cr-challenge-card__header");
      header.append(make("span", "cr-challenge-icon", challenge.icon || "✦"));
      const title = make("div", "");
      title.append(make("div", "cr-eyebrow", challenge.category + " challenge"));
      title.append(make("h3", "", challenge.title));
      header.append(title);
      card.append(header);
      card.append(make("p", "cr-muted", challenge.description));
      const goal = make("p", "cr-challenge-goal", "Goal: " + challenge.goal + " " + (labels[challenge.metric_key] || "activities"));
      card.append(goal);
      const dates = [date(challenge.starts_at), date(challenge.ends_at)].filter(Boolean);
      if (dates.length) card.append(make("p", "cr-muted", dates.join(" – ")));
      if (challenge.reward_points > 0) card.append(make("p", "cr-challenge-reward", challenge.reward_points + " CrowPoints on completion"));
      if (part) {
        const current = Math.max(0, Number(part.progress) || 0);
        const percent = Math.min(100, Math.round(current / Math.max(1, challenge.goal) * 100));
        const progress = make("div", "cr-challenge-progress");
        const line = make("div", "cr-challenge-progress__track");
        const fill = make("span", "");
        fill.style.width = percent + "%";
        line.append(fill);
        progress.append(make("div", "cr-challenge-progress__label", current + " / " + challenge.goal + " · " + percent + "%"));
        progress.append(line);
        card.append(progress);
        card.append(make("span", "cr-status-pill", part.status));
        if (part.status === "completed") card.append(make("p", "cr-muted", "Challenge completed. Rewards are recorded by the platform."));
      } else {
        card.append(make("p", "cr-muted", "Join this challenge to track your progress from eligible listening activity."));
      }
      const action = make("button", "cr-button cr-button--" + (part ? "secondary" : "primary"), part ? "Joined" : "Join challenge");
      action.type = "button";
      action.disabled = !user || Boolean(part);
      action.dataset.challengeJoin = challenge.id;
      card.append(action);
      list.append(card);
    });
  }

  async function load() {
    if (!supabase) {
      announce("The challenge service is not configured.", true);
      return;
    }
    announce("Loading active challenges…");
    const { data, error } = await supabase.from("podcast_challenges")
      .select("id,title,description,category,icon,metric_key,goal,reward_points,starts_at,ends_at")
      .eq("is_published", true).order("starts_at", { ascending: true, nullsFirst: true }).limit(50);
    if (error) throw error;
    challenges = data || [];
    participation = new Map();
    if (user && challenges.length) {
      const { data: rows, error: participantError } = await supabase.from("podcast_challenge_participants")
        .select("id,challenge_id,status,progress,completed_at,reward_points_awarded,period_key,updated_at")
        .eq("user_id", user.id).in("challenge_id", challenges.map((item) => item.id))
        .order("updated_at", { ascending: false });
      if (participantError) throw participantError;
      (rows || []).forEach((row) => {
        if (!participation.has(row.challenge_id)) participation.set(row.challenge_id, row);
      });
    }
    render();
    announce("Showing " + challenges.length + " active challenges" + (user ? " and your personal progress." : ". Sign in to join and track progress."));
  }

  list.addEventListener("click", async (event) => {
    const button = event.target.closest("[data-challenge-join]");
    if (!button || !user || !supabase) return;
    button.disabled = true;
    announce("Joining challenge…");
    try {
      const { data, error } = await supabase.rpc("join_podcast_challenge", { p_challenge_id: button.dataset.challengeJoin });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      const { error: refreshError } = await supabase.rpc("refresh_podcast_challenge_progress");
      if (refreshError) throw refreshError;
      await load();
      announce("You're in. Your challenge progress has been refreshed.");
    } catch (error) {
      announce(error?.message || "We couldn't join this challenge.", true);
      button.disabled = false;
    }
  });
  refresh?.addEventListener("click", async () => {
    if (!user || !supabase) return;
    refresh.disabled = true;
    try {
      const { data, error } = await supabase.rpc("refresh_podcast_challenge_progress");
      if (error) throw error;
      await load();
      const completed = Number(data?.new_completions) || 0;
      const points = Number(data?.points_awarded) || 0;
      announce("Progress refreshed. " + completed + " new completion(s); " + points + " CrowPoints awarded.");
    } catch (error) {
      announce(error?.message || "Progress could not be refreshed.", true);
    } finally { refresh.disabled = false; }
  });

  (async () => {
    if (supabase) {
      const { data } = await supabase.auth.getUser();
      user = data?.user || null;
    }
    signIn.hidden = Boolean(user);
    refresh.hidden = !user;
    try { await load(); }
    catch (error) {
      console.error("Challenge Hub load failed:", error);
      announce("We couldn't load challenges. Please try again later.", true);
      list.replaceChildren(make("p", "cr-muted", "Challenge data is temporarily unavailable."));
    }
  })();
}

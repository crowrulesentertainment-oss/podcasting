import { supabase } from "./supabase-client.js";

const root = document.querySelector("[data-guest-lounge]");
if (root) {
  const $ = (selector) => root.querySelector(selector);
  const status = $("[data-guest-status]");
  const app = $("[data-guest-app]");
  const signedOut = $("[data-guest-signed-out]");
  const profileView = $("[data-guest-profile]");
  const invitationsView = $("[data-guest-invitations]");
  const roomsView = $("[data-guest-rooms]");
  const messagesView = $("[data-guest-messages]");
  let user = null;
  let profile = null;
  let collaborations = [];
  let threads = [];
  let rooms = [];
  const messageDrafts = new Map();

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
  const empty = (target, message) => target.replaceChildren(make("p", "cr-muted", message));
  const button = (label, action, id, variant = "secondary") => {
    const el = make("button", "cr-button cr-button--" + variant, label);
    el.type = "button";
    el.dataset.action = action;
    if (id) el.dataset.id = id;
    return el;
  };
  const safeDate = (value) => {
    if (!value) return "Time to be confirmed";
    const date = new Date(value);
    return Number.isNaN(date.valueOf()) ? "Time to be confirmed" :
      new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(date);
  };
  const panel = (title, body) => {
    const card = make("article", "cr-guest-card");
    card.append(make("h3", "", title), body);
    return card;
  };

  async function loadProfile() {
    const { data, error } = await supabase.from("podcast_guest_profiles")
      .select("id,display_name,headline,bio,topics,timezone,status,is_published")
      .eq("user_id", user.id).maybeSingle();
    if (error) throw error;
    profile = data;
    if (profile) {
      $("[name=display_name]").value = profile.display_name || "";
      $("[name=headline]").value = profile.headline || "";
      $("[name=bio]").value = profile.bio || "";
      $("[name=topics]").value = (profile.topics || []).join(", ");
      $("[name=timezone]").value = profile.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
      $("[data-profile-status]").textContent = profile.status === "approved"
        ? "Your guest profile is approved." : "Your profile is awaiting review.";
    } else {
      $("[name=timezone]").value = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
      $("[data-profile-status]").textContent = "Create a guest profile to be considered for future conversations.";
    }
  }

  async function loadWorkspace() {
    const [applicationResult, collaborationResult, roomResult, threadResult] = await Promise.all([
      supabase.from("podcast_guest_applications").select("id,contact_email,application_note,status,created_at")
        .eq("user_id", user.id).order("created_at", { ascending: false }).limit(10),
      supabase.from("podcast_guest_collaborations")
        .select("id,podcast_id,title,invitation_message,proposed_at,timezone,status,guest_instructions,created_at")
        .eq("guest_user_id", user.id).order("created_at", { ascending: false }).limit(30),
      supabase.from("podcast_guest_recording_rooms")
        .select("id,collaboration_id,episode_outline,guest_questions,recording_status,guest_ready,created_at")
        .eq("guest_user_id", user.id).order("created_at", { ascending: false }).limit(30),
      supabase.from("podcast_guest_threads").select("id,status,created_at")
        .eq("guest_user_id", user.id).order("updated_at", { ascending: false }).limit(20)
    ]);
    for (const result of [applicationResult, collaborationResult, roomResult, threadResult]) {
      if (result.error) throw result.error;
    }
    collaborations = collaborationResult.data || [];
    rooms = roomResult.data || [];
    threads = threadResult.data || [];
    renderApplications(applicationResult.data || []);
    renderInvitations();
    renderRooms();
    await renderMessages();
  }

  function renderApplications(rows) {
    const target = $("[data-guest-applications]");
    target.replaceChildren();
    if (!rows.length) return empty(target, "You haven't submitted a guest application.");
    rows.forEach((row) => {
      const card = make("article", "cr-guest-row");
      card.append(make("strong", "", "Guest application"));
      card.append(make("span", "cr-status-pill", row.status));
      card.append(make("p", "cr-muted", row.application_note));
      card.append(make("small", "cr-muted", safeDate(row.created_at)));
      target.append(card);
    });
  }

  function renderInvitations() {
    invitationsView.replaceChildren();
    if (!collaborations.length) return empty(invitationsView, "Invitations from podcast hosts will appear here.");
    collaborations.forEach((item) => {
      const card = make("article", "cr-guest-card");
      card.append(make("div", "cr-eyebrow", "Podcast collaboration"));
      card.append(make("h3", "", item.title));
      card.append(make("span", "cr-status-pill", item.status.replaceAll("_", " ")));
      if (item.invitation_message) card.append(make("p", "", item.invitation_message));
      if (item.guest_instructions) card.append(make("p", "cr-muted", item.guest_instructions));
      card.append(make("p", "cr-muted", safeDate(item.proposed_at) + " · " + (item.timezone || "Timezone to be confirmed")));
      if (item.status === "invited") {
        const actions = make("div", "cr-guest-actions");
        actions.append(button("Accept invitation", "respond-accept", item.id, "primary"));
        actions.append(button("Decline", "respond-decline", item.id));
        card.append(actions);
      }
      invitationsView.append(card);
    });
  }

  function renderRooms() {
    roomsView.replaceChildren();
    if (!rooms.length) return empty(roomsView, "Your host can open a private recording room after you accept an invitation.");
    rooms.forEach((room) => {
      const collab = collaborations.find((item) => item.id === room.collaboration_id);
      const card = make("article", "cr-guest-card");
      card.append(make("div", "cr-eyebrow", "Recording preparation"));
      card.append(make("h3", "", collab?.title || "Guest recording room"));
      card.append(make("span", "cr-status-pill", room.recording_status.replaceAll("_", " ")));
      if (room.episode_outline) card.append(make("p", "", room.episode_outline));
      if (room.guest_questions?.length) {
        const list = make("ul", "cr-guest-questions");
        room.guest_questions.forEach((question) => list.append(make("li", "", question)));
        card.append(make("h4", "", "Questions to consider"), list);
      }
      const ready = make("p", "cr-muted", room.guest_ready ? "You're marked ready for this session." : "Let your host know when you're ready.");
      card.append(ready);
      if (!room.guest_ready) card.append(button("Mark me ready", "room-ready", room.id, "primary"));
      roomsView.append(card);
    });
  }

  async function renderMessages() {
    messagesView.replaceChildren();
    if (!threads.length) return empty(messagesView, "Messages with your podcast hosts will appear here when a conversation is opened.");
    const { data, error } = await supabase.from("podcast_guest_messages")
      .select("id,thread_id,sender_id,body,created_at")
      .in("thread_id", threads.map((thread) => thread.id))
      .order("created_at", { ascending: true }).limit(200);
    if (error) throw error;
    const messages = data || [];
    threads.forEach((thread) => {
      const card = make("article", "cr-guest-card");
      card.append(make("h3", "", "Host conversation"));
      card.append(make("span", "cr-status-pill", thread.status));
      const list = make("div", "cr-guest-message-list");
      messages.filter((message) => message.thread_id === thread.id).forEach((message) => {
        const item = make("p", message.sender_id === user.id ? "cr-guest-message is-mine" : "cr-guest-message");
        item.append(make("strong", "", message.sender_id === user.id ? "You" : "Host"));
        item.append(make("span", "", message.body));
        item.append(make("small", "cr-muted", safeDate(message.created_at)));
        list.append(item);
      });
      if (!list.childElementCount) list.append(make("p", "cr-muted", "No messages yet."));
      card.append(list);
      if (thread.status === "open") {
        const form = make("form", "cr-guest-message-form");
        form.dataset.threadId = thread.id;
        const input = make("textarea", "cr-input");
        input.rows = 2;
        input.maxLength = 4000;
        input.required = true;
        input.placeholder = "Write a message to your host…";
        input.setAttribute("aria-label", "Message your host");
        input.value = messageDrafts.get(thread.id) || "";
        input.addEventListener("input", () => messageDrafts.set(thread.id, input.value));
        const send = make("button", "cr-button cr-button--primary", "Send message");
        send.type = "submit";
        form.append(input, send);
        card.append(form);
      }
      messagesView.append(card);
    });
  }

  root.addEventListener("submit", async (event) => {
    const form = event.target;
    if (form.matches("[data-guest-profile-form]")) {
      event.preventDefault();
      const values = Object.fromEntries(new FormData(form));
      const payload = {
        display_name: String(values.display_name || "").trim().slice(0, 100),
        headline: String(values.headline || "").trim().slice(0, 160),
        bio: String(values.bio || "").trim().slice(0, 2000),
        topics: String(values.topics || "").split(",").map((value) => value.trim()).filter(Boolean).slice(0, 20),
        timezone: String(values.timezone || "UTC").trim().slice(0, 80),
        user_id: user.id
      };
      if (!payload.display_name || !payload.headline || !payload.bio) return announce("Complete your name, headline and bio.", true);
      const result = profile
        ? await supabase.from("podcast_guest_profiles").update(payload).eq("user_id", user.id).select("id").maybeSingle()
        : await supabase.from("podcast_guest_profiles").insert({ ...payload, status: "pending", is_published: false }).select("id").maybeSingle();
      if (result.error) return announce(result.error.message, true);
      announce("Guest profile saved. Approval and public visibility remain controlled by the platform.");
      await loadProfile();
    }
    if (form.matches("[data-guest-application-form]")) {
      event.preventDefault();
      const note = String(new FormData(form).get("application_note") || "").trim();
      if (!note) return announce("Add a short introduction before submitting.", true);
      if (!user.email) return announce("Add a verified email address to your account before submitting a guest application.", true);
      const { error } = await supabase.from("podcast_guest_applications").insert({
        user_id: user.id, contact_email: user.email, application_note: note, status: "pending"
      });
      if (error) return announce(error.message, true);
      form.reset();
      announce("Your guest application was submitted for review.");
      await loadWorkspace();
    }
    if (form.matches(".cr-guest-message-form")) {
      event.preventDefault();
      const threadId = form.dataset.threadId;
      const input = form.querySelector("textarea");
      const body = input.value.trim();
      if (!body) return;
      const send = form.querySelector("button");
      send.disabled = true;
      const { error } = await supabase.from("podcast_guest_messages").insert({
        thread_id: threadId, sender_id: user.id, body: body.slice(0, 4000)
      });
      if (error) { send.disabled = false; return announce(error.message, true); }
      messageDrafts.delete(threadId);
      announce("Message sent to your host.");
      await loadWorkspace();
    }
  });

  root.addEventListener("click", async (event) => {
    const control = event.target.closest("button[data-action]");
    if (!control) return;
    const { action, id } = control.dataset;
    control.disabled = true;
    try {
      if (action === "respond-accept" || action === "respond-decline") {
        const nextStatus = action === "respond-accept" ? "accepted" : "declined";
        const { error } = await supabase.from("podcast_guest_collaborations")
          .update({ status: nextStatus }).eq("id", id).eq("guest_user_id", user.id).eq("status", "invited");
        if (error) throw error;
        announce(nextStatus === "accepted" ? "Invitation accepted. Your host can now schedule a recording." : "Invitation declined.");
        await loadWorkspace();
      } else if (action === "room-ready") {
        const { error } = await supabase.from("podcast_guest_recording_rooms")
          .update({ guest_ready: true }).eq("id", id).eq("guest_user_id", user.id);
        if (error) throw error;
        announce("Your host has been notified that you're ready.");
        await loadWorkspace();
      }
    } catch (error) {
      announce(error?.message || "That action could not be completed.", true);
      control.disabled = false;
    }
  });

  async function init() {
    if (!supabase) {
      signedOut.hidden = false;
      return announce("Sign-in is temporarily unavailable.", true);
    }
    const { data, error } = await supabase.auth.getUser();
    if (error || !data?.user) {
      signedOut.hidden = false;
      app.hidden = true;
      return announce("Sign in to access invitations, recording rooms and host messages.");
    }
    user = data.user;
    app.hidden = false;
    signedOut.hidden = true;
    try {
      await Promise.all([loadProfile(), loadWorkspace()]);
      announce("Your private guest workspace is ready.");
    } catch (error) {
      console.error("Guest Lounge load failed:", error);
      announce("We couldn't load your guest workspace. Your private records remain protected; please try again.", true);
    }
  }
  init();
}

import { supabase } from "./supabase-client.js";
import { remoteEpisodeDraftsEnabled, loadRemoteEpisodeDraft, saveRemoteEpisodeDraft, deleteRemoteEpisodeDraft } from "./episode-draft-api.js";

const statusNode = document.querySelector("[data-creator-status]");
const showList = document.querySelector("[data-creator-shows]");
const assetList = document.querySelector("[data-creator-assets]");
const signInPanel = document.querySelector("[data-creator-signin]");
const workspace = document.querySelector("[data-creator-workspace]");

const el = (tag, cls, value) => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (value !== undefined) node.textContent = String(value ?? "");
  return node;
};
const date = (value) => {
  if (!value) return "Not scheduled";
  const parsed = new Date(value);
  return Number.isNaN(parsed.valueOf()) ? "Date unavailable" :
    new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(parsed);
};
const statusClass = (value) => {
  const safe = String(value || "unknown").toLowerCase().replace(/[^a-z0-9_-]/g, "");
  return `cr-status-pill cr-status-pill--${safe}`;
};
const statusPill = (value) => el("span", statusClass(value), value || "Unknown");
const setStatus = (message, error = false) => {
  if (!statusNode) return;
  statusNode.textContent = message;
  statusNode.dataset.error = error ? "true" : "false";
};


function renderProductionOperations(podcasts, episodes, reviews, assetsById) {
  const root = document.querySelector("[data-production-operations]");
  if (!root) return;
  root.replaceChildren();
  const reviewByEpisode = new Map();
  for (const review of reviews || []) {
    const list = reviewByEpisode.get(review.episode_id) || [];
    list.push(review);
    reviewByEpisode.set(review.episode_id, list);
  }
  const latestReview = (episode) => (reviewByEpisode.get(episode.id) || [])
    .slice().sort((a,b) => Date.parse(b.created_at || 0) - Date.parse(a.created_at || 0))[0] || null;
  const now = Date.now();
  const published = episodes.filter(e => e.status === "published" || e.is_published === true);
  const drafts = episodes.filter(e => !published.includes(e));
  const inReview = episodes.filter(e => ["pending","in_review"].includes(latestReview(e)?.status));
  const revisions = episodes.filter(e => latestReview(e)?.status === "revision_requested");
  const approved = episodes.filter(e => latestReview(e)?.status === "approved" && !published.includes(e));
  const scheduled = episodes.filter(e => !published.includes(e) && (e.scheduled_at || e.release_date));
  const upcoming = scheduled.filter(e => {
    const t = Date.parse(e.scheduled_at || e.release_date);
    return Number.isFinite(t) && t >= now && t <= now + 30*86400000;
  }).sort((a,b) => Date.parse(a.scheduled_at || a.release_date)-Date.parse(b.scheduled_at || b.release_date));
  const overdue = scheduled.filter(e => {
    const t = Date.parse(e.scheduled_at || e.release_date);
    return Number.isFinite(t) && t < now;
  });
  const metrics = el("div","cr-ops-metrics");
  for (const [label,value,detail] of [
    ["Shows",podcasts.length,"Creator-managed shows"],
    ["Episodes",episodes.length,"Latest 100 returned by workspace"],
    ["Unpublished",drafts.length,"Not currently marked published"],
    ["In editorial review",inReview.length,"Pending or in review"],
    ["Revision requested",revisions.length,"Needs creator attention"],
    ["Approved, not published",approved.length,"Approval does not publish"]
  ]) {
    const card=el("article","cr-ops-metric");
    card.append(el("span","cr-ops-metric__label",label),el("strong","cr-ops-metric__value",String(value)),el("small","cr-muted",detail));
    metrics.append(card);
  }
  root.append(metrics);

  const stages = [
    ["Draft / preparation", drafts.filter(e => !latestReview(e) || ["rejected","revision_requested"].includes(latestReview(e)?.status)).length],
    ["Editorial review",inReview.length],
    ["Revision requested",revisions.length],
    ["Approved / ready",approved.length],
    ["Scheduled",scheduled.length],
    ["Published",published.length]
  ];
  const pipeline=el("section","cr-ops-panel");
  pipeline.append(el("h3","","Production pipeline"));
  const pipelineList=el("div","cr-ops-stage-list");
  for(const [label,count] of stages){
    const row=el("div","cr-ops-stage");
    row.append(el("span","",label),el("strong","",String(count)));
    pipelineList.append(row);
  }
  pipeline.append(pipelineList);
  root.append(pipeline);

  const calendar=el("section","cr-ops-panel");
  calendar.append(el("h3","","Release calendar · next 30 days"));
  if(!upcoming.length) calendar.append(el("p","cr-muted","No upcoming releases are scheduled in the next 30 days."));
  for(const episode of upcoming){
    const show=podcasts.find(p=>p.id===episode.podcast_id);
    const item=el("article","cr-ops-release");
    const info=el("div","");
    info.append(el("strong","",episode.title||"Untitled episode"),el("small","cr-muted",show?.title||"Show unavailable"));
    item.append(info,el("time","",date(episode.scheduled_at||episode.release_date)));
    calendar.append(item);
  }
  if(overdue.length) calendar.append(el("p","cr-ops-warning",overdue.length+" scheduled episode(s) have a release date in the past. Check the release details; this dashboard does not reschedule them."));
  root.append(calendar);

  const activity=el("section","cr-ops-panel");
  activity.append(el("h3","","Recent editorial status updates"));
  const recent=(reviews||[]).slice().sort((a,b)=>Date.parse(b.updated_at||b.created_at||0)-Date.parse(a.updated_at||a.created_at||0)).slice(0,8);
  if(!recent.length) activity.append(el("p","cr-muted","No editorial review activity is available for the episodes in this workspace."));
  for(const review of recent){
    const episode=episodes.find(e=>e.id===review.episode_id);
    const item=el("div","cr-ops-activity");
    item.append(el("strong","",episode?.title||"Episode"),statusPill(review.status),el("small","cr-muted","Updated "+date(review.updated_at||review.created_at)));
    activity.append(item);
  }
  activity.append(el("p","cr-creator-readonly","This is a current-record snapshot, not a complete immutable audit log. Historical decisions require the dedicated audit records."));
  root.append(activity);

  const footer=el("div","cr-ops-footer");
  const qc=el("button","cr-button cr-button--secondary","Open publishing quality control");
  qc.type="button";qc.addEventListener("click",()=>document.querySelector("[data-publishing-qc]")?.scrollIntoView({behavior:"smooth",block:"start"}));
  const queue=el("button","cr-button cr-button--secondary","Open my episodes");
  queue.type="button";queue.addEventListener("click",()=>document.querySelector("[data-creator-shows]")?.scrollIntoView({behavior:"smooth",block:"start"}));
  footer.append(qc,queue);
  root.append(footer);
}

function renderProductionTimeline(episode) {
  const stages = ["draft", "editing", "review", "ready", "scheduled", "published"];
  const current = String(episode.production_stage || episode.status || "draft").toLowerCase();
  const known = stages.includes(current) ? current : (episode.status === "published" ? "published" : "draft");
  const currentIndex = stages.indexOf(known);
  const timeline = el("ol", "cr-production-timeline");
  for (let i = 0; i < stages.length; i += 1) {
    const item = el("li", i < currentIndex ? "is-complete" : i === currentIndex ? "is-current" : "is-upcoming");
    item.append(el("span", "cr-production-timeline__dot", i < currentIndex ? "✓" : String(i + 1)));
    item.append(el("span", "cr-production-timeline__label", stages[i]));
    timeline.append(item);
  }
  return timeline;
}

const draftKey = (userId, episodeId) => `cr-podcasting-local-draft:${userId}:${episodeId}`;
const editableFields = ["title", "description", "show_notes", "transcript", "tags", "chapters"];

function readLocalDraft(userId, episode) {
  try {
    const raw = localStorage.getItem(draftKey(userId, episode.id));
    if (!raw) return null;
    const saved = JSON.parse(raw);
    return saved && saved.values && typeof saved.values === "object" ? saved : null;
  } catch {
    return null;
  }
}

function episodeValues(episode) {
  return {
    title: episode.title || "",
    description: episode.description || "",
    show_notes: episode.show_notes || "",
    transcript: episode.transcript || "",
    tags: Array.isArray(episode.tags) ? episode.tags.join(", ") : "",
    chapters: JSON.stringify(Array.isArray(episode.chapters) ? episode.chapters : [], null, 2)
  };
}

function renderDraftEditor(episode, userId) {
  const section = el("section", "cr-draft-editor");
  const remoteEnabled = remoteEpisodeDraftsEnabled();
  let remoteDraftVersion = 0;
  let remoteDraftLoaded = false;
  let remoteDraftExists = false;
  const toggle = el("button", "cr-button cr-button--secondary cr-draft-editor__toggle", remoteEnabled ? "Edit episode draft" : "Edit local draft");
  toggle.type = "button";
  const panel = el("div", "cr-draft-editor__panel");
  panel.hidden = true;
  const notice = el("p", "cr-draft-editor__notice", remoteEnabled ? "Remote draft mode is enabled. Only approved editorial fields are saved; publishing data is not changed." : "Local-only workspace: changes stay in this browser and are not sent to CrowRules servers.");
  const recovery = el("div", "cr-draft-recovery");
  recovery.hidden = true;
  panel.append(notice, recovery);

  const saved = readLocalDraft(userId, episode);
  const baseValues = episodeValues(episode);
  const initial = saved ? { ...baseValues, ...saved.values } : baseValues;
  let localDraftSavedAt = saved?.savedAt || null;
  let remoteDraftSavedAt = null;
  let remotePayloadPendingChoice = null;
  const fields = [
    ["title", "Episode title", "input"],
    ["description", "Episode description", "textarea"],
    ["show_notes", "Show notes", "textarea"],
    ["transcript", "Transcript", "textarea"],
    ["tags", "Tags (comma-separated)", "input"],
    ["chapters", "Chapters (JSON array)", "textarea"]
  ];
  const controls = {};
  const form = el("form", "cr-draft-editor__form");
  for (const [name, label, type] of fields) {
    const group = el("label", "cr-draft-editor__field");
    group.append(el("span", "", label));
    const control = document.createElement(type);
    control.name = name;
    control.value = initial[name] || "";
    if (type === "textarea") control.rows = name === "transcript" || name === "show_notes" ? 5 : 3;
    if (name === "title") {
      control.required = true;
      control.maxLength = 160;
    }
    controls[name] = control;
    group.append(control);
    form.append(group);
  }
  const validation = el("p", "cr-draft-editor__validation");
  validation.setAttribute("role", "status");
  validation.setAttribute("aria-live", "polite");
  validation.setAttribute("aria-atomic", "true");
  const preview = el("article", "cr-draft-preview");
  preview.append(el("h5", "", "Listener preview"));
  const previewTitle = el("h3", "", initial.title || "Untitled episode");
  const previewDescription = el("p", "", initial.description || "No description yet.");
  const previewNotes = el("div", "cr-draft-preview__notes", initial.show_notes || "No show notes yet.");
  preview.append(previewTitle, previewDescription, el("h6", "", "Show notes"), previewNotes);
  const updatePreview = () => {
    previewTitle.textContent = controls.title.value.trim() || "Untitled episode";
    previewDescription.textContent = controls.description.value.trim() || "No description yet.";
    previewNotes.textContent = controls.show_notes.value.trim() || "No show notes yet.";
  };
  for (const control of Object.values(controls)) control.addEventListener("input", updatePreview);
  form.append(preview);

  const actions = el("div", "cr-draft-editor__actions");
  const save = el("button", "cr-button cr-button--primary", remoteEnabled ? "Save remote draft" : "Save local draft");
  save.type = "submit";
  const discard = el("button", "cr-button cr-button--secondary", "Discard local draft");
  discard.type = "button";
  actions.append(save, discard);
  form.append(validation, actions);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const title = controls.title.value.trim();
    if (!title) {
      validation.textContent = "Episode title is required.";
      controls.title.focus();
      return;
    }
    let chapters;
    try {
      chapters = JSON.parse(controls.chapters.value || "[]");
      if (!Array.isArray(chapters)) throw new Error("Chapters must be a JSON array.");
    } catch {
      validation.textContent = "Chapters must be valid JSON in an array format, such as [].";
      controls.chapters.focus();
      return;
    }
    const values = {
      title,
      description: controls.description.value,
      show_notes: controls.show_notes.value,
      transcript: controls.transcript.value,
      tags: controls.tags.value.split(",").map((tag) => tag.trim()).filter(Boolean),
      chapters
    };
    try {
      localDraftSavedAt = new Date().toISOString();
      localStorage.setItem(draftKey(userId, episode.id), JSON.stringify({
        values, baseUpdatedAt: episode.updated_at || null, savedAt: localDraftSavedAt
      }));
    } catch {
      if (!remoteEnabled) {
        validation.textContent = "This browser could not store the draft. Check available local storage and try again.";
        return;
      }
    }
    if (!remoteEnabled) {
      validation.textContent = "Local draft saved in this browser. Nothing was uploaded or changed on the server.";
      return;
    }
    if (!remoteDraftLoaded) {
      validation.textContent = "Remote draft status has not loaded. Close and reopen the editor before saving.";
      return;
    }
    save.disabled = true;
    validation.textContent = "Saving private draft…";
    try {
      const result = await saveRemoteEpisodeDraft({
        episodeId: episode.id,
        payload: values,
        baseEpisodeUpdatedAt: episode.updated_at,
        expectedVersion: remoteDraftVersion
      });
      remoteDraftVersion = Number(result?.version || remoteDraftVersion + 1);
      remoteDraftExists = true;
      remoteDraftSavedAt = result?.saved_at || new Date().toISOString();
      validation.removeAttribute("data-conflict");
      recovery.hidden = true;
      recovery.replaceChildren();
      validation.textContent = "Private draft saved. The published episode has not been changed.";
    } catch (error) {
      const conflict = error?.code === "40001" || /conflict|changed on the server|reload/i.test(error?.message || "");
      validation.textContent = conflict
        ? "Save conflict: the episode or another draft changed. Reload and compare before retrying."
        : "Remote save failed. Your browser-local copy remains available.";
      if (conflict) {
        validation.dataset.conflict = "true";
        recovery.hidden = false;
        recovery.replaceChildren(el("p", "", "Your browser recovery copy was kept. Reload the episode and compare it with the latest server draft before saving again."));
      }
    } finally {
      save.disabled = false;
    }
  });
  discard.addEventListener("click", async () => {
    discard.disabled = true;
    try {
      // Remove the server copy first. If that fails, preserve the browser-local
      // recovery copy instead of deleting it before the remote operation.
      if (remoteEnabled && remoteDraftLoaded && remoteDraftExists) {
        await deleteRemoteEpisodeDraft(episode.id);
        remoteDraftExists = false;
        remoteDraftVersion = 0;
      }
      localStorage.removeItem(draftKey(userId, episode.id));
      for (const [name, control] of Object.entries(controls)) control.value = baseValues[name] || "";
      updatePreview();
      localDraftSavedAt = null;
      remoteDraftSavedAt = null;
      remotePayloadPendingChoice = null;
      recovery.hidden = true;
      recovery.replaceChildren();
      validation.removeAttribute("data-conflict");
      validation.textContent = remoteEnabled ? "Draft copy discarded. The published episode was not changed." : "Local draft discarded. Server episode data was not changed.";
    } catch {
      validation.textContent = remoteEnabled
        ? "Unable to discard the remote draft. Your browser-local recovery copy was preserved."
        : "Unable to remove the local draft in this browser.";
    } finally {
      discard.disabled = false;
    }
  });

  if (saved) {
    const changed = saved.baseUpdatedAt && episode.updated_at && saved.baseUpdatedAt !== episode.updated_at;
    validation.textContent = changed
      ? "The server episode changed after this local draft was started. Review differences before using these notes."
      : `Local draft found from ${date(saved.savedAt)}.`;
  }
  toggle.addEventListener("click", async () => {
    panel.hidden = !panel.hidden;
    toggle.textContent = panel.hidden ? (remoteEnabled ? "Edit episode draft" : "Edit local draft") : "Close editor";
    if (!panel.hidden && remoteEnabled && !remoteDraftLoaded) {
      validation.textContent = "Loading private draft…";
      try {
        const remote = await loadRemoteEpisodeDraft(episode.id);
        remoteDraftLoaded = true;
        remoteDraftExists = Boolean(remote?.payload);
        remoteDraftVersion = Number(remote?.version || 0);
        remoteDraftSavedAt = remote?.saved_at || null;
        const applyRemoteDraft = () => {
          if (!remote?.payload) return;
          for (const name of editableFields) {
            const value = remote.payload[name];
            if (name === "tags") controls[name].value = Array.isArray(value) ? value.join(", ") : "";
            else if (name === "chapters") controls[name].value = JSON.stringify(Array.isArray(value) ? value : [], null, 2);
            else controls[name].value = typeof value === "string" ? value : "";
          }
          updatePreview();
          localDraftSavedAt = null;
          remotePayloadPendingChoice = null;
          recovery.hidden = true;
          recovery.replaceChildren();
          validation.removeAttribute("data-conflict");
          validation.textContent = "Private server draft loaded into the editor. Save to keep any further changes.";
        };
        const localIsNewer = Boolean(saved?.values && saved.savedAt && remote?.payload &&
          Date.parse(saved.savedAt) > Date.parse(remoteDraftSavedAt || 0));
        if (remote?.payload && localIsNewer) {
          remotePayloadPendingChoice = remote.payload;
          recovery.hidden = false;
          recovery.replaceChildren(
            el("p", "", "A newer browser recovery copy and a server draft are both available. Your browser copy is shown in the editor; choose which copy to keep before saving.")
          );
          const useServer = el("button", "cr-button cr-button--secondary", "Load server copy");
          useServer.type = "button";
          useServer.addEventListener("click", applyRemoteDraft);
          const keepBrowser = el("button", "cr-button cr-button--secondary", "Keep browser copy");
          keepBrowser.type = "button";
          keepBrowser.addEventListener("click", () => {
            remotePayloadPendingChoice = null;
            recovery.hidden = true;
            recovery.replaceChildren();
            validation.textContent = "Browser recovery copy retained. Review it, then save against the current server version.";
          });
          recovery.append(useServer, keepBrowser);
          validation.textContent = "Draft recovery choice needed: browser and server copies differ.";
        } else if (remote?.payload) {
          applyRemoteDraft();
        } else validation.textContent = saved?.values
          ? "Browser recovery copy loaded. No server draft exists yet; save when ready."
          : "No remote draft exists yet. You can save a new one.";
      } catch {
        validation.textContent = "Remote drafts are unavailable. Your local copy remains available.";
      }
    }
  });
  panel.append(form);
  section.append(toggle, panel);
  return section;
}

function renderEpisodeDetails(episode) {
  const details = el("details", "cr-episode-details");
  const summary = el("summary", "cr-episode-details__summary", "Open episode production details");
  details.append(summary);
  const body = el("div", "cr-episode-details__body");

  const metadata = el("dl", "cr-episode-metadata");
  const addMeta = (label, value) => {
    const term = el("dt", "", label);
    const description = el("dd", "", value || "Not provided");
    metadata.append(term, description);
  };
  addMeta("Release date", episode.release_date || "Not set");
  addMeta("Scheduled for", episode.scheduled_at ? date(episode.scheduled_at) : "Not scheduled");
  addMeta("Published", episode.published_at ? date(episode.published_at) : "Not published");
  addMeta("Duration", episode.duration_seconds ? `${Math.floor(episode.duration_seconds / 60)}m ${episode.duration_seconds % 60}s` : "Not recorded");
  addMeta("Content rating", episode.is_explicit ? "Explicit" : "Not marked explicit");
  addMeta("Access", episode.access_level || "Not set");
  body.append(metadata);

  const tags = Array.isArray(episode.tags) ? episode.tags : [];
  const tagSection = el("section", "cr-episode-detail-section");
  tagSection.append(el("h5", "", "Tags"));
  if (tags.length) {
    const tagList = el("div", "cr-episode-tags");
    for (const tag of tags) tagList.append(el("span", "cr-episode-tag", tag));
    tagSection.append(tagList);
  } else tagSection.append(el("p", "cr-muted", "No tags added."));
  body.append(tagSection);

  const notes = el("section", "cr-episode-detail-section");
  notes.append(el("h5", "", "Show notes"));
  notes.append(el("p", "cr-episode-longtext", episode.show_notes?.trim() || "No show notes added."));
  body.append(notes);

  const transcript = el("section", "cr-episode-detail-section");
  transcript.append(el("h5", "", "Transcript"));
  transcript.append(el("p", "cr-episode-longtext", episode.transcript?.trim() || "No transcript available."));
  body.append(transcript);

  const chapters = Array.isArray(episode.chapters) ? episode.chapters : [];
  const chapterSection = el("section", "cr-episode-detail-section");
  chapterSection.append(el("h5", "", `Chapters (${chapters.length})`));
  if (chapters.length) {
    const chapterList = el("ol", "cr-episode-chapters");
    for (const chapter of chapters) {
      const label = typeof chapter === "string" ? chapter :
        [chapter.title || chapter.name, chapter.startTime || chapter.start_time || chapter.start]
          .filter(Boolean).join(" — ");
      chapterList.append(el("li", "", label || "Chapter entry"));
    }
    chapterSection.append(chapterList);
  } else chapterSection.append(el("p", "cr-muted", "No chapters added."));
  body.append(chapterSection);

  const timelineSection = el("section", "cr-episode-detail-section");
  timelineSection.append(el("h5", "", "Production timeline"));
  timelineSection.append(renderProductionTimeline(episode));
  timelineSection.append(el("p", "cr-muted", `Current recorded stage: ${episode.production_stage || episode.status || "Unknown"}`));
  body.append(timelineSection);

  details.append(body);
  return details;
}


function renderEditorialReview(episode, reviews, canManage, notifications = []) {
  const section=el("section","cr-editorial-review");
  section.append(el("h5","cr-creator-subheading","Editorial review"));
  const latest=reviews[0]||null;
  if(latest){
    const status=el("div","cr-editorial-review__status");
    status.append(statusPill(latest.status));
    if(latest.reviewer_id)status.append(el("span","cr-muted","Reviewer assigned"));
    status.append(el("span","cr-muted","Submitted "+date(latest.created_at)));
    section.append(status);
    if(latest.feedback) {
      const feedback=el("blockquote","cr-editorial-review__feedback",latest.feedback);
      section.append(feedback);
    } else if(["pending","in_review"].includes(latest.status)) {
      section.append(el("p","cr-muted","Your request is in the editorial review queue. Feedback will appear here when a reviewer records a decision."));
    }
  } else {
    section.append(el("p","cr-muted","No editorial review has been requested for this episode."));
  }
  const editorialAlerts=notifications.filter(item=>/editorial|review/i.test(item.notification_type||""));
  if(editorialAlerts.length){
    const alertBox=el("div","cr-editorial-notifications");
    alertBox.append(el("strong","","Editorial notifications"));
    for(const alert of editorialAlerts.slice(0,5)){
      const item=el("div","cr-editorial-notifications__item");
      item.append(el("span","",alert.title||"Editorial update"));
      item.append(el("small","",alert.message||""));
      item.append(el("small","cr-muted",date(alert.created_at)));
      alertBox.append(item);
    }
    section.append(alertBox);
  }
  const canResubmit=!latest||latest.status==="revision_requested";
  const button=el("button","cr-button cr-button--secondary",latest&&latest.status==="revision_requested"?"Resubmit revised episode":"Request editorial review");
  button.type="button";
  button.disabled=!canManage||!canResubmit;
  const note=el("span","cr-muted");
  if(!canManage)note.textContent="Only a podcast manager can submit an episode for review.";
  else if(latest&&latest.status==="pending")note.textContent="A review request is already pending.";
  else if(latest&&latest.status==="in_review")note.textContent="A reviewer is currently reviewing this episode.";
  else if(latest&&latest.status==="approved")note.textContent="Editorial review approved. Publishing remains a separate, explicit action.";
  else if(latest&&latest.status==="rejected")note.textContent="This request was rejected. Contact the editorial administrator for next steps.";
  button.addEventListener("click",async()=>{
    if(!canManage||!canResubmit)return;
    button.disabled=true;
    note.textContent="Submitting review request…";
    try{
      const version=(reviews.reduce((max,row)=>Math.max(max,Number(row.submitted_version)||0),0))+1;
      const {error}=await supabase.from("podcast_episode_editorial_reviews").insert({
        episode_id:episode.id,
        status:"pending",
        submitted_version:version
      });
      if(error)throw error;
      note.textContent="Review request submitted. Refresh Creator Studio to see its queue status.";
      button.textContent="Review requested";
    }catch(error){
      note.textContent=error?.message||"Unable to submit the review request. Check your manager access and try again.";
      button.disabled=false;
    }
  });
  section.append(button,note);
  return section;
}

function renderShow(show, episodes, assetsById, userId, reviewsByEpisode, canManage, notificationsByEpisode) {
  const card = el("article", "cr-creator-show");
  const header = el("div", "cr-creator-show__header");
  const title = el("div", "");
  title.append(el("div", "cr-eyebrow", show.category || "Podcast"));
  title.append(el("h3", "", show.title || "Untitled show"));
  title.append(el("p", "cr-muted", show.description || "No show description has been added."));
  header.append(title);
  header.append(statusPill(show.status));
  card.append(header);
  const meta = el("div", "cr-creator-show__meta");
  meta.append(el("span", "", `Slug: ${show.slug}`));
  meta.append(el("span", "", `Created ${date(show.created_at)}`));
  card.append(meta);

  const heading = el("h4", "cr-creator-subheading", `Episodes (${episodes.length})`);
  card.append(heading);
  if (!episodes.length) {
    card.append(el("p", "cr-muted", "No episodes are attached to this show yet."));
  } else {
    const list = el("div", "cr-creator-episode-list");
    for (const episode of episodes) {
      const row = el("article", "cr-creator-episode");
      const details = el("div", "cr-creator-episode__details");
      details.append(el("strong", "", episode.title || "Untitled episode"));
      const sub = [
        episode.episode_number ? `Episode ${episode.episode_number}` : null,
        episode.season_number ? `Season ${episode.season_number}` : null,
        episode.scheduled_at ? `Scheduled ${date(episode.scheduled_at)}` : null,
        episode.published_at ? `Published ${date(episode.published_at)}` : null
      ].filter(Boolean);
      details.append(el("span", "cr-muted", sub.join(" · ") || "No release date"));
      row.append(details);
      const badges = el("div", "cr-creator-episode__badges");
      badges.append(statusPill(episode.status));
      if (episode.production_stage) badges.append(statusPill(episode.production_stage));
      if (episode.access_level && episode.access_level !== "free") badges.append(statusPill(episode.access_level));
      row.append(badges);

      const asset = episode.media_asset_id ? assetsById.get(episode.media_asset_id) : null;
      const readiness = el("div", "cr-episode-readiness");
      readiness.append(el("h5", "cr-episode-readiness__title", "Publishing readiness"));
      const checks = [
        ["Episode title", Boolean(episode.title?.trim())],
        ["Description", Boolean(episode.description?.trim())],
        ["Artwork", Boolean(episode.artwork_url || episode.thumbnail_url || show.artwork_url)],
        ["Release date", Boolean(episode.scheduled_at || episode.release_date || episode.published_at)],
        ["Media linked", Boolean(episode.media_asset_id)],
        ["Media processed", Boolean(asset && asset.processing_status === "ready")]
      ];
      const checkList = el("ul", "cr-readiness-list");
      for (const [label, passed] of checks) {
        const item = el("li", passed ? "is-ready" : "is-pending");
        item.append(el("span", "cr-readiness-dot", passed ? "✓" : "•"));
        item.append(el("span", "", label));
        checkList.append(item);
      }
      readiness.append(checkList);
      if (episode.media_asset_id) {
        const mediaLine = el("p", "cr-readiness-media");
        if (asset) {
          mediaLine.textContent = `Attached asset: ${asset.processing_status}. ${asset.duration_seconds ? `Duration ${Math.floor(asset.duration_seconds / 60)}m ${asset.duration_seconds % 60}s.` : ""}`;
          if (asset.mime_type) mediaLine.textContent += ` Format: ${asset.mime_type}.`;
        } else {
          mediaLine.textContent = "An asset is linked to this episode, but its private record is not visible under this account's media permissions.";
        }
        readiness.append(mediaLine);
      } else {
        readiness.append(el("p", "cr-readiness-media", "No Creator Studio media asset is linked. External media and other playback sources are not inspected in this checklist."));
      }
      row.append(readiness);
      row.append(renderEditorialReview(episode, reviewsByEpisode.get(episode.id) || [], canManage, notificationsByEpisode.get(episode.id) || []));
      row.append(renderEpisodeDetails(episode));
      row.append(renderDraftEditor(episode, userId));
      list.append(row);
    }
    card.append(list);
  }
  return card;
}

function renderAssets(assets) {
  if (!assetList) return;
  assetList.replaceChildren();
  if (!assets.length) {
    assetList.append(el("p", "cr-muted", "No private Creator Studio media assets are attached to this account."));
    return;
  }
  for (const asset of assets) {
    const row = el("article", "cr-creator-asset");
    const info = el("div", "");
    info.append(el("strong", "", asset.asset_type === "audio" ? "Audio asset" : `${asset.asset_type} asset`));
    info.append(el("span", "cr-muted", `Added ${date(asset.created_at)}`));
    const facts = [
      asset.mime_type || null,
      asset.duration_seconds ? `${Math.floor(asset.duration_seconds / 60)}m ${asset.duration_seconds % 60}s` : null,
      asset.size_bytes ? `${(asset.size_bytes / (1024 * 1024)).toFixed(1)} MB` : null,
      asset.attached_at ? `Attached ${date(asset.attached_at)}` : null
    ].filter(Boolean);
    if (facts.length) info.append(el("span", "cr-muted", facts.join(" · ")));
    row.append(info);
    const progress = Number(asset.processing_progress);
    const stage = el("div", "cr-creator-asset__state");
    stage.append(statusPill(asset.processing_status));
    if (Number.isFinite(progress) && progress > 0 && progress < 100) stage.append(el("span", "cr-muted", `${progress}%`));
    row.append(stage);
    assetList.append(row);
  }
}

function renderCreatorGrowth(user, podcasts, episodes) {
  const root = document.querySelector("[data-creator-growth]");
  if (!root) return;
  root.replaceChildren();
  const storageKey = `cr-creator-growth-v1:${user.id}`;
  let saved = { campaigns: [], goal: null };
  try {
    const parsed = JSON.parse(localStorage.getItem(storageKey) || "{}");
    if (parsed && typeof parsed === "object") saved = { ...saved, ...parsed };
  } catch {}
  saved.campaigns = Array.isArray(saved.campaigns) ? saved.campaigns.filter(item => item && typeof item === "object" && typeof item.id === "string" && typeof item.name === "string") : [];
  if (!saved.goal || typeof saved.goal !== "object" || !["plays", "episodes", "comments"].includes(saved.goal.metric) || !Number.isSafeInteger(Number(saved.goal.target)) || Number(saved.goal.target) < 1) saved.goal = null;
  const persist = () => {
    try { localStorage.setItem(storageKey, JSON.stringify(saved)); return true; }
    catch { return false; }
  };
  const safeHttps = (value) => {
    try { const url = new URL(value); return url.protocol === "https:" ? url.href : ""; }
    catch { return ""; }
  };
  const section = (title, eyebrow) => {
    const wrap = el("section", "cr-growth-card");
    wrap.append(el("span", "cr-eyebrow", eyebrow), el("h3", "cr-growth-card__title", title));
    return wrap;
  };
  const select = (label, options) => {
    const wrap = el("label", "cr-growth-field");
    wrap.append(el("span", "", label));
    const control = document.createElement("select");
    for (const item of options) {
      const option = document.createElement("option");
      option.value = item.value;
      option.textContent = item.label;
      control.append(option);
    }
    wrap.append(control);
    return { wrap, control };
  };
  const input = (label, type, value = "", placeholder = "") => {
    const wrap = el("label", "cr-growth-field");
    wrap.append(el("span", "", label));
    const control = document.createElement("input");
    control.type = type;
    control.value = value;
    if (placeholder) control.placeholder = placeholder;
    wrap.append(control);
    return { wrap, control };
  };
  const button = (label, action, cls = "cr-button cr-button--secondary") => {
    const control = el("button", cls, label);
    control.type = "button";
    control.addEventListener("click", action);
    return control;
  };
  const copyText = async (value, messageNode) => {
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(value);
      else {
        const fallback = document.createElement("textarea");
        fallback.value = value;
        fallback.setAttribute("readonly", "");
        fallback.style.position = "fixed";
        fallback.style.opacity = "0";
        document.body.append(fallback);
        fallback.select();
        const copied = document.execCommand("copy");
        fallback.remove();
        if (!copied) throw new Error("Copy is unavailable in this browser.");
      }
      messageNode.textContent = "Copied to clipboard.";
    } catch {
      messageNode.textContent = "Copy was blocked by this browser. Select the text and copy it manually.";
    }
  };
  const showOptions = podcasts.map(show => ({ value: show.id, label: show.title || "Untitled show" }));
  const episodeOptions = episodes.filter(ep => ep.status === "published" && ep.published_at)
    .map(ep => ({ value: ep.id, label: ep.title || "Untitled episode" }));
  const selectedShow = select("Podcast show", showOptions);
  const selectedEpisode = select("Published episode", episodeOptions);
  const promo = section("Episode promotion kit", "Ready-to-share copy");
  const picker = el("div", "cr-growth-fields");
  picker.append(selectedShow.wrap, selectedEpisode.wrap);
  promo.append(picker);
  const promoPreview = document.createElement("textarea");
  promoPreview.className = "cr-growth-copy";
  promoPreview.rows = 7;
  promoPreview.readOnly = true;
  promoPreview.setAttribute("aria-label", "Generated promotional copy");
  const promoActions = el("div", "cr-growth-actions");
  const promoStatus = el("p", "cr-growth-status");
  const makePromo = (style = "standard") => {
    const episode = episodes.find(item => item.id === selectedEpisode.control.value);
    const show = podcasts.find(item => item.id === (episode?.podcast_id || selectedShow.control.value));
    if (!episode || !show) {
      promoPreview.value = "Select a published episode to generate its promotion kit.";
      return;
    }
    const link = new URL("episode.html?id=" + encodeURIComponent(episode.id), window.location.href).href;
    const description = (episode.description || show.description || "Discover a new episode from the CrowRules Podcasting network.").trim();
    const artwork = safeHttps(episode.artwork_url) || safeHttps(episode.thumbnail_url) || safeHttps(show.artwork_url);
    const title = episode.title || "A new episode";
    if (style === "short") promoPreview.value = `NEW EPISODE: ${title}\nListen now: ${link}\n\n#Podcast #CrowRules`;
    else if (style === "community") promoPreview.value = `Have a listen and join the conversation.\n\n${show.title} — ${title}\n${description}\n\nListen: ${link}\nWhat did you think? Share your take in the comments.\n\n#CrowRulesPodcasting #PodcastCommunity`;
    else promoPreview.value = `🎙️ NEW EPISODE FROM ${show.title}\n\n${title}\n\n${description}\n\nListen now: ${link}\n\nFollow the show and discover more voices on CrowRules Podcasting.\n\n#CrowRulesPodcasting #Podcast #NewEpisode`;
    promoStatus.textContent = artwork ? "Episode artwork is available for use in your promotion." : "No HTTPS artwork URL is recorded for this episode or show yet.";
  };
  selectedShow.control.addEventListener("change", () => {
    const matching = episodes.filter(ep => ep.podcast_id === selectedShow.control.value && ep.status === "published" && ep.published_at);
    selectedEpisode.control.replaceChildren();
    for (const ep of matching) {
      const option = document.createElement("option"); option.value = ep.id; option.textContent = ep.title || "Untitled episode"; selectedEpisode.control.append(option);
    }
    makePromo();
  });
  selectedEpisode.control.addEventListener("change", () => makePromo());
  const styleButtons = [
    ["Standard post", "standard"],
    ["Short post", "short"],
    ["Community post", "community"]
  ];
  for (const [label, style] of styleButtons) promoActions.append(button(label, () => makePromo(style)));
  promoActions.append(button("Copy promotion", () => copyText(promoPreview.value, promoStatus), "cr-button cr-button--primary"));
  promo.append(promoActions, promoPreview, promoStatus);
  if (!showOptions.length) promo.append(el("p", "cr-muted", "No managed shows are currently available."));
  if (!episodeOptions.length) promo.append(el("p", "cr-muted", "Publish an episode before generating a shareable promotion kit."));
  root.append(promo);
  makePromo();

  const readiness = section("Distribution readiness", "RSS and show checklist");
  const readinessSelect = select("Show to review", showOptions);
  const readinessList = el("ul", "cr-growth-checklist");
  const feedStatus = el("p", "cr-growth-status");
  const renderReadiness = () => {
    readinessList.replaceChildren();
    const show = podcasts.find(item => item.id === readinessSelect.control.value);
    if (!show) { readinessList.append(el("li", "", "No show selected.")); return; }
    const checks = [
      ["Show title", Boolean(show.title?.trim())],
      ["Show description", Boolean(show.description?.trim())],
      ["Author name", Boolean(show.author_name?.trim())],
      ["Category", Boolean(show.category?.trim())],
      ["Language", Boolean(show.language?.trim())],
      ["HTTPS artwork URL", Boolean(safeHttps(show.artwork_url))],
      ["HTTPS RSS feed URL", Boolean(safeHttps(show.rss_url))]
    ];
    for (const [label, ready] of checks) {
      const item = el("li", ready ? "is-ready" : "is-pending", (ready ? "✓ " : "○ ") + label);
      readinessList.append(item);
    }
    feedStatus.textContent = "This is a metadata checklist only. It does not fetch or validate RSS XML, enclosure accessibility, directory approval, or distribution status.";
    const feed = safeHttps(show.rss_url);
    feedLink.hidden = !feed;
    if (feed) feedLink.href = feed;
  };
  const feedLink = el("a", "cr-text-link", "Open recorded RSS feed ↗");
  feedLink.target = "_blank"; feedLink.rel = "noopener noreferrer"; feedLink.hidden = true;
  readinessSelect.control.addEventListener("change", renderReadiness);
  readiness.append(readinessSelect.wrap, readinessList, feedLink, feedStatus);
  root.append(readiness);
  renderReadiness();

  const goals = section("Growth goals", "Personal creator targets");
  const goalMetric = select("Measure", [
    { value: "plays", label: "Recorded episode plays" },
    { value: "episodes", label: "Published episodes" },
    { value: "comments", label: "Published listener comments" }
  ]);
  const goalTarget = input("Target", "number", String(saved.goal?.target || 100), "100");
  goalTarget.control.min = "1"; goalTarget.control.max = "100000000"; goalTarget.control.step = "1";
  const goalFields = el("div", "cr-growth-fields"); goalFields.append(goalMetric.wrap, goalTarget.wrap);
  const goalProgress = el("div", "cr-growth-goal-progress");
  const goalStatus = el("p", "cr-growth-status");
  const saveGoal = button("Save goal", () => {
    const target = Math.floor(Number(goalTarget.control.value));
    if (!Number.isSafeInteger(target) || target < 1 || target > 100000000) {
      goalStatus.textContent = "Enter a whole-number target between 1 and 100,000,000."; return;
    }
    saved.goal = { metric: goalMetric.control.value, target };
    if (!persist()) { goalStatus.textContent = "This browser could not save your goal. Check local storage."; return; }
    renderGoal();
  }, "cr-button cr-button--primary");
  const currentFor = metric => {
    if (metric === "episodes") return episodes.filter(ep => ep.status === "published" && ep.published_at).length;
    if (metric === "comments") return document.querySelectorAll("[data-creator-engagement] .cr-engagement-comment").length;
    return episodes.filter(ep => ep.status === "published" && ep.published_at)
      .reduce((sum, ep) => sum + Math.max(0, Number(ep.total_plays ?? ep.play_count) || 0), 0);
  };
  const renderGoal = () => {
    const goal = saved.goal || { metric: "plays", target: 100 };
    goalMetric.control.value = goal.metric;
    goalTarget.control.value = String(goal.target);
    const current = currentFor(goal.metric);
    const percent = Math.min(100, Math.round(current / goal.target * 100));
    goalProgress.replaceChildren(el("div", "cr-growth-goal-progress__bar"));
    const bar = goalProgress.firstElementChild;
    const fill = el("span"); fill.style.width = percent + "%"; bar.append(fill);
    const label = goal.metric === "plays" ? "recorded plays" : goal.metric === "episodes" ? "published episodes" : "published comments";
    goalStatus.textContent = `${current.toLocaleString()} / ${goal.target.toLocaleString()} ${label} · ${percent}% of your target. Goal settings are saved only in this browser.`;
  };
  goals.append(goalFields, saveGoal, goalProgress, goalStatus);
  root.append(goals);
  renderGoal();

  const planner = section("Promotion calendar", "Your local campaign planner");
  const campaignForm = el("form", "cr-growth-campaign-form");
  const campaignName = input("Campaign or post", "text", "", "Episode launch, guest spotlight…");
  campaignName.control.maxLength = 100; campaignName.control.required = true;
  const campaignDate = input("Publish date", "date");
  const platform = select("Channel", ["Instagram","Facebook","X","TikTok","YouTube","Newsletter","Community","Other"].map(x => ({value:x.toLowerCase(),label:x})));
  const campaignNote = input("Notes (optional)", "text", "", "Caption, asset, or reminder");
  campaignNote.control.maxLength = 240;
  const campaignFields = el("div", "cr-growth-fields");
  campaignFields.append(campaignName.wrap, campaignDate.wrap, platform.wrap, campaignNote.wrap);
  const campaignSubmit = el("button", "cr-button cr-button--primary", "Add to calendar");
  campaignSubmit.type = "submit";
  campaignForm.append(campaignFields, campaignSubmit);
  const campaignList = el("div", "cr-growth-campaign-list");
  const renderCampaigns = () => {
    campaignList.replaceChildren();
    const campaigns = [...(Array.isArray(saved.campaigns) ? saved.campaigns : [])].sort((a,b) => String(a.date).localeCompare(String(b.date)));
    if (!campaigns.length) campaignList.append(el("p", "cr-muted", "Your promotion calendar is empty. Add a campaign or planned post above."));
    for (const campaign of campaigns) {
      const row = el("article", "cr-growth-campaign");
      const copy = el("div", "cr-growth-campaign__copy");
      copy.append(el("strong", "", campaign.name), el("span", "", `${campaign.date || "Date not set"} · ${campaign.platform} · ${campaign.note || "No notes"}`));
      row.append(copy, button("Remove", () => {
        saved.campaigns = saved.campaigns.filter(item => item.id !== campaign.id);
        if (persist()) renderCampaigns();
      }));
      campaignList.append(row);
    }
  };
  campaignForm.addEventListener("submit", event => {
    event.preventDefault();
    const name = campaignName.control.value.trim();
    if (!name) return;
    saved.campaigns = Array.isArray(saved.campaigns) ? saved.campaigns : [];
    saved.campaigns.push({ id: (crypto.randomUUID?.() || String(Date.now())), name, date: campaignDate.control.value, platform: platform.control.selectedOptions[0]?.textContent || "Other", note: campaignNote.control.value.trim() });
    saved.campaigns = saved.campaigns.slice(-50);
    if (!persist()) { feedStatus.textContent = "The campaign could not be saved in this browser."; return; }
    campaignName.control.value = ""; campaignNote.control.value = ""; renderCampaigns();
  });
  planner.append(campaignForm, campaignList);
  root.append(planner);
  renderCampaigns();

  const report = section("Creator check-in", "Manual weekly snapshot");
  const reportText = document.createElement("textarea");
  reportText.className = "cr-growth-copy"; reportText.rows = 6; reportText.readOnly = true;
  const reportStatus = el("p", "cr-growth-status");
  const reportButton = button("Generate this week's snapshot", () => {
    const published = episodes.filter(ep => ep.status === "published" && ep.published_at);
    const plays = published.reduce((sum, ep) => sum + Math.max(0, Number(ep.total_plays ?? ep.play_count) || 0), 0);
    const comments = document.querySelectorAll("[data-creator-engagement] .cr-engagement-comment").length;
    reportText.value = `CROWRULES CREATOR CHECK-IN\nGenerated: ${new Date().toLocaleString()}\nShows managed: ${podcasts.length}\nPublished episodes in workspace: ${published.length}\nRecorded plays (existing counters): ${plays}\nPublished comments currently loaded: ${comments}\n\nNext steps:\n• Share your latest episode.\n• Reply to your community on the episode page.\n• Plan your next promotion.\n• Review show metadata and RSS readiness.\n\nNote: This is a current snapshot, not a week-over-week change report.`;
    reportStatus.textContent = "Snapshot generated. Copy it to keep or share your manual weekly check-in.";
  }, "cr-button cr-button--primary");
  report.append(reportButton, reportText, button("Copy snapshot", () => copyText(reportText.value, reportStatus)), reportStatus);
  root.append(report);
}

async function renderDistributionCenter(user, podcasts, episodes, memberships) {
  const root = document.querySelector("[data-distribution-center]");
  if (!root) return;
  root.replaceChildren();
  const platforms = [
    ["apple_podcasts", "Apple Podcasts"],
    ["spotify", "Spotify"],
    ["amazon_music", "Amazon Music"],
    ["youtube_music", "YouTube Music"],
    ["pocket_casts", "Pocket Casts"],
    ["overcast", "Overcast"],
    ["crowrules", "CrowRules"]
  ];
  const statuses = [
    ["not_submitted", "Not submitted"],
    ["preparing", "Preparing"],
    ["submitted", "Submitted"],
    ["listed", "Listed"],
    ["needs_attention", "Needs attention"],
    ["rejected", "Rejected"]
  ];
  const safeHttps = value => {
    try { const url = new URL(value); return url.protocol === "https:" ? url.href : ""; }
    catch { return ""; }
  };
  const makeSelect = (label, options) => {
    const field = el("label", "cr-distribution-field");
    field.append(el("span", "", label));
    const control = document.createElement("select");
    for (const [value, text] of options) {
      const option = document.createElement("option"); option.value = value; option.textContent = text; control.append(option);
    }
    field.append(control);
    return { field, control };
  };
  const makeInput = (label, type = "text") => {
    const field = el("label", "cr-distribution-field");
    field.append(el("span", "", label));
    const control = document.createElement("input"); control.type = type;
    field.append(control);
    return { field, control };
  };
  const manageablePodcasts = podcasts.filter(show => memberships.some(member => member.podcast_id === show.id && member.can_manage === true));
  if (!manageablePodcasts.length) {
    root.append(el("p", "cr-muted", podcasts.length ? "Directory status management is available to creator members with distribution-management permission." : "Connect a managed podcast show to track its directory distribution here."));
    return;
  }
  podcasts = manageablePodcasts;
  const ids = podcasts.map(show => show.id);
  const [statusResult, eventResult] = await Promise.all([
    supabase.from("podcast_distribution_status")
      .select("id,podcast_id,platform,status,submission_url,external_url,notes,updated_by,updated_at,created_at")
      .in("podcast_id", ids).order("updated_at", { ascending: false }),
    supabase.from("podcast_distribution_events")
      .select("id,podcast_id,platform,event_type,outcome,message,created_at")
      .in("podcast_id", ids).order("created_at", { ascending: false }).limit(40)
  ]);
  if (statusResult.error) throw statusResult.error;
  if (eventResult.error) throw eventResult.error;
  let records = statusResult.data || [];
  const events = eventResult.data || [];
  const showSelect = makeSelect("Podcast show", podcasts.map(show => [show.id, show.title || "Untitled show"]));
  const platformSelect = makeSelect("Directory", platforms);
  const statusSelect = makeSelect("Distribution status", statuses);
  const submission = makeInput("Submission / claim URL", "url");
  const listing = makeInput("Public listing URL", "url");
  const notes = el("label", "cr-distribution-field");
  notes.append(el("span", "", "Notes"));
  const notesControl = document.createElement("textarea"); notesControl.rows = 3; notesControl.maxLength = 1500;
  notes.append(notesControl);
  const fields = el("div", "cr-distribution-fields");
  fields.append(showSelect.field, platformSelect.field, statusSelect.field, submission.field, listing.field, notes);
  const form = el("form", "cr-distribution-form");
  const save = el("button", "cr-button cr-button--primary", "Save directory status"); save.type = "submit";
  const formStatus = el("p", "cr-distribution-message"); formStatus.setAttribute("role", "status"); formStatus.setAttribute("aria-live", "polite");
  form.append(fields, save, formStatus);
  const checklist = el("div", "cr-distribution-checklist");
  const register = el("div", "cr-distribution-register");
  const history = el("div", "cr-distribution-history");
  const showHeading = el("h3", "cr-distribution-subheading", "Feed readiness");
  const registerHeading = el("h3", "cr-distribution-subheading", "Directory status register");
  const historyHeading = el("h3", "cr-distribution-subheading", "Distribution activity");
  const currentRecord = () => records.find(row => row.podcast_id === showSelect.control.value && row.platform === platformSelect.control.value);
  const loadRecord = () => {
    const row = currentRecord();
    statusSelect.control.value = row?.status || "not_submitted";
    submission.control.value = row?.submission_url || "";
    listing.control.value = row?.external_url || "";
    notesControl.value = row?.notes || "";
  };
  const renderChecklist = () => {
    checklist.replaceChildren();
    const show = podcasts.find(item => item.id === showSelect.control.value);
    if (!show) return;
    const showEpisodes = episodes.filter(ep => ep.podcast_id === show.id && ep.status === "published" && ep.published_at);
    const checks = [
      ["Show title", Boolean(show.title?.trim())],
      ["Show description", Boolean(show.description?.trim())],
      ["Author name", Boolean(show.author_name?.trim())],
      ["Category", Boolean(show.category?.trim())],
      ["Language", Boolean(show.language?.trim())],
      ["HTTPS artwork", Boolean(safeHttps(show.artwork_url))],
      ["HTTPS RSS URL", Boolean(safeHttps(show.rss_url))],
      ["At least one published episode", showEpisodes.length > 0],
      ["Published episode HTTPS audio URL", showEpisodes.some(ep => safeHttps(ep.audio_url))]
    ];
    for (const [label, ok] of checks) {
      const item = el("div", ok ? "cr-distribution-check is-ready" : "cr-distribution-check is-pending");
      item.append(el("span", "cr-distribution-check__icon", ok ? "✓" : "○"), el("span", "", label));
      checklist.append(item);
    }
    const feed = safeHttps(show.rss_url);
    if (feed) {
      const link = el("a", "cr-text-link", "Open recorded RSS feed ↗");
      link.href = feed; link.target = "_blank"; link.rel = "noopener noreferrer"; checklist.append(link);
    }
    checklist.append(el("p", "cr-distribution-note", "This checklist checks stored metadata and HTTPS URL format only. It does not fetch RSS XML, verify HTTP response, validate enclosure accessibility, or confirm directory approval."));
  };
  const renderRegister = () => {
    register.replaceChildren();
    for (const show of podcasts) {
      const showRecords = records.filter(row => row.podcast_id === show.id);
      const card = el("article", "cr-distribution-show");
      card.append(el("strong", "", show.title || "Untitled show"));
      const list = el("div", "cr-distribution-platform-list");
      for (const [platform, label] of platforms) {
        const row = showRecords.find(item => item.platform === platform);
        const line = el("div", "cr-distribution-platform");
        const left = el("span", "", label);
        const right = el("span", "cr-distribution-platform__status", statuses.find(s => s[0] === (row?.status || "not_submitted"))?.[1] || "Not submitted");
        line.append(left, right);
        if (row?.external_url && safeHttps(row.external_url)) {
          const link = el("a", "cr-text-link", "Listing ↗"); link.href = safeHttps(row.external_url); link.target = "_blank"; link.rel = "noopener noreferrer"; line.append(link);
        }
        list.append(line);
      }
      card.append(list);
      register.append(card);
    }
  };
  const renderHistory = () => {
    history.replaceChildren();
    if (!events.length) { history.append(el("p", "cr-muted", "No distribution events are recorded for these shows yet.")); return; }
    for (const event of events) {
      const show = podcasts.find(item => item.id === event.podcast_id);
      const row = el("article", "cr-distribution-event");
      row.append(el("strong", "", show?.title || "Podcast"), el("span", "", `${event.platform || "Directory"} · ${event.event_type || "Update"} · ${event.outcome || "Recorded"}`), el("p", "", event.message || "No additional details."), el("time", "", date(event.created_at)));
      history.append(row);
    }
  };
  showSelect.control.addEventListener("change", () => { renderChecklist(); loadRecord(); });
  platformSelect.control.addEventListener("change", loadRecord);
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const submissionUrl = submission.control.value.trim();
    const listingUrl = listing.control.value.trim();
    if (submissionUrl && !safeHttps(submissionUrl)) { formStatus.textContent = "Submission URL must use HTTPS."; submission.control.focus(); return; }
    if (listingUrl && !safeHttps(listingUrl)) { formStatus.textContent = "Public listing URL must use HTTPS."; listing.control.focus(); return; }
    save.disabled = true; formStatus.textContent = "Saving distribution status…";
    const payload = {
      podcast_id: showSelect.control.value,
      platform: platformSelect.control.value,
      status: statusSelect.control.value,
      submission_url: submissionUrl || null,
      external_url: listingUrl || null,
      notes: notesControl.value.trim() || null,
      updated_by: user.id,
      updated_at: new Date().toISOString()
    };
    try {
      const { data, error } = await supabase.from("podcast_distribution_status")
        .upsert(payload, { onConflict: "podcast_id,platform" })
        .select("id,podcast_id,platform,status,submission_url,external_url,notes,updated_by,updated_at,created_at")
        .single();
      if (error) throw error;
      records = [...records.filter(row => !(row.podcast_id === data.podcast_id && row.platform === data.platform)), data];
      formStatus.textContent = "Directory status saved. No feed was submitted or published.";
      renderRegister(); loadRecord();
    } catch (error) {
      formStatus.textContent = error?.message?.includes("permission") || error?.code === "42501"
        ? "Your account does not have permission to manage this show's distribution status."
        : "Could not save this directory status. Check your connection and try again.";
    } finally { save.disabled = false; }
  });
  root.append(showHeading, checklist, registerHeading, register, form, historyHeading, history);
  renderChecklist(); renderRegister(); renderHistory(); loadRecord();
}


async function renderFeedHealth(podcasts, episodes) {
  const root = document.querySelector("[data-feed-health]");
  if (!root) return;
  root.replaceChildren(el("h3", "cr-distribution-subheading", "RSS feed health check"));
  if (!podcasts.length) { root.append(el("p", "cr-muted", "Connect a show to validate its RSS feed.")); return; }
  const field = el("label", "cr-distribution-field");
  field.append(el("span", "", "Podcast show"));
  const picker = document.createElement("select");
  for (const show of podcasts) { const option = document.createElement("option"); option.value = show.id; option.textContent = show.title || "Untitled show"; picker.append(option); }
  field.append(picker);
  const run = el("button", "cr-button cr-button--primary", "Run RSS validation"); run.type = "button";
  const status = el("p", "cr-distribution-message"); status.setAttribute("role", "status"); status.setAttribute("aria-live", "polite");
  const results = el("div", "cr-feed-health-results");
  root.append(field, run, status, results);
  const safeUrl = value => { try { const u = new URL(value); return u.protocol === "https:" ? u.href : ""; } catch { return ""; } };
  const child = (node, name) => node.getElementsByTagNameNS ? node.getElementsByTagNameNS("*", name)[0] || [...node.getElementsByTagName("*")].find(item => item.localName === name) || null : null;
  const value = (node, name) => child(node, name)?.textContent?.trim() || "";
  const checkArtwork = url => new Promise(resolve => {
    if (!safeUrl(url)) return resolve({label:"Show artwork",state:"fail",detail:"No valid HTTPS artwork URL is recorded."});
    const img = new Image();
    const timer = setTimeout(() => { img.src = ""; resolve({label:"Show artwork",state:"warn",detail:"Artwork dimensions could not be checked before timeout."}); }, 10000);
    img.onload = () => { clearTimeout(timer); const w=img.naturalWidth,h=img.naturalHeight; resolve({label:"Show artwork",state:(w===h&&w>=1400&&w<=3000)?"pass":"warn",detail:w+" × "+h+" px; "+((w===h&&w>=1400&&w<=3000)?"square and within 1400–3000 px.":"not square within the 1400–3000 px validation range.")}); };
    img.onerror = () => { clearTimeout(timer); resolve({label:"Show artwork",state:"warn",detail:"Image could not be loaded by this browser."}); };
    img.referrerPolicy="no-referrer"; img.src=safeUrl(url);
  });
  const checkHead = async url => {
    const valid=safeUrl(url);
    if(!valid) return {label:"Episode audio URL",state:"fail",detail:"The enclosure URL is missing or is not HTTPS."};
    try {
      const response=await fetch(valid,{method:"HEAD",mode:"cors",credentials:"omit",redirect:"follow",referrerPolicy:"no-referrer",signal:AbortSignal.timeout(10000)});
      if(!response.ok) return {label:"Episode audio URL",state:"warn",detail:"Server returned HTTP "+response.status+"."};
      const type=response.headers.get("content-type")||"";
      return {label:"Episode audio URL",state:(/^audio\//i.test(type)||/mpeg|mp4|aac|ogg|opus|wav/i.test(type))?"pass":"warn",detail:"Reachable; server reports "+(type||"no content type")+"."};
    } catch { return {label:"Episode audio URL",state:"warn",detail:"Could not verify from this browser (CORS, network, or server policy may block HEAD)."}; }
  };
  function render(checks) {
    results.replaceChildren();
    results.append(el("p","cr-feed-health-summary",checks.filter(x=>x.state==="pass").length+" passed · "+checks.filter(x=>x.state==="warn").length+" warnings · "+checks.filter(x=>x.state==="fail").length+" issues"));
    for(const item of checks){const row=el("div","cr-feed-health-row is-"+item.state);row.append(el("strong","",item.label),el("span","",item.detail));results.append(row);}
    results.append(el("p","cr-distribution-note","Checks cover the response, RSS 2.0 structure, selected metadata, up to three feed items, one enclosure, one published episode audio URL, and artwork dimensions. This is not formal Apple Podcasts/Spotify certification or exhaustive podcast namespace validation."));
  }
  run.addEventListener("click", async () => {
    const show=podcasts.find(item=>item.id===picker.value); if(!show)return;
    run.disabled=true; status.textContent="Validating feed…"; results.replaceChildren();
    const checks=[]; const has=v=>typeof v==="string"&&v.trim().length>0;
    checks.push({label:"Show title",state:has(show.title)?"pass":"fail",detail:has(show.title)?"Present in CrowRules metadata.":"Add a show title."});
    checks.push({label:"Show description",state:has(show.description)?"pass":"fail",detail:has(show.description)?"Present in CrowRules metadata.":"Add a show description."});
    checks.push({label:"Author name",state:has(show.author_name)?"pass":"fail",detail:has(show.author_name)?"Present in CrowRules metadata.":"Add an author name."});
    checks.push({label:"Category",state:has(show.category)?"pass":"warn",detail:show.category||"Category is missing."});
    checks.push({label:"Language",state:has(show.language)?"pass":"warn",detail:show.language||"Language is missing."});
    const rssUrl=safeUrl(show.rss_url);
    if(!rssUrl){checks.push({label:"RSS URL",state:"fail",detail:"A valid HTTPS RSS URL is not recorded."});render(checks);run.disabled=false;status.textContent="Validation complete. No valid HTTPS feed URL.";return;}
    let xmlText="";
    try {
      const response=await fetch(rssUrl,{method:"GET",mode:"cors",credentials:"omit",redirect:"follow",cache:"no-store",referrerPolicy:"no-referrer",signal:AbortSignal.timeout(12000)});
      if(!response.ok)throw new Error("Feed server returned HTTP "+response.status+".");
      if(!safeUrl(response.url))throw new Error("Feed redirected to a non-HTTPS URL.");
      const declared=Number(response.headers.get("content-length")||0); if(declared>2097152)throw new Error("Feed is larger than the 2 MB browser validation limit.");
      const reader=response.body?.getReader(); if(!reader)throw new Error("Browser could not read the feed response.");
      const chunks=[];let size=0;
      while(true){const part=await reader.read();if(part.done)break;size+=part.value.byteLength;if(size>2097152){await reader.cancel();throw new Error("Feed exceeded the 2 MB browser validation limit.");}chunks.push(part.value);}
      const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
      xmlText=new TextDecoder("utf-8",{fatal:false}).decode(bytes);
      checks.push({label:"RSS endpoint",state:"pass",detail:"Fetched HTTP "+response.status+"; "+size.toLocaleString()+" bytes; final URL remains HTTPS."});
    } catch(error) {
      checks.push({label:"RSS endpoint",state:"fail",detail:error?.name==="TimeoutError"?"Feed request timed out.":(error?.message||"Feed request failed. CORS or network restrictions may prevent browser validation.")});
      render(checks);run.disabled=false;status.textContent="Feed could not be fetched. This may be a browser CORS restriction rather than a feed defect.";return;
    }
    const doc=new DOMParser().parseFromString(xmlText,"application/xml");
    if(doc.querySelector("parsererror")){checks.push({label:"XML syntax",state:"fail",detail:"Response is not well-formed XML."});render(checks);run.disabled=false;status.textContent="XML parsing failed.";return;}
    const rss=doc.documentElement?.localName?.toLowerCase()==="rss";
    const channel=rss?child(doc.documentElement,"channel"):null;
    if(!rss||!channel){checks.push({label:"RSS 2.0 structure",state:"fail",detail:"Expected RSS root and channel element."});render(checks);run.disabled=false;status.textContent="RSS 2.0 structure was not detected.";return;}
    checks.push({label:"RSS 2.0 structure",state:"pass",detail:"RSS root and channel element detected."});
    for(const [label,tag] of [["Feed title","title"],["Feed description","description"],["Feed website link","link"]]){const v=value(channel,tag);checks.push({label,state:v?"pass":"fail",detail:v?"Present in RSS channel.":"Missing channel "+tag+"."});}
    const lang=value(channel,"language");checks.push({label:"Feed language",state:lang?"pass":"warn",detail:lang||"RSS language element is missing."});
    const author=value(channel,"author")||value(channel,"owner");checks.push({label:"Podcast author",state:author?"pass":"warn",detail:author||"iTunes author/owner metadata not found."});
    const imageNode=child(channel,"image");const imageUrl=value(imageNode||channel,"url")||imageNode?.getAttribute("href")||"";checks.push({label:"Podcast artwork tag",state:imageUrl?"pass":"warn",detail:imageUrl||"RSS image URL element not found."});
    const explicit=value(channel,"explicit");checks.push({label:"Explicit-content declaration",state:explicit?"pass":"warn",detail:explicit||"Podcast explicit-content declaration was not found."});
    const items=[...channel.children].filter(node=>node.localName==="item");
    checks.push({label:"Episode items",state:items.length?"pass":"fail",detail:items.length+" episode item(s) found."});
    const sample=items.slice(0,3);
    for(const [label,tag] of [["Episode titles","title"],["Episode GUIDs","guid"],["Publication dates","pubDate"]]){const count=sample.filter(item=>value(item,tag)).length;checks.push({label,state:sample.length&&count===sample.length?"pass":"warn",detail:count+" of "+sample.length+" sampled episodes have "+tag+" values."});}
    const enclosures=sample.map(item=>child(item,"enclosure")).filter(Boolean);
    checks.push({label:"Audio enclosures",state:enclosures.length===sample.length&&sample.length?"pass":"fail",detail:enclosures.length+" of "+sample.length+" sampled episodes have enclosure elements."});
    const enclosure=enclosures.find(Boolean);
    if(enclosure){const enclosureUrl=enclosure.getAttribute("url")||"";const mime=enclosure.getAttribute("type")||"";const length=Number(enclosure.getAttribute("length"));checks.push({label:"Enclosure HTTPS",state:safeUrl(enclosureUrl)?"pass":"fail",detail:safeUrl(enclosureUrl)?"Sample enclosure uses HTTPS.":"Sample enclosure URL is not HTTPS."});checks.push({label:"Enclosure MIME type",state:/^audio\//i.test(mime)?"pass":"warn",detail:mime||"Audio MIME type attribute is missing."});checks.push({label:"Enclosure length",state:Number.isFinite(length)&&length>0?"pass":"warn",detail:Number.isFinite(length)&&length>0?length.toLocaleString()+" bytes declared.":"Positive enclosure length is not declared."});}
    const published=episodes.filter(ep=>ep.podcast_id===show.id&&ep.status==="published"&&ep.published_at);
    if(enclosure){checks.push(await checkHead(enclosure.getAttribute("url")||""));}else{checks.push(published.length?await checkHead(published[0].audio_url):{label:"Episode audio URL",state:"warn",detail:"No published CrowRules episode is available for media URL check."});}
    checks.push(await checkArtwork(show.artwork_url));
    render(checks);
    status.textContent="Validation complete: "+checks.filter(x=>x.state==="fail").length+" issue(s), "+checks.filter(x=>x.state==="warn").length+" warning(s). No records were changed.";
    run.disabled=false;
  });
}


function renderPublishingQuality(podcasts, episodes, assetsById) {
  const root=document.querySelector("[data-publishing-qc]");
  if(!root)return;
  root.replaceChildren();
  const showById=new Map(podcasts.map(show=>[show.id,show]));
  const candidates=episodes.filter(ep=>ep.status!=="published"||!ep.published_at);
  const safeHttps=value=>{try{const u=new URL(value);return u.protocol==="https:"?u.href:"";}catch{return "";}};
  const reports=candidates.map(episode=>{
    const show=showById.get(episode.podcast_id)||{};
    const asset=episode.media_asset_id?assetsById.get(episode.media_asset_id):null;
    const checks=[];
    const add=(label,ok,detail,level="issue")=>checks.push({label,ok:Boolean(ok),detail,level});
    add("Episode title",Boolean(episode.title?.trim()),"A clear episode title is required.");
    add("Episode description",Boolean(episode.description?.trim()),"Add a listener-facing episode description.");
    add("Show notes",Boolean(episode.show_notes?.trim()),"Add useful links, credits, and episode context.");
    add("Audio source",Boolean(safeHttps(episode.audio_url)),"A valid HTTPS audio URL is required for external playback.");
    add("Duration",Number(episode.duration_seconds)>0,"A positive episode duration should be recorded.");
    add("Artwork",Boolean(safeHttps(episode.artwork_url)||safeHttps(episode.thumbnail_url)||safeHttps(show.artwork_url)),"Use secure episode or show artwork.");
    add("Parent show published",show.status==="published","The parent podcast should be published before this episode.");
    if(episode.scheduled_at){
      const time=Date.parse(episode.scheduled_at);
      add("Scheduled release",Number.isFinite(time)&&time>Date.now(),"Scheduled release must be a valid future date.");
    }else if(episode.status==="scheduled"){
      add("Scheduled release",false,"Episode is marked scheduled but has no scheduled date.");
    }else{
      add("Release plan",Boolean(episode.release_date),"Add a release date or schedule before publishing.","warning");
    }
    if(episode.media_asset_id){
      add("Linked media processing",Boolean(asset&&asset.processing_status==="ready"),asset?(asset.processing_status==="ready"?"Linked asset processing is ready.":"Linked asset processing status: "+asset.processing_status+"."):"Linked media record is not visible to this account.");
      if(asset)add("Audio asset type",asset.asset_type==="audio"&&(!asset.mime_type||/^audio\//i.test(asset.mime_type)),asset.mime_type||asset.asset_type||"Media type is not recorded.","warning");
      if(asset)add("Media file size",Number(asset.size_bytes)>0,"A positive media file size is recorded.","warning");
    }
    add("Show RSS feed",Boolean(safeHttps(show.rss_url)),"A valid HTTPS RSS feed is recorded.","warning");
    add("Episode identifier",Boolean(episode.slug||episode.episode_number),"Add a stable slug or episode number for easier catalog organization.","warning");
    const issues=checks.filter(c=>!c.ok&&c.level==="issue").length;
    const warnings=checks.filter(c=>!c.ok&&c.level==="warning").length;
    return {episode,show,checks,issues,warnings};
  });
  const summary=el("div","cr-qc-summary");
  const issueCount=reports.reduce((n,r)=>n+r.issues,0);
  const warningCount=reports.reduce((n,r)=>n+r.warnings,0);
  for(const pair of [["Episodes to review",reports.length],["Required issues",issueCount],["Recommendations",warningCount]]){
    const card=el("div","cr-qc-metric");card.append(el("span","",pair[0]),el("strong","",String(pair[1])));summary.append(card);
  }
  root.append(summary);
  const upcoming=reports.slice().sort((a,b)=>(Date.parse(a.episode.scheduled_at||a.episode.release_date||"")||Infinity)-(Date.parse(b.episode.scheduled_at||b.episode.release_date||"")||Infinity));
  if(!upcoming.length){root.append(el("p","cr-muted","No unpublished episodes are currently in your latest Creator Studio episode list."));return;}
  const actions=el("div","cr-qc-actions");
  const copy=el("button","cr-button cr-button--secondary","Copy quality report");copy.type="button";
  const copyStatus=el("span","cr-muted");copyStatus.setAttribute("role","status");
  copy.addEventListener("click",async()=>{
    const reportText=upcoming.map(r=>r.show.title+" — "+(r.episode.title||"Untitled episode")+"\nIssues: "+r.issues+"; recommendations: "+r.warnings+"\n"+r.checks.map(c=>(c.ok?"PASS":c.level.toUpperCase())+": "+c.label+" — "+c.detail).join("\n")).join("\n\n");
    try{await navigator.clipboard.writeText(reportText);copyStatus.textContent="Report copied.";}
    catch{copyStatus.textContent="Clipboard access unavailable in this browser.";}
  });
  actions.append(copy,copyStatus);root.append(actions);
  for(const report of upcoming){
    const card=el("article","cr-qc-episode");
    const head=el("div","cr-qc-episode__head");
    const info=el("div","");
    info.append(el("strong","",report.episode.title||"Untitled episode"));
    info.append(el("span","cr-muted",(report.show.title||"Podcast")+" · "+(report.episode.status||"draft")+" · "+(report.episode.scheduled_at?date(report.episode.scheduled_at):report.episode.release_date?date(report.episode.release_date):"No release date")));
    head.append(info);
    const state=report.issues?"Needs attention":report.warnings?"Review recommended":"Checklist clear";
    head.append(el("span","cr-qc-state",state));card.append(head);
    const list=el("div","cr-qc-checks");
    for(const item of report.checks){
      const row=el("div","cr-qc-check "+(item.ok?"is-ready":item.level==="warning"?"is-warning":"is-issue"));
      row.append(el("strong","",item.ok?"✓":item.level==="warning"?"!":"•"),el("span","",item.label),el("small","",item.ok?"Complete":item.detail));
      list.append(row);
    }
    card.append(list);root.append(card);
  }
}



async function renderAdminOperations(root) {
  const panel=el("section","cr-admin-operations");
  panel.append(el("h3","","Platform operations overview"));
  const metrics=el("div","cr-admin-operations__metrics");
  panel.append(metrics);
  const status=el("p","cr-muted","Loading administrator-visible platform totals…");
  panel.append(status);
  root.append(panel);
  try {
    const [showsResult,episodesResult,auditResult]=await Promise.all([
      supabase.from("podcasts").select("id,status",{count:"exact"}).limit(1),
      supabase.from("podcast_episodes").select("id,status,production_stage,scheduled_at,release_date,published_at",{count:"exact"}).order("updated_at",{ascending:false}).limit(1000),
      supabase.from("cr_podcast_admin_audit").select("id,admin_user_id,action,entity_type,entity_id,created_at").order("created_at",{ascending:false}).limit(30)
    ]);
    if(showsResult.error)throw showsResult.error;
    if(episodesResult.error)throw episodesResult.error;
    if(auditResult.error)throw auditResult.error;
    const episodes=episodesResult.data||[];
    const published=episodes.filter(e=>e.status==="published"||e.published_at);
    const scheduled=episodes.filter(e=>!published.includes(e)&&(e.scheduled_at||e.release_date));
    const overdue=scheduled.filter(e=>{
      const d=Date.parse(e.scheduled_at||e.release_date);
      return Number.isFinite(d)&&d<Date.now();
    });
    const activeReviews=0;
    const values=[
      ["Total shows",showsResult.count??"—","Administrator-visible records"],
      ["Total episodes",episodesResult.count??"—","Administrator-visible records"],
      ["Published sample",published.length,"Of latest 1,000 loaded episodes"],
      ["Scheduled sample",scheduled.length,"Of latest 1,000 loaded episodes"],
      ["Past-due sample",overdue.length,"Dates in the past; no changes made"],
      ["Audit events",auditResult.data?.length||0,"Latest 30 events loaded"]
    ];
    for(const [label,value,detail] of values){
      const card=el("article","cr-admin-operations__metric");
      card.append(el("span","",label),el("strong","",String(value)),el("small","cr-muted",detail));
      metrics.append(card);
    }
    status.textContent="Counts are based on exact row counts where provided; episode breakdowns use the latest 1,000 rows. No records were modified.";
    const audit=el("div","cr-admin-operations__audit");
    audit.append(el("h4","","Recent administrator audit events"));
    const rows=auditResult.data||[];
    if(!rows.length)audit.append(el("p","cr-muted","No administrator audit events are available."));
    for(const event of rows){
      const row=el("div","cr-admin-operations__audit-row");
      const detail=el("div","");
      detail.append(el("strong","",event.action||"Admin action"),el("small","cr-muted",(event.entity_type||"Entity")+" · "+(event.entity_id?event.entity_id.slice(0,8)+"…":"No entity ID")));
      row.append(detail,el("time","",date(event.created_at)));
      audit.append(row);
    }
    panel.append(audit);
  } catch(error) {
    status.textContent="Some platform totals or audit records could not be loaded under the current administrator permissions.";
    status.className="cr-error";
    console.warn("CrowRules administrator operations snapshot unavailable:",error);
  }
  const delivery=el("section","cr-admin-operations__delivery");
  delivery.append(el("h4","","Editorial notification delivery readiness"));
  const readiness=el("div","cr-admin-operations__readiness");
  for(const [label,state,detail] of [
    ["Outbox migration","Source only","Validated against current review, preference and notification table contracts; not applied"],
    ["Edge Function","Not deployed","Worker source hardened with expired-lease recovery and notification deduplication"],
    ["In-app notification type","Compatible","Uses the existing allowed publishing type and stores editorial subtype in metadata"],
    ["Email and push","Disabled","No external delivery or user contact is initiated"]
  ]){
    const row=el("div","cr-admin-operations__readiness-row");
    const copy=el("div","");
    copy.append(el("strong","",label),el("small","cr-muted",detail));
    row.append(copy,el("span","cr-status-pill",state));
    readiness.append(row);
  }
  delivery.append(readiness);
  const dashboardLink=el("a","cr-button cr-button--secondary","Open notification operations dashboard");
  dashboardLink.href="notification-operations.html";
  dashboardLink.style.display="inline-flex";
  dashboardLink.style.marginTop="1rem";
  delivery.append(dashboardLink);

  panel.append(delivery);
}

async function loadEditorialAdminWorkbench(user) {
  const section=document.querySelector("[data-editorial-admin]");
  const root=document.querySelector("[data-editorial-admin-queue]");
  if(!section||!root)return;
  root.replaceChildren();
  try {
    const {data:admin,error:adminError}=await supabase.from("cr_admins")
      .select("user_id,role,is_active").eq("user_id",user.id).eq("is_active",true).maybeSingle();
    if(adminError)throw adminError;
    if(!admin){
      root.append(el("p","cr-muted","Administrator access is not enabled for this account."));
      return;
    }
    section.hidden=false;
    await renderAdminOperations(root);
    root.append(el("p","cr-muted","Loading editorial requests…"));
    const {data:reviews,error:reviewError}=await supabase.from("podcast_episode_editorial_reviews")
      .select("id,episode_id,submitted_by,reviewer_id,status,feedback,submitted_version,created_at,updated_at")
      .order("created_at",{ascending:false}).limit(100);
    if(reviewError)throw reviewError;
    root.replaceChildren();
    const episodeIds=[...new Set((reviews||[]).map(row=>row.episode_id).filter(Boolean))];
    let episodeRows=[];
    if(episodeIds.length){
      const {data,error}=await supabase.from("podcast_episodes")
        .select("id,podcast_id,title,episode_number,season_number,status,production_stage")
        .in("id",episodeIds);
      if(error)throw error;
      episodeRows=data||[];
    }
    const podcastIds=[...new Set(episodeRows.map(row=>row.podcast_id).filter(Boolean))];
    let showRows=[];
    if(podcastIds.length){
      const {data,error}=await supabase.from("podcasts").select("id,title").in("id",podcastIds);
      if(error)throw error;
      showRows=data||[];
    }
    const episodeMap=new Map(episodeRows.map(row=>[row.id,row]));
    const showMap=new Map(showRows.map(row=>[row.id,row]));
    const reviewerIds=[...new Set((reviews||[]).map(row=>row.reviewer_id).filter(Boolean))];
    let reviewerProfiles=[];
    if(reviewerIds.length){
      const {data,error}=await supabase.from("cr_podcast_profiles_v5")
        .select("user_id,handle,display_name,is_public")
        .in("user_id",reviewerIds).eq("is_public",true);
      if(error)throw error;
      reviewerProfiles=data||[];
    }
    const reviewerMap=new Map(reviewerProfiles.map(profile=>[profile.user_id,profile]));
    const workload=new Map();
    for(const review of (reviews||[])){
      if(!review.reviewer_id)continue;
      const item=workload.get(review.reviewer_id)||{total:0,pending:0,inReview:0,revision:0};
      item.total++;
      if(review.status==="pending")item.pending++;
      if(review.status==="in_review")item.inReview++;
      if(review.status==="revision_requested")item.revision++;
      workload.set(review.reviewer_id,item);
    }
    const workloadPanel=el("section","cr-editorial-workload");
    workloadPanel.append(el("h3","","Assigned reviewer workload"));
    const workloadSummary=el("div","cr-editorial-workload__summary");
    const unassigned=(reviews||[]).filter(row=>!row.reviewer_id&&["pending","in_review"].includes(row.status)).length;
    const overdue=(reviews||[]).filter(row=>["pending","in_review"].includes(row.status)&&Date.now()-Date.parse(row.created_at)>7*86400000).length;
    for(const [label,value] of [["Assigned reviewers",workload.size],["Unassigned active requests",unassigned],["Open over 7 days",overdue]]){
      const metric=el("div","cr-qc-metric");metric.append(el("span","",label),el("strong","",String(value)));workloadSummary.append(metric);
    }
    workloadPanel.append(workloadSummary);
    const workloadList=el("div","cr-editorial-workload__list");
    if(!workload.size)workloadList.append(el("p","cr-muted","No reviewer assignments are recorded in the latest 100 requests."));
    for(const [reviewerId,counts] of workload){
      const profile=reviewerMap.get(reviewerId);
      const row=el("div","cr-editorial-workload__row");
      row.append(el("strong","",profile?(profile.display_name||profile.handle||"Public reviewer profile"):"Assigned reviewer (profile private or unavailable)"));
      row.append(el("span","cr-muted",counts.total+" total · "+counts.pending+" pending · "+counts.inReview+" in review · "+counts.revision+" revision requests"));
      workloadList.append(row);
    }
    workloadPanel.append(workloadList);
    workloadPanel.append(el("p","cr-muted","Only public profile names are shown. This is a workload view of already-assigned reviewers, not a complete eligible-reviewer directory."));
    root.append(workloadPanel);
    const filters=el("div","cr-editorial-admin__filters");
    const filter=el("select","cr-editorial-admin__select");
    for(const [value,label] of [["all","All requests"],["pending","Pending"],["in_review","In review"],["revision_requested","Revision requested"],["approved","Approved"],["rejected","Rejected"]]){
      const option=el("option","",label);option.value=value;filter.append(option);
    }
    const refresh=el("button","cr-button cr-button--secondary","Refresh queue");refresh.type="button";
    filters.append(filter,refresh);root.append(filters);
    const list=el("div","cr-editorial-admin__list");root.append(list);
    const render=()=>{
      list.replaceChildren();
      const selected=(reviews||[]).filter(row=>filter.value==="all"||row.status===filter.value);
      if(!selected.length){list.append(el("p","cr-muted","No requests in this view."));return;}
      for(const review of selected){
        const episode=episodeMap.get(review.episode_id)||{};
        const show=showMap.get(episode.podcast_id)||{};
        const card=el("article","cr-editorial-admin__card");
        const heading=el("div","cr-editorial-admin__heading");
        const title=el("div","");
        title.append(el("strong","",episode.title||"Episode record unavailable"));
        title.append(el("span","cr-muted",(show.title||"Unknown show")+" · Version "+review.submitted_version+" · Submitted "+date(review.created_at)));
        heading.append(title,statusPill(review.status));card.append(heading);
        const form=el("div","cr-editorial-admin__form");
        const statusLabel=el("label","cr-editorial-admin__field");
        statusLabel.append(el("span","","Review decision"));
        const status=el("select","cr-editorial-admin__select");
        for(const value of ["pending","in_review","approved","revision_requested","rejected"]){const option=el("option","",value.replaceAll("_"," "));option.value=value;option.selected=review.status===value;status.append(option);}
        statusLabel.append(status);
        const reviewerLabel=el("label","cr-editorial-admin__field");
        reviewerLabel.append(el("span","","Reviewer user ID (UUID)"));
        const reviewer=el("input","cr-editorial-admin__input");reviewer.type="text";reviewer.maxLength=36;reviewer.placeholder="Optional reviewer UUID";reviewer.value=review.reviewer_id||"";
        reviewerLabel.append(reviewer);
        const feedbackLabel=el("label","cr-editorial-admin__field");
        feedbackLabel.append(el("span","","Feedback / revision notes"));
        const feedback=el("textarea","cr-editorial-admin__textarea");feedback.maxLength=5000;feedback.rows=4;feedback.value=review.feedback||"";feedback.placeholder="Explain the decision or requested revisions…";
        feedbackLabel.append(feedback);
        form.append(statusLabel,reviewerLabel,feedbackLabel);
        const actions=el("div","cr-editorial-admin__actions");
        const save=el("button","cr-button cr-button--primary","Save review decision");save.type="button";
        const message=el("span","cr-muted");message.setAttribute("role","status");
        save.addEventListener("click",async()=>{
          const reviewerId=reviewer.value.trim();
          if(reviewerId&&!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(reviewerId)){
            message.textContent="Enter a valid reviewer UUID or leave the field blank.";return;
          }
          save.disabled=true;message.textContent="Saving…";
          try{
            const {error}=await supabase.from("podcast_episode_editorial_reviews").update({
              status:status.value,reviewer_id:reviewerId||null,feedback:feedback.value.trim()||null
            }).eq("id",review.id);
            if(error)throw error;
            review.status=status.value;review.reviewer_id=reviewerId||null;review.feedback=feedback.value.trim()||null;
            render();
            root.insertBefore(el("p","cr-editorial-admin__success","Review decision saved successfully."),filters);
          }catch(error){
            message.textContent=error?.message||"Unable to save. Verify administrator permissions.";
            save.disabled=false;
          }
        });
        actions.append(save,message);card.append(form,actions);list.append(card);
      }
    };
    filter.addEventListener("change",render);
    refresh.addEventListener("click",()=>loadEditorialAdminWorkbench(user));
    render();
    const summary=el("p","cr-muted",(reviews||[]).length+" requests loaded (maximum 100). Admin role: "+(admin.role||"admin")+".");
    root.insertBefore(summary,filters);
  }catch(error){
    root.replaceChildren(el("p","cr-error","Editorial workbench could not load: "+(error?.message||"Unknown error")));
  }
}


async function renderEditorialNotificationCenter(user) {
  const root = document.querySelector("[data-editorial-notifications]");
  if (!root || !user?.id) return;
  root.replaceChildren(el("p", "cr-muted", "Loading your private editorial notifications and preferences…"));
  try {
    const [{ data: preference, error: preferenceError }, { data: notifications, error: notificationError }] = await Promise.all([
      supabase.from("cr_creator_notification_preferences")
        .select("creator_id,in_app_enabled,email_enabled,digest_frequency,publishing_enabled,system_enabled")
        .eq("creator_id", user.id).maybeSingle(),
      supabase.from("podcast_creator_notifications")
        .select("id,notification_type,title,message,action_url,is_read,created_at")
        .eq("user_id", user.id).order("created_at", { ascending: false }).limit(100)
    ]);
    if (preferenceError) throw preferenceError;
    if (notificationError) throw notificationError;

    const current = {
      in_app_enabled: preference?.in_app_enabled ?? true,
      email_enabled: preference?.email_enabled ?? false,
      publishing_enabled: preference?.publishing_enabled ?? true,
      system_enabled: preference?.system_enabled ?? true,
      digest_frequency: preference?.digest_frequency ?? "off"
    };
    const section = el("div", "cr-editorial-notification-center");
    const settings = el("form", "cr-notification-preferences");
    settings.append(el("h3", "cr-distribution-subheading", "Notification preferences"));
    settings.append(el("p", "cr-creator-readonly", "These are your account preferences only. Email delivery is not activated by this screen; enabling the preference does not send email."));
    const controls = {};
    const fields = [
      ["in_app_enabled", "In-app notifications", "Receive notifications in Creator Studio."],
      ["email_enabled", "Email preference", "Save your preference for future email delivery; no email is sent yet."],
      ["publishing_enabled", "Publishing updates", "Editorial review and publishing-related notices."],
      ["system_enabled", "System updates", "Important platform and account notices."]
    ];
    for (const [key, label, description] of fields) {
      const row = el("label", "cr-notification-preference");
      const copy = el("span", "");
      copy.append(el("strong", "", label), el("small", "", description));
      const input = document.createElement("input");
      input.type = "checkbox";
      input.checked = Boolean(current[key]);
      controls[key] = input;
      row.append(copy, input);
      settings.append(row);
    }
    const digestLabel = el("label", "cr-notification-preference cr-notification-preference--digest");
    digestLabel.append(el("span", "", "Email digest preference"));
    const digest = document.createElement("select");
    for (const [value, label] of [["off", "Off"], ["daily", "Daily"], ["weekly", "Weekly"]]) {
      const option = document.createElement("option");
      option.value = value; option.textContent = label; digest.append(option);
    }
    digest.value = ["off", "daily", "weekly"].includes(current.digest_frequency) ? current.digest_frequency : "off";
    digestLabel.append(digest);
    settings.append(digestLabel);
    const save = el("button", "cr-button cr-button--secondary", "Save notification preferences");
    save.type = "submit";
    const status = el("p", "cr-muted");
    status.setAttribute("role", "status");
    status.setAttribute("aria-live", "polite");
    settings.append(save, status);
    settings.addEventListener("submit", async (event) => {
      event.preventDefault();
      save.disabled = true;
      status.textContent = "Saving your preferences…";
      const payload = {
        creator_id: user.id,
        in_app_enabled: controls.in_app_enabled.checked,
        email_enabled: controls.email_enabled.checked,
        publishing_enabled: controls.publishing_enabled.checked,
        system_enabled: controls.system_enabled.checked,
        digest_frequency: digest.value
      };
      try {
        const { error } = await supabase.from("cr_creator_notification_preferences")
          .upsert(payload, { onConflict: "creator_id" });
        if (error) throw error;
        status.textContent = "Preferences saved to your account. Delivery settings do not activate email sending.";
      } catch (error) {
        status.textContent = error?.message || "Unable to save preferences. Your existing settings remain unchanged.";
      } finally {
        save.disabled = false;
      }
    });
    section.append(settings);

    const inbox = el("section", "cr-editorial-inbox");
    inbox.append(el("h3", "cr-distribution-subheading", "Recent editorial notifications"));
    const editorial = (notifications || []).filter(item => /editorial|review/i.test(item.notification_type || ""));
    if (!current.in_app_enabled) {
      inbox.append(el("p", "cr-muted", "In-app notifications are switched off in your preferences. Existing records are still shown here."));
    }
    if (!editorial.length) inbox.append(el("p", "cr-muted", "No editorial notifications have been recorded for your account yet. New review events are not automatically delivered by this preferences panel."));
    for (const item of editorial.slice(0, 20)) {
      const card = el("article", "cr-editorial-inbox__item");
      const head = el("div", "cr-editorial-inbox__head");
      head.append(el("strong", "", item.title || "Editorial update"));
      head.append(statusPill(item.is_read ? "read" : "unread"));
      card.append(head, el("p", "", item.message || ""), el("small", "cr-muted", date(item.created_at)));
      if (item.action_url && /^https:\/\//i.test(item.action_url)) {
        const link = el("a", "cr-text-link", "Open related item");
        link.href = item.action_url;
        link.rel = "noopener noreferrer";
        card.append(link);
      }
      inbox.append(card);
    }
    section.append(inbox);
    root.replaceChildren(section);
  } catch (error) {
    root.replaceChildren(el("p", "cr-error", "Notification settings could not load: " + (error?.message || "Unknown error")));
  }
}

async function loadWorkspace() {
  if (!supabase) {
    setStatus("Creator Studio is unavailable because the secure connection is not configured.", true);
    return;
  }
  setStatus("Checking your secure sign-in…");
  try {
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError) throw userError;
    if (!user) {
      if (workspace) workspace.hidden = true;
      if (signInPanel) signInPanel.hidden = false;
      setStatus("Sign in to view your creator workspace.");
      return;
    }
    if (signInPanel) signInPanel.hidden = true;
    if (workspace) workspace.hidden = false;
    await loadEditorialAdminWorkbench(user);
    await renderEditorialNotificationCenter(user);
    setStatus("Loading your show memberships…");

    // RLS limits this result to the signed-in member and podcasts they may manage.
    const { data: memberships, error: membershipError } = await supabase
      .from("podcast_creators")
      .select("podcast_id,role,can_manage")
      .eq("user_id", user.id);
    if (membershipError) throw membershipError;
    const podcastIds = [...new Set((memberships || []).map((row) => row.podcast_id).filter(Boolean))];

    let podcasts = [];
    let episodes = [];
    if (podcastIds.length) {
      const { data: podcastRows, error: podcastError } = await supabase
        .from("podcasts")
        .select("id,title,slug,category,description,artwork_url,website_url,rss_url,author_name,language,status,created_at,updated_at")
        .in("id", podcastIds)
        .order("updated_at", { ascending: false });
      if (podcastError) throw podcastError;
      podcasts = podcastRows || [];

      const { data: episodeRows, error: episodeError } = await supabase
        .from("podcast_episodes")
        .select("id,podcast_id,title,slug,description,episode_number,season_number,status,access_level,production_stage,scheduled_at,published_at,release_date,duration_seconds,audio_url,artwork_url,thumbnail_url,media_asset_id,is_published,is_active,is_explicit,play_count,total_plays,show_notes,transcript,tags,chapters,created_at,updated_at")
        .in("podcast_id", podcastIds)
        .order("updated_at", { ascending: false })
        .limit(100);
      if (episodeError) throw episodeError;
      episodes = episodeRows || [];
    }

    // Media rows are owner-scoped by RLS. Never fetch bucket paths or signed URLs here.
    const { data: assets, error: assetError } = await supabase
      .from("cr_creator_media_assets_62")
      .select("id,asset_type,processing_status,processing_progress,created_at,episode_id,project_id,mime_type,duration_seconds,size_bytes,attached_at")
      .eq("owner_id", user.id)
      .order("created_at", { ascending: false })
      .limit(30);
    if (assetError) throw assetError;
    renderAssets(assets || []);
    const linkedAssetIds = [...new Set(episodes.map((episode) => episode.media_asset_id).filter(Boolean))];
    let linkedAssets = [];
    if (linkedAssetIds.length) {
      const { data: linkedRows, error: linkedError } = await supabase
        .from("cr_creator_media_assets_62")
        .select("id,asset_type,processing_status,processing_progress,created_at,mime_type,duration_seconds,size_bytes,attached_at")
        .eq("owner_id", user.id)
        .in("id", linkedAssetIds);
      if (linkedError) throw linkedError;
      linkedAssets = linkedRows || [];
    }
    const assetsById = new Map([...(assets || []), ...linkedAssets].map((asset) => [asset.id, asset]));
    renderPublishingQuality(podcasts, episodes, assetsById);

    const episodeIds = episodes.map((episode) => episode.id);
    let editorialReviews = [];
    if (episodeIds.length) {
      const { data: reviewRows, error: reviewError } = await supabase
        .from("podcast_episode_editorial_reviews")
        .select("id,episode_id,submitted_by,reviewer_id,status,feedback,submitted_version,created_at,updated_at")
        .in("episode_id", episodeIds)
        .order("created_at", { ascending: false });
      if (reviewError) throw reviewError;
      editorialReviews = reviewRows || [];
    }
    const reviewsByEpisode = new Map();
    for (const review of editorialReviews) {
      if (!reviewsByEpisode.has(review.episode_id)) reviewsByEpisode.set(review.episode_id, []);
      reviewsByEpisode.get(review.episode_id).push(review);
    }
    let creatorEditorialNotifications=[];
    const {data:creatorNotifications,error:creatorNotificationError}=await supabase
      .from("podcast_creator_notifications")
      .select("id,episode_id,notification_type,title,message,action_url,is_read,created_at")
      .eq("user_id",user.id).order("created_at",{ascending:false}).limit(100);
    if(creatorNotificationError)throw creatorNotificationError;
    creatorEditorialNotifications=(creatorNotifications||[]).filter(item=>/editorial|review/i.test(item.notification_type||""));
    const notificationsByEpisode=new Map();
    for(const notification of creatorEditorialNotifications){
      if(!notification.episode_id)continue;
      if(!notificationsByEpisode.has(notification.episode_id))notificationsByEpisode.set(notification.episode_id,[]);
      notificationsByEpisode.get(notification.episode_id).push(notification);
    }
    renderProductionOperations(podcasts, episodes, editorialReviews, assetsById);

    const manageablePodcastIds = new Set((memberships || []).filter(row => row.can_manage === true).map(row => row.podcast_id));

    if (showList) {
      showList.replaceChildren();
      if (!podcasts.length) {
        showList.append(el("p", "cr-muted", "No podcast shows are currently connected to this account. If you expected to see a show, ask an administrator to verify your creator membership."));
      } else {
        for (const show of podcasts) {
          const ownEpisodes = episodes.filter((episode) => episode.podcast_id === show.id);
          showList.append(renderShow(show, ownEpisodes, assetsById, user.id, reviewsByEpisode, manageablePodcastIds.has(show.id), notificationsByEpisode));
        }
      }
    }

    // Publicly published listener comments are visible through the existing public-read RLS policy.
    // This is intentionally a read-only creator inbox: creator moderation access is not granted on this table.
    const engagementList = document.querySelector("[data-creator-engagement]");
    if (engagementList) {
      engagementList.replaceChildren();
      const publishedEpisodeIds = episodes.filter((episode) => episode.status === "published" && episode.published_at).map((episode) => episode.id);
      if (!publishedEpisodeIds.length) {
        engagementList.append(el("p", "cr-muted", "Published episodes with listener comments will appear here."));
      } else {
        const { data: comments, error: commentsError } = await supabase
          .from("podcast_episode_comments")
          .select("id,episode_id,author_name,body,created_at")
          .in("episode_id", publishedEpisodeIds)
          .eq("status", "published")
          .order("created_at", { ascending: false })
          .limit(100);
        if (commentsError) {
          engagementList.append(el("p", "cr-muted", "Listener engagement is temporarily unavailable."));
        } else if (!comments?.length) {
          engagementList.append(el("p", "cr-muted", "No published listener comments yet. Invite your audience to join the conversation on episode pages."));
        } else {
          const episodeById = new Map(episodes.map((episode) => [episode.id, episode]));
          const summary = el("p", "cr-engagement-summary", `${comments.length} published comment(s) across your latest ${publishedEpisodeIds.length} published episode(s).`);
          engagementList.append(summary);
          for (const comment of comments) {
            const episode = episodeById.get(comment.episode_id);
            const card = el("article", "cr-engagement-comment");
            const head = el("div", "cr-engagement-comment__head");
            head.append(el("strong", "", comment.author_name || "CrowRules listener"));
            head.append(el("time", "", date(comment.created_at)));
            card.append(head);
            card.append(el("p", "cr-engagement-comment__episode", episode?.title || "Your episode"));
            card.append(el("p", "cr-engagement-comment__body", comment.body));
            engagementList.append(card);
          }
        }
      }
    }

    const analyticsRoot = document.querySelector("[data-creator-analytics]");
    if (analyticsRoot) {
      analyticsRoot.replaceChildren();
      const publishedEpisodes = episodes.filter((episode) => episode.status === "published" && episode.published_at);
      const totalPlays = publishedEpisodes.reduce((sum, episode) => sum + Math.max(0, Number(episode.total_plays ?? episode.play_count) || 0), 0);
      const publishedComments = engagementList?.querySelectorAll(".cr-engagement-comment").length || 0;
      const metricGrid = el("div", "cr-analytics-metrics");
      for (const [label, value] of [["PUBLISHED EPISODES",publishedEpisodes.length],["RECORDED PLAYS",totalPlays],["PUBLISHED COMMENTS",publishedComments],["SHOWS MANAGED",podcasts.length]]) {
        const card=el("article","cr-analytics-metric");card.append(el("span","",label),el("strong","",Number(value).toLocaleString()));metricGrid.append(card);
      }
      analyticsRoot.append(metricGrid,el("h3","cr-analytics-subheading","Episode performance"));
      const sorted=[...publishedEpisodes].sort((a,b)=>(Number(b.total_plays??b.play_count)||0)-(Number(a.total_plays??a.play_count)||0)).slice(0,10);
      if(!sorted.length)analyticsRoot.append(el("p","cr-muted","Published episode performance will appear here when your show has published episodes."));
      else {const list=el("div","cr-analytics-episode-list");for(const episode of sorted){const row=el("article","cr-analytics-episode");const copy=el("div","cr-analytics-episode__copy");copy.append(el("strong","",episode.title||"Untitled episode"),el("span","",date(episode.published_at)));const plays=Math.max(0,Number(episode.total_plays??episode.play_count)||0);row.append(copy,el("strong","cr-analytics-episode__plays",plays.toLocaleString()+" plays"));list.append(row);}analyticsRoot.append(list);}
      analyticsRoot.append(el("p","cr-creator-readonly","Play totals use existing episode counters. They are not unique listeners, verified downloads, retention, or real-time analytics. Historical daily trends and geographic breakdowns are not available from the current authorized browser data."));
    }

    renderCreatorGrowth(user, podcasts, episodes);
    await renderDistributionCenter(user, podcasts, episodes, memberships);
    renderFeedHealth(podcasts, episodes);

    const episodeCount = episodes.length;
    const draftCount = episodes.filter((episode) => episode.status !== "published").length;
    setStatus(`Workspace loaded: ${podcasts.length} show(s), ${episodeCount} episode(s), ${draftCount} unpublished episode(s).`);
  } catch (error) {
    console.error("CrowRules Creator Studio read failed:", error);
    setStatus("We couldn't load your creator workspace. Your existing records have not been changed.", true);
    if (showList) showList.replaceChildren(el("p", "cr-muted", "Creator data could not be loaded. Please retry after checking your sign-in."));
  }
}

loadWorkspace();

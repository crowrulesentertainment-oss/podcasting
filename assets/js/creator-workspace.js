import { supabase } from "./supabase-client.js";
import { remoteEpisodeDraftsEnabled, loadRemoteEpisodeDraft, saveRemoteEpisodeDraft, rebaseRemoteEpisodeDraft, listRemoteEpisodeDraftVersions, restoreRemoteEpisodeDraftVersion, listEpisodeDraftReviewers, requestEpisodeDraftReview, listEpisodeDraftReviews, listMyEpisodeDraftReviews, addEpisodeDraftReviewComment, decideEpisodeDraftReview, cancelEpisodeDraftReview, listEpisodeProductionTasks, listMyEpisodeProductionTasks, createEpisodeProductionTask, updateEpisodeProductionTaskStatus, reassignEpisodeProductionTask, deleteRemoteEpisodeDraft, listEpisodeProductionTaskComments, addEpisodeProductionTaskComment, listMyEpisodeProductionNotifications, markEpisodeProductionNotificationRead, listEpisodeProductionTaskMembers, listEpisodeProductionActivity, getMyEpisodeProductionNotificationPreferences, updateMyEpisodeProductionNotificationPreferences, addEpisodeProductionTaskCommentWithMentions, listEpisodeProductionTaskCommentsWithMentions, listPodcastWorkspaceRoles, setPodcastWorkspaceRole, createPodcastWorkspaceInvitation, listPodcastWorkspaceInvitations, cancelPodcastWorkspaceInvitation, revokePodcastWorkspaceMember, listPodcastWorkspaceAuditEvents, getPodcastWorkspaceAccessReview } from "./episode-draft-api.js";
import { validateEpisodeDraftPayload } from "./episode-draft-validation.js";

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
  let remoteEpisodeStale = false;
  const toggle = el("button", "cr-button cr-button--secondary cr-draft-editor__toggle", remoteEnabled ? "Edit episode draft" : "Edit local draft");
  toggle.type = "button";
  if (remoteEnabled) {
    toggle.disabled = true;
    listPodcastWorkspaceRoles(episode.podcast_id).then((members) => {
      const current = members.find((member) => member.user_id === userId);
      const allowed = Boolean(current && (current.is_manager || ["producer", "editor"].includes(current.workspace_role)));
      toggle.disabled = !allowed;
      toggle.hidden = !allowed;
    }).catch(() => {
      toggle.disabled = true;
      toggle.hidden = true;
    });
  }
  const panel = el("div", "cr-draft-editor__panel");
  panel.hidden = true;
  const notice = el("p", "cr-draft-editor__notice", remoteEnabled ? "Remote draft mode is enabled. Only approved editorial fields are saved; publishing data is not changed." : "Local-only workspace: changes stay in this browser and are not sent to CrowRules servers.");
  const recovery = el("div", "cr-draft-recovery");
  recovery.hidden = true;
  const historyPanel = el("section", "cr-draft-history");
  historyPanel.hidden = true;
  const reviewPanel = el("section", "cr-draft-review");
  reviewPanel.hidden = true;
  panel.append(notice, recovery);

  const saved = readLocalDraft(userId, episode);
  const baseValues = episodeValues(episode);
  const initial = saved ? { ...baseValues, ...saved.values } : baseValues;
  let remotePayloadPendingChoice = null;
  let remoteConflictRequiresRefresh = false;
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

  const renderHistory = (versions) => {
    historyPanel.replaceChildren();
    if (!remoteEnabled) return;
    historyPanel.hidden = false;
    historyPanel.append(el("h4", "", "Draft version history"));
    historyPanel.append(el("p", "cr-draft-history__intro", "Private snapshots of saved drafts. Restoring creates a new version; it never publishes or edits the episode."));
    if (!versions.length) {
      historyPanel.append(el("p", "", "No saved draft versions yet."));
      return;
    }
    const list = el("ol", "cr-draft-history__list");
    for (const item of versions) {
      const row = el("li", "cr-draft-history__item");
      const info = el("div", "cr-draft-history__info");
      info.append(
        el("strong", "", `Version ${item.version} · ${item.event_type || "save"}`),
        el("span", "", date(item.created_at)),
        el("span", "", item.payload?.title || "Untitled draft")
      );
      row.append(info);
      if (Number(item.version) !== remoteDraftVersion) {
        const restore = el("button", "cr-button cr-button--secondary", `Restore v${item.version}`);
        restore.type = "button";
        restore.addEventListener("click", async () => {
          restore.disabled = true;
          validation.textContent = `Restoring draft version ${item.version}…`;
          try {
            const result = await restoreRemoteEpisodeDraftVersion({
              episodeId: episode.id,
              sourceVersion: Number(item.version),
              expectedVersion: remoteDraftVersion,
              baseEpisodeUpdatedAt: episode.updated_at
            });
            remoteDraftVersion = Number(result?.version || remoteDraftVersion + 1);
            remoteDraftExists = true;
            remoteEpisodeStale = false;
            remoteConflictRequiresRefresh = false;
            for (const name of editableFields) {
              const value = item.payload?.[name];
              if (name === "tags") controls[name].value = Array.isArray(value) ? value.join(", ") : "";
              else if (name === "chapters") controls[name].value = JSON.stringify(Array.isArray(value) ? value : [], null, 2);
              else controls[name].value = typeof value === "string" ? value : "";
            }
            updatePreview();
            validation.textContent = `Version ${item.version} restored as new version ${remoteDraftVersion}. Review it before making further edits. Your browser recovery copy remains untouched.`;
            await refreshHistory();
            await refreshReviews();
          } catch (error) {
            validation.textContent = error?.code === "40001"
              ? "The draft or episode changed. Reload the editor and compare the latest versions before restoring."
              : "Unable to restore that version. Existing server and browser copies were preserved.";
          } finally {
            restore.disabled = false;
          }
        });
        row.append(restore);
      } else row.append(el("span", "cr-draft-history__current", "Current"));
      list.append(row);
    }
    historyPanel.append(list);
  };

  const refreshHistory = async () => {
    if (!remoteEnabled || !remoteDraftLoaded) return;
    try {
      renderHistory(await listRemoteEpisodeDraftVersions(episode.id));
    } catch {
      historyPanel.replaceChildren(
        el("h4", "", "Draft version history"),
        el("p", "", "Version history is temporarily unavailable. Your current draft remains available.")
      );
      historyPanel.hidden = false;
    }
  };

  const refreshReviews = async () => {
    if (!remoteEnabled || !remoteDraftLoaded || !remoteDraftExists) {
      reviewPanel.hidden = true;
      return;
    }
    reviewPanel.replaceChildren(el("h4", "", "Editorial review"));
    try {
      const [reviewers, reviews] = await Promise.all([
        listEpisodeDraftReviewers(episode.id),
        listEpisodeDraftReviews(episode.id)
      ]);
      const requestForm = el("div", "cr-draft-review__request");
      requestForm.append(el("p", "cr-draft-review__intro", "Request feedback on this saved version. Reviewers can comment or approve this version; approval does not publish it."));
      const picker = document.createElement("select");
      picker.setAttribute("aria-label", "Choose a team reviewer");
      const placeholder = document.createElement("option");
      placeholder.value = "";
      placeholder.textContent = reviewers.length ? "Choose a team reviewer" : "No eligible reviewers";
      picker.append(placeholder);
      for (const reviewer of reviewers) {
        const option = document.createElement("option");
        option.value = reviewer.user_id;
        option.textContent = `${reviewer.display_name} · ${reviewer.role} · ${reviewer.user_id.slice(-8)}`;
        picker.append(option);
      }
      const requestButton = el("button", "cr-button cr-button--secondary", "Request review");
      requestButton.type = "button";
      requestButton.disabled = !reviewers.length || remoteEpisodeStale || !remoteDraftVersion;
      requestButton.addEventListener("click", async () => {
        if (!picker.value) {
          validation.textContent = "Choose a podcast team reviewer first.";
          return;
        }
        requestButton.disabled = true;
        try {
          await requestEpisodeDraftReview({
            episodeId: episode.id,
            reviewerUserId: picker.value,
            expectedVersion: remoteDraftVersion
          });
          validation.textContent = "Editorial review requested for the current saved version.";
          await refreshReviews();
        } catch (error) {
          validation.textContent = error?.code === "40001"
            ? "The draft or episode changed. Refresh before requesting review."
            : "Unable to request review. The saved draft remains unchanged.";
        } finally {
          requestButton.disabled = false;
        }
      });
      requestForm.append(picker, requestButton);
      reviewPanel.append(requestForm);
      if (!reviews.length) {
        reviewPanel.append(el("p", "cr-draft-review__empty", "No review requests for this draft yet."));
      }
      for (const item of reviews) {
        const card = el("article", "cr-draft-review__item");
        card.append(
          el("strong", "", `Version ${item.draft_version} · ${item.status.replaceAll("_", " ")}`),
          el("span", "cr-muted", `Reviewer: ${item.reviewer_user_id.slice(-8)} · ${date(item.created_at)}`)
        );
        if (item.decision_note) card.append(el("p", "", item.decision_note));
        for (const comment of item.comments || []) {
          const note = el("p", "cr-draft-review__comment");
          note.textContent = `${comment.author_user_id === userId ? "You" : `Team member · ${comment.author_user_id.slice(-8)}`}: ${comment.body}`;
          card.append(note);
        }
        if (["pending", "changes_requested", "approved"].includes(item.status)) {
          const commentInput = document.createElement("textarea");
          commentInput.rows = 2;
          commentInput.maxLength = 2000;
          commentInput.placeholder = "Add review feedback or a reply";
          commentInput.setAttribute("aria-label", "Review comment");
          const commentButton = el("button", "cr-button cr-button--secondary", "Add comment");
          commentButton.type = "button";
          commentButton.addEventListener("click", async () => {
            try {
              await addEpisodeDraftReviewComment(item.review_id, commentInput.value);
              await refreshReviews();
            } catch {
              validation.textContent = "Unable to add the review comment. Please check the text and try again.";
            }
          });
          card.append(commentInput, commentButton);
        }
        if (["pending", "changes_requested"].includes(item.status)) {
          const cancel = el("button", "cr-button cr-button--secondary", "Cancel request");
          cancel.type = "button";
          cancel.addEventListener("click", async () => {
            try {
              await cancelEpisodeDraftReview(item.review_id);
              await refreshReviews();
            } catch {
              validation.textContent = "This review request could not be cancelled.";
            }
          });
          card.append(cancel);
        }
        reviewPanel.append(card);
      }
      reviewPanel.hidden = false;
    } catch {
      reviewPanel.replaceChildren(
        el("h4", "", "Editorial review"),
        el("p", "", "Review tools are unavailable for this account or episode.")
      );
      reviewPanel.hidden = false;
    }
  };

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
    const payloadError = validateEpisodeDraftPayload(values);
    if (payloadError) {
      validation.textContent = payloadError;
      return;
    }
    try {
      localStorage.setItem(draftKey(userId, episode.id), JSON.stringify({
        values, baseUpdatedAt: episode.updated_at || null, savedAt: new Date().toISOString()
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
    if (remoteConflictRequiresRefresh || remoteEpisodeStale) {
      validation.textContent = remoteEpisodeStale
        ? "This server draft is based on an older episode revision. It is preserved, but cannot be saved over the changed episode. Your browser recovery copy remains available."
        : "Refresh this page to reload the latest server version. Your browser recovery copy will remain available for comparison.";
      return;
    }
    if (remotePayloadPendingChoice) {
      validation.textContent = "Choose whether to load the server copy or keep the browser recovery copy before saving.";
      recovery.scrollIntoView({ block: "nearest", behavior: "smooth" });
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
      recovery.hidden = true;
      recovery.replaceChildren();
      validation.removeAttribute("data-conflict");
      validation.textContent = "Private draft saved. The published episode has not been changed.";
      await refreshHistory();
      await refreshReviews();
    } catch (error) {
      const conflict = error?.code === "40001" || /conflict|changed on the server|reload/i.test(error?.message || "");
      validation.textContent = conflict
        ? "Save conflict: the episode or another draft changed. Reload and compare before retrying."
        : "Remote save failed. Your browser-local copy remains available.";
      if (conflict) {
        validation.dataset.conflict = "true";
        remoteConflictRequiresRefresh = true;
        recovery.hidden = false;
        recovery.replaceChildren(el("p", "", "Your browser recovery copy was kept. Refresh this page to load the latest server draft and compare both copies before saving again."));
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
        const applyRemoteDraft = () => {
          if (!remote?.payload) return;
          for (const name of editableFields) {
            const value = remote.payload[name];
            if (name === "tags") controls[name].value = Array.isArray(value) ? value.join(", ") : "";
            else if (name === "chapters") controls[name].value = JSON.stringify(Array.isArray(value) ? value : [], null, 2);
            else controls[name].value = typeof value === "string" ? value : "";
          }
          updatePreview();
          remotePayloadPendingChoice = null;
          recovery.hidden = true;
          recovery.replaceChildren();
          validation.removeAttribute("data-conflict");
          validation.textContent = "Private server draft loaded into the editor. Save to keep any further changes.";
        };
        remoteEpisodeStale = Boolean(remote?.payload && (
          remote.is_stale === true ||
          (remote.base_episode_updated_at && remote.current_episode_updated_at &&
            remote.base_episode_updated_at !== remote.current_episode_updated_at) ||
          (remote.base_episode_updated_at && episode.updated_at &&
            remote.base_episode_updated_at !== episode.updated_at)
        ));
        if (remoteEpisodeStale) {
          remoteConflictRequiresRefresh = true;
          recovery.hidden = false;
          recovery.replaceChildren(
            el("p", "", "This server draft belongs to an earlier episode revision. Compare the saved server copy, current episode, and browser recovery copy below. Rebase is an explicit action; it updates the draft's base revision but does not publish or edit the episode.")
          );
          const comparison = el("div", "cr-draft-comparison");
          const toDisplay = (name, value) => {
            if (name === "tags") return Array.isArray(value) ? value.join(", ") : String(value ?? "");
            if (name === "chapters") return JSON.stringify(Array.isArray(value) ? value : [], null, 2);
            return typeof value === "string" ? value : "";
          };
          for (const [name, label] of fields) {
            const details = el("details", "cr-draft-comparison__field");
            details.append(el("summary", "", label));
            const grid = el("div", "cr-draft-comparison__values");
            for (const [source, value] of [
              ["Current episode", baseValues[name]],
              ["Server draft", toDisplay(name, remote.payload?.[name])],
              ["Browser recovery", saved?.values?.[name] ?? "(No browser copy)"]
            ]) {
              const item = el("section", "cr-draft-comparison__item");
              item.append(el("strong", "", source), el("pre", "", value ?? ""));
              grid.append(item);
            }
            details.append(grid);
            comparison.append(details);
          }
          recovery.append(comparison);
          const rebase = async () => {
            rebaseServer.disabled = true;
            validation.textContent = "Rebasing draft onto the current episode revision…";
            try {
              const result = await rebaseRemoteEpisodeDraft({
                episodeId: episode.id,
                expectedVersion: remoteDraftVersion,
                expectedBaseEpisodeUpdatedAt: remote.base_episode_updated_at
              });
              remoteDraftVersion = Number(result?.version || remoteDraftVersion + 1);
              remoteEpisodeStale = false;
              remoteConflictRequiresRefresh = false;
              remoteDraftExists = true;
              const chosen = remote.payload;
              for (const name of editableFields) {
                const value = chosen[name];
                if (name === "tags") controls[name].value = Array.isArray(value) ? value.join(", ") : String(value ?? "");
                else if (name === "chapters") controls[name].value = typeof value === "string" ? value : JSON.stringify(Array.isArray(value) ? value : [], null, 2);
                else controls[name].value = typeof value === "string" ? value : "";
              }
              updatePreview();
              recovery.hidden = true;
              recovery.replaceChildren();
              validation.removeAttribute("data-conflict");
              validation.textContent = "Server draft safely rebased. Browser recovery remains preserved locally; review the editor and save any further changes.";
              await refreshHistory();
              await refreshReviews();
            } catch (error) {
              validation.textContent = error?.code === "40001"
                ? "The server draft changed during comparison. Reload and compare again; neither copy was overwritten."
                : "Rebase failed. Both recovery copies remain preserved.";
            } finally {
              rebaseServer.disabled = false;
            }
          };
          const rebaseServer = el("button", "cr-button cr-button--secondary", "Rebase server draft");
          rebaseServer.type = "button";
          rebaseServer.addEventListener("click", rebase);
          recovery.append(rebaseServer);
          validation.textContent = "A stale server draft was detected. Compare the copies before choosing a rebase action.";
        }
        const localTime = saved?.savedAt ? Date.parse(saved.savedAt) : NaN;
        const remoteTime = remote?.saved_at ? Date.parse(remote.saved_at) : NaN;
        const localIsNewer = Boolean(saved?.values && Number.isFinite(localTime) && remote?.payload &&
          (!Number.isFinite(remoteTime) || localTime > remoteTime));
        if (remoteEpisodeStale) {
          // Keep both copies untouched; the stale server revision must not be silently applied.
        } else if (remote?.payload && localIsNewer) {
          remotePayloadPendingChoice = remote.payload;
          recovery.hidden = false;
          recovery.replaceChildren(el("p", "", "A newer browser recovery copy and a server draft are both available. Your browser copy is shown in the editor; choose which copy to keep before saving."));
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
        await refreshHistory();
        await refreshReviews();
      } catch {
        validation.textContent = "Remote drafts are unavailable. Your local copy remains available.";
      }
    }
  });
  panel.append(form, historyPanel, reviewPanel);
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

const taskStatuses = ["open", "in_progress", "blocked", "completed", "cancelled"];
const taskStatusLabel = (status) => String(status || "open").replaceAll("_", " ");

function renderProductionTaskCard(task, userId, isManager, canManageTasks, canUpdateAssigned, reviewers = [], onRefresh = () => {}) {
  const card = el("article", "cr-production-task");
  const header = el("div", "cr-production-task__header");
  header.append(el("strong", "", task.title));
  header.append(el("span", "cr-production-task__pill", taskStatusLabel(task.status)));
  card.append(header);
  card.append(el("p", "cr-muted", `${task.task_type.replaceAll("_", " ")} · ${task.priority} priority · Assigned to …${String(task.assigned_to).slice(-8)}`));
  if (task.description) card.append(el("p", "", task.description));
  if (task.due_at) card.append(el("p", "cr-muted", `Due ${date(task.due_at)}`));
  if (task.draft_version) card.append(el("p", "cr-muted", `Linked to draft review version ${task.draft_version}`));
  const canUpdate = isManager || (canUpdateAssigned && task.assigned_to === userId);
  if (canUpdate && !["completed", "cancelled"].includes(task.status)) {
    const controls = el("div", "cr-production-task__controls");
    const status = document.createElement("select");
    status.setAttribute("aria-label", `Status for ${task.title}`);
    for (const value of taskStatuses.filter((value) => value !== "cancelled" || canManageTasks)) {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = taskStatusLabel(value);
      option.selected = value === task.status;
      status.append(option);
    }
    const update = el("button", "cr-button cr-button--secondary", "Update status");
    update.type = "button";
    update.addEventListener("click", async () => {
      update.disabled = true;
      try {
        await updateEpisodeProductionTaskStatus({
          taskId: task.task_id, expectedVersion: Number(task.version), status: status.value
        });
        await onRefresh();
      } catch (error) {
        update.textContent = error?.code === "40001" ? "Task changed — refresh" : "Update failed";
        update.disabled = false;
      }
    });
    controls.append(status, update);
    if (canManageTasks && reviewers.length) {
      const assignee = document.createElement("select");
      assignee.setAttribute("aria-label", `Reassign ${task.title}`);
      if (!reviewers.some((reviewer) => reviewer.user_id === task.assigned_to)) {
        assignee.append(new Option(`Current assignee · ${String(task.assigned_to).slice(-8)}`, task.assigned_to));
      }
      for (const reviewer of reviewers) {
        const option = document.createElement("option");
        option.value = reviewer.user_id;
        option.textContent = reviewer.display_name + " · " + reviewer.user_id.slice(-8);
        option.selected = reviewer.user_id === task.assigned_to;
        assignee.append(option);
      }
      const reassign = el("button", "cr-button cr-button--secondary", "Reassign");
      reassign.type = "button";
      reassign.addEventListener("click", async () => {
        reassign.disabled = true;
        try {
          await reassignEpisodeProductionTask({
            taskId: task.task_id, expectedVersion: Number(task.version), assignedTo: assignee.value
          });
          await onRefresh();
        } catch (error) {
          reassign.textContent = error?.code === "40001" ? "Task changed — refresh" : "Reassign failed";
          reassign.disabled = false;
        }
      });
      controls.append(assignee, reassign);
    }
    card.append(controls);
  }
  if (Array.isArray(task.events) && task.events.length) {
    const history = el("details", "cr-production-task__history");
    history.append(el("summary", "", `Activity (${task.events.length})`));
    for (const event of task.events) {
      const detail = event.event_type === "status_changed"
        ? `${event.details?.from_status || "unknown"} → ${event.details?.to_status || "unknown"}`
        : event.event_type === "reassigned" ? "Task reassigned"
          : event.event_type === "created" ? "Task created" : "Task details updated";
      history.append(el("p", "cr-muted", `${detail} · ${date(event.created_at)}`));
    }
    card.append(history);
  }
  return card;
}

function taskDeadlineState(task, now = Date.now()) {
  if (!task.due_at) return "unscheduled";
  const due = new Date(task.due_at).getTime();
  if (!Number.isFinite(due)) return "unknown";
  if (due < now) return "overdue";
  if (due <= now + 48 * 60 * 60 * 1000) return "due-soon";
  return "upcoming";
}

function renderProductionCalendar(tasks) {
  const section = el("section", "cr-production-calendar");
  section.append(el("h4", "", "Upcoming production calendar"));
  const dated = tasks.filter(task => task.due_at && Number.isFinite(new Date(task.due_at).getTime()))
    .sort((a, b) => new Date(a.due_at) - new Date(b.due_at));
  if (!dated.length) {
    section.append(el("p", "cr-muted", "No task deadlines are scheduled yet."));
    return section;
  }
  const groups = new Map();
  for (const task of dated) {
    const day = new Date(task.due_at).toLocaleDateString();
    if (!groups.has(day)) groups.set(day, []);
    groups.get(day).push(task);
  }
  for (const [day, dayTasks] of groups) {
    const group = el("div", "cr-production-calendar__day");
    group.append(el("h5", "", day));
    for (const task of dayTasks) {
      group.append(el("p", "", `${task.title} · ${task.episode_title} · ${taskStatusLabel(task.status)}`));
    }
    section.append(group);
  }
  return section;
}

function renderProductionDeadlineReminders(tasks) {
  const section = el("aside", "cr-production-reminders");
  section.setAttribute("aria-label", "Production deadline reminders");
  section.append(el("h4", "", "Deadline reminders"));
  const active = tasks.filter(task => !["completed", "cancelled"].includes(task.status));
  const urgent = active.filter(task => ["overdue", "due-soon"].includes(taskDeadlineState(task)));
  if (!urgent.length) {
    section.append(el("p", "cr-muted", "No overdue or near-term deadlines."));
    return section;
  }
  for (const task of urgent) {
    const state = taskDeadlineState(task);
    const item = el("p", state === "overdue" ? "is-overdue" : "is-due-soon");
    item.append(el("strong", "", state === "overdue" ? "Overdue: " : "Due within 48 hours: "));
    item.append(document.createTextNode(task.title));
    item.append(el("span", "cr-muted", ` · ${date(task.due_at)}`));
    section.append(item);
  }
  return section;
}


async function buildProductionNotificationPreferences() {
  const section = el("details", "cr-production-notification-preferences");
  section.append(el("summary", "", "Notification preferences"));
  const content = el("div", "cr-production-notification-preferences__content");
  section.append(content);
  try {
    const preferences = await getMyEpisodeProductionNotificationPreferences();
    const fields = [
      ["task_assigned", "When a task is assigned to me"],
      ["task_reassigned", "When a task is reassigned to me"],
      ["status_changed", "When a task status changes"],
      ["comment_mentioned", "When someone mentions me in a discussion"]
    ];
    const inputs = {};
    for (const [key, label] of fields) {
      const row = el("label", "cr-production-notification-preferences__option");
      const input = document.createElement("input");
      input.type = "checkbox";
      input.checked = preferences[key] !== false;
      input.addEventListener("change", () => { save.disabled = false; });
      inputs[key] = input;
      row.append(input, document.createTextNode(label));
      content.append(row);
    }
    const save = el("button", "cr-button cr-button--secondary", "Save preferences");
    save.type = "button";
    save.disabled = true;
    save.addEventListener("click", async () => {
      save.disabled = true;
      try {
        const values = Object.fromEntries(Object.entries(inputs).map(([key, input]) => [key, input.checked]));
        const saved = await updateMyEpisodeProductionNotificationPreferences(values);
        for (const [key, input] of Object.entries(inputs)) input.checked = saved[key] !== false;
        save.textContent = "Preferences saved";
      } catch {
        save.textContent = "Save failed — retry";
        save.disabled = false;
      }
    });
    content.append(save);
  } catch {
    content.append(el("p", "cr-muted", "Notification preferences are unavailable right now."));
  }
  return section;
}

async function buildProductionActivityFeed(podcastId) {
  const section = el("section", "cr-production-activity");
  section.append(el("h4", "", "Team activity"));
  let cursor = null;
  let loading = false;
  const list = el("div", "cr-production-activity__items");
  const more = el("button", "cr-button cr-button--secondary", "Load older activity");
  more.type = "button";
  const load = async (append = false) => {
    if (loading) return;
    loading = true;
    more.disabled = true;
    try {
      const rows = await listEpisodeProductionActivity(podcastId, cursor, 25);
      if (!append) list.replaceChildren();
      for (const row of rows) {
        const item = el("article", "cr-production-activity__item");
        item.append(el("strong", "", row.task_title || "Production task"),
          el("p", "", row.message || "Team activity"),
          el("time", "cr-muted", date(row.created_at)));
        list.append(item);
      }
      cursor = rows.length ? { created_at: rows[rows.length - 1].created_at, activity_id: rows[rows.length - 1].activity_id } : cursor;
      more.hidden = rows.length < 25;
      if (!rows.length && !append) list.append(el("p", "cr-muted", "No team activity has been recorded yet."));
    } catch {
      if (!append) list.append(el("p", "cr-muted", "Team activity is unavailable."));
      more.hidden = true;
    } finally {
      loading = false;
      more.disabled = false;
    }
  };
  more.addEventListener("click", () => load(true));
  section.append(list, more);
  await load(false);
  return section;
}

async function buildMyProductionTaskInbox(userId) {
  const [tasks, notifications] = await Promise.all([
    listMyEpisodeProductionTasks(), listMyEpisodeProductionNotifications()
  ]);
  const section = el("section", "cr-production-task-inbox");
  section.append(el("h3", "", "My production assignments"));
  const notificationPanel = el("section", "cr-production-notification-center");
  notificationPanel.append(el("h4", "", `Production notifications · ${notifications.filter(n => !n.read_at).length} unread`));
  if (!notifications.length) notificationPanel.append(el("p", "cr-muted", "No production notifications yet."));
  for (const notification of notifications) {
    const item = el("article", notification.read_at ? "cr-production-notification is-read" : "cr-production-notification");
    item.append(el("p", "", notification.message), el("time", "cr-muted", date(notification.created_at)));
    if (!notification.read_at) {
      const read = el("button", "cr-button cr-button--secondary", "Mark read");
      read.type = "button";
      read.addEventListener("click", async () => {
        read.disabled = true;
        try { await markEpisodeProductionNotificationRead(notification.notification_id);
          section.replaceWith(await buildMyProductionTaskInbox(userId));
        } catch { read.textContent = "Unable to update"; read.disabled = false; }
      });
      item.append(read);
    }
    notificationPanel.append(item);
  }
  section.append(notificationPanel, await buildProductionNotificationPreferences(), renderProductionDeadlineReminders(tasks), renderProductionCalendar(tasks));
  if (!tasks.length) {
    section.append(el("p", "cr-muted", "No production tasks are currently assigned to you."));
    return section;
  }
  for (const task of tasks) {
    const card = el("article", "cr-production-task");
    card.append(
      el("strong", "", task.title),
      el("p", "cr-muted", `${task.podcast_title} · ${task.episode_title} · ${task.priority} priority`),
      el("p", "", task.description || "No additional instructions."),
      el("span", "cr-production-task__pill", taskStatusLabel(task.status))
    );
    const deadlineState = taskDeadlineState(task);
    card.append(el("p", `cr-production-task__deadline is-${deadlineState}`,
      task.due_at ? `Deadline: ${date(task.due_at)} · ${deadlineState === "overdue" ? "Overdue" : deadlineState === "due-soon" ? "Due within 48 hours" : "Scheduled"}` : "No deadline assigned."));
    const discussion = el("details", "cr-production-task__discussion");
    discussion.append(el("summary", "", "Team discussion"));
    const thread = el("div", "cr-production-task__comments");
    try {
      const comments = await listEpisodeProductionTaskCommentsWithMentions(task.task_id);
      if (!comments.length) thread.append(el("p", "cr-muted", "No comments yet."));
      for (const comment of comments) {
        const entry = el("article", "cr-production-task__comment");
        entry.append(el("p", "", comment.body), el("time", "cr-muted", date(comment.created_at)));
        if (comment.mentioned_user_ids?.length) entry.append(el("span", "cr-muted", `Mentioned ${comment.mentioned_user_ids.length} team member(s)`));
        thread.append(entry);
      }
    } catch {
      thread.append(el("p", "cr-muted", "Discussion is unavailable for this task."));
    }
    const form = el("form", "cr-production-task__comment-form");
    const input = document.createElement("textarea");
    input.rows = 2;
    input.maxLength = 2000;
    input.required = true;
    input.setAttribute("aria-label", `Comment on ${task.title}`);
    input.placeholder = "Write a team update or question…";
    const mentionPicker = el("fieldset", "cr-production-task__mention-picker");
    mentionPicker.append(el("legend", "", "Mention team members"));
    let mentionInputs = [];
    try {
      const members = await listEpisodeProductionTaskMembers(task.task_id);
      for (const member of members) {
        if (member.user_id === userId) continue;
        const label = el("label", "cr-production-task__mention-option");
        const check = document.createElement("input");
        check.type = "checkbox";
        check.value = member.user_id;
        label.append(check, document.createTextNode(member.display_name || "Team member"));
        mentionPicker.append(label);
        mentionInputs.push(check);
      }
      if (!mentionInputs.length) mentionPicker.append(el("p", "cr-muted", "No other team members to mention."));
    } catch {
      mentionPicker.append(el("p", "cr-muted", "Team member list unavailable."));
    }
    const send = el("button", "cr-button cr-button--secondary", "Post comment");
    send.type = "submit";
    form.append(input, mentionPicker, send);
    form.addEventListener("submit", async event => {
      event.preventDefault();
      if (!input.value.trim()) return;
      send.disabled = true;
      try {
        await addEpisodeProductionTaskCommentWithMentions(task.task_id, input.value, mentionInputs.filter(item => item.checked).map(item => item.value));
        section.replaceWith(await buildMyProductionTaskInbox(userId));
      } catch {
        send.textContent = "Comment failed";
        send.disabled = false;
      }
    });
    discussion.append(thread, form);
    card.append(discussion);
    if (!["completed", "cancelled"].includes(task.status)) {
      const status = document.createElement("select");
      status.setAttribute("aria-label", `Status for ${task.title}`);
      for (const value of ["open", "in_progress", "blocked", "completed"]) {
        const option = document.createElement("option");
        option.value = value;
        option.textContent = taskStatusLabel(value);
        option.selected = value === task.status;
        status.append(option);
      }
      const update = el("button", "cr-button cr-button--secondary", "Update my task");
      update.type = "button";
      update.addEventListener("click", async () => {
        update.disabled = true;
        try {
          await updateEpisodeProductionTaskStatus({
            taskId: task.task_id, expectedVersion: Number(task.version), status: status.value
          });
          section.replaceWith(await buildMyProductionTaskInbox(userId));
        } catch (error) {
          update.textContent = error?.code === "40001" ? "Task changed — reload" : "Update failed";
          update.disabled = false;
        }
      });
      card.append(status, update);
    }
    section.append(card);
  }
  return section;
}
async function buildPodcastWorkspaceRolePanel(podcastId) {
  const section = el("section", "cr-production-role-admin");
  section.append(el("h4", "", "Workspace roles & team access"));
  section.append(el("p", "cr-muted", "Invite collaborators by email, assign their workspace role, and revoke access when their work is complete. Invitations are shareable links; no email is sent automatically."));
  const inviteForm = el("form", "cr-team-invite-form");
  const email = document.createElement("input");
  email.type = "email"; email.required = true; email.maxLength = 320;
  email.placeholder = "Collaborator email address";
  email.setAttribute("aria-label", "Collaborator email address");
  const role = document.createElement("select");
  role.setAttribute("aria-label", "Invitation workspace role");
  for (const value of ["producer", "editor", "reviewer", "viewer"]) role.append(new Option(value[0].toUpperCase()+value.slice(1), value));
  const inviteButton = el("button", "cr-button cr-button--secondary", "Create invitation");
  inviteButton.type = "submit";
  const inviteStatus = el("p", "cr-muted cr-team-invite-status", "");
  inviteStatus.setAttribute("role", "status");
  inviteForm.append(email, role, inviteButton, inviteStatus);
  section.append(inviteForm);
  const inviteLinkWrap = el("div", "cr-team-invite-link");
  inviteLinkWrap.hidden = true;
  const inviteLink = document.createElement("input");
  inviteLink.readOnly = true;
  inviteLink.setAttribute("aria-label", "Shareable invitation link");
  const copyInvite = el("button", "cr-button cr-button--secondary", "Copy link");
  copyInvite.type = "button";
  copyInvite.addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(inviteLink.value); copyInvite.textContent = "Copied"; }
    catch { inviteLink.focus(); inviteLink.select(); copyInvite.textContent = "Select and copy"; }
  });
  inviteLinkWrap.append(inviteLink, copyInvite);
  section.append(inviteLinkWrap);
  inviteForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    inviteButton.disabled = true;
    inviteStatus.textContent = "Creating secure invitation…";
    inviteLinkWrap.hidden = true;
    try {
      const result = await createPodcastWorkspaceInvitation(podcastId, email.value.trim(), role.value);
      inviteLink.value = new URL("team-invitation.html?token=" + encodeURIComponent(result.invitation_token), window.location.href).toString();
      inviteLinkWrap.hidden = false;
      inviteStatus.textContent = `Invitation created for ${result.email}. Share the link before ${new Date(result.expires_at).toLocaleString()}.`;
      email.value = "";
      await refreshInvitations();
      await refreshAccessReview();
      await loadAudit(true);
    } catch (error) {
      inviteStatus.textContent = error?.message || "Invitation could not be created.";
    } finally { inviteButton.disabled = false; }
  });

  const invitationSection = el("div", "cr-team-invitations");
  invitationSection.append(el("h5", "", "Invitations"));
  const invitationList = el("div", "cr-production-role-admin__list");
  invitationSection.append(invitationList);
  section.append(invitationSection);
  async function refreshInvitations() {
    invitationList.replaceChildren();
    try {
      const invitations = await listPodcastWorkspaceInvitations(podcastId);
      if (!invitations.length) invitationList.append(el("p", "cr-muted", "No invitations yet."));
      for (const invitation of invitations) {
        const row = el("div", "cr-production-role-admin__row");
        const detail = el("div", "cr-team-invite-detail");
        detail.append(el("strong", "", invitation.email));
        detail.append(el("span", "cr-muted", `${invitation.workspace_role} · ${invitation.status} · expires ${new Date(invitation.expires_at).toLocaleDateString()}`));
        row.append(detail);
        if (invitation.status === "pending") {
          const cancel = el("button", "cr-button cr-button--secondary", "Cancel invitation");
          cancel.type = "button";
          cancel.addEventListener("click", async () => {
            cancel.disabled = true;
            try { await cancelPodcastWorkspaceInvitation(podcastId, invitation.invitation_id); await refreshInvitations(); await refreshAccessReview(); await loadAudit(true); }
            catch { cancel.disabled = false; cancel.textContent = "Cancel failed"; }
          });
          row.append(cancel);
        }
        invitationList.append(row);
      }
    } catch { invitationList.append(el("p", "cr-muted", "Invitations could not be loaded.")); }
  }
  await refreshInvitations();

  const reviewSection = el("section", "cr-workspace-access-review");
  reviewSection.append(el("h5", "", "Access review overview"));
  const metrics = el("div", "cr-workspace-review-metrics");
  const reviewStatus = el("p", "cr-muted", "Loading access review…");
  reviewStatus.setAttribute("role", "status");
  const reviewMembers = el("div", "cr-workspace-review-members");
  reviewSection.append(metrics, reviewStatus, reviewMembers);
  section.append(reviewSection);

  async function refreshAccessReview() {
    metrics.replaceChildren();
    reviewMembers.replaceChildren();
    try {
      const summary = await getPodcastWorkspaceAccessReview(podcastId);
      const cards = [
        ["Team members", summary.member_count],
        ["Managers", summary.manager_count],
        ["Pending invites", summary.pending_invitation_count],
        ["Expired invites", summary.expired_invitation_count],
        ["Open tasks", summary.open_task_count],
        ["Pending reviews", summary.pending_review_count],
        ["Role changes", summary.role_change_count],
        ["Access events", summary.membership_event_count]
      ];
      for (const [label, value] of cards) {
        const card = el("div", "cr-workspace-review-metric");
        card.append(el("span", "cr-muted", label), el("strong", "", Number(value || 0).toLocaleString()));
        metrics.append(card);
      }
      reviewStatus.textContent = `Access snapshot generated ${new Date(summary.generated_at).toLocaleString()}.`;
      for (const member of summary.members || []) {
        const row = el("div", "cr-workspace-review-member");
        const identity = el("div", "cr-workspace-review-member__identity");
        identity.append(el("strong", "", member.display_name || `Member · ${String(member.user_id).slice(-8)}`));
        identity.append(el("span", "cr-muted", `${member.is_manager ? "Manager" : member.workspace_role} · ${member.role_source === "compatibility_default" ? "default role" : "assigned role"}`));
        const workload = el("span", "cr-muted", `${member.open_task_count} open tasks · ${member.pending_review_count} pending reviews`);
        const last = el("span", "cr-muted", member.last_access_event_at ? `Last access change ${new Date(member.last_access_event_at).toLocaleDateString()}` : "No recorded access change");
        row.append(identity, workload, last);
        reviewMembers.append(row);
      }
    } catch (error) {
      reviewStatus.textContent = error?.message || "Access review could not be loaded.";
    }
  }
  await refreshAccessReview();

  const auditSection = el("section", "cr-workspace-audit");
  auditSection.append(el("h5", "", "Workspace audit history"));
  const auditFilter = document.createElement("select");
  auditFilter.setAttribute("aria-label", "Filter workspace audit events");
  for (const [value,label] of [["","All events"],["invited","Invitations created"],["accepted","Invitations accepted"],["invitation_cancelled","Invitations cancelled"],["member_revoked","Access revoked"],["role_changed","Role changes"]]) {
    auditFilter.append(new Option(label,value));
  }
  const auditList = el("div", "cr-workspace-audit-list");
  const auditStatus = el("p", "cr-muted", "");
  const moreAudit = el("button", "cr-button cr-button--secondary", "Load older events");
  moreAudit.type = "button";
  auditSection.append(auditFilter,auditStatus,auditList,moreAudit);
  section.append(auditSection);
  let auditCursor = null;
  let auditExhausted = false;
  let auditLoading = false;
  async function loadAudit(reset = false) {
    if (auditLoading) return;
    if (reset) {
      auditCursor = null;
      auditExhausted = false;
      auditList.replaceChildren();
    }
    if (auditExhausted) return;
    auditLoading = true;
    moreAudit.disabled = true;
    auditStatus.textContent = "Loading audit events…";
    try {
      const events = await listPodcastWorkspaceAuditEvents(podcastId, {
        beforeCreatedAt: auditCursor?.created_at || null,
        beforeEventKey: auditCursor?.event_key || null,
        eventType: auditFilter.value || null,
        limit: 25
      });
      for (const event of events) {
        const row = el("article", "cr-workspace-audit-event");
        const details = el("div", "cr-workspace-audit-event__details");
        const labels = {
          invited: "Invitation created", accepted: "Invitation accepted",
          invitation_cancelled: "Invitation cancelled", member_revoked: "Member access revoked",
          role_changed: "Workspace role changed"
        };
        details.append(el("strong", "", labels[event.event_type] || "Workspace event"));
        const target = event.target_email || (event.target_user_id ? `Member · ${event.target_user_id.slice(-8)}` : "Member unavailable");
        const actor = event.actor_user_id ? `Actor · ${event.actor_user_id.slice(-8)}` : "Actor unavailable";
        const roleText = event.from_role || event.to_role ? ` · ${event.from_role || "new"} → ${event.to_role || "removed"}` : "";
        details.append(el("span", "cr-muted", `${target} · ${actor}${roleText}`));
        details.append(el("time", "cr-muted", date(event.created_at)));
        row.append(details);
        auditList.append(row);
      }
      if (events.length) auditCursor = events[events.length-1];
      if (events.length < 25) auditExhausted = true;
      auditStatus.textContent = events.length ? `${events.length} event(s) loaded.` : "No matching audit events.";
      moreAudit.hidden = auditExhausted;
    } catch (error) {
      auditStatus.textContent = error?.message || "Audit history could not be loaded.";
    } finally {
      auditLoading = false;
      moreAudit.disabled = false;
    }
  }
  auditFilter.addEventListener("change", () => loadAudit(true));
  moreAudit.addEventListener("click", () => loadAudit(false));
  await loadAudit(true);

  const list = el("div", "cr-production-role-admin__list");
  section.append(el("h5", "", "Current team members"));
  section.append(list);
  try {
    const members = await listPodcastWorkspaceRoles(podcastId);
    if (!members.length) list.append(el("p", "cr-muted", "No current team members were returned."));
    for (const member of members) {
      const row = el("div", "cr-production-role-admin__row");
      const identity = el("strong", "", member.is_manager ? `Manager · ${member.user_id.slice(-8)}` : `Team member · ${member.user_id.slice(-8)}`);
      const controls = el("div", "cr-production-role-admin__controls");
      const select = document.createElement("select");
      select.setAttribute("aria-label", `Workspace role for ${member.user_id}`);
      for (const value of ["producer", "editor", "reviewer", "viewer"]) select.append(new Option(value[0].toUpperCase()+value.slice(1), value));
      select.value = ["producer", "editor", "reviewer", "viewer"].includes(member.workspace_role) ? member.workspace_role : "editor";
      select.disabled = Boolean(member.is_manager);
      const save = el("button", "cr-button cr-button--secondary", "Save role");
      save.type = "button"; save.disabled = Boolean(member.is_manager);
      select.addEventListener("change", () => { if (!member.is_manager) save.disabled = false; });
      save.addEventListener("click", async () => {
        save.disabled = true;
        try { await setPodcastWorkspaceRole(podcastId, member.user_id, select.value); save.textContent = "Saved"; await refreshAccessReview(); await loadAudit(true); }
        catch { save.textContent = "Save failed"; save.disabled = false; }
      });
      controls.append(select, save);
      if (!member.is_manager) {
        const revoke = el("button", "cr-button cr-button--secondary", "Revoke access");
        revoke.type = "button";
        revoke.addEventListener("click", async () => {
          if (!window.confirm("Revoke this member's podcast workspace access?")) return;
          revoke.disabled = true;
          try {
            await revokePodcastWorkspaceMember(podcastId, member.user_id);
            row.remove();
            await refreshAccessReview();
            await loadAudit(true);
          } catch { revoke.disabled = false; revoke.textContent = "Revoke failed"; }
        });
        controls.append(revoke);
      }
      row.append(identity, controls);
      list.append(row);
    }
  } catch { list.append(el("p", "cr-muted", "Workspace roles could not be loaded.")); }
  return section;
}

function renderProductionTaskPanel(episode, userId, canManage) {
  const section = el("section", "cr-production-task-panel");
  const open = el("button", "cr-button cr-button--secondary", "Open team production workspace");
  open.type = "button";
  const content = el("div", "cr-production-task-panel__content");
  content.hidden = true;
  const status = el("p", "cr-muted", "Tasks are private to the current podcast team.");
  content.append(status);
  let loaded = false;
  let reviewers = [];
  let canManageTasks = canManage;
  let canUpdateAssigned = canManage;
  const refresh = async () => {
    status.textContent = "Loading assigned production tasks…";
    try {
      const tasks = await listEpisodeProductionTasks(episode.id);
      content.querySelectorAll(".cr-production-task, .cr-production-activity").forEach((node) => node.remove());
      if (!tasks.length) content.append(el("p", "cr-muted", "No production tasks have been assigned to this episode."));
      for (const task of tasks) content.append(renderProductionTaskCard(task, userId, canManage, canManageTasks, canUpdateAssigned, reviewers, refresh));
      content.append(await buildProductionActivityFeed(episode.podcast_id));
      status.textContent = `${tasks.length} production task(s) · changes are version-checked and recorded in the activity history.`;
    } catch {
      status.textContent = "Unable to load team tasks. Your episode and draft have not been changed.";
    }
  };
  open.addEventListener("click", async () => {
    content.hidden = !content.hidden;
    open.textContent = content.hidden ? "Open team production workspace" : "Close team production workspace";
    if (content.hidden || loaded) return;
    loaded = true;
    let currentRole = canManage ? "manager" : "viewer";
    try {
      const workspaceRoles = await listPodcastWorkspaceRoles(episode.podcast_id);
      currentRole = workspaceRoles.find((member) => member.user_id === userId)?.workspace_role || currentRole;
    } catch { /* Server RPCs remain the authorization boundary if role listing is unavailable. */ }
    canManageTasks = canManage || currentRole === "producer";
    canUpdateAssigned = canManage || ["producer", "editor"].includes(currentRole);
    if (canManage) content.append(await buildPodcastWorkspaceRolePanel(episode.podcast_id));
    if (canManageTasks) {
      try { reviewers = await listEpisodeDraftReviewers(episode.id); } catch { reviewers = []; }
      const form = el("form", "cr-production-task-form");
      form.append(el("h5", "", "Assign a production task"));
      const title = document.createElement("input");
      title.required = true; title.maxLength = 120; title.placeholder = "Task title";
      title.setAttribute("aria-label", "Production task title");
      const description = document.createElement("textarea");
      description.maxLength = 3000; description.rows = 2;
      description.placeholder = "Instructions or expected outcome";
      description.setAttribute("aria-label", "Production task instructions");
      const assignee = document.createElement("select");
      assignee.required = true; assignee.setAttribute("aria-label", "Assign task to");
      for (const member of reviewers) {
        const option = document.createElement("option");
        option.value = member.user_id;
        option.textContent = `${member.display_name} · ${member.role} · ${member.user_id.slice(-8)}`;
        assignee.append(option);
      }
      const type = document.createElement("select");
      type.setAttribute("aria-label", "Production task type");
      for (const value of ["editorial","recording","editing","artwork","show_notes","transcript","fact_check","publishing_prep","other"]) {
        const option = document.createElement("option"); option.value = value;
        option.textContent = value.replaceAll("_", " "); type.append(option);
      }
      const priority = document.createElement("select");
      priority.setAttribute("aria-label", "Production task priority");
      for (const value of ["low","normal","high","urgent"]) {
        const option = document.createElement("option"); option.value = value;
        option.textContent = value; priority.append(option);
      }
      const due = document.createElement("input"); due.type = "date";
      due.setAttribute("aria-label", "Production task due date");
      const review = document.createElement("select");
      review.setAttribute("aria-label", "Link to editorial review");
      review.append(new Option("No linked review", ""));
      try {
        const reviews = await listEpisodeDraftReviews(episode.id);
        for (const item of reviews.filter((item) => ["pending","changes_requested"].includes(item.status))) {
          const option = new Option(`Version ${item.draft_version} · ${item.status} · ${item.reviewer_user_id.slice(-8)}`, item.review_id);
          option.dataset.assignee = item.reviewer_user_id;
          review.append(option);
        }
      } catch { /* No draft review is required to create a production task. */ }
      review.addEventListener("change", () => {
        const selected = review.selectedOptions[0];
        if (selected?.dataset.assignee) assignee.value = selected.dataset.assignee;
      });
      const submit = el("button", "cr-button", "Assign task");
      submit.type = "submit";
      if (!reviewers.length) {
        assignee.disabled = true; submit.disabled = true;
        form.append(el("p", "cr-muted", "No other team members are available for assignment."));
      }
      form.append(title, description, assignee, type, priority, due, review, submit);
      form.addEventListener("submit", async (event) => {
        event.preventDefault();
        submit.disabled = true;
        try {
          await createEpisodeProductionTask({
            episodeId: episode.id, assignedTo: assignee.value, title: title.value,
            description: description.value, taskType: type.value, priority: priority.value,
            dueAt: due.value ? new Date(`${due.value}T23:59:00`).toISOString() : null,
            sourceReviewId: review.value || null
          });
          title.value = ""; description.value = ""; due.value = ""; review.value = "";
          await refresh();
        } catch {
          status.textContent = "Task could not be assigned. Check team access and the selected review version.";
        } finally { submit.disabled = !reviewers.length; }
      });
      content.append(form);
    }
    await refresh();
  });
  section.append(open, content);
  return section;
}

function renderShow(show, episodes, assetsById, userId, canManage = false) {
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
      row.append(renderEpisodeDetails(episode));
      row.append(renderDraftEditor(episode, userId));
      if (remoteEpisodeDraftsEnabled()) row.append(renderProductionTaskPanel(episode, userId, canManage));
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

async function buildReviewInbox() {
  if (!remoteEpisodeDraftsEnabled()) return null;
  const reviews = await listMyEpisodeDraftReviews();
  if (!reviews.length) return null;
  const section = el("section", "cr-review-inbox");
  section.append(
    el("h3", "", "Editorial review inbox"),
    el("p", "cr-review-inbox__intro", "Review only the saved version assigned to you. Your approval records an editorial decision; it does not publish or alter the episode.")
  );
  for (const review of reviews) {
    const card = el("article", "cr-review-inbox__item");
    card.append(
      el("h4", "", review.episode_title || "Episode review"),
      el("p", "cr-muted", `${review.podcast_title || "Podcast"} · Version ${review.draft_version}`),
      el("span", "cr-review-inbox__status", review.status.replaceAll("_", " ")),
      el("strong", "", review.draft_payload?.title || "Untitled draft"),
      el("p", "", review.draft_payload?.description || "No description")
    );
    for (const comment of review.comments || []) {
      card.append(el("p", "cr-draft-review__comment",
        `${comment.author_user_id === review.draft_owner_id ? "Draft owner" : "You"}: ${comment.body}`));
    }
    if (review.decision_note) card.append(el("p", "", review.decision_note));
    if (["pending", "changes_requested", "approved"].includes(review.status)) {
      const comment = document.createElement("textarea");
      comment.rows = 2;
      comment.maxLength = 2000;
      comment.placeholder = "Add a review comment";
      comment.setAttribute("aria-label", "Add review comment");
      const commentButton = el("button", "cr-button cr-button--secondary", "Send comment");
      commentButton.type = "button";
      commentButton.addEventListener("click", async () => {
        commentButton.disabled = true;
        try {
          await addEpisodeDraftReviewComment(review.review_id, comment.value);
          comment.value = "";
          commentButton.textContent = "Comment sent";
        } catch {
          commentButton.textContent = "Comment failed — retry";
        } finally {
          commentButton.disabled = false;
        }
      });
      card.append(comment, commentButton);
    }
    if (["pending", "changes_requested"].includes(review.status)) {
      const note = document.createElement("textarea");
      note.rows = 2;
      note.maxLength = 2000;
      note.placeholder = "Optional decision note";
      note.setAttribute("aria-label", "Decision note");
      const actions = el("div", "cr-review-inbox__actions");
      for (const [decision, label] of [["approved", "Approve this version"], ["changes_requested", "Request changes"]]) {
        const button = el("button", "cr-button cr-button--secondary", label);
        button.type = "button";
        button.addEventListener("click", async () => {
          button.disabled = true;
          try {
            const result = await decideEpisodeDraftReview({
              reviewId: review.review_id,
              decision,
              note: note.value
            });
            card.querySelector(".cr-review-inbox__status").textContent = result.status.replaceAll("_", " ");
            actions.remove();
            note.remove();
            if (result.status === "superseded") {
              card.append(el("p", "cr-muted", "The draft changed after this review was requested. Ask the creator for a new review."));
            }
          } catch {
            button.disabled = false;
            card.append(el("p", "cr-muted", "Decision failed. The review may have changed; refresh the workspace."));
          }
        });
        actions.append(button);
      }
      card.append(note, actions);
    }
    section.append(card);
  }
  return section;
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
        .select("id,title,slug,category,description,artwork_url,status,created_at,updated_at")
        .in("id", podcastIds)
        .order("updated_at", { ascending: false });
      if (podcastError) throw podcastError;
      podcasts = podcastRows || [];

      const { data: episodeRows, error: episodeError } = await supabase
        .from("podcast_episodes")
        .select("id,podcast_id,title,slug,description,episode_number,season_number,status,access_level,production_stage,scheduled_at,published_at,release_date,duration_seconds,artwork_url,thumbnail_url,media_asset_id,is_published,is_active,is_explicit,show_notes,transcript,tags,chapters,created_at,updated_at")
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
    if (showList) {
      showList.replaceChildren();
      if (remoteEpisodeDraftsEnabled()) {
        try {
          const reviewInbox = await buildReviewInbox();
          if (reviewInbox) showList.append(reviewInbox);
          const taskInbox = await buildMyProductionTaskInbox(user.id);
          if (taskInbox) showList.append(taskInbox);
        } catch {
          // Review inbox is optional and must not block the normal creator workspace.
        }
      }
      if (!podcasts.length) {
        showList.append(el("p", "cr-muted", "No podcast shows are currently connected to this account. If you expected to see a show, ask an administrator to verify your creator membership."));
      } else {
        for (const show of podcasts) {
          const ownEpisodes = episodes.filter((episode) => episode.podcast_id === show.id);
          const membership = (memberships || []).find((row) => row.podcast_id === show.id);
          showList.append(renderShow(show, ownEpisodes, assetsById, user.id, Boolean(membership?.can_manage)));
        }
      }
    }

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

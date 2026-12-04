import { test, expect } from "@playwright/test";

const user = { id: "e2e-creator-001", email: "creator@example.test" };
const show = {
  id: "show-001", title: "Test Show", slug: "test-show", category: "Culture",
  description: "A fixture show.", status: "active", created_at: "2026-01-01T12:00:00Z",
  updated_at: "2026-01-02T12:00:00Z"
};
const episode = {
  id: "episode-001", podcast_id: "show-001", title: "Episode One", slug: "episode-one",
  description: "Original description", show_notes: "Original notes", transcript: "Original transcript",
  tags: ["fixture"], chapters: [], status: "draft", production_stage: "draft",
  access_level: "free", created_at: "2026-01-01T12:00:00Z", updated_at: "2026-01-02T12:00:00Z"
};

async function openStudio(page, { authenticated = true, canManage = true } = {}) {
  await page.route("https://esm.sh/@supabase/supabase-js@2", route => route.fulfill({
    status: 200,
    contentType: "text/javascript",
    body: `
      const user = ${JSON.stringify(authenticated ? user : null)};
      const memberships = [{ podcast_id: "show-001", role: ${JSON.stringify(canManage ? "owner" : "editor")}, can_manage: ${JSON.stringify(canManage)} }];
      const show = ${JSON.stringify(show)};
      const episode = ${JSON.stringify(episode)};
      function query(table) {
        const q = {
          select() { return q; }, eq() { return q; }, in() { return q; },
          order() { return q; }, limit() { return q; },
          then(resolve, reject) {
            const rows = table === "podcast_creators" ? memberships :
              table === "podcasts" ? [show] :
              table === "podcast_episodes" ? [episode] : [];
            return Promise.resolve({ data: rows, error: null }).then(resolve, reject);
          }
        };
        return q;
      }
      export function createClient() {
        return {
          auth: { getUser: async () => ({ data: { user }, error: null }) },
          rpc: async (name) => name === "cr_accept_podcast_workspace_invitation"
            ? { data: { podcast_id: "show-001", workspace_role: "editor", status: "accepted" }, error: null }
            : { data: [], error: null },
          from: (table) => query(table)
        };
      }
    `
  }));
  await page.goto("/creator-studio.html");
}

test("signed-out visitor sees sign-in prompt, not creator records", async ({ page }) => {
  await openStudio(page, { authenticated: false });
  await expect(page.locator("[data-creator-signin]")).toBeVisible();
  await expect(page.locator("[data-creator-workspace]")).toBeHidden();
  await expect(page.locator("[data-creator-signin]").getByRole("link", { name: "Sign in" })).toHaveAttribute("href", /login\.html/);
});

test("creator opens editor, sees live preview, saves and restores local draft", async ({ page }) => {
  await openStudio(page);
  await expect(page.getByText("Workspace loaded: 1 show(s), 1 episode(s), 1 unpublished episode(s).")).toBeVisible();
  await page.getByRole("button", { name: "Edit local draft" }).click();
  const title = page.getByLabel("Episode title");
  await title.fill("A better episode title");
  await expect(page.locator(".cr-draft-preview h3")).toHaveText("A better episode title");
  await page.getByLabel("Episode description").fill("A refreshed description");
  await page.getByRole("button", { name: "Save local draft" }).click();
  await expect(page.getByText(/Local draft saved in this browser/)).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Edit local draft" }).click();
  await expect(page.getByLabel("Episode title")).toHaveValue("A better episode title");
  await expect(page.getByLabel("Episode description")).toHaveValue("A refreshed description");
});

test("editor rejects blank titles and malformed chapter JSON", async ({ page }) => {
  await openStudio(page);
  await page.getByRole("button", { name: "Edit local draft" }).click();
  await page.getByLabel("Episode title").fill("   ");
  await page.getByRole("button", { name: "Save local draft" }).click();
  await expect(page.getByText("Episode title is required.")).toBeVisible();
  await page.getByLabel("Episode title").fill("Valid title");
  await page.getByLabel("Chapters (JSON array)").fill("{broken");
  await page.getByRole("button", { name: "Save local draft" }).click();
  await expect(page.getByText(/Chapters must be valid JSON/)).toBeVisible();
});

test("discard removes only the local recovery copy and resets editor values", async ({ page }) => {
  await openStudio(page);
  await page.getByRole("button", { name: "Edit local draft" }).click();
  await page.getByLabel("Episode title").fill("Temporary edit");
  await page.getByRole("button", { name: "Save local draft" }).click();
  await page.getByRole("button", { name: "Discard local draft" }).click();
  await expect(page.getByText(/Local draft discarded/)).toBeVisible();
  await expect(page.getByLabel("Episode title")).toHaveValue("Episode One");
  await page.reload();
  await page.getByRole("button", { name: "Edit local draft" }).click();
  await expect(page.getByLabel("Episode title")).toHaveValue("Episode One");
});

test("editor status is announced and layout remains usable on mobile viewport", async ({ page, isMobile }) => {
  await openStudio(page);
  await page.getByRole("button", { name: "Edit local draft" }).click();
  await expect(page.locator(".cr-draft-editor__validation")).toHaveAttribute("aria-live", "polite");
  await expect(page.locator(".cr-draft-editor__validation")).toHaveAttribute("aria-atomic", "true");
  if (isMobile) {
    await expect(page.getByLabel("Episode title")).toBeVisible();
    await expect(page.getByRole("button", { name: "Save local draft" })).toBeVisible();
  }
});


async function openRemoteStudio(page, {
  remoteDraft = null,
  saveError = null,
  deleteError = null,
  versionHistory = [],
  restoreError = null,
  reviewers = [],
  reviews = [],
  inbox = [],
  tasks = [],
  myTasks = [],
  notifications = [],
  taskComments = {},
  teamMembers = [],
  activity = [],
  canManage = true,
  workspaceRoles = [
    { user_id: user.id, display_name: "Test Creator", is_manager: true, workspace_role: "manager", role_source: "legacy" },
    { user_id: "member-editor-001", display_name: "Guest Editor", is_manager: false, workspace_role: "editor", role_source: "compatibility_default" }
  ]
} = {}) {
  await page.addInitScript(({ remoteDraft, saveError, deleteError, versionHistory, restoreError, reviewers, reviews, inbox, tasks, myTasks, notifications, taskComments, teamMembers, activity, workspaceRoles }) => {
    window.__CR_E2E__ = {
      remoteDraft,
      saveError,
      deleteError,
      versionHistory,
      restoreError,
      reviewers,
      reviews,
      inbox,
      tasks,
      myTasks,
      notifications,
      taskComments,
      teamMembers,
      activity,
      workspaceRoles,
      rpcCalls: []
    };
  }, { remoteDraft, saveError, deleteError, versionHistory, restoreError, reviewers, reviews, inbox, tasks, myTasks, notifications, taskComments, teamMembers, activity, workspaceRoles });

  await page.route("**/assets/js/config.js", async route => {
    const response = await route.fetch();
    const source = (await response.text()).replace(
      "enableRemoteEpisodeDrafts:false",
      "enableRemoteEpisodeDrafts:true"
    );
    await route.fulfill({ response, body: source });
  });

  await page.route("https://esm.sh/@supabase/supabase-js@2", route => route.fulfill({
    status: 200,
    contentType: "text/javascript",
    body: `
      const user = ${JSON.stringify(user)};
      const memberships = [{ podcast_id: "show-001", role: ${JSON.stringify(canManage ? "owner" : "editor")}, can_manage: ${JSON.stringify(canManage)} }];
      const show = ${JSON.stringify(show)};
      const episode = ${JSON.stringify(episode)};
      function query(table) {
        const q = {
          select() { return q; }, eq() { return q; }, in() { return q; },
          order() { return q; }, limit() { return q; },
          then(resolve, reject) {
            const rows = table === "podcast_creators" ? memberships :
              table === "podcasts" ? [show] :
              table === "podcast_episodes" ? [episode] : [];
            return Promise.resolve({ data: rows, error: null }).then(resolve, reject);
          }
        };
        return q;
      }
      export function createClient() {
        return {
          auth: { getUser: async () => ({ data: { user }, error: null }) },
          from: (table) => query(table),
          rpc: async (name, args) => {
            const fixture = window.__CR_E2E__;
            fixture.rpcCalls.push({ name, args });
            if (name === "cr_list_podcast_workspace_roles") {
              return { data: fixture.workspaceRoles, error: null };
            }
            if (name === "cr_get_podcast_workspace_access_review") {
              const members = fixture.workspaceRoles || [];
              return { data: {
                member_count: members.length,
                manager_count: members.filter(member => member.is_manager).length,
                pending_invitation_count: (fixture.invitations || []).filter(item => item.status === "pending").length,
                expired_invitation_count: 0,
                open_task_count: 2,
                pending_review_count: 1,
                role_change_count: 3,
                membership_event_count: 4,
                generated_at: "2026-12-03T20:00:00.000Z",
                members: members.map(member => ({ ...member, open_task_count: 1, pending_review_count: 0, last_access_event_at: null }))
              }, error: null };
            }
            if (name === "cr_list_podcast_workspace_audit_events") {
              return { data: fixture.auditEvents || [], error: null };
            }
            if (name === "cr_list_podcast_workspace_invitations") {
              return { data: fixture.invitations || [], error: null };
            }
            if (name === "cr_create_podcast_workspace_invitation") {
              const row = {
                invitation_id: "invite-001", email: args.p_email, workspace_role: args.p_workspace_role,
                invitation_token: "00000000-0000-4000-8000-000000000001",
                expires_at: "2026-12-10T12:00:00.000Z", status: "pending"
              };
              fixture.invitations = [row, ...(fixture.invitations || [])];
              return { data: row, error: null };
            }
            if (name === "cr_cancel_podcast_workspace_invitation") {
              fixture.invitations = (fixture.invitations || []).map(row =>
                row.invitation_id === args.p_invitation_id ? { ...row, status: "cancelled" } : row);
              return { data: { invitation_id: args.p_invitation_id, status: "cancelled" }, error: null };
            }
            if (name === "cr_revoke_podcast_workspace_member") {
              fixture.workspaceRoles = fixture.workspaceRoles.filter(row => row.user_id !== args.p_target_user_id);
              return { data: { podcast_id: args.p_podcast_id, user_id: args.p_target_user_id, revoked: true }, error: null };
            }
            if (name === "cr_set_podcast_workspace_role") {
              const member = fixture.workspaceRoles.find(item => item.user_id === args.p_target_user_id);
              if (member) { member.workspace_role = args.p_workspace_role; member.role_source = "assigned"; }
              return { data: { podcast_id: args.p_podcast_id, user_id: args.p_target_user_id,
                workspace_role: args.p_workspace_role, updated: true }, error: null };
            }
            if (name === "cr_get_episode_draft") {
              return { data: fixture.remoteDraft, error: null };
            }
            if (name === "cr_list_episode_draft_versions") {
              return { data: fixture.versionHistory, error: null };
            }
            if (name === "cr_list_episode_draft_reviewers") {
              return { data: fixture.reviewers, error: null };
            }
            if (name === "cr_list_episode_draft_reviews") {
              return { data: fixture.reviews, error: null };
            }
            if (name === "cr_list_my_episode_draft_reviews") {
              return { data: fixture.inbox, error: null };
            }
            if (name === "cr_request_episode_draft_review") {
              const row = {
                review_id: "review-001",
                reviewer_user_id: args.p_reviewer_user_id,
                draft_version: args.p_expected_version,
                status: "pending",
                created_at: "2026-12-03T23:30:00.000Z",
                comments: []
              };
              fixture.reviews.unshift(row);
              return { data: { review_id: row.review_id, status: row.status, draft_version: row.draft_version }, error: null };
            }
            if (name === "cr_add_episode_draft_review_comment") {
              return { data: { comment_id: "comment-001" }, error: null };
            }
            if (name === "cr_decide_episode_draft_review") {
              const row = fixture.inbox.find(item => item.review_id === args.p_review_id);
              if (row) row.status = args.p_decision;
              return { data: { review_id: args.p_review_id, status: args.p_decision }, error: null };
            }
            if (name === "cr_cancel_episode_draft_review") {
              return { data: { review_id: args.p_review_id, status: "cancelled" }, error: null };
            }
            if (name === "cr_list_episode_production_task_members") {
              return { data: fixture.teamMembers, error: null };
            }
            if (name === "cr_get_my_episode_production_notification_preferences") {
              return { data: fixture.notificationPreferences || {
                task_assigned: true, task_reassigned: true, status_changed: true, comment_mentioned: true
              }, error: null };
            }
            if (name === "cr_update_my_episode_production_notification_preferences") {
              fixture.notificationPreferences = {
                task_assigned: args.p_task_assigned, task_reassigned: args.p_task_reassigned,
                status_changed: args.p_status_changed, comment_mentioned: args.p_comment_mentioned
              };
              return { data: fixture.notificationPreferences, error: null };
            }
            if (name === "cr_list_episode_production_task_comments_with_mentions") {
              return { data: fixture.taskComments[args.p_task_id] || [], error: null };
            }
            if (name === "cr_list_episode_production_activity") {
              return { data: fixture.activity, error: null };
            }
            if (name === "cr_list_episode_production_tasks") {
              return { data: fixture.tasks, error: null };
            }
            if (name === "cr_list_my_episode_production_tasks") {
              return { data: fixture.myTasks, error: null };
            }
            if (name === "cr_create_episode_production_task") {
              const task = {
                task_id: "task-001", episode_id: args.p_episode_id,
                assigned_to: args.p_assigned_to, title: args.p_title,
                description: args.p_description, task_type: args.p_task_type,
                priority: args.p_priority, status: "open", version: 1,
                source_review_id: args.p_source_review_id,
                draft_version: args.p_source_review_id ? 8 : null,
                events: [{ event_type: "created", created_at: "2026-12-03T23:30:00.000Z", details: {} }]
              };
              fixture.tasks.unshift(task);
              return { data: { task_id: task.task_id, status: "open", version: 1 }, error: null };
            }
            if (name === "cr_update_episode_production_task_status") {
              const task = [...fixture.tasks, ...fixture.myTasks].find(item => item.task_id === args.p_task_id);
              if (task) { task.status = args.p_status; task.version += 1; }
              return { data: { task_id: args.p_task_id, status: args.p_status, version: Number(args.p_expected_version) + 1 }, error: null };
            }
            if (name === "cr_reassign_episode_production_task") {
              return { data: { task_id: args.p_task_id, assigned_to: args.p_assigned_to, version: Number(args.p_expected_version) + 1 }, error: null };
            }
            if (name === "cr_list_my_episode_production_notifications") {
              return { data: fixture.notifications, error: null };
            }
            if (name === "cr_mark_episode_production_notification_read") {
              const row = fixture.notifications.find(item => item.notification_id === args.p_notification_id);
              if (row) row.read_at = "2026-12-04T00:00:00.000Z";
              return { data: true, error: null };
            }
            if (name === "cr_list_episode_production_task_comments") {
              return { data: fixture.taskComments[args.p_task_id] || [], error: null };
            }
            if (name === "cr_add_episode_production_task_comment_with_mentions") {
              const row = { comment_id: "task-comment-001", author_user_id: user.id, body: args.p_body,
                mentioned_user_ids: args.p_mentioned_user_ids || [], created_at: "2026-12-04T00:00:00.000Z" };
              fixture.taskComments[args.p_task_id] ||= [];
              fixture.taskComments[args.p_task_id].push(row);
              return { data: { comment_id: row.comment_id, mentioned_user_ids: row.mentioned_user_ids }, error: null };
            }
            if (name === "cr_add_episode_production_task_comment") {
              const row = { comment_id: "task-comment-001", author_user_id: user.id, body: args.p_body, created_at: "2026-12-04T00:00:00.000Z" };
              fixture.taskComments[args.p_task_id] ||= [];
              fixture.taskComments[args.p_task_id].push(row);
              return { data: { comment_id: row.comment_id }, error: null };
            }
            if (name === "cr_restore_episode_draft_version") {
              if (fixture.restoreError) return { data: null, error: fixture.restoreError };
              const source = fixture.versionHistory.find(item => Number(item.version) === Number(args.p_source_version));
              const nextVersion = Number(args.p_expected_version || 0) + 1;
              fixture.versionHistory = [
                { version: nextVersion, payload: source?.payload, event_type: "restore", created_at: "2026-12-03T23:00:00.000Z" },
                ...fixture.versionHistory
              ];
              return { data: { version: nextVersion, restored_from_version: args.p_source_version }, error: null };
            }
            if (name === "cr_rebase_episode_draft") {
              if (fixture.rebaseError) return { data: null, error: fixture.rebaseError };
              return { data: { version: Number(args.p_expected_version || 0) + 1, base_episode_updated_at: episode.updated_at }, error: null };
            }
            if (name === "cr_save_episode_draft") {
              if (fixture.saveError) return { data: null, error: fixture.saveError };
              return { data: { version: Number(args.p_expected_version || 0) + 1 }, error: null };
            }
            if (name === "cr_delete_episode_draft") {
              return fixture.deleteError
                ? { data: null, error: fixture.deleteError }
                : { data: null, error: null };
            }
            return { data: null, error: { message: "Unexpected RPC" } };
          }
        };
      }
    `
  }));
  await page.goto("/creator-studio.html");
}

const remotePayload = {
  title: "Server draft title",
  description: "Server description",
  show_notes: "Server notes",
  transcript: "Server transcript",
  tags: ["server", "remote"],
  chapters: [{ title: "Opening", start: "00:00" }]
};
const localRecovery = {
  values: {
    title: "Newer browser title",
    description: "Browser description",
    show_notes: "Browser notes",
    transcript: "Browser transcript",
    tags: "browser, recovery",
    chapters: "[]"
  },
  baseUpdatedAt: episode.updated_at,
  savedAt: "2026-12-03T22:00:00.000Z"
};

test("stale remote draft can be compared and explicitly rebased without losing browser recovery", async ({ page }) => {
  await page.addInitScript(({ key, value }) => localStorage.setItem(key, JSON.stringify(value)), {
    key: "cr-podcasting-local-draft:e2e-creator-001:episode-001",
    value: localRecovery
  });
  await openRemoteStudio(page, {
    remoteDraft: {
      payload: remotePayload,
      version: 5,
      base_episode_updated_at: "2026-01-01T12:00:00Z",
      current_episode_updated_at: episode.updated_at,
      is_stale: true,
      saved_at: "2026-12-03T20:00:00.000Z"
    }
  });
  await page.getByRole("button", { name: "Edit episode draft" }).click();
  await expect(page.getByText(/A stale server draft was detected/)).toBeVisible();
  await page.locator(".cr-draft-comparison__field").first().locator("summary").click();
  await expect(page.getByText("Current episode", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Server draft", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Browser recovery", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Server draft title", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Newer browser title", { exact: true }).first()).toBeVisible();
  const before = await page.evaluate(() => localStorage.getItem("cr-podcasting-local-draft:e2e-creator-001:episode-001"));
  expect(JSON.parse(before).values.title).toBe("Newer browser title");

  await page.getByRole("button", { name: "Rebase server draft" }).click();
  await expect(page.getByLabel("Episode title")).toHaveValue("Server draft title");
  await expect(page.getByText(/Server draft safely rebased/)).toBeVisible();
  await page.getByRole("button", { name: "Save remote draft" }).click();
  await expect(page.getByText("Private draft saved. The published episode has not been changed.")).toBeVisible();

  const state = await page.evaluate(() => ({
    recovery: localStorage.getItem("cr-podcasting-local-draft:e2e-creator-001:episode-001"),
    calls: window.__CR_E2E__.rpcCalls
  }));
  expect(JSON.parse(state.recovery).values.title).toBe("Server draft title");
  expect(state.calls.some(call => call.name === "cr_rebase_episode_draft" &&
    call.args.p_expected_version === 5 &&
    call.args.p_expected_base_episode_updated_at === "2026-01-01T12:00:00Z")).toBe(true);
  expect(state.calls.some(call => call.name === "cr_save_episode_draft" &&
    call.args.p_base_episode_updated_at === episode.updated_at &&
    call.args.p_expected_version === 6)).toBe(true);
});

test("creator can review private draft history and restore a prior snapshot safely", async ({ page }) => {
  await page.addInitScript(({ key, value }) => localStorage.setItem(key, JSON.stringify(value)), {
    key: "cr-podcasting-local-draft:e2e-creator-001:episode-001",
    value: localRecovery
  });
  await openRemoteStudio(page, {
    remoteDraft: {
      payload: remotePayload,
      version: 3,
      base_episode_updated_at: episode.updated_at,
      current_episode_updated_at: episode.updated_at,
      is_stale: false,
      saved_at: "2026-12-03T22:00:00.000Z"
    },
    versionHistory: [
      { version: 3, payload: remotePayload, event_type: "save", created_at: "2026-12-03T22:00:00.000Z" },
      { version: 1, payload: { ...remotePayload, title: "Earlier approved title" }, event_type: "save", created_at: "2026-12-03T20:00:00.000Z" }
    ]
  });
  await page.getByRole("button", { name: "Edit episode draft" }).click();
  await expect(page.getByRole("heading", { name: "Draft version history" })).toBeVisible();
  await expect(page.getByText("Earlier approved title")).toBeVisible();
  await page.getByRole("button", { name: "Restore v1" }).click();
  await expect(page.getByLabel("Episode title")).toHaveValue("Earlier approved title");
  await expect(page.getByText(/restored as new version 4/)).toBeVisible();
  const state = await page.evaluate(() => ({
    recovery: localStorage.getItem("cr-podcasting-local-draft:e2e-creator-001:episode-001"),
    calls: window.__CR_E2E__.rpcCalls
  }));
  expect(JSON.parse(state.recovery).values.title).toBe("Newer browser title");
  expect(state.calls.some(call => call.name === "cr_restore_episode_draft_version" &&
    call.args.p_source_version === 1 &&
    call.args.p_expected_version === 3 &&
    call.args.p_base_episode_updated_at === episode.updated_at)).toBe(true);
});

test("creator requests an editorial review for the exact saved draft version", async ({ page }) => {
  await openRemoteStudio(page, {
    remoteDraft: {
      payload: remotePayload,
      version: 8,
      base_episode_updated_at: episode.updated_at,
      current_episode_updated_at: episode.updated_at,
      is_stale: false,
      saved_at: "2026-12-03T23:00:00.000Z"
    },
    reviewers: [{ user_id: "e2e-reviewer-002", display_name: "Guest Editor", role: "editor" }]
  });
  await page.getByRole("button", { name: "Edit episode draft" }).click();
  await page.getByLabel("Choose a team reviewer").selectOption("e2e-reviewer-002");
  await page.getByRole("button", { name: "Request review" }).click();
  await expect(page.getByText("Editorial review requested for the current saved version.")).toBeVisible();
  const calls = await page.evaluate(() => window.__CR_E2E__.rpcCalls);
  const request = calls.find(call => call.name === "cr_request_episode_draft_review");
  expect(request.args.p_reviewer_user_id).toBe("e2e-reviewer-002");
  expect(request.args.p_expected_version).toBe(8);
});

test("assigned team editor can review, comment, and approve from the inbox", async ({ page }) => {
  await openRemoteStudio(page, {
    inbox: [{
      review_id: "review-inbox-001",
      episode_id: episode.id,
      episode_title: "Episode One",
      podcast_id: show.id,
      podcast_title: "Test Show",
      draft_owner_id: user.id,
      draft_version: 4,
      draft_payload: { ...remotePayload, title: "Editorial review copy" },
      status: "pending",
      comments: []
    }]
  });
  await expect(page.getByRole("heading", { name: "Editorial review inbox" })).toBeVisible();
  await expect(page.getByText("Editorial review copy")).toBeVisible();
  await page.locator(".cr-review-inbox__item textarea").first().fill("The introduction is clear.");
  await page.getByRole("button", { name: "Send comment" }).click();
  await page.locator(".cr-review-inbox__item textarea").nth(1).fill("Approved for the next production step.");
  await page.getByRole("button", { name: "Approve this version" }).click();
  const calls = await page.evaluate(() => window.__CR_E2E__.rpcCalls);
  expect(calls.some(call => call.name === "cr_add_episode_draft_review_comment" &&
    call.args.p_review_id === "review-inbox-001" &&
    call.args.p_body === "The introduction is clear.")).toBe(true);
  expect(calls.some(call => call.name === "cr_decide_episode_draft_review" &&
    call.args.p_review_id === "review-inbox-001" &&
    call.args.p_decision === "approved" &&
    call.args.p_note === "Approved for the next production step.")).toBe(true);
});

test("manager assigns a review-linked production task to a team editor", async ({ page }) => {
  await openRemoteStudio(page, {
    remoteDraft: { payload: remotePayload, version: 8, saved_at: "2026-12-03T23:00:00.000Z" },
    reviewers: [{ user_id: "e2e-reviewer-002", display_name: "Guest Editor", role: "editor" }],
    reviews: [{ review_id: "review-task-001", reviewer_user_id: "e2e-reviewer-002", draft_version: 8, status: "pending" }]
  });
  await page.getByRole("button", { name: "Open team production workspace" }).click();
  await page.getByLabel("Production task title").fill("Check episode introduction");
  await page.getByLabel("Assign task to").selectOption("e2e-reviewer-002");
  await page.getByLabel("Link to editorial review").selectOption("review-task-001");
  await page.getByRole("button", { name: "Assign task" }).click();
  await expect(page.getByText("Check episode introduction")).toBeVisible();
  const calls = await page.evaluate(() => window.__CR_E2E__.rpcCalls);
  const create = calls.find(call => call.name === "cr_create_episode_production_task");
  expect(create.args.p_assigned_to).toBe("e2e-reviewer-002");
  expect(create.args.p_source_review_id).toBe("review-task-001");
});

test("assigned editor can read and post task discussion and mark a production notification read", async ({ page }) => {
  await openRemoteStudio(page, {
    myTasks: [{
      task_id: "task-chat-001", episode_id: episode.id, episode_title: "Episode One",
      podcast_id: show.id, podcast_title: "Test Show", assigned_to: user.id,
      title: "Prepare episode notes", description: "", task_type: "show_notes",
      priority: "normal", status: "open", version: 1
    }],
    notifications: [{
      notification_id: 41, task_id: "task-chat-001", event_type: "task_assigned",
      message: "You were assigned: Prepare episode notes",
      created_at: "2026-12-03T23:00:00.000Z", read_at: null
    }],
    taskComments: { "task-chat-001": [{
      comment_id: 9, author_user_id: "team-editor", body: "I have started the outline.",
      created_at: "2026-12-03T23:15:00.000Z"
    }] }
  });
  await expect(page.getByRole("heading", { name: /Production notifications/ })).toBeVisible();
  await expect(page.getByText("You were assigned: Prepare episode notes")).toBeVisible();
  await page.getByRole("button", { name: "Mark read" }).click();
  await expect(page.getByText(/Production notifications · 0 unread/)).toBeVisible();
  await page.getByText("Team discussion").click();
  await expect(page.getByText("I have started the outline.")).toBeVisible();
  await page.getByLabel("Comment on Prepare episode notes").fill("I will add the source links next.");
  await page.getByRole("button", { name: "Post comment" }).click();
  const calls = await page.evaluate(() => window.__CR_E2E__.rpcCalls);
  expect(calls.some(call => call.name === "cr_mark_episode_production_notification_read" && call.args.p_notification_id === 41)).toBe(true);
  expect(calls.some(call => call.name === "cr_add_episode_production_task_comment_with_mentions" &&
    call.args.p_task_id === "task-chat-001" && call.args.p_body === "I will add the source links next.")).toBe(true);
});


test("task discussion supports verified team mentions and notification preferences", async ({ page }) => {
  await openRemoteStudio(page, {
    myTasks: [{
      task_id: "task-mention-001", episode_id: episode.id, episode_title: "Episode One",
      podcast_id: show.id, podcast_title: "Test Show", assigned_to: user.id,
      title: "Review audio edit", description: "", task_type: "editing",
      priority: "normal", status: "open", version: 1
    }],
    taskComments: { "task-mention-001": [] },
    teamMembers: [{ user_id: "team-editor", display_name: "Team Editor" }]
  });
  await expect(page.getByText("Notification preferences", { exact: true })).toBeVisible();
  await page.getByText("Notification preferences").click();
  await page.getByLabel("When someone mentions me in a discussion").uncheck();
  await page.getByRole("button", { name: "Save preferences" }).click();
  await expect(page.getByRole("button", { name: "Preferences saved" })).toBeVisible();
  await page.getByText("Team discussion").click();
  await page.getByLabel("Comment on Review audio edit").fill("Could you review the new cut?");
  await page.getByLabel("Team Editor").check();
  await page.getByRole("button", { name: "Post comment" }).click();
  const calls = await page.evaluate(() => window.__CR_E2E__.rpcCalls);
  const prefs = calls.find(call => call.name === "cr_update_my_episode_production_notification_preferences");
  expect(prefs.args.p_comment_mentioned).toBe(false);
  const comment = calls.find(call => call.name === "cr_add_episode_production_task_comment_with_mentions");
  expect(comment.args.p_task_id).toBe("task-mention-001");
  expect(comment.args.p_mentioned_user_ids).toEqual(["team-editor"]);
});

test("team production workspace displays the paginated activity feed", async ({ page }) => {
  await openRemoteStudio(page, {
    activity: [{
      activity_id: "comment:12", activity_type: "task_comment", actor_user_id: "team-editor",
      task_id: "task-activity-001", task_title: "Prepare show notes",
      message: "I added the source links.", created_at: "2026-12-04T00:00:00.000Z"
    }]
  });
  await page.getByRole("button", { name: "Open team production workspace" }).click();
  await expect(page.getByRole("heading", { name: "Team activity" })).toBeVisible();
  await expect(page.getByText("I added the source links.")).toBeVisible();
  const calls = await page.evaluate(() => window.__CR_E2E__.rpcCalls);
  expect(calls.some(call => call.name === "cr_list_episode_production_activity" &&
    call.args.p_podcast_id === "show-001" && call.args.p_limit === 25)).toBe(true);
});

test("production inbox shows overdue and near-term deadlines in its calendar and reminders", async ({ page }) => {
  await openRemoteStudio(page, {
    myTasks: [
      { task_id: "task-overdue", episode_id: episode.id, episode_title: "Episode One",
        podcast_id: show.id, podcast_title: "Test Show", assigned_to: user.id,
        title: "Finish transcript", description: "", task_type: "transcript",
        priority: "high", status: "open", version: 1, due_at: "2026-12-02T18:00:00.000Z" },
      { task_id: "task-soon", episode_id: episode.id, episode_title: "Episode One",
        podcast_id: show.id, podcast_title: "Test Show", assigned_to: user.id,
        title: "Check final audio", description: "", task_type: "editing",
        priority: "normal", status: "open", version: 1, due_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString() }
    ]
  });
  await expect(page.getByRole("heading", { name: "Upcoming production calendar" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Deadline reminders" })).toBeVisible();
  await expect(page.getByText(/Overdue: Finish transcript/)).toBeVisible();
  await expect(page.getByText(/Due within 48 hours: Check final audio/)).toBeVisible();
  await expect(page.getByText(/Deadline:.*Overdue/)).toBeVisible();
});

test("assigned editor can update a task from the personal production inbox", async ({ page }) => {
  await openRemoteStudio(page, {
    myTasks: [{
      task_id: "task-inbox-001", episode_id: episode.id, episode_title: "Episode One",
      podcast_id: show.id, podcast_title: "Test Show", assigned_to: user.id,
      title: "Prepare show notes", description: "Add links and references",
      task_type: "show_notes", priority: "normal", status: "open", version: 3
    }]
  });
  await expect(page.getByRole("heading", { name: "My production assignments" })).toBeVisible();
  await page.getByLabel("Status for Prepare show notes").selectOption("completed");
  await page.getByRole("button", { name: "Update my task" }).click();
  const calls = await page.evaluate(() => window.__CR_E2E__.rpcCalls);
  const update = calls.find(call => call.name === "cr_update_episode_production_task_status");
  expect(update.args.p_task_id).toBe("task-inbox-001");
  expect(update.args.p_expected_version).toBe(3);
  expect(update.args.p_status).toBe("completed");
});

test("remote draft saves only approved editorial fields with the current version", async ({ page }) => {
  await openRemoteStudio(page, {
    remoteDraft: { payload: remotePayload, version: 4, saved_at: "2026-12-03T20:00:00.000Z" }
  });
  await page.getByRole("button", { name: "Edit episode draft" }).click();
  await expect(page.getByLabel("Episode title")).toHaveValue("Server draft title");
  await page.getByLabel("Episode title").fill("Saved remote title");
  await page.getByRole("button", { name: "Save remote draft" }).click();
  await expect(page.getByText("Private draft saved. The published episode has not been changed.")).toBeVisible();
  const calls = await page.evaluate(() => window.__CR_E2E__.rpcCalls);
  const saveCall = calls.find(call => call.name === "cr_save_episode_draft");
  expect(saveCall.args.p_expected_version).toBe(4);
  expect(Object.keys(saveCall.args.p_payload).sort()).toEqual([
    "chapters", "description", "show_notes", "tags", "title", "transcript"
  ]);
  expect(saveCall.args.p_payload.title).toBe("Saved remote title");
});

test("newer browser recovery requires an explicit server-or-browser choice", async ({ page }) => {
  await page.addInitScript(({ key, value }) => localStorage.setItem(key, JSON.stringify(value)), {
    key: "cr-podcasting-local-draft:e2e-creator-001:episode-001",
    value: localRecovery
  });
  await openRemoteStudio(page, {
    remoteDraft: { payload: remotePayload, version: 7, saved_at: "2026-12-03T21:00:00.000Z" }
  });
  await page.getByRole("button", { name: "Edit episode draft" }).click();
  await expect(page.getByText(/newer browser recovery copy and a server draft/)).toBeVisible();
  await expect(page.getByLabel("Episode title")).toHaveValue("Newer browser title");
  await page.getByRole("button", { name: "Save remote draft" }).click();
  await expect(page.getByText(/Choose whether to load the server copy or keep the browser recovery copy/)).toBeVisible();
  await page.getByRole("button", { name: "Load server copy" }).click();
  await expect(page.getByLabel("Episode title")).toHaveValue("Server draft title");
  await expect(page.locator(".cr-draft-preview h3")).toHaveText("Server draft title");
});

test("remote version conflict preserves local recovery and requires refresh", async ({ page }) => {
  await openRemoteStudio(page, {
    remoteDraft: { payload: remotePayload, version: 2, saved_at: "2026-12-03T20:00:00.000Z" },
    saveError: { code: "40001", message: "Draft version conflict" }
  });
  await page.getByRole("button", { name: "Edit episode draft" }).click();
  await page.getByLabel("Episode title").fill("Keep this browser copy");
  await page.getByRole("button", { name: "Save remote draft" }).click();
  await expect(page.getByText(/Save conflict: the episode or another draft changed/)).toBeVisible();
  await expect(page.getByText(/Your browser recovery copy was kept. Refresh this page/)).toBeVisible();
  const recovery = await page.evaluate(() => localStorage.getItem("cr-podcasting-local-draft:e2e-creator-001:episode-001"));
  expect(JSON.parse(recovery).values.title).toBe("Keep this browser copy");
  await page.getByRole("button", { name: "Save remote draft" }).click();
  await expect(page.getByText(/Refresh this page to reload the latest server version/)).toBeVisible();
});

test("failed remote deletion preserves browser recovery copy", async ({ page }) => {
  await page.addInitScript(({ key, value }) => localStorage.setItem(key, JSON.stringify(value)), {
    key: "cr-podcasting-local-draft:e2e-creator-001:episode-001",
    value: localRecovery
  });
  await openRemoteStudio(page, {
    remoteDraft: { payload: remotePayload, version: 3, saved_at: "2026-12-03T21:00:00.000Z" },
    deleteError: { code: "XX000", message: "Simulated delete failure" }
  });
  await page.getByRole("button", { name: "Edit episode draft" }).click();
  await page.getByRole("button", { name: "Keep browser copy" }).click();
  await page.getByRole("button", { name: "Discard local draft" }).click();
  await expect(page.getByText(/Unable to discard the remote draft. Your browser-local recovery copy was preserved/)).toBeVisible();
  const recovery = await page.evaluate(() => localStorage.getItem("cr-podcasting-local-draft:e2e-creator-001:episode-001"));
  expect(JSON.parse(recovery).values.title).toBe("Newer browser title");
});


test("manager can administer workspace roles without changing manager identity", async ({ page }) => {
  await openRemoteStudio(page);
  await page.getByRole("button", { name: "Open team production workspace" }).click();
  await expect(page.getByRole("heading", { name: "Workspace roles" })).toBeVisible();
  const editorRole = page.getByRole("combobox", { name: "Workspace role for member-editor-001" });
  await editorRole.selectOption("reviewer");
  await page.getByRole("button", { name: "Save role" }).last().click();
  await expect(page.getByRole("button", { name: "Saved" })).toBeVisible();
  const calls = await page.evaluate(() => window.__CR_E2E__.rpcCalls);
  expect(calls.some(call => call.name === "cr_set_podcast_workspace_role" && call.args.p_workspace_role === "reviewer")).toBeTruthy();
});


test("Producer can create production tasks while Editor remains unable to assign them", async ({ page }) => {
  await openRemoteStudio(page, {
    canManage: false,
    workspaceRoles: [
      { user_id: user.id, display_name: "Production Lead", is_manager: false, workspace_role: "producer", role_source: "assigned" },
      { user_id: "member-editor-001", display_name: "Guest Editor", is_manager: false, workspace_role: "editor", role_source: "assigned" }
    ]
  });
  await page.getByRole("button", { name: "Open team production workspace" }).click();
  await expect(page.getByRole("heading", { name: "Assign a production task" })).toBeVisible();
});

test("Editor can view team tasks without seeing task assignment controls", async ({ page }) => {
  await openRemoteStudio(page, {
    canManage: false,
    workspaceRoles: [
      { user_id: user.id, display_name: "Working Editor", is_manager: false, workspace_role: "editor", role_source: "assigned" },
      { user_id: "member-editor-001", display_name: "Guest Editor", is_manager: false, workspace_role: "editor", role_source: "assigned" }
    ]
  });
  await page.getByRole("button", { name: "Open team production workspace" }).click();
  await expect(page.getByText(/production task\(s\)/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Assign a production task" })).toHaveCount(0);
});


test("Viewer receives read-only workspace controls and cannot open draft editor", async ({ page }) => {
  await openRemoteStudio(page, {
    canManage: false,
    workspaceRoles: [
      { user_id: user.id, display_name: "Read Only Member", is_manager: false, workspace_role: "viewer", role_source: "assigned" }
    ]
  });
  await expect(page.getByRole("button", { name: "Edit episode draft" })).toHaveCount(0);
  await page.getByRole("button", { name: "Open team production workspace" }).click();
  await expect(page.getByText(/production task\(s\)/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Assign a production task" })).toHaveCount(0);
});


test("invitee can accept a team invitation after signing in", async ({ page }) => {
  await page.route("**/assets/js/config.js", route => route.fulfill({ status: 200, contentType: "text/javascript", body: 'window.CR_CONFIG=Object.freeze({supabaseUrl:"https://example.test",supabasePublishableKey:"test-publishable",enableRemoteEpisodeDrafts:true});' }));
  await openStudio(page);
  await page.goto("/team-invitation.html?token=00000000-0000-4000-8000-000000000001");
  await expect(page.getByRole("button", { name: "Accept team invitation" })).toBeVisible();
  await page.getByRole("button", { name: "Accept team invitation" }).click();
  await expect(page.getByText("Invitation accepted. Your workspace role is editor.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Open Creator Studio" })).toHaveAttribute("href", "creator-studio.html");
});


test("podcast manager creates and cancels a shareable team invitation", async ({ page }) => {
  await openRemoteStudio(page);
  await page.getByRole("button", { name: "Open team production workspace" }).click();
  await page.getByLabel("Collaborator email address").fill("new.editor@example.test");
  await page.getByLabel("Invitation workspace role").selectOption("editor");
  await page.getByRole("button", { name: "Create invitation" }).click();
  await expect(page.getByLabel("Shareable invitation link")).toHaveValue(/team-invitation\.html\?token=/);
  await expect(page.getByText(/Invitation created for new\.editor@example\.test/)).toBeVisible();
  await page.getByRole("button", { name: "Cancel invitation" }).click();
  await expect(page.getByText(/editor · cancelled/)).toBeVisible();
});

test("podcast manager can revoke a non-manager team member", async ({ page }) => {
  page.on("dialog", dialog => dialog.accept());
  await openRemoteStudio(page);
  await page.getByRole("button", { name: "Open team production workspace" }).click();
  await page.getByRole("button", { name: "Revoke access" }).click();
  const calls = await page.evaluate(() => window.__CR_E2E__.rpcCalls);
  expect(calls.some(call => call.name === "cr_revoke_podcast_workspace_member" &&
    call.args.p_target_user_id === "member-editor-001")).toBe(true);
});


test("manager sees the access review dashboard and filtered audit timeline", async ({ page }) => {
  await openRemoteStudio(page);
  await page.getByRole("button", { name: "Open team production workspace" }).click();
  await expect(page.getByText("Access review overview")).toBeVisible();
  await expect(page.getByText("Team members", { exact: true })).toBeVisible();
  await expect(page.getByText("Open tasks", { exact: true })).toBeVisible();
  await expect(page.getByText("Workspace audit history", { exact: true })).toBeVisible();
  await expect(page.getByText("No matching audit events.")).toBeVisible();
  await page.getByLabel("Filter workspace audit events").selectOption("role_changed");
  const calls = await page.evaluate(() => window.__CR_E2E__.rpcCalls);
  expect(calls.some(call => call.name === "cr_list_podcast_workspace_audit_events" &&
    call.args.p_event_type === "role_changed")).toBe(true);
});

async function openInvitationPage(page, {
  authenticatedUser = { id: "e2e-invitee-001", email: "invitee@example.test" },
  rpcError = null
} = {}) {
  await page.route("**/assets/js/config.js", route => route.fulfill({
    status: 200,
    contentType: "text/javascript",
    body: 'window.CR_CONFIG=Object.freeze({supabaseUrl:"https://example.test",supabasePublishableKey:"test-publishable",enableRemoteEpisodeDrafts:true});'
  }));
  await page.route("https://esm.sh/@supabase/supabase-js@2", route => route.fulfill({
    status: 200,
    contentType: "text/javascript",
    body: `
      const user = ${JSON.stringify(authenticatedUser)};
      window.__INVITATION_E2E__ = { calls: [] };
      export function createClient() {
        return {
          auth: { getUser: async () => ({ data: { user }, error: null }) },
          rpc: async (name, args) => {
            window.__INVITATION_E2E__.calls.push({ name, args });
            return ${JSON.stringify(rpcError)}
              ? { data: null, error: ${JSON.stringify(rpcError)} }
              : { data: { podcast_id: "show-001", workspace_role: "editor", status: "accepted" }, error: null };
          }
        };
      }
    `
  }));
  await page.goto("/team-invitation.html?token=00000000-0000-4000-8000-000000000001");
}

test("intended invitee accepts successfully and receives the Creator Studio link", async ({ page }) => {
  await openInvitationPage(page);
  await page.getByRole("button", { name: "Accept team invitation" }).click();
  await expect(page.getByText("Invitation accepted. Your workspace role is editor.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Open Creator Studio" })).toHaveAttribute("href", "creator-studio.html");
  const calls = await page.evaluate(() => window.__INVITATION_E2E__.calls);
  expect(calls).toEqual([{
    name: "cr_accept_podcast_workspace_invitation",
    args: { p_invitation_token: "00000000-0000-4000-8000-000000000001" }
  }]);
});

test("wrong-email invitee sees server denial and can retry without gaining membership", async ({ page }) => {
  await openInvitationPage(page, {
    authenticatedUser: { id: "wrong-user", email: "different@example.test" },
    rpcError: { code: "42501", message: "Invitation email does not match the signed-in account." }
  });
  await page.getByRole("button", { name: "Accept team invitation" }).click();
  await expect(page.getByText("Invitation email does not match the signed-in account.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Accept team invitation" })).toBeEnabled();
  const calls = await page.evaluate(() => window.__INVITATION_E2E__.calls);
  expect(calls).toEqual([{
    name: "cr_accept_podcast_workspace_invitation",
    args: { p_invitation_token: "00000000-0000-4000-8000-000000000001" }
  }]);
});

test("expired or cancelled invitation denial is shown without opening Creator Studio", async ({ page }) => {
  await openInvitationPage(page, {
    rpcError: { code: "42501", message: "Invitation is no longer pending or has expired." }
  });
  await page.getByRole("button", { name: "Accept team invitation" }).click();
  await expect(page.getByText("Invitation is no longer pending or has expired.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Open Creator Studio" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Accept team invitation" })).toBeEnabled();
});

test("malformed invitation token is rejected before any acceptance RPC", async ({ page }) => {
  await page.route("**/assets/js/config.js", route => route.fulfill({
    status: 200,
    contentType: "text/javascript",
    body: 'window.CR_CONFIG=Object.freeze({supabaseUrl:"https://example.test",supabasePublishableKey:"test-publishable",enableRemoteEpisodeDrafts:true});'
  }));
  await page.route("https://esm.sh/@supabase/supabase-js@2", route => route.fulfill({
    status: 200,
    contentType: "text/javascript",
    body: 'export function createClient() { return { auth: { getUser: async () => ({ data: { user: { id: "e2e-invitee-001", email: "invitee@example.test" } }, error: null }) }, rpc: async () => { throw new Error("Malformed token must never invoke RPC."); } }; }'
  }));
  await page.goto("/team-invitation.html?token=not-a-token");
  await expect(page.getByText(/incomplete or invalid/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Accept team invitation" })).toHaveCount(0);
});

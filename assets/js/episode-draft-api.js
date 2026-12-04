import { supabase } from "./supabase-client.js";
import { validateEpisodeDraftPayload } from "./episode-draft-validation.js";

const enabled = () => window.CR_CONFIG?.enableRemoteEpisodeDrafts === true;

export function remoteEpisodeDraftsEnabled() {
  return enabled();
}

function assertEnabled() {
  if (!enabled()) throw new Error("Remote episode drafts are disabled until the reviewed database migration is deployed.");
}

export async function loadRemoteEpisodeDraft(episodeId) {
  assertEnabled();
  const { data, error } = await supabase.rpc("cr_get_episode_draft", { p_episode_id: episodeId });
  if (error) throw error;
  return data || null;
}

export async function saveRemoteEpisodeDraft({ episodeId, payload, baseEpisodeUpdatedAt, expectedVersion }) {
  assertEnabled();
  const validationError = validateEpisodeDraftPayload(payload);
  if (validationError) throw new Error(validationError);
  const { data, error } = await supabase.rpc("cr_save_episode_draft", {
    p_episode_id: episodeId,
    p_payload: payload,
    p_base_episode_updated_at: baseEpisodeUpdatedAt,
    p_expected_version: expectedVersion
  });
  if (error) throw error;
  return data;
}

export async function rebaseRemoteEpisodeDraft({ episodeId, expectedVersion, expectedBaseEpisodeUpdatedAt }) {
  assertEnabled();
  const { data, error } = await supabase.rpc("cr_rebase_episode_draft", {
    p_episode_id: episodeId,
    p_expected_version: expectedVersion,
    p_expected_base_episode_updated_at: expectedBaseEpisodeUpdatedAt
  });
  if (error) throw error;
  return data;
}

export async function listRemoteEpisodeDraftVersions(episodeId) {
  assertEnabled();
  const { data, error } = await supabase.rpc("cr_list_episode_draft_versions", {
    p_episode_id: episodeId
  });
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}

export async function restoreRemoteEpisodeDraftVersion({
  episodeId, sourceVersion, expectedVersion, baseEpisodeUpdatedAt
}) {
  assertEnabled();
  const { data, error } = await supabase.rpc("cr_restore_episode_draft_version", {
    p_episode_id: episodeId,
    p_source_version: sourceVersion,
    p_expected_version: expectedVersion,
    p_base_episode_updated_at: baseEpisodeUpdatedAt
  });
  if (error) throw error;
  return data;
}

export async function listEpisodeDraftReviewers(episodeId) {
  assertEnabled();
  const { data, error } = await supabase.rpc("cr_list_episode_draft_reviewers", {
    p_episode_id: episodeId
  });
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}

export async function requestEpisodeDraftReview({ episodeId, reviewerUserId, expectedVersion }) {
  assertEnabled();
  const { data, error } = await supabase.rpc("cr_request_episode_draft_review", {
    p_episode_id: episodeId,
    p_reviewer_user_id: reviewerUserId,
    p_expected_version: expectedVersion
  });
  if (error) throw error;
  return data;
}

export async function listEpisodeDraftReviews(episodeId) {
  assertEnabled();
  const { data, error } = await supabase.rpc("cr_list_episode_draft_reviews", {
    p_episode_id: episodeId
  });
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}

export async function listMyEpisodeDraftReviews() {
  assertEnabled();
  const { data, error } = await supabase.rpc("cr_list_my_episode_draft_reviews");
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}

export async function addEpisodeDraftReviewComment(reviewId, body) {
  assertEnabled();
  const { data, error } = await supabase.rpc("cr_add_episode_draft_review_comment", {
    p_review_id: reviewId,
    p_body: body
  });
  if (error) throw error;
  return data;
}

export async function decideEpisodeDraftReview({ reviewId, decision, note = null }) {
  assertEnabled();
  const { data, error } = await supabase.rpc("cr_decide_episode_draft_review", {
    p_review_id: reviewId,
    p_decision: decision,
    p_note: note
  });
  if (error) throw error;
  return data;
}

export async function cancelEpisodeDraftReview(reviewId) {
  assertEnabled();
  const { data, error } = await supabase.rpc("cr_cancel_episode_draft_review", {
    p_review_id: reviewId
  });
  if (error) throw error;
  return data;
}

export async function listEpisodeProductionTasks(episodeId) {
  assertEnabled();
  const { data, error } = await supabase.rpc("cr_list_episode_production_tasks", {
    p_episode_id: episodeId
  });
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}

export async function listMyEpisodeProductionTasks() {
  assertEnabled();
  const { data, error } = await supabase.rpc("cr_list_my_episode_production_tasks");
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}

export async function createEpisodeProductionTask({
  episodeId, assignedTo, title, description = "", taskType = "editorial",
  priority = "normal", dueAt = null, sourceReviewId = null
}) {
  assertEnabled();
  const { data, error } = await supabase.rpc("cr_create_episode_production_task", {
    p_episode_id: episodeId,
    p_assigned_to: assignedTo,
    p_title: title,
    p_description: description,
    p_task_type: taskType,
    p_priority: priority,
    p_due_at: dueAt,
    p_source_review_id: sourceReviewId
  });
  if (error) throw error;
  return data;
}

export async function updateEpisodeProductionTaskStatus({ taskId, expectedVersion, status }) {
  assertEnabled();
  const { data, error } = await supabase.rpc("cr_update_episode_production_task_status", {
    p_task_id: taskId,
    p_expected_version: expectedVersion,
    p_status: status
  });
  if (error) throw error;
  return data;
}

export async function reassignEpisodeProductionTask({ taskId, expectedVersion, assignedTo }) {
  assertEnabled();
  const { data, error } = await supabase.rpc("cr_reassign_episode_production_task", {
    p_task_id: taskId,
    p_expected_version: expectedVersion,
    p_assigned_to: assignedTo
  });
  if (error) throw error;
  return data;
}

export async function deleteRemoteEpisodeDraft(episodeId) {
  assertEnabled();
  const { error } = await supabase.rpc("cr_delete_episode_draft", { p_episode_id: episodeId });
  if (error) throw error;
  return true;
}

export async function listEpisodeProductionTaskComments(taskId) {
  assertEnabled();
  const { data, error } = await supabase.rpc("cr_list_episode_production_task_comments", { p_task_id: taskId });
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}

export async function addEpisodeProductionTaskComment(taskId, body) {
  assertEnabled();
  const { data, error } = await supabase.rpc("cr_add_episode_production_task_comment", {
    p_task_id: taskId, p_body: body
  });
  if (error) throw error;
  return data;
}

export async function listMyEpisodeProductionNotifications() {
  assertEnabled();
  const { data, error } = await supabase.rpc("cr_list_my_episode_production_notifications");
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}

export async function markEpisodeProductionNotificationRead(notificationId) {
  assertEnabled();
  const { data, error } = await supabase.rpc("cr_mark_episode_production_notification_read", {
    p_notification_id: notificationId
  });
  if (error) throw error;
  return data;
}

export async function listEpisodeProductionTaskMembers(taskId) {
  assertEnabled();
  const { data, error } = await supabase.rpc("cr_list_episode_production_task_members", {
    p_task_id: taskId
  });
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}

export async function listEpisodeProductionActivity(podcastId, cursor = null, limit = 25) {
  assertEnabled();
  const { data, error } = await supabase.rpc("cr_list_episode_production_activity", {
    p_podcast_id: podcastId,
    p_before_created_at: cursor?.created_at || null,
    p_before_activity_id: cursor?.activity_id || null,
    p_limit: limit
  });
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}

export async function getMyEpisodeProductionNotificationPreferences() {
  assertEnabled();
  const { data, error } = await supabase.rpc("cr_get_my_episode_production_notification_preferences");
  if (error) throw error;
  return data || {};
}

export async function updateMyEpisodeProductionNotificationPreferences(preferences) {
  assertEnabled();
  const { data, error } = await supabase.rpc("cr_update_my_episode_production_notification_preferences", {
    p_task_assigned: Boolean(preferences.task_assigned),
    p_task_reassigned: Boolean(preferences.task_reassigned),
    p_status_changed: Boolean(preferences.status_changed),
    p_comment_mentioned: Boolean(preferences.comment_mentioned)
  });
  if (error) throw error;
  return data || {};
}

export async function addEpisodeProductionTaskCommentWithMentions(taskId, body, mentionedUserIds = []) {
  assertEnabled();
  const { data, error } = await supabase.rpc("cr_add_episode_production_task_comment_with_mentions", {
    p_task_id: taskId,
    p_body: body,
    p_mentioned_user_ids: mentionedUserIds
  });
  if (error) throw error;
  return data;
}

export async function listEpisodeProductionTaskCommentsWithMentions(taskId) {
  assertEnabled();
  const { data, error } = await supabase.rpc("cr_list_episode_production_task_comments_with_mentions", {
    p_task_id: taskId
  });
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}


export async function listPodcastWorkspaceRoles(podcastId) {
  assertEnabled();
  const { data, error } = await supabase.rpc("cr_list_podcast_workspace_roles", {
    p_podcast_id: podcastId
  });
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}

export async function setPodcastWorkspaceRole(podcastId, userId, workspaceRole) {
  assertEnabled();
  const { data, error } = await supabase.rpc("cr_set_podcast_workspace_role", {
    p_podcast_id: podcastId,
    p_target_user_id: userId,
    p_workspace_role: workspaceRole
  });
  if (error) throw error;
  return data || {};
}


export async function createPodcastWorkspaceInvitation(podcastId, email, workspaceRole) {
  assertEnabled();
  const { data, error } = await supabase.rpc("cr_create_podcast_workspace_invitation", {
    p_podcast_id: podcastId, p_email: email, p_workspace_role: workspaceRole
  });
  if (error) throw error;
  return data || {};
}

export async function listPodcastWorkspaceInvitations(podcastId) {
  assertEnabled();
  const { data, error } = await supabase.rpc("cr_list_podcast_workspace_invitations", {
    p_podcast_id: podcastId
  });
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}

export async function cancelPodcastWorkspaceInvitation(podcastId, invitationId) {
  assertEnabled();
  const { data, error } = await supabase.rpc("cr_cancel_podcast_workspace_invitation", {
    p_podcast_id: podcastId, p_invitation_id: invitationId
  });
  if (error) throw error;
  return data || {};
}

export async function acceptPodcastWorkspaceInvitation(token) {
  assertEnabled();
  const { data, error } = await supabase.rpc("cr_accept_podcast_workspace_invitation", {
    p_invitation_token: token
  });
  if (error) throw error;
  return data || {};
}

export async function revokePodcastWorkspaceMember(podcastId, userId) {
  assertEnabled();
  const { data, error } = await supabase.rpc("cr_revoke_podcast_workspace_member", {
    p_podcast_id: podcastId, p_target_user_id: userId
  });
  if (error) throw error;
  return data || {};
}


export async function listPodcastWorkspaceAuditEvents(podcastId, {
  beforeCreatedAt = null, beforeEventKey = null, eventType = null, limit = 25
} = {}) {
  assertEnabled();
  const { data, error } = await supabase.rpc("cr_list_podcast_workspace_audit_events", {
    p_podcast_id: podcastId,
    p_before_created_at: beforeCreatedAt,
    p_before_event_key: beforeEventKey,
    p_event_type: eventType,
    p_limit: limit
  });
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}

export async function getPodcastWorkspaceAccessReview(podcastId) {
  assertEnabled();
  const { data, error } = await supabase.rpc("cr_get_podcast_workspace_access_review", {
    p_podcast_id: podcastId
  });
  if (error) throw error;
  return data || {};
}

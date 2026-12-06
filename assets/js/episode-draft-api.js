import { supabase } from "./supabase-client.js";

/*
 * Remote draft RPCs are intentionally feature-gated. A read-only project
 * inspection found no cr_get_episode_draft / cr_save_episode_draft /
 * cr_delete_episode_draft functions, so this flag must remain false until
 * those server contracts are designed, deployed, and security-reviewed.
 */
export function remoteEpisodeDraftsEnabled() {
  return window.CROWRULES_CONFIG?.enableRemoteEpisodeDrafts === true;
}

export async function loadRemoteEpisodeDraft(episodeId) {
  if (!remoteEpisodeDraftsEnabled()) throw new Error("Remote episode drafts are disabled.");
  const { data, error } = await supabase.rpc("cr_get_episode_draft", { p_episode_id: episodeId });
  if (error) throw error;
  return data;
}

export async function saveRemoteEpisodeDraft({ episodeId, payload, baseEpisodeUpdatedAt, expectedVersion }) {
  if (!remoteEpisodeDraftsEnabled()) throw new Error("Remote episode drafts are disabled.");
  const { data, error } = await supabase.rpc("cr_save_episode_draft", {
    p_episode_id: episodeId,
    p_payload: payload,
    p_base_episode_updated_at: baseEpisodeUpdatedAt,
    p_expected_version: expectedVersion
  });
  if (error) throw error;
  return data;
}

export async function deleteRemoteEpisodeDraft(episodeId) {
  if (!remoteEpisodeDraftsEnabled()) throw new Error("Remote episode drafts are disabled.");
  const { data, error } = await supabase.rpc("cr_delete_episode_draft", { p_episode_id: episodeId });
  if (error) throw error;
  return data;
}

import { supabase } from "./supabase-client.js";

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
  const allowed = ["title", "description", "show_notes", "transcript", "tags", "chapters"];
  if (!payload || Object.keys(payload).length !== allowed.length || allowed.some((key) => !(key in payload))) {
    throw new Error("Draft payload must contain exactly the six approved editorial fields.");
  }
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
  assertEnabled();
  const { error } = await supabase.rpc("cr_delete_episode_draft", { p_episode_id: episodeId });
  if (error) throw error;
  return true;
}

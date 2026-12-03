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

export async function deleteRemoteEpisodeDraft(episodeId) {
  assertEnabled();
  const { error } = await supabase.rpc("cr_delete_episode_draft", { p_episode_id: episodeId });
  if (error) throw error;
  return true;
}

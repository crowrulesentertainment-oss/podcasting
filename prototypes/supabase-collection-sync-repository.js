/**
 * User-scoped Supabase repository adapter seam.
 *
 * createUserClient(accessToken) MUST create a fresh Supabase client using the
 * project's publishable key and the supplied user's Authorization bearer
 * token. It MUST NOT use a secret/service-role key or reuse a privileged
 * singleton. invokeOperation performs the reviewed RPC/query on that client.
 *
 * Keeping client construction injected makes this module testable without a
 * live Supabase project or secrets.
 */
export function createSupabaseCollectionSyncRepository({
  createUserClient,
  invokeOperation,
}) {
  if (typeof createUserClient !== "function" || typeof invokeOperation !== "function") {
    throw new TypeError("User-scoped client and operation adapters are required");
  }

  return Object.freeze({
    async applyOperation({ principalId, accessToken, request }) {
      if (typeof principalId !== "string" || !principalId ||
          typeof accessToken !== "string" || !accessToken ||
          !request || typeof request !== "object" || Array.isArray(request)) {
        return { status: "invalid" };
      }

      // A fresh client per request binds PostgREST/RPC calls to this user's JWT.
      let client;
      try {
        client = await createUserClient(accessToken);
      } catch {
        return { status: "retryable", code: "user_client_unavailable" };
      }
      if (!client || typeof client !== "object") {
        return { status: "retryable", code: "user_client_unavailable" };
      }

      let result;
      try {
        result = await invokeOperation({ client, request });
      } catch {
        return { status: "retryable", code: "database_unavailable" };
      }

      if (!result || typeof result !== "object") {
        return { status: "retryable", code: "invalid_database_response" };
      }
      if (result.error) {
        const code = result.error.code;
        if (code === "revision_conflict") {
          return { status: "conflict", current: result.error.current, reason: "revision_mismatch" };
        }
        if (code === "collection_unavailable" || code === "not_found") return { status: "not_found" };
        if (code === "collection_deleted") return { status: "deleted" };
        if (code === "idempotency_mismatch") return { status: "idempotency_mismatch" };
        if (code === "invalid_operation") return { status: "invalid" };
        return { status: "retryable", code: "database_unavailable" };
      }

      const data = result.data;
      if (!data || typeof data !== "object" || typeof data.status !== "string") {
        return { status: "retryable", code: "invalid_database_response" };
      }
      if (data.status === "acknowledged" && Number.isSafeInteger(data.revision) && data.revision >= 0) {
        return { status: "acknowledged", revision: data.revision, serverTime: data.serverTime ?? null };
      }
      if (data.status === "conflict" && data.current && typeof data.current === "object") {
        return { status: "conflict", current: data.current, reason: data.reason ?? "revision_mismatch" };
      }
      if (data.status === "not_found" || data.status === "deleted" || data.status === "invalid" || data.status === "idempotency_mismatch") {
        return data;
      }
      return { status: "retryable", code: "invalid_database_response" };
    },
  });
}

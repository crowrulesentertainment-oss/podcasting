import { assertEquals, assertRejects } from "jsr:@std/assert";
import { createSupabaseAuthVerifier } from "../../prototypes/supabase-auth-verifier.js";

const issuer = "https://example-project.supabase.co/auth/v1";
const userId = "123e4567-e89b-42d3-a456-426614174000";
const now = 1_800_000_000;

/** @param {Record<string, unknown>} [overrides] */
function claims(overrides = {}) {
  return {
    iss: issuer,
    aud: "authenticated",
    exp: now + 300,
    iat: now - 30,
    sub: userId,
    role: "authenticated",
    is_anonymous: false,
    user_metadata: { role: "admin", user_id: "forged-user" },
    ...overrides,
  };
}

/** @param {{result?: unknown, error?: Error, seen?: string[]}} [options] */
function fakeAuth({ result, error, seen } = {}) {
  return {
    async getClaims(token: string) {
      seen?.push(token);
      if (error) throw error;
      return result ?? { data: { claims: claims() }, error: null };
    },
  };
}

Deno.test("verifies through Supabase getClaims and returns only the verified subject", async () => {
  /** @type {string[]} */
  const seen = [];
  const verify = createSupabaseAuthVerifier({
    auth: fakeAuth({ seen }),
    expectedIssuer: issuer,
    now: () => now,
  });
  assertEquals(await verify("eyJhbGciOiJFUzI1NiJ9.payload.signature"), { id: userId });
  assertEquals(seen.length, 1);
});

Deno.test("rejects missing, malformed, oversized, and SDK-rejected tokens", async () => {
  const verify = createSupabaseAuthVerifier({
    auth: fakeAuth({ error: new Error("invalid signature") }),
    expectedIssuer: issuer,
    now: () => now,
  });
  await assertRejects(() => verify("short"));
  await assertRejects(() => verify("x".repeat(8193)));
  await assertRejects(() => verify("eyJhbGciOiJFUzI1NiJ9.payload.signature"));
});

Deno.test("rejects wrong issuer, audience, role, subject, and anonymous identities", async () => {
  const cases = [
    { iss: "https://attacker.example/auth/v1" },
    { aud: "anon" },
    { aud: ["anon"] },
    { role: "service_role" },
    { role: "anon" },
    { sub: "not-a-uuid" },
    { is_anonymous: true },
    { is_anonymous: undefined },
  ];
  for (const override of cases) {
    const verify = createSupabaseAuthVerifier({
      auth: fakeAuth({ result: { data: { claims: claims(override) }, error: null } }),
      expectedIssuer: issuer,
      now: () => now,
    });
    await assertRejects(() => verify("eyJhbGciOiJFUzI1NiJ9.payload.signature"));
  }
});

Deno.test("rejects expired tokens, future-issued tokens, and missing time claims", async () => {
  for (const override of [
    { exp: now },
    { exp: now - 1 },
    { iat: now + 31 },
    { exp: undefined },
    { iat: undefined },
  ]) {
    const verify = createSupabaseAuthVerifier({
      auth: fakeAuth({ result: { data: { claims: claims(override) }, error: null } }),
      expectedIssuer: issuer,
      now: () => now,
    });
    await assertRejects(() => verify("eyJhbGciOiJFUzI1NiJ9.payload.signature"));
  }
});

Deno.test("SDK signing-key/JWKS failures fail closed and no local fallback is attempted", async () => {
  let calls = 0;
  const auth = {
    async getClaims() {
      calls += 1;
      throw new Error("unknown kid / JWKS verification failed");
    },
  };
  const verify = createSupabaseAuthVerifier({ auth, expectedIssuer: issuer, now: () => now });
  await assertRejects(() => verify("eyJhbGciOiJFUzI1NiJ9.payload.signature"));
  assertEquals(calls, 1);
});

Deno.test("does not trust caller metadata or caller-supplied identity", async () => {
  const verify = createSupabaseAuthVerifier({
    auth: fakeAuth({ result: { data: { claims: claims() }, error: null } }),
    expectedIssuer: issuer,
    now: () => now,
  });
  const principal = await verify("eyJhbGciOiJFUzI1NiJ9.payload.signature");
  assertEquals(Object.keys(principal), ["id"]);
  assertEquals(principal.id, userId);
});

Deno.test("validates configuration and bounds clock skew", () => {
  for (const options of [
    { auth: {}, expectedIssuer: issuer },
    { auth: fakeAuth(), expectedIssuer: "http://insecure.example/auth/v1" },
    { auth: fakeAuth(), expectedIssuer: issuer, clockSkewSeconds: 121 },
  ]) {
    let thrown = false;
    try { createSupabaseAuthVerifier(options); } catch { thrown = true; }
    assertEquals(thrown, true);
  }
});

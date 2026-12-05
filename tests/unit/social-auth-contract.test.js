import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const login = read("../../login.html");
const signup = read("../../signup.html");
const auth = read("../../assets/js/auth-form.js");
const callback = read("../../assets/js/auth-callback.js");
const callbackPage = read("../../auth-callback.html");
const config = read("../../assets/js/config.js");

test("login and signup expose all four approved OAuth providers", () => {
  for (const html of [login, signup]) {
    for (const provider of ["discord", "twitch", "google", "azure"]) {
      assert.match(html, new RegExp('data-oauth-provider="' + provider + '"'));
    }
    assert.match(html, /Continue with Microsoft/);
  }
});

test("OAuth provider identifiers and scopes match Supabase Auth contracts", () => {
  assert.match(auth, /discord:\{label:"Discord",scopes:"identify email"\}/);
  assert.match(auth, /twitch:\{label:"Twitch",scopes:"user:read:email"\}/);
  assert.match(auth, /google:\{label:"Google",scopes:"openid email profile"\}/);
  assert.match(auth, /azure:\{label:"Microsoft",scopes:"email"\}/);
  assert.match(auth, /signInWithOAuth\(\{provider,options:\{redirectTo:callbackUrl\.toString\(\),scopes:config\.scopes\}\}\)/);
});

test("OAuth returns through a dedicated callback and only to a validated relative HTML path", () => {
  assert.match(auth, /new URL\("auth-callback\.html",location\.origin\)/);
  assert.match(auth, /!value\.startsWith\("\/"\)&&!value\.includes\("\.\."\)/);
  assert.match(callback, /!requested\.startsWith\("\/"\)&&!requested\.includes\("\.\."\)/);
  assert.match(callback, /location\.replace\(safeNext\)/);
  assert.match(callbackPage, /assets\/js\/auth-callback\.js/);
});

test("browser configuration contains no OAuth client secrets or privileged Supabase key", () => {
  assert.doesNotMatch(config, /clientSecret|client_secret|service_role|sb_secret_/i);
});

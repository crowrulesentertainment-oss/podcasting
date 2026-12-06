import { supabase } from "./supabase-client.js";

const form = document.querySelector("[data-auth-form]");
if (form) {
  const mode = form.dataset.authMode;
  const status = document.querySelector("[data-auth-status]");
  const submit = form.querySelector('button[type="submit"]');
  const say = (message, isError = false) => {
    if (!status) return;
    status.textContent = message;
    status.dataset.error = String(isError);
  };
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const email = String(form.elements.email.value || "").trim();
    const password = String(form.elements.password.value || "");
    if (!email || !password) { say("Enter your email and password.", true); return; }
    submit.disabled = true;
    submit.textContent = mode === "signup" ? "Creating account…" : "Signing in…";
    try {
      if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email, password,
          options: { emailRedirectTo: new URL("creator-studio.html", window.location.href).href }
        });
        if (error) throw error;
        if (data.session) window.location.assign("creator-studio.html");
        else say("Account request received. If email confirmation is enabled, check your inbox to finish setup.");
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        const next = new URLSearchParams(window.location.search).get("next");
        const safeNext = next && /^[a-z0-9/_-]+\\.html(?:#[\\w-]+)?$/i.test(next) ? next : "creator-studio.html";
        window.location.assign(safeNext);
      }
    } catch (error) {
      say(error?.message || "We could not complete that request. Please try again.", true);
    } finally {
      submit.disabled = false;
      submit.textContent = mode === "signup" ? "Create account" : "Sign in";
    }
  });
}
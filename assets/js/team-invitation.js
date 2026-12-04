import { supabase } from "./supabase-client.js";
import { acceptPodcastWorkspaceInvitation } from "./episode-draft-api.js";

const status = document.querySelector("[data-invitation-status]");
const action = document.querySelector("[data-invitation-action]");
const token = new URLSearchParams(window.location.search).get("token");

function showLink(label, href) {
  const link = document.createElement("a");
  link.className = "cr-button cr-button--primary";
  link.href = href;
  link.textContent = label;
  action.replaceChildren(link);
}
if (!token || !/^[0-9a-f-]{36}$/i.test(token)) {
  status.textContent = "This invitation link is incomplete or invalid. Ask the podcast owner for a new invitation.";
} else if (!supabase) {
  status.textContent = "Sign-in is temporarily unavailable. Please try again later.";
} else {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data?.user) {
    status.textContent = "Sign in with the same email address that received this invitation. The invitation can only be accepted by its intended account.";
    showLink("Sign in to accept", "login.html?next=" + encodeURIComponent("team-invitation.html?token=" + token));
  } else {
    status.textContent = `Signed in as ${data.user.email || "your CrowRules account"}. Accepting this invitation will add this account to the podcast team with its assigned role.`;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "cr-button cr-button--primary";
    button.textContent = "Accept team invitation";
    button.addEventListener("click", async () => {
      button.disabled = true;
      status.textContent = "Verifying invitation and adding your team membership…";
      try {
        const result = await acceptPodcastWorkspaceInvitation(token);
        status.textContent = `Invitation accepted. Your workspace role is ${result.workspace_role}.`;
        showLink("Open Creator Studio", "creator-studio.html");
      } catch (err) {
        status.textContent = err?.message || "This invitation could not be accepted. Check that you are signed in with the invited email address.";
        button.disabled = false;
      }
    });
    action.replaceChildren(button);
  }
}

;(function () {
  "use strict";
  var host = document.querySelector("[data-episode-detail]");
  function showError(message) {
    if (!host) return;
    var safe = String(message || "Unexpected startup error.").replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
    host.innerHTML = '<section class="panel" role="alert"><div class="eyebrow">CrowRules Podcasting</div><h1>Episode could not load</h1><p>' + safe + '</p><p class="muted">Your account and saved episodes have not been changed. Check your connection, then retry.</p><div class="actions"><button class="primary" type="button" id="cr-episode-retry">Retry loading</button><a class="btn secondary" href="../episodes/">Browse episodes</a><a class="btn secondary" href="../">Home</a></div></section>';
    var retry = document.getElementById("cr-episode-retry");
    if (retry) retry.addEventListener("click", function () { window.location.reload(); });
  }
  function loadScript(src, timeout) {
    return new Promise(function (resolve, reject) {
      var script = document.createElement("script");
      var settled = false;
      var timer = window.setTimeout(function () { finish(new Error("Timed out loading " + src.split("/").pop())); }, timeout || 12000);
      function finish(error) {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        script.onload = null;
        script.onerror = null;
        if (error) {
          if (script.parentNode) script.parentNode.removeChild(script);
          reject(error);
        } else resolve();
      }
      script.src = src;
      script.onload = function () { finish(); };
      script.onerror = function () { finish(new Error("Could not load " + src.split("/").pop())); };
      document.body.appendChild(script);
    });
  }
  function loadSupabase() {
    if (window.supabase && window.supabase.createClient) return Promise.resolve();
    return loadScript("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.js").then(function () {
      if (!window.supabase || !window.supabase.createClient) throw new Error("Supabase browser library did not initialize.");
    }).catch(function () {
      return loadScript("https://unpkg.com/@supabase/supabase-js@2/dist/umd/supabase.js").then(function () {
        if (!window.supabase || !window.supabase.createClient) throw new Error("Supabase browser library did not initialize.");
      });
    });
  }
  function start() {
    if (host) host.innerHTML = '<div class="cr-episode-loading" role="status"><span class="cr-episode-loading-mark">C</span><div><b>Connecting to CrowRules</b><small>Preparing your listening experience...</small></div></div>';
    loadSupabase()
      .then(function () { return loadScript("../assets/js/supabase-client.js?v=20261225-episode-bootstrap-fix2"); })
      .then(function () {
        if (!window.CRDB) throw new Error("The CrowRules database client did not initialize.");
        return loadScript("../assets/js/mynest.js?v=20261225-episode-bootstrap-fix2");
      })
      .then(function () { return loadScript("../assets/js/app.js?v=20261225-episode-bootstrap-fix2"); })
      .then(function () { return loadScript("../assets/js/episode-shell.js?v=20261225-episode-bootstrap-fix2"); })
      .then(function () { return loadScript("../assets/js/reviews.js?v=20261225-episode-bootstrap-fix2"); })
      .catch(function (error) {
        if (window.console && console.error) console.error("CrowRules episode startup failed:", error);
        showError(error && error.message ? error.message : "Unexpected startup error.");
      });
  }
  start();
}());

/* CrowRules Podcasting — Creator Studio startup */
(function () {
  'use strict';

  var host = document.querySelector('[data-studio]');
  var currentStage = 'Preparing Creator Studio';

  function escapeHtml(value) {
    return String(value).replace(/[&<>"]/g, function (character) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[character];
    });
  }

  function showError(message) {
    if (!host) return;
    host.innerHTML =
      '<section class="panel" role="alert">' +
        '<h2>Creator Studio could not start</h2>' +
        '<p><strong>Step:</strong> ' + escapeHtml(currentStage) + '</p>' +
        '<p>' + escapeHtml(message) + '</p>' +
        '<p>Check your connection, then try again. Your account and saved content have not been changed.</p>' +
        '<button class="primary" type="button" id="cr-studio-retry">Retry loading Studio</button>' +
      '</section>';
    var retryButton = document.getElementById('cr-studio-retry');
    if (retryButton) retryButton.addEventListener('click', function () { window.location.reload(); });
  }

  function loadScript(src, timeoutMs) {
    return new Promise(function (resolve, reject) {
      var script = document.createElement('script');
      var settled = false;
      var timer = window.setTimeout(function () {
        finish(new Error('Timed out loading ' + src.split('/').pop()));
      }, timeoutMs || 12000);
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
      script.onerror = function () { finish(new Error('Could not load ' + src.split('/').pop())); };
      document.body.appendChild(script);
    });
  }

  function loadRequired(src, label) {
    currentStage = label;
    return loadScript(src, 12000);
  }

  async function start() {
    try {
      if (!window.supabase) {
        currentStage = 'Loading Supabase library';
        try {
          await loadScript('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2', 12000);
        } catch (cdnError) {
          await loadScript('https://unpkg.com/@supabase/supabase-js@2/dist/umd/supabase.js', 12000);
        }
      }
      if (!window.supabase) throw new Error('The Supabase library did not initialize. Check whether your network or browser is blocking script CDNs.');

      if (!window.CRDB) {
        await loadRequired('../assets/js/supabase-client.js?v=20261230-bootstrap-repair2', 'Connecting the database client');
      }
      if (!window.CRDB) throw new Error('The CrowRules database client did not initialize.');

      if (!window.__CR_APP_INITIALIZED && document.readyState === 'loading') {
        currentStage = 'Waiting for the main application to initialize';
        await new Promise(function (resolve) {
          document.addEventListener('DOMContentLoaded', resolve, { once: true });
        });
      }
      if (!window.__CR_APP_INITIALIZED) {
        await loadRequired('../assets/js/app.js?v=20261230-oauth-handler-fix1', 'Loading the main podcasting application');
      }
      if (!window.__CR_APP_INITIALIZED) throw new Error('The main podcasting application did not initialize. Check the first red error in the browser console.');

      await loadRequired('../assets/js/studio-music-library.js?v=20261213-kaino4', 'Loading the music library');
      await loadRequired('../assets/js/studio-workspace.js?v=20261212-workspace1', 'Loading the creator workspace');
      await loadRequired('../assets/js/studio-v2.js?v=20261217-creatorstudio2', 'Loading Studio tools');
      await loadRequired('../assets/js/studio-v3.js?v=20261230-mutation-loop-fix1', 'Loading Studio dashboard enhancements');
      await loadRequired('../assets/js/studio-shell.js?v=20261230-bootstrap-repair2', 'Finishing the Creator Studio interface');
    } catch (error) {
      console.error('Creator Studio startup failed during "' + currentStage + '":', error);
      showError(error && error.message ? error.message : 'An unknown startup error occurred.');
    }
  }

  start();
}());

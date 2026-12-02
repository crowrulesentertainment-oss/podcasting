(() => {
  const pageSlug = (location.pathname.split("/").filter(Boolean).pop() || "index").replace(/\\.html?$/i, "").toLowerCase();
  document.body.classList.add("cr-page-" + pageSlug);

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduceMotion) return;

  const style = document.createElement("style");
  style.textContent = `
    .cr-raven-transition{position:fixed;inset:0;z-index:99999;pointer-events:none;visibility:hidden;overflow:hidden;background:linear-gradient(110deg,rgba(3,3,7,.97),rgba(12,8,13,.94));opacity:0}
    .cr-raven-transition.is-active{visibility:visible;opacity:1}
    .cr-raven-transition:before{content:"";position:absolute;inset:0;background:linear-gradient(105deg,transparent 15%,rgba(197,30,50,.08) 48%,rgba(197,30,50,.38) 100%);transform:translateX(-100%);transition:transform .62s cubic-bezier(.65,0,.25,1)}
    .cr-raven-transition.is-active:before{transform:translateX(0)}
    .cr-raven-flight{position:absolute;left:-35vw;top:50%;width:clamp(180px,30vw,390px);height:auto;color:#e7e5e2;filter:drop-shadow(0 0 14px rgba(197,30,50,.7)) drop-shadow(0 0 38px rgba(197,30,50,.35));transform:translateY(-50%) scale(.72);opacity:0}
    .cr-raven-transition.is-active .cr-raven-flight{animation:crRavenCross .66s cubic-bezier(.2,.72,.25,1) forwards}
    .cr-raven-wing{transform-origin:110px 57px;animation:crWingBeat .22s ease-in-out infinite alternate}
    .cr-raven-wordmark{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);font:800 11px/1 Inter,Arial,sans-serif;letter-spacing:.42em;color:#e4c58d;white-space:nowrap;opacity:0;text-shadow:0 2px 16px #000}
    .cr-raven-transition.is-active .cr-raven-wordmark{animation:crWordmark .5s .12s ease forwards}
    body.cr-page-leaving main,body.cr-page-leaving .site-shell{opacity:.16;transform:scale(.992);transition:opacity .28s ease,transform .28s ease}
    @keyframes crRavenCross{0%{left:-35vw;opacity:0;transform:translateY(-50%) scale(.62) rotate(-8deg)}12%{opacity:1}65%{opacity:1}100%{left:110vw;opacity:0;transform:translateY(-50%) scale(1.04) rotate(2deg)}}
    @keyframes crWingBeat{from{transform:rotate(-9deg)}to{transform:rotate(8deg)}}
    @keyframes crWordmark{to{opacity:.92;letter-spacing:.55em}}
    @media(max-width:650px){.cr-raven-flight{width:58vw}.cr-raven-wordmark{font-size:9px;letter-spacing:.3em}}
  `;
  document.head.appendChild(style);

  const overlay = document.createElement("div");
  overlay.className = "cr-raven-transition";
  overlay.setAttribute("aria-hidden", "true");
  overlay.innerHTML = `
    <svg class="cr-raven-flight" viewBox="0 0 260 130" role="presentation" aria-hidden="true">
      <path d="M8 91c27-9 46-28 66-48 13-13 27-22 43-26-7 14-10 25-6 36 20-14 42-20 67-16-11 7-19 14-23 23 31-6 62 2 97 22-40-8-64-7-87 4-19 9-36 24-57 30 10-12 14-21 13-31-28 17-59 24-113 6Z" fill="currentColor"/>
      <path class="cr-raven-wing" d="M73 48C91 17 119 4 147 6c-13 12-21 26-23 43-15-6-32-6-51-1Z" fill="#f4f0eb"/>
      <path d="m197 82 63 16-58 2Z" fill="#c51e32"/>
    </svg>
    <span class="cr-raven-wordmark">CROWRULES PODCASTING</span>`;
  document.body.appendChild(overlay);

  let navigating = false;
  document.addEventListener("click", event => {
    const link = event.target.closest("a[href]");
    if (!link || navigating || link.target === "_blank" || link.hasAttribute("download")) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    let url;
    try { url = new URL(link.href, location.href); } catch { return; }
    if (url.origin !== location.origin || url.pathname === location.pathname && url.search === location.search && url.hash) return;
    if (url.pathname === location.pathname && url.search === location.search) return;
    if (link.hasAttribute("data-no-transition") || link.closest("[data-no-transition]")) return;
    navigating = true;
    event.preventDefault();
    overlay.classList.add("is-active");
    document.body.classList.add("cr-page-leaving");
    window.setTimeout(() => { location.href = url.href; }, 650);
  });
})();
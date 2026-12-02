(() => {
  const BADGE_URL = "https://productlaunchday.com/badges/launched.svg";
  const PAGE_URL = "https://productlaunchday.com/";
  const mount = () => {
    const existing = document.querySelector('a[href="https://productlaunchday.com/"] img[src*="productlaunchday.com/badges/launched.svg"]');
    if (existing) return;
    let footer = document.querySelector(".site-footer");
    if (!footer) {
      footer = document.createElement("footer");
      footer.className = "site-footer cr-launch-footer";
      (document.querySelector(".site-shell") || document.body).appendChild(footer);
    }
    let bottom = footer.querySelector(".footer-bottom");
    if (!bottom) {
      bottom = document.createElement("div");
      bottom.className = "footer-bottom";
      footer.appendChild(bottom);
    }
    const link = document.createElement("a");
    link.href = PAGE_URL;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.title = "Launched on Product Launch Day";
    const image = document.createElement("img");
    image.src = BADGE_URL;
    image.alt = "Launched on Product Launch Day";
    image.width = 237;
    image.height = 54;
    image.loading = "lazy";
    link.appendChild(image);
    bottom.appendChild(link);
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount, { once: true });
  else mount();
})();
/* Product Launch Day integration for the CrowRules Podcasting homepage.
   Adds the official badge and a matching slide without modifying app.js. */
const BADGE_URL = "https://productlaunchday.com/badges/launched.svg";
const LAUNCH_URL = "https://productlaunchday.com/";
const app = document.getElementById("app");

function installProductLaunchDay() {
  if (!app) return false;
  const carousel = app.querySelector("[data-home-hero-carousel]");
  if (!carousel) return false;

  if (!carousel.querySelector('[data-hero-slide="product-launch-day"]')) {
    const existing = [...carousel.querySelectorAll(".stream-hero[data-hero-slide]")];
    const slide = document.createElement("section");
    slide.className = "stream-hero home-hero-expanded home-hero-product-launch";
    slide.dataset.heroSlide = "product-launch-day";
    slide.setAttribute("aria-hidden", "true");
    slide.inert = true;
    slide.innerHTML = `
      <div class="stream-hero-backdrop"></div>
      <div class="stream-hero-content">
        <div class="stream-kicker">CROWRULES PODCASTING · PRODUCT LAUNCH DAY</div>
        <p class="stream-overline">A new home for independent voices</p>
        <h1>We’re live.<br><em>Let the world hear you.</em></h1>
        <p class="stream-hero-copy">CrowRules Podcasting is building a free home for independent creators to launch shows, publish episodes, discover fresh voices and grow a community. We’re proud to share our launch with the Product Launch Day community.</p>
        <div class="actions">
          <a class="btn stream-primary" href="https://productlaunchday.com/" target="_blank" rel="noopener noreferrer">View Our Product Launch ↗</a>
          <a class="btn secondary" href="/podcasting/signup.html">Join CrowRules Podcasting</a>
        </div>
        <div class="stream-hero-foot"><span>DISCOVER · CREATE · CONNECT</span><span>ONE NETWORK · MANY VOICES</span></div>
      </div>
      <div class="stream-hero-side product-launch-badge-side">
        <span>PROUDLY LAUNCHED ON</span>
        <a href="https://productlaunchday.com/" target="_blank" rel="noopener noreferrer" aria-label="Visit Product Launch Day">
          <img src="https://productlaunchday.com/badges/launched.svg" alt="Launched on Product Launch Day" width="237" height="54" loading="lazy">
        </a>
        <b>HELP INDEPENDENT<br>VOICES GET HEARD.</b>
      </div>`;
    carousel.appendChild(slide);

    // Extend the existing slide rotation. The original carousel remains intact;
    // this lightweight controller only adds the newly appended launch slide.
    const slides = () => [...carousel.querySelectorAll(".stream-hero[data-hero-slide]")];
    let launchVisible = false;
    let lastActive = null;
    const activate = (target) => {
      slides().forEach((item) => {
        const active = item === target;
        item.classList.toggle("is-active", active);
        item.setAttribute("aria-hidden", String(!active));
        item.inert = !active;
      });
      launchVisible = target === slide;
    };
    const observer = new MutationObserver(() => {
      const active = slides().find(item => item.classList.contains("is-active"));
      if (active && active !== lastActive) {
        lastActive = active;
        if (active === slide) launchVisible = true;
      }
    });
    slides().forEach(item => observer.observe(item, {attributes:true, attributeFilter:["class"]}));

    // Give the existing carousel its normal turn, then show the launch feature
    // once per complete pass. This avoids replacing or reordering its slides.
    let seen = new Set();
    const rotation = window.setInterval(() => {
      const currentSlides = slides().filter(item => item !== slide);
      const active = currentSlides.find(item => item.classList.contains("is-active"));
      if (!active) return;
      const activeIndex = currentSlides.indexOf(active);
      if (activeIndex === 0 && seen.size >= currentSlides.length) {
        activate(slide);
        window.setTimeout(() => {
          const first = currentSlides[0];
          if (first && slide.classList.contains("is-active")) activate(first);
          seen = new Set();
        }, 6500);
      } else {
        seen.add(activeIndex);
      }
    }, 900);
    carousel.dataset.productLaunchDayInstalled = "true";
    carousel.dataset.productLaunchDayRotation = String(rotation);
  }

  if (!app.querySelector("[data-product-launch-day-badge]")) {
    const badge = document.createElement("div");
    badge.className = "product-launch-day-footer-badge";
    badge.dataset.productLaunchDayBadge = "true";
    badge.innerHTML = '<span>WE’RE PROUD TO BE LISTED ON</span><a href="https://productlaunchday.com/" target="_blank" rel="noopener noreferrer" title="Launched on Product Launch Day"><img src="https://productlaunchday.com/badges/launched.svg" alt="Launched on Product Launch Day" width="237" height="54" loading="lazy"></a>';
    const footer = app.querySelector("footer");
    (footer || app).appendChild(badge);
  }
  return true;
}

if (!installProductLaunchDay() && app) {
  const observer = new MutationObserver(() => {
    if (installProductLaunchDay()) observer.disconnect();
  });
  observer.observe(app, {childList:true, subtree:true});
}

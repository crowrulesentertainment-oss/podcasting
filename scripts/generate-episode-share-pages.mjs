import fs from 'node:fs/promises';
import path from 'node:path';

const site = 'https://crowrulesentertainment-oss.github.io/podcasting';
const base = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_ANON_KEY;
if (!base || !key) throw new Error('Supabase public API configuration is missing.');
const headers = { apikey: key, Authorization: 'Bearer ' + key };
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const validUrl = value => { try { const u = new URL(String(value || '')); return /^https?:$/.test(u.protocol) ? u.href : ''; } catch { return ''; } };
const ytId = value => {
  const raw = String(value || '').trim();
  if (/^[\w-]{11}$/.test(raw)) return raw;
  try { const u = new URL(raw); const id = u.hostname === 'youtu.be' ? u.pathname.split('/').filter(Boolean)[0] : u.searchParams.get('v') || (u.pathname.match(/\/(?:embed|shorts|live)\/([^/?]+)/)?.[1] || ''); return /^[\w-]{11}$/.test(id) ? id : ''; } catch { return ''; }
};
async function getAll(table, params) {
  const rows = [];
  for (let offset = 0; ; offset += 500) {
    const url = new URL('/rest/v1/' + table, base);
    url.search = new URLSearchParams(params).toString();
    const response = await fetch(url, { headers: { ...headers, Range: offset + '-' + (offset + 499), Prefer: 'count=exact' } });
    if (!response.ok) throw new Error(table + ' request failed: ' + response.status + ' ' + await response.text());
    const page = await response.json();
    rows.push(...page);
    if (page.length < 500) break;
  }
  return rows;
}
async function localizePreviewImage(imageUrl, outputDir, id) {
  const remote = validUrl(imageUrl);
  if (!remote) return site + '/assets/images/crowtinuous.png';
  try {
    const response = await fetch(remote, { signal: AbortSignal.timeout(20000) });
    if (!response.ok) throw new Error('Preview image returned HTTP ' + response.status);
    const type = String(response.headers.get('content-type') || '').split(';')[0].toLowerCase();
    const extensions = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };
    const ext = extensions[type];
    if (!ext) throw new Error('Unsupported preview image type: ' + type);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (!bytes.length || bytes.length > 8 * 1024 * 1024) throw new Error('Preview image is empty or exceeds 8 MB.');
    await fs.mkdir(outputDir, { recursive: true });
    await fs.writeFile(path.join(outputDir, 'preview.' + ext), bytes);
    return site + '/share/' + id + '/preview.' + ext;
  } catch (error) {
    console.warn('Could not localize social preview image for ' + id + ': ' + error.message);
    return site + '/assets/images/crowtinuous.png';
  }
}
function pageHtml({title,subtitle,description,image,shareUrl,destination,kind}) {
  const safeImage = validUrl(image) || site + '/assets/images/crowtinuous.png';
  const safeDescription = String(description || subtitle || 'Discover independent voices and original stories on CrowRules Podcasting.').replace(/\s+/g, ' ').slice(0, 280);
  const shareText = title + ' · ' + subtitle + ' | CrowRules Podcasting';
  const primary = kind === 'show' ? 'Explore this show' : kind === 'page' ? 'Open page' : 'Listen to episode';
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="theme-color" content="#09090d"><title>${esc(title)} | ${esc(subtitle)} · CrowRules Podcasting</title>
<meta name="description" content="${esc(safeDescription)}"><link rel="canonical" href="${esc(shareUrl)}">
<meta property="og:type" content="article"><meta property="og:site_name" content="CrowRules Podcasting">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(safeDescription)}"><meta property="og:url" content="${esc(shareUrl)}">
<meta property="og:image" content="${esc(safeImage)}"><meta property="og:image:secure_url" content="${esc(safeImage)}"><meta property="og:image:alt" content="${esc(title)} artwork">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(title)}"><meta name="twitter:description" content="${esc(safeDescription)}"><meta name="twitter:image" content="${esc(safeImage)}">
<style>
:root{color-scheme:dark;background:#08090d;color:#f8f4f5;font-family:Inter,system-ui,sans-serif}*{box-sizing:border-box}body{margin:0;min-height:100vh;background:radial-gradient(ellipse at 50% -10%,#76203766,transparent 55%),#08090d}main{width:min(100% - 32px,920px);margin:0 auto;padding:42px 0 64px}.brand{color:#dfbd89;font-size:11px;font-weight:900;letter-spacing:.22em}.card{margin-top:18px;overflow:hidden;border:1px solid #c99a633d;border-radius:26px;background:linear-gradient(145deg,#1a151b,#101116);box-shadow:0 28px 90px #0009}.art{display:block;width:100%;max-height:520px;aspect-ratio:16/9;object-fit:cover;background:#17131a}.content{padding:clamp(24px,5vw,48px)}.eyebrow{color:#d7b27e;font-size:11px;font-weight:900;letter-spacing:.2em;text-transform:uppercase}h1{margin:12px 0;font-size:clamp(30px,6vw,58px);line-height:1.04;letter-spacing:-.035em}p{color:#c9c0c5;line-height:1.75}.show{color:#e7c18d;font-weight:700}.actions{display:flex;flex-wrap:wrap;gap:10px;margin-top:24px}.btn{display:inline-flex;align-items:center;justify-content:center;min-height:46px;padding:12px 19px;border:1px solid #ffffff24;border-radius:999px;background:#211b22;color:#fff;text-decoration:none;font-weight:800;cursor:pointer}.btn.primary{border-color:#b63250;background:linear-gradient(135deg,#bd3453,#791b34)}.meta{margin-top:22px;color:#958b92;font-size:12px}@media(max-width:560px){main{padding-top:20px}.actions{display:grid;grid-template-columns:1fr 1fr}.btn{padding:11px 8px;font-size:13px}}
</style></head><body><main><div class="brand">CROWRULES PODCASTING</div><article class="card"><img class="art" src="${esc(safeImage)}" alt="${esc(title)} artwork" onerror="this.style.display='none'"><div class="content"><div class="eyebrow">ONE COMPANY. ONE UNIVERSE.</div><h1>${esc(title)}</h1><p class="show">${esc(subtitle)}</p><p>${esc(safeDescription)}</p><div class="actions"><a class="btn primary" href="${esc(destination)}">${primary}</a><button class="btn" id="copy" type="button">Copy link</button><a class="btn" target="_blank" rel="noopener" href="https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}">Facebook</a><a class="btn" target="_blank" rel="noopener" href="https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(shareUrl)}">Share on X</a><a class="btn" target="_blank" rel="noopener" href="https://api.whatsapp.com/send?text=${encodeURIComponent(shareText+' '+shareUrl)}">WhatsApp</a></div><div class="meta">Independent voices · Original stories · CrowRules Podcasting</div></div></article></main><script>document.getElementById('copy').addEventListener('click',async function(){try{await navigator.clipboard.writeText(location.href);this.textContent='Copied!'}catch(e){this.textContent='Copy unavailable'}});</script></body></html>`;
}
const [shows, episodes] = await Promise.all([
  getAll('podcasts', { select: 'id,title,slug,category,description,artwork_url,author_name', status: 'eq.published', order: 'title.asc' }),
  getAll('podcast_episodes', { select: 'id,podcast_id,title,description,artwork_url,thumbnail_url,video_url,youtube_video_id', status: 'eq.published', is_published: 'eq.true', is_active: 'eq.true', order: 'published_at.desc' })
]);
const showById = new Map(shows.map(show => [show.id, show]));
const shareRoot = path.join(process.cwd(), 'share');
const showRoot = path.join(shareRoot, 'show');
await fs.mkdir(shareRoot, { recursive: true });
await fs.mkdir(showRoot, { recursive: true });
const activeEpisodes = new Set();
const activeShows = new Set();
for (const show of shows) {
  if (!/^[0-9a-f-]{36}$/i.test(show.id || '')) continue;
  const title = String(show.title || 'Podcast Show');
  const description = String(show.description || ('Discover ' + title + ' on CrowRules Podcasting. Explore published episodes and follow the show.')).replace(/\s+/g, ' ').slice(0, 280);
  const shareUrl = site + '/share/show/' + show.id + '/';
  const destination = site + '/show/?id=' + encodeURIComponent(show.id);
  const dir = path.join(showRoot, show.id);
  await fs.mkdir(dir, { recursive: true });
  const previewImage = await localizePreviewImage(show.artwork_url, dir, 'show/' + show.id);
  const html = pageHtml({ title, subtitle: show.category || show.author_name || 'Podcast Show', description, image: previewImage, shareUrl, destination, kind: 'show' });
  await fs.writeFile(path.join(dir, 'index.html'), html);
  activeShows.add(show.id);
}
for (const episode of episodes) {
  if (!/^[0-9a-f-]{36}$/i.test(episode.id || '')) continue;
  const show = showById.get(episode.podcast_id) || {};
  const title = String(episode.title || 'CrowRules Podcasting Episode');
  const showTitle = String(show.title || 'CrowRules Podcasting');
  const description = String(episode.description || ('Listen to ' + title + ' from ' + showTitle + ' on CrowRules Podcasting.')).replace(/\s+/g, ' ').slice(0, 280);
  const videoId = ytId(episode.youtube_video_id || episode.video_url);
  const image = validUrl(episode.artwork_url) || validUrl(episode.thumbnail_url) || (videoId ? 'https://i.ytimg.com/vi/' + videoId + '/hqdefault.jpg' : '') || validUrl(show.artwork_url);
  const shareUrl = site + '/share/' + episode.id + '/';
  const destination = site + '/episode/?id=' + encodeURIComponent(episode.id);
  const dir = path.join(shareRoot, episode.id);
  await fs.mkdir(dir, { recursive: true });
  const previewImage = await localizePreviewImage(image, dir, episode.id);
  const html = pageHtml({ title, subtitle: showTitle, description, image: previewImage, shareUrl, destination, kind: 'episode' });
  await fs.writeFile(path.join(dir, 'index.html'), html);
  activeEpisodes.add(episode.id);
}
// Build first-party share landing pages for every ordinary public HTML route.
async function walkHtml(dir) {
  const found = [];
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    if (entry.name === '.git' || entry.name === 'node_modules' || entry.name === 'share') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) found.push(...await walkHtml(full));
    else if (entry.isFile() && entry.name.toLowerCase().endsWith('.html')) found.push(full);
  }
  return found;
}
function metaValue(html, attribute, name) {
  const tags = html.split('<meta').slice(1).map(part => '<meta' + part.split('>')[0] + '>');
  const tag = tags.find(item => item.includes(attribute + '="' + name + '"') || item.includes(attribute + "='" + name + "'")) || '';
  const marker = 'content="';
  const singleMarker = "content='";
  const at = tag.includes(marker) ? tag.indexOf(marker) + marker.length : tag.indexOf(singleMarker) + singleMarker.length;
  if (at < marker.length - 1) return '';
  const quote = tag[at - 1];
  const finish = tag.indexOf(quote, at);
  return finish > at ? tag.slice(at, finish) : '';
}
function pageSlug(file) {
  let value = path.relative(process.cwd(), file);
  if (value === 'index.html') value = 'home';
  else if (value.endsWith('/index.html')) value = value.slice(0, -11);
  else if (value.endsWith('.html')) value = value.slice(0, -5);
  return value.split('/').map(part => part.toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '')).filter(Boolean).join('/');
}
for (const file of await walkHtml(process.cwd())) {
  const slug = pageSlug(file);
  if (!slug || slug.startsWith('share/')) continue;
  const source = await fs.readFile(file, 'utf8');
  const titleOpen = source.match(/<title[^>]*>/i);
  const titleStart = titleOpen ? titleOpen.index + titleOpen[0].length : -1;
  const titleEnd = titleStart >= 0 ? source.indexOf('</title>', titleStart) : -1;
  const extractedTitle = (titleEnd > titleStart ? source.slice(titleStart, titleEnd) : 'CrowRules Podcasting').replace(/<[^>]+>/g, '').trim();
  // Give the root share page a deliberate brand title rather than a transient/loading title.
  const title = slug === 'home' ? 'CrowRules Podcasting — Free Podcast Hosting & Creator Community' : (/^opening\\b/i.test(extractedTitle) ? 'CrowRules Podcasting' : extractedTitle);
  const description = metaValue(source, 'name', 'description') || 'Explore CrowRules Podcasting: independent voices, original shows, creator tools, and community.';
  const sourceImage = metaValue(source, 'property', 'og:image') || metaValue(source, 'name', 'twitter:image');
  // Social crawlers are inconsistent with SVG previews. Use the site's known PNG artwork instead.
  const image = !sourceImage || /\\.svg(?:[?#]|$)/i.test(sourceImage) ? site + '/assets/images/crowtinuous.png' : sourceImage;
  const shareUrl = site + '/share/pages/' + slug + '/';
  const relativePath = path.relative(process.cwd(), file);
  const destinationPath = relativePath === 'index.html' ? '' : relativePath.endsWith('/index.html') ? relativePath.slice(0, -11) + '/' : relativePath;
  const destination = site + '/' + destinationPath;
  const dir = path.join(shareRoot, 'pages', ...slug.split('/'));
  await fs.mkdir(dir, { recursive: true });
  const previewImage = await localizePreviewImage(image, dir, 'pages/' + slug);
  const html = pageHtml({ title, subtitle: 'CrowRules Podcasting', description, image: previewImage, shareUrl, destination, kind: 'page' });
  await fs.writeFile(path.join(dir, 'index.html'), html);
}
for (const [root, active] of [[shareRoot, activeEpisodes], [showRoot, activeShows]]) {
  const entries = await fs.readdir(root, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isDirectory() && /^[0-9a-f-]{36}$/i.test(entry.name) && !active.has(entry.name)) {
      await fs.rm(path.join(root, entry.name), { recursive: true, force: true });
    }
  }
}
console.log('Generated ' + activeShows.size + ' show share pages and ' + activeEpisodes.size + ' episode share pages.');

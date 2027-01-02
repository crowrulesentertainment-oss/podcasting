import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const root = process.cwd();
const ignored = new Set(['.git', 'node_modules', '.github']);
const files = [];
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ignored.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else files.push(full);
  }
}
walk(root);
const htmlFiles = files.filter(file => file.endsWith('.html'));
const jsFiles = files.filter(file => file.endsWith('.js') || file.endsWith('.mjs'));
const cssFiles = files.filter(file => file.endsWith('.css'));
const errors = [];

for (const file of jsFiles) {
  const checked = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  if (checked.status !== 0) {
    errors.push('JavaScript syntax: ' + path.relative(root, file) + ': ' + (checked.stderr || checked.stdout || 'node --check failed').trim());
  }
}

function checkLocalReference(owner, reference, extensions, kind) {
  if (!reference || /^(?:https?:|data:|#|\/\/|mailto:|tel:|javascript:)/i.test(reference)) return;
  let pathname;
  try { pathname = decodeURIComponent(reference.split(/[?#]/)[0]); }
  catch { errors.push('Invalid encoded ' + kind + ': ' + path.relative(root, owner) + ' -> ' + reference); return; }
  if (!pathname || !extensions.some(ext => pathname.toLowerCase().endsWith(ext))) return;
  const target = path.resolve(path.dirname(owner), pathname);
  if (!target.startsWith(root + path.sep) || !fs.existsSync(target) || !fs.statSync(target).isFile()) {
    errors.push('Missing local ' + kind + ': ' + path.relative(root, owner) + ' -> ' + reference);
  }
}

function checkLocalPageReference(owner, reference, ids) {
  if (!reference || /^(?:https?:|data:|\/\/|mailto:|tel:|javascript:)/i.test(reference)) return;
  const [rawPath, rawHash] = reference.split('#', 2);
  const cleanPath = (rawPath || '').split('?')[0];
  if (!cleanPath) {
    if (rawHash && !ids.has(decodeURIComponent(rawHash))) errors.push('Missing local anchor: ' + path.relative(root, owner) + ' -> #' + rawHash);
    return;
  }
  let pathname;
  try { pathname = decodeURIComponent(cleanPath); }
  catch { errors.push('Invalid encoded page link: ' + path.relative(root, owner) + ' -> ' + reference); return; }
  if (/^\/podcasting(?:\/|$)/.test(pathname)) pathname = pathname.replace(/^\/podcasting/, '');
  const isRooted = pathname.startsWith('/');
  if (isRooted) pathname = pathname.slice(1);
  const target = path.resolve(isRooted ? root : path.dirname(owner), pathname);
  if (!target.startsWith(root + path.sep) && target !== root) {
    errors.push('Local page link escapes site root: ' + path.relative(root, owner) + ' -> ' + reference);
    return;
  }
  const candidates = [];
  if (pathname.endsWith('/')) candidates.push(path.join(target, 'index.html'));
  else if (path.extname(pathname)) candidates.push(target);
  else candidates.push(target, target + '.html', path.join(target, 'index.html'));
  const found = candidates.find(candidate => candidate.startsWith(root + path.sep) && fs.existsSync(candidate) && fs.statSync(candidate).isFile());
  if (!found) {
    errors.push('Missing local page: ' + path.relative(root, owner) + ' -> ' + reference);
    return;
  }
  if (rawHash) {
    let destination;
    try { destination = fs.readFileSync(found, 'utf8'); } catch { return; }
    const destinationIds = new Set([...destination.matchAll(/\bid=["']([^"']+)["']/gi)].map(match => match[1]));
    if (!destinationIds.has(decodeURIComponent(rawHash))) errors.push('Missing destination anchor: ' + path.relative(root, owner) + ' -> ' + reference);
  }
}

for (const file of htmlFiles) {
  const html = fs.readFileSync(file, 'utf8');
  const idList = [...html.matchAll(/\bid=["']([^"']+)["']/gi)].map(match => match[1]);
  const ids = new Set(idList);
  const refs = [...html.matchAll(/<(a|area)\b[^>]*?\bhref=["']([^"']+)["'][^>]*>/gi)];
  for (const match of refs) checkLocalPageReference(file, match[2], ids);
  const assets = [...html.matchAll(/<(?:script|link|img|source|audio|video)\b[^>]*?\b(?:src|href|poster)=["']([^"']+)["'][^>]*>/gi)];
  for (const match of assets) checkLocalReference(file, match[1], ['.js', '.css', '.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg', '.woff', '.woff2', '.ttf', '.otf', '.mp3', '.mp4', '.webm', '.json', '.webmanifest'], 'asset');
  const seen = new Set();
  for (const id of idList) {
    if (seen.has(id)) errors.push('Duplicate HTML id: ' + path.relative(root, file) + ' -> ' + id);
    seen.add(id);
  }
}

for (const file of cssFiles) {
  const css = fs.readFileSync(file, 'utf8');
  for (const match of css.matchAll(/url\(\s*([\"']?)(.*?)\1\s*\)/gi)) {
    const reference = match[2].trim();
    if (/^(?:https?:|data:|#|\/\/)/i.test(reference)) continue;
    checkLocalReference(file, reference, ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg', '.woff', '.woff2', '.ttf', '.otf'], 'CSS resource');
  }
}

if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
console.log('Site validation passed: ' + htmlFiles.length + ' HTML pages, ' + jsFiles.length + ' JavaScript files, ' + cssFiles.length + ' stylesheets, local assets/resources resolved, no duplicate static HTML IDs.');

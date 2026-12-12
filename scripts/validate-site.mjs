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

for (const file of htmlFiles) {
  const html = fs.readFileSync(file, 'utf8');
  const refs = [...html.matchAll(/<(?:script|link|img|source|audio|video)\b[^>]*?\b(?:src|href|poster)=[\"']([^\"']+)[\"'][^>]*>/gi)];
  for (const match of refs) checkLocalReference(file, match[1], ['.js', '.css'], 'asset');
  const ids = [...html.matchAll(/\bid=[\"']([^\"']+)[\"']/gi)].map(match => match[1]);
  const seen = new Set();
  for (const id of ids) {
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

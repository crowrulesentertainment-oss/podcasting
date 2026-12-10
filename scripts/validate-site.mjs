import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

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
const jsFiles = files.filter(file => file.endsWith('.js'));
const errors = [];
for (const file of jsFiles) {
  try {
    new vm.Script(fs.readFileSync(file, 'utf8'), { filename: path.relative(root, file) });
  } catch (error) {
    errors.push('JavaScript syntax: ' + path.relative(root, file) + ': ' + error.message);
  }
}
for (const file of htmlFiles) {
  const html = fs.readFileSync(file, 'utf8');
  const refs = [...html.matchAll(/<(?:script|link)\\b[^>]*?\\b(?:src|href)=["']([^"']+)["'][^>]*>/gi)];
  for (const match of refs) {
    const ref = match[1];
    if (/^(?:https?:|data:|#|\\/\\/)/i.test(ref)) continue;
    const pathname = decodeURIComponent(ref.split(/[?#]/)[0]);
    if (!pathname || !/\\.(?:js|css)$/i.test(pathname)) continue;
    const target = path.resolve(path.dirname(file), pathname);
    if (!target.startsWith(root + path.sep) || !fs.existsSync(target) || !fs.statSync(target).isFile()) {
      errors.push('Missing local asset: ' + path.relative(root, file) + ' -> ' + ref);
    }
  }
}
if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
console.log('Site validation passed: ' + htmlFiles.length + ' HTML pages, ' + jsFiles.length + ' JavaScript files, local asset references resolved.');

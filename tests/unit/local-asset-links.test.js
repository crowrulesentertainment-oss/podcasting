import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readdir, access } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
async function walk(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    if (entry.name === ".git" || entry.name === "node_modules") continue;
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await walk(full));
    else files.push(full);
  }
  return files;
}

describe("local HTML asset and navigation links", () => {
  it("resolves every local href and src in every site page", async () => {
    const pages = (await walk(root)).filter(file => file.endsWith(".html"));
    const missing = [];
    for (const page of pages) {
      const source = await (await import("node:fs/promises")).readFile(page, "utf8");
      const pattern = /(?:href|src)=["']([^"']+)["']/gi;
      let match;
      while ((match = pattern.exec(source))) {
        const value = match[1].trim();
        if (!value || /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(value)) continue;
        const pathname = value.split(/[?#]/, 1)[0];
        if (!pathname) continue;
        const target = pathname.startsWith("/")
          ? path.join(root, pathname.slice(1))
          : path.resolve(path.dirname(page), pathname);
        try {
          await access(target);
        } catch {
          missing.push(`${path.relative(root, page)} -> ${value}`);
        }
      }
    }
    assert.deepEqual(missing, [], `Broken local references:\n${missing.join("\n")}`);
  });
});

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Script } from "node:vm";
import test from "node:test";

const html = await readFile(new URL("../miniapp/index.html", import.meta.url), "utf8");
const scriptBlocks = [...html.matchAll(/<script\\b([^>]*)>([\\s\\S]*?)<\\/script>/gi)]
  .filter(([, attributes, source]) => !/\\bsrc\\s*=/.test(attributes) && source.trim());

test("VOID inline JavaScript parses without syntax errors", () => {
  assert.ok(scriptBlocks.length > 0, "Expected at least one inline script.");
  for (const [, , source] of scriptBlocks) {
    new Script(source, { filename: "miniapp/index.html:inline-script" });
  }
});

test("VOID HTML contains no duplicate element IDs", () => {
  const ids = [...html.matchAll(/\\bid=["']([^"']+)["']/g)].map(match => match[1]);
  const duplicates = ids.filter((id, index) => ids.indexOf(id) !== index);
  assert.deepEqual([...new Set(duplicates)], []);
});

test("Every literal jQuery-style ID selector resolves to an HTML element", () => {
  const ids = new Set([...html.matchAll(/\\bid=["']([^"']+)["']/g)].map(match => match[1]));
  const selectors = scriptBlocks.flatMap(([, , source]) =>
    [...source.matchAll(/\\$\\(['"]#([A-Za-z][\\w-]*)['"]\\)/g)].map(match => match[1])
  );
  const missing = [...new Set(selectors.filter(id => !ids.has(id)))];
  assert.deepEqual(missing, []);
});

test("Splash transition has a deterministic home-screen fallback", () => {
  assert.match(html, /<section id="loading" class="screen active">/);
  assert.match(html, /<section id="home" class="screen">/);
  assert.match(scriptBlocks.map(([, , source]) => source).join("\\n"),
    /setTimeout\\(\\(\\)=>show\\(['"]home['"]\\),2450\\)/);
});

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const toml = await readFile(new URL("../wrangler.toml", import.meta.url), "utf8");
const jsonc = JSON.parse(await readFile(new URL("../wrangler.jsonc", import.meta.url), "utf8"));

test("Wrangler TOML and JSONC keep the GameRoom binding and SQLite lifecycle consistent", () => {
  assert.match(toml, /\[\[durable_objects\.bindings\]\]\s*name = "GAME_ROOMS"\s*class_name = "GameRoom"/);
  assert.match(toml, /\[exports\.GameRoom\]\s*type = "durable-object"\s*storage = "sqlite"/);
  assert.deepEqual(jsonc.durable_objects.bindings.find(binding => binding.name === "GAME_ROOMS"), {
    name: "GAME_ROOMS",
    class_name: "GameRoom"
  });
  assert.deepEqual(jsonc.exports.GameRoom, {
    type: "durable-object",
    storage: "sqlite"
  });
  assert.equal(Object.prototype.hasOwnProperty.call(jsonc, "migrations"), false);
});

test("Worker explicitly handles the /play launch path before static asset fallback", () => {
  assert.deepEqual(jsonc.assets.run_worker_first, ["/play", "/play/*"]);
});

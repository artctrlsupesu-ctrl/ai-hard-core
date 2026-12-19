import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import vm from "node:vm";

const html = await readFile(new URL("../../miniapp/index.html", import.meta.url), "utf8");
const script = html.match(/<script>([\\s\\S]*?)<\\/script>/)?.[1] || "";

test("VOID 1.0.1 Mini App inline JavaScript parses", () => {
  assert.ok(script.length > 10000, "expected the game client script");
  assert.doesNotThrow(() => new vm.Script(script));
});

test("VOID 1.0.1 exposes six unique active booster slots", () => {
  const ids = [...html.matchAll(/data-booster="([a-z]+)"/g)].map(match => match[1]);
  assert.deepEqual(ids, ["magnet", "shield", "surge", "harvest", "pulse", "phase"]);
  assert.equal(new Set(ids).size, 6);
  for (const id of ids) assert.match(script, new RegExp(id + ":\\d+"));
});

test("VOID 1.0.1 includes floating touch joystick, left/right placement and orientation controls", () => {
  assert.match(html, /Плаваючий джойстик/);
  assert.match(script, /placeFloatingJoystick/);
  assert.match(script, /void_booster_side/);
  assert.match(script, /screen\\.orientation\\?\\.lock/);
  assert.match(html, /id="orientationBtn"/);
  assert.match(html, /id="fullscreenBtn"/);
  assert.match(html, /id="gameFullscreen"/);
});

test("VOID 1.0.1 provides optional generated ambient audio and a persistent test wallet", () => {
  assert.match(html, /Космічна фонова музика/);
  assert.match(script, /AudioContext/);
  assert.match(script, /void_music/);
  assert.match(script, /void_wallet/);
  assert.match(script, /pelletCounter>=5/);
});

test("VOID 1.0.0 server game-room baseline remains byte-for-byte unchanged", async () => {
  const source = await readFile(new URL("../../game-room.js", import.meta.url));
  const sha = createHash("sha1").update("blob " + source.length + "\0").update(source).digest("hex");
  assert.equal(sha, "132a238e1f8551373d3d5031e80777920ee6404d");
});

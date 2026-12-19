import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import vm from "node:vm";

const html = await readFile(new URL("../../miniapp/index.html", import.meta.url), "utf8");
const workerSource = await readFile(new URL("../../index.js", import.meta.url), "utf8");
const script = html.match(/<script>([\s\S]*?)<\/script>/)?.[1] || "";
const mechanicsSource = await readFile(new URL("../../miniapp/game-mechanics.js", import.meta.url), "utf8");
const mechanicsContext = {};
vm.runInNewContext(mechanicsSource, mechanicsContext);
const mechanics = mechanicsContext.VoidMechanics;

test("VOID 1.0.2 Mini App inline JavaScript parses", () => {
  assert.ok(script.length > 10000, "expected the game client script");
  assert.doesNotThrow(() => new vm.Script(script));
});

test("VOID 1.0.2 exposes six unique active booster slots", () => {
  const ids = [...html.matchAll(/data-booster="([a-z]+)"/g)].map(match => match[1]);
  assert.deepEqual(ids, ["magnet", "shield", "surge", "harvest", "pulse", "phase"]);
  assert.equal(new Set(ids).size, 6);
  for (const id of ids) assert.match(script, new RegExp(id + ":\\d+"));
});

test("VOID 1.0.2 includes floating touch joystick, left/right placement and orientation controls", () => {
  assert.match(html, /Плаваючий джойстик/);
  assert.match(script, /placeFloatingJoystick/);
  assert.match(script, /void_booster_side/);
  assert.match(script, /screen\.orientation\?\.lock/);
  assert.match(html, /id="orientationBtn"/);
  assert.match(html, /id="fullscreenBtn"/);
  assert.match(html, /id="gameFullscreen"/);
});

test("VOID 1.0.2 provides optional generated ambient audio and a persistent test wallet", () => {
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

test("VOID 1.0.2 mass grows visibly and radius follows a monotonic square-root curve", () => {
  assert.equal(mechanics.BASE_MASS, 32);
  assert.equal(mechanics.pelletGain(), 1.2);
  assert.ok(mechanics.radiusForMass(40) > mechanics.radiusForMass(32));
  assert.ok(mechanics.radiusForMass(100) > mechanics.radiusForMass(40));
});

test("VOID 1.0.2 split conserves mass and enforces a minimum cell mass", () => {
  const parts = mechanics.splitMass(96, 2);
  assert.deepEqual(Array.from(parts), [48, 48]);
  assert.equal(parts.reduce((sum, mass) => sum + mass, 0), 96);
  assert.equal(mechanics.splitMass(20, 2), null);
});

test("VOID 1.0.2 cosmic hazard burst divides mass into four balanced fragments", () => {
  const parts = mechanics.burstMass(80, 4);
  assert.deepEqual(Array.from(parts), [20, 20, 20, 20]);
  assert.equal(parts.reduce((sum, mass) => sum + mass, 0), 80);
  assert.equal(mechanics.burstMass(24, 4), null);
});

test("VOID 1.0.2 cell-eating threshold and movement balance are deterministic", () => {
  assert.equal(mechanics.canEat(100, 100), false);
  assert.equal(mechanics.canEat(118, 100), true);
  assert.ok(mechanics.speedForMass(20) > mechanics.speedForMass(100));
  assert.ok(mechanics.speedForMass(20, true) > mechanics.speedForMass(20));
});

test("VOID 1.0.2 has Ukrainian default and switchable English interface plus split/hazard gameplay", () => {
  assert.match(html, /id="languageSelect"/);
  assert.match(html, /<option value="uk">Українська<\/option>/);
  assert.match(html, /<option value="en">English<\/option>/);
  assert.match(script, /currentLanguage='uk'/);
  assert.match(script, /applyLanguage/);
  assert.match(script, /splitCell/);
  assert.match(script, /makeHazards/);
  assert.match(script, /GM\.pelletGain/);
  assert.match(script, /GM\.burstMass/);
});

test("VOID 1.0.2 preserves remaining cells when one fragment is eaten and resets temporary boosts on respawn", () => {
  assert.match(script, /const lostMass=c\.mass/);
  assert.match(script, /b\.mass\+=lostMass/);
  assert.match(script, /boosterUntil=\{magnet:0/);
  assert.match(script, /fragments=fragments\.filter/);
});



test("VOID 1.0.4 caps mobile canvas density and reduces per-frame rendering work", () => {
  assert.match(html, /<meta name="void-version" content="1.0.006">/);
  assert.match(script, /Math\.min\(window\.devicePixelRatio\|\|1,1\.5\)/);
  assert.match(script, /gc\.width=innerWidth\*renderDpr/);
  assert.match(script, /length:220/);
  assert.match(script, /length:6/);
  assert.match(script, /b\.targetAt-=dt/);
  assert.match(script, /b\.targetAt=10/);
  assert.match(script, /if\(pellets\.length<220\)pellets\.push/);
  assert.match(script, /if\(p\.x<viewL\|\|p\.x>viewR\|\|p\.y<viewT\|\|p\.y>viewB\)continue/);
  assert.doesNotMatch(script, /ctx\.shadowBlur=8;ctx\.beginPath\(\);ctx\.arc\(p\.x,p\.y/);
  assert.match(script, /if\(starOn&&!gameOn\)/);
});

test("VOID 1.0.3 exposes a public Telegram Mini App launch button without exposing Imperator", () => {
  assert.match(workerSource, /async function sendTelegramText\(env, chatId, text, replyMarkup = null\)/);
  assert.match(workerSource, /reply_markup: replyMarkup/);
  assert.match(workerSource, /const gameUrl = "https:\/\/feature-void-1-0-006\.void-agario\.pages\.dev"/);
  assert.match(workerSource, /web_app: \{ url: gameUrl \}/);
  assert.match(workerSource, /message\.chat\.type === "private"/);
  assert.match(workerSource, /Командний канал Імператора залишається приватним/);
});

test("VOID 1.0.006 mass upkeep scales with cell size and preserves the starter reserve", () => {
  assert.equal(mechanics.massDecayRate(32), 0);
  assert.equal(mechanics.massDecayRate(500), 1);
  assert.equal(mechanics.massDecayRate(1000), 4);
  assert.ok(Math.abs(mechanics.massDecayRate(10000) - 50) < 1e-9);
  assert.equal(mechanics.decayMass(500, 1), 499);
  assert.equal(mechanics.decayMass(1000, 1), 996);
  assert.equal(mechanics.decayMass(10000, 1), 9950);
  assert.equal(mechanics.decayMass(32, 60), 32);
});

test("VOID 1.0.006 applies continuous mass upkeep, lowers pellet gain and limits starting pellet field", () => {
  assert.match(html, /GM\.decayMass\(totalMass,dt\/60\)/);
  assert.match(script, /player\.coreMass=GM\.BASE_MASS\+Math\.max\(0,player\.coreMass-GM\.BASE_MASS\)\*keep/);
  assert.match(mechanicsSource, /const PELLET_MASS=1\.2/);
  assert.match(script, /length:220/);
  assert.match(script, /if\(pellets\.length<220\)pellets\.push/);
});

test("VOID 1.0.006 groups split, dash, boosters, fullscreen, rotation and exit in one expandable action menu", () => {
  assert.match(html, /id="gameActionToggle"/);
  assert.match(html, /id="gameActionMenu" hidden/);
  assert.match(script, /actionToggle\.onclick/);
  assert.match(html, /id="splitBtn"/);
  assert.match(html, /id="boostBtn"/);
  assert.match(html, /id="boosterSlots"/);
  assert.match(html, /id="exitGame"/);
  assert.doesNotMatch(html, /class="gamebuttons"/);
  assert.doesNotMatch(html, /class="game-top-actions"/);
});

test("VOID 1.0.006 booster costs and active windows are raised and pulse collection is capped", () => {
  assert.match(script, /magnet:18,shield:24,surge:22,harvest:28,pulse:35,phase:30/);
  assert.match(script, /magnet:6500,shield:5500,surge:3500,harvest:7000,phase:4500/);
  assert.match(script, /gained<8/);
});

test("VOID 1.0.006 Worker uses the immutable versioned multiplayer room and matching Telegram preview", () => {
  assert.match(workerSource, /from "\.\/game-room-1\.0\.006\.js"/);
  assert.match(workerSource, /https:\/\/feature-void-1-0-006\.void-agario\.pages\.dev/);
});

test("VOID 1.0.006 multiplayer client enables server-authoritative boosters", () => {
  assert.match(script, /type:'booster',id/);
  assert.match(script, /player\?\.boosters\?\./);
  assert.match(script, /GM\.radiusForMass\(player\.mass\)/);
});

import test from "node:test";
import assert from "node:assert/strict";
import {
  GAMEPLAY_CONFIG,
  cellRadius,
  cellSpeed,
  ensurePlayerCells,
  mergePlayerCells,
  movePlayerCells,
  resolvePlayerAbsorption,
  splitPlayerCells,
  syncPlayerTotals
} from "../game-simulation.js";

function player(id, mass, x = 500, y = 500) {
  return { id, name: id, x, y, mass, color: "#73dfff" };
}

test("cell radius and speed follow the mass curve and the configured boost is exactly ten percent", () => {
  assert.ok(cellRadius(100) > cellRadius(25));
  assert.ok(cellSpeed(100) < cellSpeed(25));
  assert.equal(GAMEPLAY_CONFIG.boostMultiplier, 1.1);
  assert.ok(Math.abs(cellSpeed(25, true) / cellSpeed(25, false) - 1.1) < 0.000001);
});

test("split conserves total mass and creates a delayed merge pair", () => {
  const p = player("p1", 100);
  const split = splitPlayerCells(p, 1, 0, 1000);
  assert.equal(split, 1);
  assert.equal(p.cells.length, 2);
  assert.equal(p.mass, 100);
  assert.equal(p.cells[0].mass, 50);
  assert.equal(p.cells[1].mass, 50);
  assert.equal(p.cells[0].merge_ready_at, 1000 + GAMEPLAY_CONFIG.mergeDelayMs);
  assert.ok(p.cells[1].vx > 0);
});

test("split does not recursively split newly created cells and respects the cell cap", () => {
  const p = player("p2", 640);
  const split = splitPlayerCells(p, 1, 0, 1000);
  assert.equal(split, 1);
  assert.equal(p.cells.length, 2);

  p.cells = Array.from({ length: GAMEPLAY_CONFIG.maxCellsPerPlayer }, (_, i) => ({
    id: "cell-" + i, x: 500, y: 500, mass: 100, color: "#fff", vx: 0, vy: 0
  }));
  const extra = splitPlayerCells(p, 0, 1, 2000);
  assert.equal(extra, 0);
  assert.equal(p.cells.length, GAMEPLAY_CONFIG.maxCellsPerPlayer);
});

test("movement normalizes diagonal input and stale input stops the cell", () => {
  const p = player("p3", 10, 100, 100);
  ensurePlayerCells(p);
  movePlayerCells(p, { dx: 1, dy: 1, boost: false, updated_at: 1000 }, 0.1, 1000);
  assert.ok(p.x > 100 && p.y > 100);
  const stoppedAt = { x: p.x, y: p.y };
  movePlayerCells(p, { dx: 1, dy: 0, updated_at: 1000 }, 0.1, 2000);
  assert.equal(p.x, stoppedAt.x);
  assert.equal(p.y, stoppedAt.y);
});

test("same-player cells merge only after the merge delay and when close", () => {
  const p = player("p4", 100);
  splitPlayerCells(p, 1, 0, 1000);
  const cells = p.cells;
  cells[0].x = 500;
  cells[0].y = 500;
  cells[1].x = 500;
  cells[1].y = 500;
  assert.equal(mergePlayerCells(p, 1000 + GAMEPLAY_CONFIG.mergeDelayMs - 1), 0);
  assert.equal(p.cells.length, 2);
  assert.equal(mergePlayerCells(p, 1000 + GAMEPLAY_CONFIG.mergeDelayMs), 1);
  assert.equal(p.cells.length, 1);
  assert.equal(p.mass, 100);
});

test("PvP absorption consumes only a sufficiently smaller opposing cell", () => {
  const bigger = player("big", 100, 500, 500);
  const smaller = player("small", 50, 500, 500);
  const events = resolvePlayerAbsorption([bigger, smaller]);
  assert.equal(events.length, 1);
  assert.equal(events[0].eater_id, "big");
  assert.equal(events[0].eaten_id, "small");
  assert.equal(bigger.mass, 150);
  assert.equal(smaller.eliminated, true);
  assert.equal(smaller.cells.length, 0);
});

test("PvP does not allow equal-mass or distant cells to eat each other", () => {
  const a = player("a", 50, 100, 100);
  const b = player("b", 50, 100, 100);
  assert.equal(resolvePlayerAbsorption([a, b]).length, 0);
  const c = player("c", 100, 100, 100);
  const d = player("d", 50, 1000, 1000);
  assert.equal(resolvePlayerAbsorption([c, d]).length, 0);
});

test("cells belonging to the same player can never absorb one another", () => {
  const p = player("same", 100);
  p.cells = [
    { id: "same-a", x: 500, y: 500, mass: 80, color: "#fff" },
    { id: "same-b", x: 500, y: 500, mass: 20, color: "#fff" }
  ];
  syncPlayerTotals(p);
  assert.equal(resolvePlayerAbsorption([p]).length, 0);
  assert.equal(p.cells.length, 2);
  assert.equal(p.mass, 100);
});


test("virus collision splits a large cell into fragments without losing mass", async () => {
  const { splitCellByVirus } = await import("../game-simulation.js");
  const p = player("virus-target", 200, 500, 500);
  const count = splitCellByVirus(p, "virus-target:0", { id: 1, x: 500, y: 500, r: 34 }, 5000);
  assert.equal(count, GAMEPLAY_CONFIG.virusFragments);
  assert.equal(p.cells.length, GAMEPLAY_CONFIG.virusFragments);
  assert.equal(p.mass, 200);
  assert.ok(p.cells.every(cell => cell.mass === 25));
  assert.ok(p.cells.every(cell => cell.merge_ready_at === 5000 + GAMEPLAY_CONFIG.mergeDelayMs));
});

test("virus does not split a small cell or a cell outside its collision radius", async () => {
  const { splitCellByVirus } = await import("../game-simulation.js");
  const small = player("small-virus-target", 80, 500, 500);
  const far = player("far-virus-target", 200, 100, 100);
  const virus = { id: 1, x: 500, y: 500, r: 34 };
  assert.equal(splitCellByVirus(small, "small-virus-target:0", virus, 5000), 0);
  assert.equal(splitCellByVirus(far, "far-virus-target:0", virus, 5000), 0);
  assert.equal(small.cells.length, 1);
  assert.equal(far.cells.length, 1);
});

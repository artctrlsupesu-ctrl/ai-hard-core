import test from "node:test";
import assert from "node:assert/strict";
import {
  GAMEPLAY_CONFIG,
  applyMassHunger,
  calculateMassHungerPerSecond,
  cellRadius,
  cellSpeed,
  ensurePlayerCells,
  mergePlayerCells,
  movePlayerCells,
  resolvePlayerAbsorption,
  splitPlayerCells,
  syncPlayerTotals,
  updateBoostEnergy
} from "../game-simulation.js";

function player(id, mass, x = 500, y = 500) {
  return { id, name: id, x, y, mass, color: "#73dfff" };
}

test("arena hazard cap matches the sparse four-virus production balance", () => {
  assert.equal(GAMEPLAY_CONFIG.maxViruses, 4);
});

test("mass hunger follows the requested 500/1000/10000 progression anchors", () => {
  const rates = [100, 500, 1000, 5000, 10000].map(mass => calculateMassHungerPerSecond(mass));
  assert.ok(rates.every((rate, index) => index === 0 || rate > rates[index - 1]));
  assert.equal(calculateMassHungerPerSecond(500), 1);
  assert.equal(calculateMassHungerPerSecond(1000), 4);
  assert.ok(Math.abs(calculateMassHungerPerSecond(10000) - 50) < 1e-9);
  assert.ok(calculateMassHungerPerSecond(100000) <= GAMEPLAY_CONFIG.hungerMaxRate);
  const small = player("hungry-small", 100);
  const large = player("hungry-large", 10000);
  const smallLoss = applyMassHunger(small, 1);
  const largeLoss = applyMassHunger(large, 1);
  assert.ok(largeLoss > smallLoss);
  assert.ok(Math.abs(small.mass - (100 - smallLoss)) < 1e-9);
  assert.ok(Math.abs(large.mass - (10000 - largeLoss)) < 1e-8);
  const split = player("hungry-split", 1000);
  split.cells = [
    { id: "a", x: 10, y: 10, mass: 600, color: "#fff" },
    { id: "b", x: 20, y: 20, mass: 400, color: "#fff" }
  ];
  const before = split.mass;
  const splitLoss = applyMassHunger(split, 1);
  assert.ok(Math.abs(before - split.mass - splitLoss) < 1e-8);
  assert.ok(Math.abs(split.cells[0].mass / split.cells[1].mass - 1.5) < 1e-8);
  const minimum = player("minimum-mass", 10);
  assert.equal(applyMassHunger(minimum, 10), 0);
  assert.equal(minimum.mass, 10);
});

test("cell size grows visibly as mass increases",()=>{
 assert.ok(cellRadius(100)>cellRadius(10)*1.5);
 assert.ok(cellRadius(500)>cellRadius(100));
});

test("cell radius visibly scales with mass",()=>{
 assert.ok(cellRadius(100)>cellRadius(10)*1.8);
 assert.ok(cellRadius(500)>cellRadius(100));
});

test("cell radius and speed follow mass; dash and purchased speed boosts are separate", () => {
  assert.ok(cellRadius(100) > cellRadius(25));
  assert.ok(cellSpeed(100) < cellSpeed(25));
  assert.ok(cellSpeed(1000) < cellSpeed(100));
  assert.equal(GAMEPLAY_CONFIG.baseSpeed, 110);
  assert.equal(GAMEPLAY_CONFIG.boostMultiplier, 1.25);
  assert.equal(GAMEPLAY_CONFIG.speedBoostMultiplier, 1.08);
  assert.equal(cellSpeed(10), 110);
  assert.ok(cellSpeed(1000) > 40, "large pilots retain useful maneuverability");
  assert.ok(cellSpeed(10) / cellSpeed(1000) < 2.5, "mass slowdown stays gradual");
  assert.ok(Math.abs(cellSpeed(10, true) - 137.5) < 1e-9);
  assert.ok(Math.abs(cellSpeed(25, true) / cellSpeed(25, false) - 1.25) < 0.000001);
  const normal = player("normal", 25, 100, 100);
  const boosted = player("boosted", 25, 100, 100);
  movePlayerCells(normal, { dx: 1, dy: 0, updated_at: 1000 }, 0.1, 1000);
  movePlayerCells(boosted, { dx: 1, dy: 0, speed_boost: true, updated_at: 1000 }, 0.1, 1000);
  assert.ok(Math.abs((boosted.x - 100) / (normal.x - 100) - 1.08) < 0.000001);
});

test("dash drains server-owned energy, requires directional fresh input, and regenerates on release", () => {
  const pilot = player("dash", 10);
  pilot.boost_energy = 100;
  const input = { dx: 1, dy: 0, boost: true, updated_at: 1000 };
  assert.equal(updateBoostEnergy(pilot, input, 0.1, 1000), true);
  assert.equal(pilot.boost_energy, 96.5);
  assert.equal(updateBoostEnergy(pilot, input, 0.1, 1100), true);
  assert.equal(pilot.boost_energy, 93);
  assert.equal(updateBoostEnergy(pilot, { ...input, dx: 0, dy: 0 }, 0.1, 1200), false);
  assert.equal(pilot.boost_energy, 95.2);
  assert.equal(updateBoostEnergy(pilot, input, 0.1, 2000), false);
  assert.equal(pilot.boost_energy, 97.4);
  pilot.boost_energy = 2;
  const freshInput = { ...input, updated_at: 1300 };
  assert.equal(updateBoostEnergy(pilot, freshInput, 0.1, 1300), true);
  assert.equal(pilot.boost_energy, 0);
  assert.equal(updateBoostEnergy(pilot, freshInput, 0.1, 1400), false);
  assert.equal(pilot.boost_energy, 0);
  assert.equal(updateBoostEnergy(pilot, { ...freshInput, boost: false }, 0.1, 1500), false);
  assert.equal(pilot.boost_energy, 2.2);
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

test("manual and virus splits keep every fragment inside world bounds", async () => {
  const world = { width: 2600, height: 1800 };
  const edge = player("edge-split", 100, 2599, 1799);
  splitPlayerCells(edge, 1, 1, 1000, GAMEPLAY_CONFIG, world);
  assert.ok(edge.cells.every(cell => cell.x >= 0 && cell.x <= world.width));
  assert.ok(edge.cells.every(cell => cell.y >= 0 && cell.y <= world.height));

  const { splitCellByVirus } = await import("../game-simulation.js");
  const virusEdge = player("edge-virus", 200, 2599, 1799);
  splitCellByVirus(virusEdge, "edge-virus:0", {
    id: 1, x: 2599, y: 1799, r: 34
  }, 2000, GAMEPLAY_CONFIG, world);
  assert.ok(virusEdge.cells.every(cell => cell.x >= 0 && cell.x <= world.width));
  assert.ok(virusEdge.cells.every(cell => cell.y >= 0 && cell.y <= world.height));
  assert.equal(edge.mass, 100);
  assert.ok(Math.abs(virusEdge.mass - 200) < 1e-9);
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

test("shield blocks absorption while active and expires on the server clock", () => {
  const hunter = player("shield-hunter", 100, 500, 500);
  const protectedPilot = player("shielded", 50, 500, 500);
  protectedPilot.shield_until = 20_000;
  assert.equal(resolvePlayerAbsorption([hunter, protectedPilot], { ...GAMEPLAY_CONFIG, now: 19_999 }).length, 0);
  assert.equal(protectedPilot.eliminated, undefined);
  assert.equal(resolvePlayerAbsorption([hunter, protectedPilot], { ...GAMEPLAY_CONFIG, now: 20_001 }).length, 1);
  assert.equal(protectedPilot.eliminated, true);
});

test("absorption-radius booster extends only the boosted player's eating reach", () => {
  const hunter = player("radius-hunter", 100, 500, 500);
  const prey = player("radius-prey", 50, 540, 500);
  assert.equal(resolvePlayerAbsorption([hunter, prey], { ...GAMEPLAY_CONFIG, now: 1000 }).length, 0);
  const boostedHunter = player("radius-boosted", 100, 500, 500);
  boostedHunter.absorb_radius_until = 2000;
  const boostedPrey = player("radius-boosted-prey", 50, 528, 500);
  const events = resolvePlayerAbsorption([boostedHunter, boostedPrey], { ...GAMEPLAY_CONFIG, now: 1000 });
  assert.equal(events.length, 1);
  assert.equal(events[0].eater_id, "radius-boosted");
});

test("Devourer hybrid hero receives a capped server-side absorption reach bonus", () => {
  const normal = player("normal-hero", 100, 500, 500);
  const preyA = player("normal-prey", 50, 522, 500);
  assert.equal(resolvePlayerAbsorption([normal, preyA], { ...GAMEPLAY_CONFIG, now: 1000 }).length, 0);
  const devourer = player("devourer-hero", 100, 500, 500);
  devourer.absorb_radius_multiplier = 1.25;
  const preyB = player("devourer-prey", 50, 522, 500);
  const events = resolvePlayerAbsorption([devourer, preyB], { ...GAMEPLAY_CONFIG, now: 1000 });
  assert.equal(events.length, 1);
  assert.equal(events[0].eater_id, "devourer-hero");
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
  assert.ok(Math.abs(p.mass - 200) < 1e-9);
  assert.ok(p.cells.every(cell => Math.abs(cell.mass - 200 / GAMEPLAY_CONFIG.virusFragments) < 1e-9));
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


function referenceResolvePlayerAbsorption(players, config = GAMEPLAY_CONFIG) {
  const events = [];
  const consumed = new Set();
  const cells = [];
  for (const current of players) {
    for (const cell of ensurePlayerCells(current)) cells.push({ player: current, cell });
  }
  for (let i = 0; i < cells.length; i++) {
    const a = cells[i];
    if (consumed.has(a.cell.id)) continue;
    for (let j = i + 1; j < cells.length; j++) {
      const b = cells[j];
      if (consumed.has(b.cell.id) || a.player.id === b.player.id) continue;
      const distance = Math.hypot(a.cell.x - b.cell.x, a.cell.y - b.cell.y);
      const aCanEat = a.cell.mass >= b.cell.mass * config.eatMassRatio &&
        distance <= cellRadius(a.cell.mass) - cellRadius(b.cell.mass) * config.eatDistanceFactor;
      const bCanEat = b.cell.mass >= a.cell.mass * config.eatMassRatio &&
        distance <= cellRadius(b.cell.mass) - cellRadius(a.cell.mass) * config.eatDistanceFactor;
      if (aCanEat && !bCanEat) {
        a.cell.mass += b.cell.mass;
        consumed.add(b.cell.id);
        events.push({ eater_id: a.player.id, eaten_id: b.player.id, mass_gained: b.cell.mass });
      } else if (bCanEat && !aCanEat) {
        b.cell.mass += a.cell.mass;
        consumed.add(a.cell.id);
        events.push({ eater_id: b.player.id, eaten_id: a.player.id, mass_gained: a.cell.mass });
        break;
      }
    }
  }
  if (consumed.size) {
    for (const current of players) {
      current.cells = ensurePlayerCells(current).filter(cell => !consumed.has(cell.id));
      if (current.cells.length) syncPlayerTotals(current);
      else current.eliminated = true;
    }
  }
  return events;
}

test("spatial PvP broad phase matches the original all-pairs absorption results at full room capacity", () => {
  let seed = 0xA57E210;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
  const source = Array.from({ length: 32 }, (_, playerIndex) => {
    const current = player("spatial-" + playerIndex, 10, 0, 0);
    current.cells = Array.from({ length: 16 }, (_, cellIndex) => ({
      id: current.id + ":" + cellIndex,
      x: random() < 0.35 ? 1200 + random() * 80 : random() * 2600,
      y: random() < 0.35 ? 800 + random() * 80 : random() * 1800,
      mass: 5 + random() * 1800,
      color: "#73dfff",
      vx: 0,
      vy: 0
    }));
    syncPlayerTotals(current);
    return current;
  });
  const optimized = structuredClone(source);
  const reference = structuredClone(source);
  const actualEvents = resolvePlayerAbsorption(optimized);
  const expectedEvents = referenceResolvePlayerAbsorption(reference);

  assert.deepEqual(actualEvents, expectedEvents);
  assert.deepEqual(
    optimized.map(current => ({ id: current.id, mass: current.mass, eliminated: current.eliminated, cells: current.cells })),
    reference.map(current => ({ id: current.id, mass: current.mass, eliminated: current.eliminated, cells: current.cells }))
  );
});


test("32-player arena simulation sustains three minutes of consecutive 20 Hz ticks without state corruption", () => {
  const players = Array.from({ length: 32 }, (_, playerIndex) => {
    const current = player("sustained-" + playerIndex, 160, 0, 0);
    current.cells = Array.from({ length: GAMEPLAY_CONFIG.maxCellsPerPlayer }, (_, cellIndex) => ({
      id: current.id + ":" + cellIndex,
      x: 40 + ((playerIndex * 73 + cellIndex * 131) % 2500),
      y: 40 + ((playerIndex * 97 + cellIndex * 79) % 1700),
      mass: 10,
      color: current.color,
      vx: 0,
      vy: 0,
      merge_ready_at: 0
    }));
    syncPlayerTotals(current);
    return current;
  });
  const inputs = players.map((_, index) => ({
    dx: Math.cos(index * 0.37),
    dy: Math.sin(index * 0.37),
    boost: false
  }));
  const world = { width: 2600, height: 1800 };

  for (let tick = 0; tick < 3600; tick++) {
    const now = 1000 + tick * 50;
    for (let index = 0; index < players.length; index++) {
      movePlayerCells(players[index], {
        ...inputs[index],
        updated_at: now
      }, 0.05, now, world);
    }
    assert.equal(resolvePlayerAbsorption(players).length, 0);
  }

  assert.equal(players.length, 32);
  for (const current of players) {
    assert.equal(current.cells.length, GAMEPLAY_CONFIG.maxCellsPerPlayer);
    assert.ok(Math.abs(current.mass - 160) < 0.000001);
    assert.ok(current.cells.every(cell =>
      Number.isFinite(cell.x) && Number.isFinite(cell.y) &&
      cell.x >= 0 && cell.x <= world.width &&
      cell.y >= 0 && cell.y <= world.height
    ));
  }
});

test("PvP absorption tracks consumed cell objects rather than potentially colliding IDs", () => {
  const eater = player("id-collision-eater", 100, 500, 500);
  const victim = player("id-collision-victim", 50, 500, 500);
  const unrelated = player("id-collision-unrelated", 20, 1500, 1200);
  eater.cells = [{ id: "shared-cell-id", x: 500, y: 500, mass: 100, color: "#fff" }];
  victim.cells = [{ id: "shared-cell-id", x: 500, y: 500, mass: 50, color: "#fff" }];
  unrelated.cells = [{ id: "shared-cell-id", x: 1500, y: 1200, mass: 20, color: "#fff" }];
  syncPlayerTotals(eater);
  syncPlayerTotals(victim);
  syncPlayerTotals(unrelated);

  const events = resolvePlayerAbsorption([eater, victim, unrelated]);

  assert.equal(events.length, 1);
  assert.equal(events[0].eater_id, eater.id);
  assert.equal(events[0].eaten_id, victim.id);
  assert.equal(eater.mass, 150);
  assert.equal(victim.cells.length, 0);
  assert.equal(victim.eliminated, true);
  assert.equal(unrelated.cells.length, 1);
  assert.equal(unrelated.cells[0].id, "shared-cell-id");
  assert.equal(unrelated.mass, 20);
});


test("AI bots can absorb weaker human players through the shared PvP resolver", () => {
  const bot = player("ai-hunter", 100, 500, 500);
  bot.is_bot = true;
  const human = player("human-pilot", 50, 500, 500);

  const events = resolvePlayerAbsorption([human, bot]);

  assert.equal(events.length, 1);
  assert.equal(events[0].eater_id, bot.id);
  assert.equal(events[0].eaten_id, human.id);
  assert.equal(bot.mass, 150);
  assert.equal(human.eliminated, true);
  assert.equal(human.cells.length, 0);
});

test("human players can still absorb weaker AI bots", () => {
  const human = player("human-hunter", 100, 500, 500);
  const bot = player("ai-victim", 50, 500, 500);
  bot.is_bot = true;

  const events = resolvePlayerAbsorption([bot, human]);

  assert.equal(events.length, 1);
  assert.equal(events[0].eater_id, human.id);
  assert.equal(events[0].eaten_id, bot.id);
  assert.equal(human.mass, 150);
  assert.equal(bot.eliminated, true);
  assert.equal(bot.cells.length, 0);
});


test("Nebula avatar passive adds a small authoritative absorption reach bonus", () => {
  const makeCells = (id, mass, x, avatar_absorb_multiplier = 1) => ({
    ...player(id, mass, x, 500),
    avatar_absorb_multiplier,
    cells: [{ id: id + ":0", x, y: 500, mass, color: "#73dfff", vx: 0, vy: 0 }]
  });
  const plainEater = makeCells("plain-eater", 50, 500);
  const plainVictim = makeCells("plain-victim", 10, 528);
  const plainEvents = resolvePlayerAbsorption([plainEater, plainVictim], {
    ...GAMEPLAY_CONFIG, now: 1000
  });
  assert.equal(plainEvents.length, 0, "base avatar should not reach this distance");

  const nebulaEater = makeCells("nebula-eater", 50, 500, 1.04);
  const nebulaVictim = makeCells("nebula-victim", 10, 528);
  const nebulaEvents = resolvePlayerAbsorption([nebulaEater, nebulaVictim], {
    ...GAMEPLAY_CONFIG, now: 1000
  });
  assert.equal(nebulaEvents.length, 1);
  assert.equal(nebulaEvents[0].eater_id, "nebula-eater");
});

import test from "node:test";
import assert from "node:assert/strict";
import {
  ARENA_EVENT_CONFIG,
  applyArenaEvent,
  createArenaEvent,
  getNextArenaEventAt,
  isArenaEventActive
} from "../game-events.js";

function player(id, mass, x, y) {
  return {
    id, x, y, mass, color: "#73dfff",
    cells: [{ id: id + ":0", x, y, mass, color: "#73dfff", vx: 0, vy: 0 }]
  };
}

test("event schedule stays within the configured first and repeat windows", () => {
  assert.equal(getNextArenaEventAt(1000, true, () => 0), 61000);
  assert.equal(getNextArenaEventAt(1000, true, () => 0.999), 90970);
  assert.equal(getNextArenaEventAt(1000, false, () => 0), 91000);
  assert.equal(getNextArenaEventAt(1000, false, () => 0.999), 120970);
});

test("all five event types are created with bounded durations and valid data", () => {
  const events = Array.from({ length: 5 }, (_, index) =>
    createArenaEvent(1000, { width: 2600, height: 1800 }, () => (index + 0.01) / 5, "experimental")
  );
  assert.deepEqual(new Set(events.map(event => event.type)), new Set(ARENA_EVENT_CONFIG.eventTypes));
  for (const event of events) {
    assert.equal(event.starts_at, 1000);
    assert.equal(event.ends_at - event.starts_at, ARENA_EVENT_CONFIG.durationMs);
    assert.ok(event.title.length > 0);
    assert.ok(event.description.length > 0);
    assert.ok(event.id.length > 0);
  }
});

test("Classic FFA events are rare positive bonuses, not hostile hazards", () => {
  const event = createArenaEvent(1000, { width: 900, height: 900 }, () => 0.99);
  assert.equal(event.type, "double_energy");
  assert.equal(event.multiplier, 2);
  assert.equal(ARENA_EVENT_CONFIG.firstEventMinDelayMs, 60_000);
  assert.equal(ARENA_EVENT_CONFIG.firstEventMaxDelayMs, 90_000);
  assert.equal(ARENA_EVENT_CONFIG.nextEventMinDelayMs, 90_000);
  assert.equal(ARENA_EVENT_CONFIG.nextEventMaxDelayMs, 120_000);
});

test("event is active only inside its time window", () => {
  const event = createArenaEvent(1000, undefined, () => 0.01);
  assert.equal(isArenaEventActive(event, 999), false);
  assert.equal(isArenaEventActive(event, 1000), true);
  assert.equal(isArenaEventActive(event, 1000 + ARENA_EVENT_CONFIG.durationMs), false);
});

test("gravity anomaly gently accelerates cells toward its zone", () => {
  const pilot = player("pilot", 20, 100, 100);
  const event = {
    id: "gravity-test", type: "gravity_anomaly", starts_at: 0, ends_at: 10000,
    zone: { x: 200, y: 100, radius: 250, strength: 100 }
  };
  applyArenaEvent([pilot], event, 0.1, 1000);
  assert.ok(pilot.cells[0].vx > 0);
  assert.equal(pilot.cells[0].vy, 0);
});

test("double energy is represented by a bounded two-times multiplier", () => {
  const event = createArenaEvent(1000, undefined, () => 0.21);
  assert.equal(event.type, "double_energy");
  assert.equal(event.multiplier, 2);
});

test("meteor impact damages each player at most once per meteor and never eliminates a starter cell", () => {
  const pilot = player("pilot", 10, 500, 500);
  const event = {
    id: "meteor-test", type: "meteor_shower", starts_at: 0, ends_at: 10000,
    meteors: [{ id: 1, x: 500, y: 500, radius: 86, impact_at: 100, impacted_at: 0, hit_player_ids: [] }]
  };
  const first = applyArenaEvent([pilot], event, 0.05, 100);
  const afterFirst = pilot.mass;
  const second = applyArenaEvent([pilot], event, 0.05, 150);
  assert.deepEqual(first.meteorHits, ["pilot"]);
  assert.equal(second.meteorHits.length, 0);
  assert.equal(pilot.mass, afterFirst);
  assert.ok(pilot.mass >= 10);
});

test("hunter pursues a pilot, can be defeated by a larger cell, and never kills a starter cell", () => {
  const pilot = player("pilot", 200, 500, 500);
  const event = {
    id: "hunter-test", type: "hunter", starts_at: 0, ends_at: 10000,
    hunter: { x: 500, y: 500, radius: 34, mass: 125, speed: 112, last_attack_at: 0 }
  };
  const result = applyArenaEvent([pilot], event, 0.05, 1000);
  assert.equal(result.hunterDefeatedBy, "pilot");
  assert.equal(event.defeated_by, "pilot");
  assert.ok(event.ends_at <= 2500);
});


test("space darkness publishes a bounded visibility radius without changing player state", () => {
  const event = createArenaEvent(1000, undefined, () => 0.41, "experimental");
  assert.equal(event.type, "space_darkness");
  assert.ok(event.visibility_radius >= 150 && event.visibility_radius <= 500);
  const pilot = player("pilot", 25, 500, 500);
  const before = structuredClone(pilot);
  const result = applyArenaEvent([pilot], event, 0.05, 1000);
  assert.deepEqual(pilot, before);
  assert.deepEqual(result, { hunterDefeatedBy: null, meteorHits: [], changed: false });
});

test("meteor warnings precede impact and hunter pressure remains non-lethal to starter mass", () => {
  const meteor = createArenaEvent(1000, undefined, () => 0.61, "experimental");
  assert.equal(meteor.type, "meteor_shower");
  assert.equal(meteor.meteors.length, 3);
  assert.ok(meteor.meteors.every((item, index) =>
    item.warning_ms === 2500 && item.impact_at >= meteor.starts_at + 4000 + index * 4500
  ));

  const pilot = player("starter", 10, 500, 500);
  const hunter = {
    id: "hunter-pressure", type: "hunter", starts_at: 0, ends_at: 10000,
    hunter: { x: 500, y: 500, radius: 34, mass: 125, speed: 112, last_attack_at: 0 }
  };
  applyArenaEvent([pilot], hunter, 0.05, 4000);
  assert.ok(pilot.mass >= 10);
  assert.equal(hunter.defeated_by, undefined);
});

test("invalid players or expired events are harmless", () => {
  const event = { id: "expired", type: "gravity_anomaly", starts_at: 0, ends_at: 10, zone: { x: 1, y: 1, radius: 2, strength: 1 } };
  assert.doesNotThrow(() => applyArenaEvent(null, event, 0.1, 20));
  assert.equal(isArenaEventActive(null, 20), false);
});

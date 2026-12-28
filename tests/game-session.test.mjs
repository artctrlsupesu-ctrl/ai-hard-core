import test from "node:test";
import assert from "node:assert/strict";
import {
  PLAYER_RECOVERY_TTL_MS,
  createRecoverablePlayerState,
  isRecoverablePlayerState,
  consumeGameTicket
} from "../game-session.js";

test("player snapshots preserve cells and remove stale movement impulses", () => {
  const player = {
    id: "pilot-1", name: "Pilot", x: 500, y: 600, mass: 40,
    color: "#73dfff", cells: [{ id: "c1", x: 500, y: 600, mass: 40, vx: 90, vy: -30 }],
    speed_boost_until: 1000, pellet_magnet_until: 2000,
    eject_efficiency_until: 3000, boost_energy: 37, eliminated: false, cell_sequence: 4,
    round_completed_event_ids: ["event-1", "event-2"]
  };
  const snapshot = createRecoverablePlayerState(player, 12345, 20000);
  assert.equal(snapshot.id, "pilot-1");
  assert.equal(snapshot.mass, 40);
  assert.equal(snapshot.boost_energy, 37);
  assert.equal(snapshot.cells[0].vx, 0);
  assert.equal(snapshot.cells[0].vy, 0);
  assert.equal(snapshot.round_started_at, 12345);
  assert.equal(snapshot.saved_at, 20000);
  assert.deepEqual(snapshot.round_completed_event_ids, ["event-1", "event-2"]);
});

test("recovery is allowed only inside the same round and sixty-second window", () => {
  const snapshot = createRecoverablePlayerState({
    id: "pilot-2", x: 10, y: 20, mass: 10,
    cells: [{ id: "pilot-2:0", x: 10, y: 20, mass: 10 }]
  }, 5000, 10000);
  assert.equal(PLAYER_RECOVERY_TTL_MS, 60000);
  assert.equal(isRecoverablePlayerState(snapshot, 5000, 20000), true);
  assert.equal(isRecoverablePlayerState(snapshot, 5001, 20000), false);
  assert.equal(isRecoverablePlayerState(snapshot, 5000, 80000), false);
  assert.equal(isRecoverablePlayerState({ ...snapshot, leaving: true }, 5000, 20000), false);
});

test("invalid or expired snapshots cannot restore player identity or state", () => {
  assert.equal(isRecoverablePlayerState(null, 1, 2), false);
  assert.equal(isRecoverablePlayerState({ id: "x", saved_at: 1 }, 1, 2), false);
  assert.equal(isRecoverablePlayerState({ id: "x", saved_at: 5000, round_started_at: 1 }, 1, 2), false);
});

test("recovery snapshots must belong to the Telegram identity requesting the restore", () => {
  const snapshot = createRecoverablePlayerState({
    id: "owner-123", x: 10, y: 20, mass: 10,
    cells: [{ id: "owner-123:0", x: 10, y: 20, mass: 10 }]
  }, 5000, 10000);
  assert.equal(isRecoverablePlayerState(snapshot, 5000, 20000, "owner-123"), true);
  assert.equal(isRecoverablePlayerState(snapshot, 5000, 20000, "attacker-456"), false);
});


test("recovery accepts the exact TTL boundary and rejects corrupted spatial or mass state", () => {
  const snapshot = createRecoverablePlayerState({
    id: "pilot-boundary",
    x: 100,
    y: 200,
    mass: 25,
    cells: [{ id: "cell-1", x: 100, y: 200, mass: 25 }]
  }, 7000, 10000);

  assert.equal(isRecoverablePlayerState(snapshot, 7000, 70000), true);
  assert.equal(isRecoverablePlayerState(snapshot, 7000, 70001), false);
  assert.equal(isRecoverablePlayerState({ ...snapshot, x: Number.NaN }, 7000, 20000), false);
  assert.equal(isRecoverablePlayerState({ ...snapshot, y: Number.POSITIVE_INFINITY }, 7000, 20000), false);
  assert.equal(isRecoverablePlayerState({ ...snapshot, mass: -1 }, 7000, 20000), false);
  assert.equal(isRecoverablePlayerState({ ...snapshot, x: 2601 }, 7000, 20000), false);
  assert.equal(isRecoverablePlayerState({ ...snapshot, y: -1 }, 7000, 20000), false);
  assert.equal(isRecoverablePlayerState({
    ...snapshot,
    cells: [{ id: "cell-1", x: 100, y: Number.NaN, mass: 25 }]
  }, 7000, 20000), false);
  assert.equal(isRecoverablePlayerState({
    ...snapshot,
    cells: Array.from({ length: 65 }, () => ({ x: 1, y: 1, mass: 1 }))
  }, 7000, 20000), false);
});


test("recovery snapshots reject excessive, duplicate, unidentified, or out-of-world cells", () => {
  const base = createRecoverablePlayerState({
    id: "pilot-cell-validation",
    x: 100, y: 200, mass: 20,
    cells: [
      { id: "cell-a", x: 100, y: 200, mass: 10 },
      { id: "cell-b", x: 110, y: 210, mass: 10 }
    ]
  }, 9000, 10000);

  assert.equal(isRecoverablePlayerState(base, 9000, 11000), true);
  assert.equal(isRecoverablePlayerState({
    ...base,
    cells: Array.from({ length: 17 }, (_, i) => ({
      id: "cell-" + i, x: 100, y: 200, mass: 1
    }))
  }, 9000, 11000), false);
  assert.equal(isRecoverablePlayerState({
    ...base,
    cells: [base.cells[0], { ...base.cells[1], id: "cell-a" }]
  }, 9000, 11000), false);
  assert.equal(isRecoverablePlayerState({
    ...base,
    cells: [{ ...base.cells[0], id: "" }]
  }, 9000, 11000), false);
  assert.equal(isRecoverablePlayerState({
    ...base,
    cells: [{ ...base.cells[0], x: 2601 }]
  }, 9000, 11000), false);
  assert.equal(isRecoverablePlayerState({
    ...base,
    cells: [{ ...base.cells[0], y: -1 }]
  }, 9000, 11000), false);
});

test("multiplayer room tickets can be consumed only once during their validity window", async () => {
  const data = new Map();
  const storage = {
    async get(key) { return data.get(key); },
    async put(key, value) { data.set(key, structuredClone(value)); }
  };
  const ticketId = "123e4567-e89b-42d3-a456-426614174000";
  assert.equal(await consumeGameTicket(storage, ticketId, 100000, 10000), true);
  assert.equal(await consumeGameTicket(storage, ticketId, 100000, 10001), false);
  assert.equal(await consumeGameTicket(storage, "not-a-uuid", 100000, 10000), false);
  assert.equal(await consumeGameTicket(storage, "123e4567-e89b-42d3-a456-426614174001", 9999, 10000), false);
});

test("expired ticket replay records are pruned before a new ticket is consumed", async () => {
  const data = new Map([["used_game_tickets", [
    { id: "expired-ticket", expires_at: 9999 },
    { id: "live-ticket", expires_at: 11000 }
  ]]]);
  const storage = {
    async get(key) { return data.get(key); },
    async put(key, value) { data.set(key, structuredClone(value)); }
  };
  const nextId = "123e4567-e89b-42d3-a456-426614174002";
  assert.equal(await consumeGameTicket(storage, nextId, 12000, 10000), true);
  assert.deepEqual(data.get("used_game_tickets"), [
    { id: "live-ticket", expires_at: 11000 },
    { id: nextId, expires_at: 12000 }
  ]);
});


test("recovery snapshots require cell mass to match the player total", () => {
  const snapshot = createRecoverablePlayerState({
    id: "pilot-mass-integrity",
    x: 100,
    y: 200,
    mass: 30,
    cells: [
      { id: "cell-a", x: 100, y: 200, mass: 10 },
      { id: "cell-b", x: 120, y: 220, mass: 20 }
    ]
  }, 12000, 13000);

  assert.equal(isRecoverablePlayerState(snapshot, 12000, 14000), true);
  assert.equal(isRecoverablePlayerState({
    ...snapshot,
    mass: 31
  }, 12000, 14000), false);
  assert.equal(isRecoverablePlayerState({
    ...snapshot,
    cells: []
  }, 12000, 14000), false);
});

test("empty recovery snapshots are valid only for eliminated players with zero mass", () => {
  const eliminated = createRecoverablePlayerState({
    id: "pilot-eliminated",
    x: 100,
    y: 200,
    mass: 0,
    cells: [],
    eliminated: true
  }, 15000, 16000);

  assert.equal(isRecoverablePlayerState(eliminated, 15000, 17000), true);
  assert.equal(isRecoverablePlayerState({
    ...eliminated,
    eliminated: false
  }, 15000, 17000), false);
  assert.equal(isRecoverablePlayerState({
    ...eliminated,
    mass: 1
  }, 15000, 17000), false);
});


test("reconnect snapshots preserve only the four supported hero ability cooldowns", () => {
  const snapshot = createRecoverablePlayerState({
    id: "pilot-ability-cooldowns",
    x: 100, y: 200, mass: 10,
    cells: [{ id: "cell-1", x: 100, y: 200, mass: 10 }],
    ability_cooldowns: {
      dash: 11000, shield: 12000, impulse: 13000, absorb: 14000,
      unsupported: 999999
    }
  }, 18000, 19000);
  assert.deepEqual(snapshot.ability_cooldowns, {
    dash: 11000, shield: 12000, impulse: 13000, absorb: 14000
  });
});


test("reconnect snapshots preserve mass teleport and recoil cooldowns", () => {
  const snapshot = createRecoverablePlayerState({
    id: "pilot-mass-actions",
    x: 100, y: 200, mass: 10,
    cells: [{ id: "cell-1", x: 100, y: 200, mass: 10 }],
    mass_action_cooldowns: { teleport: 21000, recoil: 22000, unsupported: 999999 }
  }, 23000, 24000);
  assert.deepEqual(snapshot.mass_action_cooldowns, { teleport: 21000, recoil: 22000 });
});

import test from "node:test";
import assert from "node:assert/strict";
import {
  PLAYER_RECOVERY_TTL_MS,
  createRecoverablePlayerState,
  isRecoverablePlayerState
} from "../game-session.js";

test("player snapshots preserve cells and remove stale movement impulses", () => {
  const player = {
    id: "pilot-1", name: "Pilot", x: 500, y: 600, mass: 40,
    color: "#73dfff", cells: [{ id: "c1", x: 500, y: 600, mass: 40, vx: 90, vy: -30 }],
    speed_boost_until: 1000, pellet_magnet_until: 2000,
    eject_efficiency_until: 3000, eliminated: false, cell_sequence: 4,
    round_completed_event_ids: ["event-1", "event-2"]
  };
  const snapshot = createRecoverablePlayerState(player, 12345, 20000);
  assert.equal(snapshot.id, "pilot-1");
  assert.equal(snapshot.mass, 40);
  assert.equal(snapshot.cells[0].vx, 0);
  assert.equal(snapshot.cells[0].vy, 0);
  assert.equal(snapshot.round_started_at, 12345);
  assert.equal(snapshot.saved_at, 20000);
  assert.deepEqual(snapshot.round_completed_event_ids, ["event-1", "event-2"]);
});

test("recovery is allowed only inside the same round and sixty-second window", () => {
  const snapshot = createRecoverablePlayerState({
    id: "pilot-2", x: 10, y: 20, mass: 10, cells: []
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
    id: "owner-123", x: 10, y: 20, mass: 10, cells: []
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
  assert.equal(isRecoverablePlayerState({
    ...snapshot,
    cells: [{ id: "cell-1", x: 100, y: Number.NaN, mass: 25 }]
  }, 7000, 20000), false);
  assert.equal(isRecoverablePlayerState({
    ...snapshot,
    cells: Array.from({ length: 65 }, () => ({ x: 1, y: 1, mass: 1 }))
  }, 7000, 20000), false);
});

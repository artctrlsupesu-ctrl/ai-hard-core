import test from "node:test";
import assert from "node:assert/strict";
import { GameRoom } from "../game-room.js";

function createSocket(player) {
  let attachment = structuredClone(player);
  const messages = [];
  return {
    messages,
    deserializeAttachment() { return structuredClone(attachment); },
    serializeAttachment(value) { attachment = structuredClone(value); },
    send(value) { messages.push(JSON.parse(value)); },
    close() {},
    get attachment() { return structuredClone(attachment); }
  };
}

function createRoom(players, now = 10_000, initialPellets = [{ id: 1, x: 2500, y: 1700, r: 3, color: "#73dfff" }]) {
  const data = new Map([
    ["round_started_at", now - 1000],
    ["pellets", initialPellets],
    ["ai_bots", []]
  ]);
  const sockets = players.map(createSocket);
  const storage = {
    async get(key) { return data.get(key); },
    async put(key, value) { data.set(key, structuredClone(value)); },
    async delete(key) { data.delete(key); }
  };
  const ctx = {
    storage,
    getWebSockets() { return sockets; },
    acceptWebSocket() {}
  };
  const room = new GameRoom(ctx, {});
  return { room, sockets, data, now };
}

function makePlayer(id, mass, x, y, input = {}) {
  return {
    id,
    name: id,
    x,
    y,
    mass,
    color: "#73dfff",
    lastUpdate: 0,
    last_input_at: 0,
    input_dx: input.dx || 0,
    input_dy: input.dy || 0,
    input_boost: false,
    input_updated_at: input.updated_at || 0,
    cells: [{
      id: id + ":0",
      x,
      y,
      mass,
      color: "#73dfff",
      vx: 0,
      vy: 0,
      merge_ready_at: 0
    }]
  };
}

test("GameRoom simulation moves cells on a fixed server tick and ignores stale input", async () => {
  const now = 10_000;
  const { room, sockets } = createRoom([
    makePlayer("moving", 10, 100, 100, { dx: 1, updated_at: now }),
    makePlayer("idle", 10, 200, 200, { dx: 1, updated_at: now - 1000 })
  ]);
  await room.simulationStep(now);
  assert.ok(sockets[0].attachment.x > 100);
  assert.equal(sockets[1].attachment.x, 200);
  room.stopSimulationLoop();
});

test("GameRoom resolves PvP on the server and schedules eliminated player respawn", async () => {
  const now = 10_000;
  const { room, sockets } = createRoom([
    makePlayer("big", 100, 500, 500),
    makePlayer("small", 50, 500, 500)
  ]);
  await room.simulationStep(now);
  assert.equal(sockets[0].attachment.mass, 150);
  assert.equal(sockets[1].attachment.eliminated, true);
  assert.equal(sockets[1].attachment.mass, 0);
  assert.equal(sockets[1].attachment.respawn_at, now + 2000);
  room.stopSimulationLoop();
});

test("GameRoom accepts split input and persists the resulting cells in the socket attachment", async () => {
  const now = Date.now();
  const { room, sockets } = createRoom([
    makePlayer("splitter", 100, 500, 500)
  ], now);
  const player = sockets[0].attachment;
  player.last_input_at = now - 1000;
  sockets[0].serializeAttachment(player);

  await room.processWebSocketMessage(sockets[0], JSON.stringify({
    type: "split",
    dx: 1,
    dy: 0
  }));

  assert.equal(sockets[0].attachment.cells.length, 2);
  assert.equal(sockets[0].attachment.mass, 100);
  room.stopSimulationLoop();
});

test("GameRoom automatically merges eligible same-player cells during the server tick", async () => {
  const now = 10_000;
  const p = makePlayer("merger", 100, 500, 500);
  p.cells = [
    { id: "merger:a", x: 500, y: 500, mass: 50, color: "#fff", vx: 0, vy: 0, merge_ready_at: 0 },
    { id: "merger:b", x: 500, y: 500, mass: 50, color: "#fff", vx: 0, vy: 0, merge_ready_at: 0 }
  ];
  const { room, sockets } = createRoom([p]);
  await room.simulationStep(now);
  assert.equal(sockets[0].attachment.cells.length, 1);
  assert.equal(sockets[0].attachment.mass, 100);
  room.stopSimulationLoop();
});


test("GameRoom virus collision splits a large player cell and preserves total mass", async () => {
  const now = 10_000;
  const { room, sockets } = createRoom([
    makePlayer("virus-hit", 200, 260, 300)
  ]);
  await room.simulationStep(now);
  assert.equal(sockets[0].attachment.cells.length, 8);
  assert.equal(sockets[0].attachment.mass, 200);
  assert.equal(sockets[0].attachment.cells.every(cell => cell.mass === 25), true);
  room.stopSimulationLoop();
});

test("GameRoom consumes seven ejected pellets to spawn a new virus", async () => {
  const now = 10_000;
  const ejected = Array.from({ length: 7 }, (_, index) => ({
    id: index + 1,
    x: 260,
    y: 300,
    r: 6,
    color: "#73dfff",
    kind: "ejected",
    vx: 0,
    vy: 0
  }));
  const { room, sockets, data } = createRoom([
    makePlayer("feeder", 10, 1500, 900)
  ], now, ejected);
  await room.simulationStep(now);
  const viruses = data.get("viruses");
  assert.equal(viruses.length, 13);
  assert.equal(viruses[0].feed_count, 0);
  const state = sockets[0].messages.find(message => message.type === "state");
  assert.equal(state.viruses.length, 13);
  assert.equal(state.virus_events.some(event => event.type === "virus_created"), true);
  room.stopSimulationLoop();
});


test("GameRoom ejects a moving server-owned mass pellet and charges the source cell", async () => {
  const now = Date.now();
  const { room, sockets, data } = createRoom([
    makePlayer("ejector", 100, 500, 500)
  ], now);
  const player = sockets[0].attachment;
  player.last_input_at = now - 1000;
  sockets[0].serializeAttachment(player);

  await room.processWebSocketMessage(sockets[0], JSON.stringify({
    type: "eject",
    dx: 1,
    dy: 0
  }));

  const pellets = data.get("pellets");
  const ejected = pellets.find(pellet => pellet.kind === "ejected");
  assert.ok(ejected);
  assert.equal(ejected.vx, 280);
  assert.equal(ejected.mass, 5);
  assert.equal(sockets[0].attachment.mass, 95);
  room.stopSimulationLoop();
});


test("reabsorbing ejected mass restores its full mass value without a pellet reward", async () => {
  const now = 10_000;
  const ejected = {
    id: 1, x: 500, y: 500, r: 6, mass: 5, color: "#73dfff",
    kind: "ejected", vx: 0, vy: 0
  };
  const { room, sockets } = createRoom([
    makePlayer("reabsorber", 100, 500, 500)
  ], now, [ejected]);
  await room.simulationStep(now);
  assert.equal(sockets[0].attachment.mass, 105);
  room.stopSimulationLoop();
});


test("unexpected disconnect stores a short-lived server-authoritative player snapshot", async () => {
  const { room, sockets, data } = createRoom([
    makePlayer("recoverable", 45, 700, 800)
  ]);
  await room.remove(sockets[0]);
  const snapshot = data.get("player_state:recoverable");
  assert.ok(snapshot);
  assert.equal(snapshot.mass, 45);
  assert.equal(snapshot.x, 700);
  assert.equal(snapshot.y, 800);
  assert.equal(snapshot.round_started_at, 9000);
  assert.equal(sockets[0].attachment.removed, true);
  assert.ok(Number.isFinite(data.get("room_empty_at")));
  room.stopSimulationLoop();
});

test("explicit leave deletes recovery snapshot and closes an empty round", async () => {
  const { room, sockets, data } = createRoom([
    makePlayer("leaving", 25, 400, 500)
  ]);
  const player = sockets[0].attachment;
  player.leaving = true;
  sockets[0].serializeAttachment(player);
  await room.remove(sockets[0]);
  assert.equal(data.has("player_state:leaving"), false);
  assert.equal(data.get("round_started_at"), null);
  assert.equal(data.get("room_empty_at"), null);
  room.stopSimulationLoop();
});


test("an empty room starts a fresh round after the sixty-second recovery window", async () => {
  const now = Date.now();
  const { room, data } = createRoom([]);
  data.set("round_started_at", now - 200_000);
  data.set("room_empty_at", now - 60_001);
  const round = await room.getRoundTimes();
  assert.ok(round.round_started_at >= now);
  assert.equal(data.get("room_empty_at"), null);
  assert.deepEqual(data.get("ai_bots"), []);
  room.stopSimulationLoop();
});

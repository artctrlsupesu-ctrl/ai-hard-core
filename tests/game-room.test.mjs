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

function createRoom(players, now = 10_000) {
  const data = new Map([
    ["round_started_at", now - 1000],
    ["pellets", [{ id: 1, x: 2500, y: 1700, r: 3, color: "#73dfff" }]],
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

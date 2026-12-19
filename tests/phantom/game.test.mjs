import test from "node:test";
import assert from "node:assert/strict";
import worker, { GameRoom } from "../../index.js";
import { createGameTicket, verifyGameTicket, massDecayRate, decayMass } from "../../game-room-1.0.006.js";
import {
  PHANTOM,
  createPhantomD1,
  createPhantomEnvironment,
  createTelegramInitData,
  installPhantomTelegramApi
} from "./fixtures.mjs";

function request(path, init = {}) {
  return new Request("https://phantom.local" + path, init);
}

function ownerHeaders() {
  return { "Content-Type": "application/json", Authorization: "Bearer " + PHANTOM.coreAccessKey };
}

function telegramUpdate(updateId, text, options = {}) {
  const userId = options.userId ?? Number(PHANTOM.ownerTelegramId);
  const chatId = options.chatId ?? userId;
  return {
    update_id: updateId,
    message: {
      message_id: updateId,
      from: { id: userId },
      chat: { id: chatId, type: options.chatType ?? "private" },
      ...(text === null ? {} : { text })
    }
  };
}

async function sendWebhook(env, update, secret = PHANTOM.webhookSecret) {
  return worker.fetch(request("/telegram/webhook", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Telegram-Bot-Api-Secret-Token": secret
    },
    body: JSON.stringify(update)
  }), env);
}

class FakeSocket {
  constructor() { this.attachment = null; this.messages = []; }
  serializeAttachment(value) { this.attachment = structuredClone(value); }
  deserializeAttachment() { return structuredClone(this.attachment); }
  send(value) { this.messages.push(JSON.parse(value)); }
}

function fakeRoomContext(seedSockets = [], pellets = [{ id: 1, x: 1300, y: 900, r: 3, color: "#fff" }]) {
  const values = new Map([["pellets", pellets]]);
  const sockets = [...seedSockets];
  return {
    sockets,
    storage: {
      async get(key) { return values.get(key); },
      async put(key, value) { values.set(key, structuredClone(value)); }
    },
    getWebSockets() { return sockets; },
    acceptWebSocket(socket) { sockets.push(socket); }
  };
}

async function withFakeWebSocketPair(run) {
  const previousPair = globalThis.WebSocketPair;
  const NativeResponse = globalThis.Response;
  globalThis.WebSocketPair = class {
    constructor() { return [new FakeSocket(), new FakeSocket()]; }
  };
  // Cloudflare Workers supports a 101 response with a webSocket property;
  // Node's standard Response rejects status 101, so emulate that one edge.
  globalThis.Response = new Proxy(NativeResponse, {
    construct(target, args) {
      if (args[1]?.status === 101) {
        return { status: 101, webSocket: args[1].webSocket };
      }
      return Reflect.construct(target, args, target);
    }
  });
  try { return await run(); }
  finally {
    if (previousPair === undefined) delete globalThis.WebSocketPair;
    else globalThis.WebSocketPair = previousPair;
    globalThis.Response = NativeResponse;
  }
}

test("PHANTOM GAME: all six core agents are present in the isolated roster", async () => {
  const env = createPhantomEnvironment();
  const response = await worker.fetch(request("/api/agents", { headers: ownerHeaders() }), env);
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.deepEqual(body.agents.map(agent => agent.name), [
    "Imperator", "Architect", "Backend", "Frontend", "QA", "Security"
  ]);
  assert.ok(body.agents.every(agent => agent.is_active === 1));
});

test("PHANTOM GAME: owner receives a signed, room-bound, short-lived game ticket", async () => {
  const env = createPhantomEnvironment();
  const initData = await createTelegramInitData(PHANTOM.botToken, {
    id: Number(PHANTOM.ownerTelegramId), first_name: "Owner"
  });
  const response = await worker.fetch(request("/game/room-ticket", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ room: "phantom-arena", initData })
  }), env);
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.success, true);
  assert.equal(body.room, "phantom-arena");
  assert.equal(body.expires_in, 60);
  const identity = await verifyGameTicket(body.ticket, PHANTOM.coreAccessKey);
  assert.equal(identity.user_id, PHANTOM.ownerTelegramId);
  assert.equal(identity.room, "phantom-arena");
});

test("PHANTOM GAME: room-ticket rejects invalid Telegram signatures and malformed room names", async () => {
  const env = createPhantomEnvironment();
  const badAuth = await worker.fetch(request("/game/room-ticket", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ room: "arena", initData: "forged" })
  }), env);
  assert.equal(badAuth.status, 401);

  const validInitData = await createTelegramInitData(PHANTOM.botToken, {
    id: Number(PHANTOM.ownerTelegramId), first_name: "Owner"
  });
  const badRoom = await worker.fetch(request("/game/room-ticket", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ room: "../outside", initData: validInitData })
  }), env);
  assert.equal(badRoom.status, 400);
});

test("PHANTOM GAME: profile and leaderboard endpoints require signed Mini App identity", async () => {
  const env = createPhantomEnvironment();
  const unauthorized = await worker.fetch(request("/game/profile", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ initData: "invalid" })
  }), env);
  assert.equal(unauthorized.status, 401);

  const initData = await createTelegramInitData(PHANTOM.botToken, {
    id: Number(PHANTOM.ownerTelegramId), first_name: "Owner"
  });
  const profileResponse = await worker.fetch(request("/game/profile", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ initData })
  }), env);
  const profile = await profileResponse.json();
  assert.equal(profileResponse.status, 200);
  assert.deepEqual(profile.profile, {
    display_name: "Owner", xp: 0, coins: 0, pellets_collected: 0, mass_gained: 0
  });

  env.__phantom.db.profiles.set("700000001", {
    display_name: "Owner", xp: 12, coins: 24, pellets_collected: 12, mass_gained: 1.92
  });
  const boardResponse = await worker.fetch(request("/game/leaderboard", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ initData })
  }), env);
  const board = await boardResponse.json();
  assert.equal(boardResponse.status, 200);
  assert.equal(board.leaders[0].display_name, "Owner");
  assert.equal(board.leaders[0].xp, 12);
});

test("PHANTOM GAME: room connection rejects malformed room and missing ticket", async () => {
  const env = createPhantomEnvironment();
  const badRoom = await worker.fetch(request("/game/room-connect?room=../x&ticket=x"), env);
  assert.equal(badRoom.status, 400);
  const missingTicket = await worker.fetch(request("/game/room-connect?room=arena"), env);
  assert.equal(missingTicket.status, 401);

  const ticket = await createGameTicket({
    user_id: PHANTOM.ownerTelegramId, name: "Owner",
    room: "arena", exp: Date.now() + 60000
  }, PHANTOM.coreAccessKey);
  const connected = await worker.fetch(request(
    "/game/room-connect?room=arena&ticket=" + encodeURIComponent(ticket)
  ), env);
  const body = await connected.json();
  assert.equal(connected.status, 200);
  assert.equal(body.phantom, true);
  assert.equal(body.room, "arena");
  assert.equal(body.upgrade, "websocket");
});

test("PHANTOM GAME: valid game ticket joins a room and sends a welcome snapshot", async () => {
  await withFakeWebSocketPair(async () => {
    const env = createPhantomEnvironment();
    const ctx = fakeRoomContext();
    const room = new GameRoom(ctx, env);
    const ticket = await createGameTicket({
      user_id: PHANTOM.ownerTelegramId, name: "Owner",
      room: "phantom-arena", exp: Date.now() + 60000
    }, PHANTOM.coreAccessKey);
    const previousRandom = Math.random;
    Math.random = () => 0.5;
    try {
      const response = await room.handleFetch(request(
        "/connect?room=phantom-arena&ticket=" + encodeURIComponent(ticket),
        { headers: { Upgrade: "websocket" } }
      ));
      assert.equal(response.status, 101);
      assert.equal(ctx.sockets.length, 1);
      const welcome = ctx.sockets[0].messages[0];
      assert.equal(welcome.type, "welcome");
      assert.equal(welcome.self.id, PHANTOM.ownerTelegramId);
      assert.equal(welcome.self.name, "Owner");
      assert.equal(welcome.self.mass, 32);
      assert.equal(welcome.self.coins, 30);
      assert.equal(welcome.world.width, 2600);
      assert.equal(welcome.pellets.length, 1);
    } finally { Math.random = previousRandom; }
  });
});

test("PHANTOM GAME: invalid, expired, and cross-room tickets cannot join", async () => {
  await withFakeWebSocketPair(async () => {
    const room = new GameRoom(fakeRoomContext(), createPhantomEnvironment());
    const validShapeExpired = await createGameTicket({
      user_id: PHANTOM.ownerTelegramId, name: "Owner",
      room: "arena", exp: Date.now() - 1
    }, PHANTOM.coreAccessKey);
    const expired = await room.handleFetch(request(
      "/connect?room=arena&ticket=" + encodeURIComponent(validShapeExpired),
      { headers: { Upgrade: "websocket" } }
    ));
    assert.equal(expired.status, 401);

    const wrongRoomTicket = await createGameTicket({
      user_id: PHANTOM.ownerTelegramId, name: "Owner",
      room: "other-room", exp: Date.now() + 60000
    }, PHANTOM.coreAccessKey);
    const wrongRoom = await room.handleFetch(request(
      "/connect?room=arena&ticket=" + encodeURIComponent(wrongRoomTicket),
      { headers: { Upgrade: "websocket" } }
    ));
    assert.equal(wrongRoom.status, 401);
    const forged = await room.handleFetch(request(
      "/connect?room=arena&ticket=forged", { headers: { Upgrade: "websocket" } }
    ));
    assert.equal(forged.status, 401);
  });
});

test("PHANTOM GAME: duplicate player and full room are rejected", async () => {
  await withFakeWebSocketPair(async () => {
    const duplicate = new FakeSocket();
    duplicate.serializeAttachment({ id: PHANTOM.ownerTelegramId, name: "Owner" });
    const duplicateRoom = new GameRoom(fakeRoomContext([duplicate]), createPhantomEnvironment());
    const ticket = await createGameTicket({
      user_id: PHANTOM.ownerTelegramId, name: "Owner",
      room: "arena", exp: Date.now() + 60000
    }, PHANTOM.coreAccessKey);
    const duplicateResponse = await duplicateRoom.handleFetch(request(
      "/connect?room=arena&ticket=" + encodeURIComponent(ticket),
      { headers: { Upgrade: "websocket" } }
    ));
    assert.equal(duplicateResponse.status, 409);

    const crowded = Array.from({ length: 32 }, (_, i) => {
      const socket = new FakeSocket();
      socket.serializeAttachment({ id: String(i + 1), name: "Pilot" });
      return socket;
    });
    const fullRoom = new GameRoom(fakeRoomContext(crowded), createPhantomEnvironment());
    const fullResponse = await fullRoom.handleFetch(request(
      "/connect?room=arena&ticket=" + encodeURIComponent(ticket),
      { headers: { Upgrade: "websocket" } }
    ));
    assert.equal(fullResponse.status, 409);
  });
});

test("PHANTOM GAME: movement collects pellets, updates mass, and persists XP and coins", async () => {
  await withFakeWebSocketPair(async () => {
    const db = createPhantomD1();
    const env = createPhantomEnvironment({ Allcore_Baza_dannih: db });
    const ctx = fakeRoomContext();
    const room = new GameRoom(ctx, env);
    const ticket = await createGameTicket({
      user_id: PHANTOM.ownerTelegramId, name: "Owner",
      room: "arena", exp: Date.now() + 60000
    }, PHANTOM.coreAccessKey);
    const previousRandom = Math.random;
    Math.random = () => 0.5;
    try {
      const joined = await room.handleFetch(request(
        "/connect?room=arena&ticket=" + encodeURIComponent(ticket),
        { headers: { Upgrade: "websocket" } }
      ));
      assert.equal(joined.status, 101);
      const socket = ctx.sockets[0];
      const player = socket.deserializeAttachment();
      player.lastUpdate = Date.now() - 60;
      socket.serializeAttachment(player);
      await room.webSocketMessage(socket, JSON.stringify({ type: "move", dx: 1, dy: 0 }));
      const updated = socket.deserializeAttachment();
      assert.ok(updated.mass > 32);
      assert.equal(db.profiles.get(PHANTOM.ownerTelegramId).xp, 1);
      assert.equal(db.profiles.get(PHANTOM.ownerTelegramId).coins, 30);
      assert.equal(db.profiles.get(PHANTOM.ownerTelegramId).pellets_collected, 1);
      assert.equal((await ctx.storage.get("pellets")).length, 220);
      assert.ok(socket.messages.some(message => message.type === "profile"));
    } finally { Math.random = previousRandom; }
  });
});

test("PHANTOM GAME: multiplayer mass upkeep matches the solo curve and protects base mass", async () => {
  assert.equal(massDecayRate(32), 0);
  assert.equal(massDecayRate(500), 1);
  assert.equal(massDecayRate(1000), 4);
  assert.equal(massDecayRate(10000), 50);
  assert.equal(decayMass(500, 1), 499);
  assert.equal(decayMass(1000, 1), 996);
  assert.equal(decayMass(10000, 1), 9950);
  assert.equal(decayMass(32, 60), 32);

  const room = new GameRoom(fakeRoomContext([], [{ id: 1, x: 2400, y: 1700, r: 3, color: "#fff" }]), createPhantomEnvironment());
  const socket = new FakeSocket();
  socket.serializeAttachment({ id: PHANTOM.ownerTelegramId, name: "Owner", x: 400, y: 400, mass: 500, coins: 0, boosters: {}, lastUpdate: Date.now() - 1000 });
  await room.processWebSocketMessage(socket, JSON.stringify({ type: "move", dx: 0, dy: 0 }));
  assert.ok(Math.abs(socket.deserializeAttachment().mass - 499) < 0.02);
});

test("PHANTOM GAME: multiplayer boosters use solo prices, durations and authoritative wallet", async () => {
  const db = createPhantomD1();
  db.profiles.set(PHANTOM.ownerTelegramId, { display_name: "Owner", xp: 0, coins: 30, pellets_collected: 0, mass_gained: 0 });
  const env = createPhantomEnvironment({ Allcore_Baza_dannih: db });
  const room = new GameRoom(fakeRoomContext([], [{ id: 1, x: 2400, y: 1700, r: 3, color: "#fff" }]), env);
  const socket = new FakeSocket();
  socket.serializeAttachment({ id: PHANTOM.ownerTelegramId, name: "Owner", x: 400, y: 400, mass: 32, coins: 30, boosters: {}, lastUpdate: Date.now() });
  await room.processWebSocketMessage(socket, JSON.stringify({ type: "booster", id: "surge" }));
  const updated = socket.deserializeAttachment();
  assert.equal(updated.coins, 8);
  assert.ok(updated.boosters.surge > Date.now());
  assert.equal(db.profiles.get(PHANTOM.ownerTelegramId).coins, 8);

  await room.processWebSocketMessage(socket, JSON.stringify({ type: "booster", id: "surge" }));
  assert.equal(socket.deserializeAttachment().coins, 8);
  await room.processWebSocketMessage(socket, JSON.stringify({ type: "booster", id: "unknown" }));
  assert.equal(socket.deserializeAttachment().coins, 8);
});

test("PHANTOM GAME: five multiplayer pellets award the same one credit as Solo", async () => {
  const pellets = Array.from({ length: 5 }, (_, i) => ({ id: i + 1, x: 400 + i, y: 400, r: 3, color: "#fff" }));
  const db = createPhantomD1();
  const room = new GameRoom(fakeRoomContext([], pellets), createPhantomEnvironment({ Allcore_Baza_dannih: db }));
  const socket = new FakeSocket();
  socket.serializeAttachment({ id: PHANTOM.ownerTelegramId, name: "Owner", x: 400, y: 400, mass: 32, coins: 30, boosters: {}, lastUpdate: Date.now() - 60 });
  await room.processWebSocketMessage(socket, JSON.stringify({ type: "move", dx: 0, dy: 0 }));
  assert.equal(db.profiles.get(PHANTOM.ownerTelegramId).coins, 1);
  assert.equal(db.profiles.get(PHANTOM.ownerTelegramId).pellets_collected, 5);
  assert.equal(db.profiles.get(PHANTOM.ownerTelegramId).mass_gained, 6);
});

test("PHANTOM GAME: multiplayer player-eating transfers mass and shield blocks one attack", async () => {
  const room = new GameRoom(fakeRoomContext([], [{ id: 1, x: 2400, y: 1700, r: 3, color: "#fff" }]), createPhantomEnvironment());
  const attacker = new FakeSocket();
  const victim = new FakeSocket();
  attacker.serializeAttachment({ id: "700000001", name: "Attacker", x: 400, y: 400, mass: 200, coins: 30, boosters: {}, lastUpdate: Date.now() - 60 });
  victim.serializeAttachment({ id: "700000002", name: "Victim", x: 405, y: 400, mass: 100, coins: 30, boosters: {}, lastUpdate: Date.now() });
  room.ctx.sockets.push(attacker, victim);
  await room.processWebSocketMessage(attacker, JSON.stringify({ type: "move", dx: 0, dy: 0 }));
  assert.ok(attacker.deserializeAttachment().mass > 270);
  assert.equal(victim.deserializeAttachment().mass, 32);

  const protectedAttacker = new FakeSocket();
  const protectedVictim = new FakeSocket();
  protectedAttacker.serializeAttachment({ id: "700000003", name: "Attacker", x: 400, y: 400, mass: 200, coins: 30, boosters: {}, lastUpdate: Date.now() - 60 });
  protectedVictim.serializeAttachment({ id: "700000004", name: "Shield", x: 405, y: 400, mass: 100, coins: 30, boosters: { shield: Date.now() + 5000 }, lastUpdate: Date.now() });
  const shieldRoom = new GameRoom(fakeRoomContext([protectedAttacker, protectedVictim], [{ id: 1, x: 2400, y: 1700, r: 3, color: "#fff" }]), createPhantomEnvironment());
  await shieldRoom.processWebSocketMessage(protectedAttacker, JSON.stringify({ type: "move", dx: 0, dy: 0 }));
  assert.equal(protectedVictim.deserializeAttachment().mass, 100);
  assert.equal(protectedVictim.deserializeAttachment().boosters.shield, 0);
});

test("PHANTOM GAME: malformed and unsupported gameplay messages are ignored safely", async () => {
  const env = createPhantomEnvironment();
  const ctx = fakeRoomContext();
  const room = new GameRoom(ctx, env);
  const socket = new FakeSocket();
  socket.serializeAttachment({
    id: PHANTOM.ownerTelegramId, name: "Owner",
    x: 1300, y: 900, mass: 10, lastUpdate: Date.now() - 100
  });
  await room.processWebSocketMessage(socket, "{not-json");
  await room.processWebSocketMessage(socket, JSON.stringify({ type: "admin", command: "wipe" }));
  await room.processWebSocketMessage(socket, "x".repeat(1025));
  assert.equal(socket.deserializeAttachment().mass, 10);
  assert.equal(env.__phantom.db.profiles.size, 0);
});

test("PHANTOM GAME: disconnect broadcasts player-left without mutating other players", async () => {
  const room = new GameRoom(fakeRoomContext(), createPhantomEnvironment());
  const leaving = new FakeSocket();
  leaving.serializeAttachment({ id: "700000099", name: "Pilot" });
  const observer = new FakeSocket();
  room.ctx.sockets.push(leaving, observer);
  room.webSocketClose(leaving);
  assert.deepEqual(observer.messages, [{ type: "player_left", user_id: "700000099" }]);
});

test("PHANTOM TELEGRAM: /start and /help work for public users without invoking Imperator", async () => {
  const telegram = installPhantomTelegramApi();
  try {
    const env = createPhantomEnvironment();
    const start = await sendWebhook(env, telegramUpdate(601001, "/start", {
      userId: Number(PHANTOM.otherTelegramId), chatType: "private"
    }));
    assert.equal(start.status, 200);
    assert.equal((await start.json()).command, "start");

    const help = await sendWebhook(env, telegramUpdate(601002, "/help@PhantomBot", {
      userId: Number(PHANTOM.otherTelegramId), chatType: "private"
    }));
    assert.equal(help.status, 200);
    assert.equal((await help.json()).command, "help");
    assert.equal(env.__phantom.aiCalls.length, 0);
    assert.deepEqual(telegram.calls.filter(call => call.method === "sendMessage")
      .map(call => call.body.text.startsWith("Вітаю") ? "start" : "help"), ["start", "help"]);
  } finally { telegram.restore(); }
});

test("PHANTOM TELEGRAM: owner prompts in groups are ignored before D1 or AI access", async () => {
  const telegram = installPhantomTelegramApi();
  try {
    const env = createPhantomEnvironment({
      Allcore_Baza_dannih: { prepare() { throw new Error("Group messages must not touch D1."); } }
    });
    const response = await sendWebhook(env, telegramUpdate(601003, "Секретний запит", {
      chatId: -100123456789, chatType: "supergroup"
    }));
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(body.reason, "private_chat_only");
    assert.equal(env.__phantom.aiCalls.length, 0);
    assert.equal(telegram.calls.length, 0);
  } finally { telegram.restore(); }
});

test("PHANTOM TELEGRAM: non-owner private messages cannot invoke Imperator", async () => {
  const telegram = installPhantomTelegramApi();
  try {
    const env = createPhantomEnvironment();
    const response = await sendWebhook(env, telegramUpdate(601004, "Запусти команду", {
      userId: Number(PHANTOM.otherTelegramId), chatId: Number(PHANTOM.otherTelegramId)
    }));
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(body.reason, "owner_only");
    assert.equal(env.__phantom.aiCalls.length, 0);
    assert.equal(telegram.calls.filter(call => call.method === "sendMessage").length, 1);
  } finally { telegram.restore(); }
});

test("PHANTOM TELEGRAM: owner private prompt invokes Imperator once and replies to the same chat", async () => {
  const telegram = installPhantomTelegramApi();
  try {
    const env = createPhantomEnvironment();
    const response = await sendWebhook(env, telegramUpdate(601005, "Перевір стан системи"));
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(body.processed, true);
    assert.equal(env.__phantom.aiCalls.length, 1);
    const sent = telegram.calls.find(call => call.method === "sendMessage");
    assert.equal(sent.body.chat_id, Number(PHANTOM.ownerTelegramId));
    assert.match(sent.body.text, /не можу підтвердити виконання/i);
    assert.match(sent.body.text, /жодного інструмента/i);
  } finally { telegram.restore(); }
});

test("PHANTOM TELEGRAM: invalid webhook secret and malformed updates are rejected", async () => {
  const telegram = installPhantomTelegramApi();
  try {
    const env = createPhantomEnvironment();
    const unauthorized = await sendWebhook(env, telegramUpdate(601006, "/start"), "wrong-secret");
    assert.equal(unauthorized.status, 401);
    const malformed = await sendWebhook(env, { update_id: "not-an-integer", message: {} });
    assert.equal(malformed.status, 400);
    assert.equal(env.__phantom.aiCalls.length, 0);
    assert.equal(telegram.calls.length, 0);
  } finally { telegram.restore(); }
});

test("PHANTOM TELEGRAM: empty and non-message updates are safely ignored", async () => {
  const telegram = installPhantomTelegramApi();
  try {
    const env = createPhantomEnvironment();
    const noMessage = await sendWebhook(env, { update_id: 601007, edited_message: {} });
    assert.equal((await noMessage.json()).ignored, true);
    const noText = await sendWebhook(env, telegramUpdate(601008, null));
    assert.equal((await noText.json()).ignored, true);
    assert.equal(env.__phantom.aiCalls.length, 0);
    assert.equal(telegram.calls.length, 0);
  } finally { telegram.restore(); }
});

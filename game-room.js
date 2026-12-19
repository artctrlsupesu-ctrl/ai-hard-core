const MAX_PLAYERS = 32;
const WORLD = { width: 2600, height: 1800 };
const PELLET_COUNT = 260;
const ROUND_DURATION_MS = 5 * 60 * 1000;
const BOT_NAMES = ["NOVA-AI", "PULSAR-AI", "QUARK-AI", "ION-AI"];
const COLORS = ["#73dfff", "#8e91ff", "#d18cff", "#5affc3"];

function base64UrlEncode(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).split("+").join("-").split("/").join("_").split("=").join("");
}

function base64UrlDecode(value) {
  const padded = value.split("-").join("+").split("_").join("/") + "=".repeat((4 - value.length % 4) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, char => char.charCodeAt(0));
}

export async function createGameTicket(payload, secret) {
  if (!secret) throw new Error("Game ticket secret is missing.");
  const encoded = base64UrlEncode(new TextEncoder().encode(JSON.stringify(payload)));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(encoded));
  return encoded + "." + base64UrlEncode(new Uint8Array(signature));
}

export async function verifyGameTicket(ticket, secret) {
  if (!secret || typeof ticket !== "string" || ticket.length > 2048) return null;
  const parts = ticket.split(".");
  if (parts.length !== 2) return null;
  try {
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
    const valid = await crypto.subtle.verify("HMAC", key, base64UrlDecode(parts[1]), new TextEncoder().encode(parts[0]));
    if (!valid) return null;
    const payload = JSON.parse(new TextDecoder().decode(base64UrlDecode(parts[0])));
    if (!payload || !(/^[0-9]{1,24}$/.test(String(payload.user_id)) || /^guest-[a-f0-9]{64}$/.test(String(payload.user_id))) ||
        !/^[a-z0-9-]{1,32}$/.test(payload.room) ||
        !Number.isFinite(payload.exp) || payload.exp < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

function safeName(value) {
  return typeof value === "string" ? [...value].filter(char => char.charCodeAt(0) >= 32 && char !== "<" && char !== ">").join("").trim().slice(0, 24) : "";
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, Number.isFinite(value) ? value : min));
}

function randomPellet(id) {
  return {
    id,
    x: Math.random() * WORLD.width,
    y: Math.random() * WORLD.height,
    r: 3,
    color: COLORS[id % COLORS.length]
  };
}

export class GameRoom {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.pellets = null;
    this.pelletsPromise = null;
    this.profileTableReady = false;
    this.serialQueue = Promise.resolve();
    this.lastBroadcastAt = 0;
    this.pelletsDirty = false;
    this.lastBotUpdateAt = 0;
    this.roundStartedAt = null;
    this.roundEndsAt = null;
  }

  runSerial(task) {
    const result = this.serialQueue.then(task, task);
    this.serialQueue = result.catch(() => {});
    return result;
  }

  async getPellets() {
    if (this.pellets) return this.pellets;
    if (!this.pelletsPromise) {
      this.pelletsPromise = (async () => {
        this.pellets = await this.ctx.storage.get("pellets");
        if (!Array.isArray(this.pellets) || !this.pellets.length) {
          this.pellets = Array.from({ length: PELLET_COUNT }, (_, i) => randomPellet(i + 1));
          await this.ctx.storage.put("pellets", this.pellets);
        }
        return this.pellets;
      })();
    }
    return await this.pelletsPromise;
  }

  getPlayers() {
    return this.ctx.getWebSockets().map(socket => {
      try { return socket.deserializeAttachment(); } catch { return null; }
    }).filter(player => player && player.id);
  }

  async getBots(realPlayerCount = this.getPlayers().length) {
    let bots = await this.ctx.storage.get("ai_bots");
    if (!Array.isArray(bots)) bots = [];
    const override = await this.ctx.storage.get("admin_bots_override");
    const shouldRun = override === true || (override !== false && realPlayerCount === 1);
    if (!shouldRun) {
      if (bots.length) await this.ctx.storage.put("ai_bots", []);
      return [];
    }
    if (!bots.length) {
      bots = BOT_NAMES.slice(0, 3).map((name, index) => ({
        id: "ai-" + (index + 1),
        name,
        x: 360 + index * 760,
        y: 360 + (index % 2) * 900,
        mass: 10 + index * 2,
        color: COLORS[(index + 1) % COLORS.length],
        is_bot: true,
        last_ai_update: 0
      }));
      await this.ctx.storage.put("ai_bots", bots);
    }
    return bots;
  }

  async syncBots(realPlayerCount = this.getPlayers().length) {
    const bots = await this.getBots(realPlayerCount);
    const players = this.getPlayers();
    this.broadcast({
      type: "state",
      server_time: Date.now(),
      players: [...players, ...bots],
      bot_count: bots.length,
      real_player_count: players.length,
      manual_bots_enabled: (await this.ctx.storage.get("admin_bots_override")) === true
    });
    return bots;
  }

  async getRoundTimes() {
    const now = Date.now();
    let startedAt = await this.ctx.storage.get("round_started_at");
    if (!Number.isFinite(startedAt) || startedAt + ROUND_DURATION_MS <= now) {
      startedAt = now;
      await this.ctx.storage.put("round_started_at", startedAt);
    }
    this.roundStartedAt = startedAt;
    this.roundEndsAt = startedAt + ROUND_DURATION_MS;
    return { round_started_at: startedAt, round_ends_at: this.roundEndsAt };
  }

  async finishRound() {
    this.broadcast({ type: "round_end", round_duration_ms: ROUND_DURATION_MS });
    for (const socket of this.ctx.getWebSockets()) {
      try { socket.close(1000, "Round complete"); } catch {}
    }
    await this.ctx.storage.put("round_started_at", null);
    this.roundStartedAt = null;
    this.roundEndsAt = null;
  }

  async updateBots(now = Date.now()) {
    if (now - this.lastBotUpdateAt < 180) return;
    this.lastBotUpdateAt = now;
    const realPlayers = this.getPlayers();
    const bots = await this.getBots(realPlayers.length);
    if (!bots.length) return;
    const pellets = await this.getPellets();
    for (const bot of bots) {
      let nearest = null;
      let nearestDistance = Infinity;
      for (const pellet of pellets) {
        const distance = (pellet.x - bot.x) ** 2 + (pellet.y - bot.y) ** 2;
        if (distance < nearestDistance) { nearestDistance = distance; nearest = pellet; }
      }
      if (!nearest) continue;
      const dx = nearest.x - bot.x;
      const dy = nearest.y - bot.y;
      const distance = Math.hypot(dx, dy) || 1;
      const step = Math.min(distance, 34);
      bot.x = clamp(bot.x + dx / distance * step, 0, WORLD.width);
      bot.y = clamp(bot.y + dy / distance * step, 0, WORLD.height);
      const radius = 10 + Math.sqrt(bot.mass) * 1.7;
      for (let i = pellets.length - 1; i >= 0; i--) {
        const pellet = pellets[i];
        if (Math.hypot(bot.x - pellet.x, bot.y - pellet.y) <= radius + pellet.r) {
          pellets.splice(i, 1);
          bot.mass = Math.min(100000, bot.mass + 0.16);
        }
      }
    }
    let nextId = pellets.reduce((max, pellet) => Math.max(max, pellet.id), 0) + 1;
    while (pellets.length < PELLET_COUNT) pellets.push(randomPellet(nextId++));
    await this.ctx.storage.put("ai_bots", bots);
    await this.ctx.storage.put("pellets", pellets);
    this.broadcast({
      type: "state",
      server_time: now,
      players: [...this.getPlayers(), ...bots],
      pellets,
      bot_count: bots.length,
      real_player_count: this.getPlayers().length,
      manual_bots_enabled: (await this.ctx.storage.get("admin_bots_override")) === true
    });
  }

  async recordPelletRewards(player, count) {
    const db = this.env.Allcore_Baza_dannih;
    if (!db || count <= 0) return;
    if (!this.profileTableReady) {
      await db.prepare(`
        CREATE TABLE IF NOT EXISTS VoidPlayerProfiles (
          user_id TEXT PRIMARY KEY,
          display_name TEXT NOT NULL DEFAULT 'Pilot',
          xp INTEGER NOT NULL DEFAULT 0,
          coins INTEGER NOT NULL DEFAULT 0,
          pellets_collected INTEGER NOT NULL DEFAULT 0,
          mass_gained REAL NOT NULL DEFAULT 0,
          updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
      `).run();
      this.profileTableReady = true;
    }
    await db.prepare(`
      INSERT INTO VoidPlayerProfiles (user_id, display_name, xp, coins, pellets_collected, mass_gained)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET
        display_name = excluded.display_name,
        xp = VoidPlayerProfiles.xp + excluded.xp,
        coins = VoidPlayerProfiles.coins + excluded.coins,
        pellets_collected = VoidPlayerProfiles.pellets_collected + excluded.pellets_collected,
        mass_gained = VoidPlayerProfiles.mass_gained + excluded.mass_gained,
        updated_at = CURRENT_TIMESTAMP
    `).bind(player.id, player.name, count, count * 2, count, count * 0.16).run();
    return await db.prepare(`
      SELECT display_name, xp, coins, pellets_collected, mass_gained
      FROM VoidPlayerProfiles WHERE user_id = ?
    `).bind(player.id).first();
  }

  fetch(request) {
    return this.runSerial(() => this.handleFetch(request));
  }

  async handleFetch(request) {
    if (request.headers.get("Upgrade") !== "websocket") {
      return new Response("WebSocket upgrade required", { status: 426 });
    }

    const url = new URL(request.url);
    const room = url.searchParams.get("room") || "";
    const identity = await verifyGameTicket(url.searchParams.get("ticket"), this.env.CORE_ACCESS_KEY);
    if (!identity || identity.room !== room) {
      return new Response("Invalid or expired game ticket", { status: 401 });
    }

    const userId = String(identity.user_id);
    const players = this.getPlayers();
    if (players.length >= MAX_PLAYERS) return new Response("Room is full", { status: 409 });
    if (players.some(player => player.id === userId)) return new Response("Already connected", { status: 409 });

    let initialMass = 10;
    let speedBoostUntil = 0;
    const db = this.env.Allcore_Baza_dannih;
    if (db) {
      try {
        await db.prepare(`CREATE TABLE IF NOT EXISTS VoidPlayerBoosters (
          user_id TEXT PRIMARY KEY,
          speed_boost_until INTEGER NOT NULL DEFAULT 0,
          next_round_mass INTEGER NOT NULL DEFAULT 0,
          updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`).run();
        const boosts = await db.prepare(`SELECT speed_boost_until, next_round_mass
          FROM VoidPlayerBoosters WHERE user_id = ?`).bind(userId).first();
        speedBoostUntil = Number(boosts?.speed_boost_until) || 0;
        const storedMass = Math.max(10, Math.min(100, Number(boosts?.next_round_mass) || 10));
        if (storedMass > 10) {
          const consumed = await db.prepare(`UPDATE VoidPlayerBoosters
            SET next_round_mass = 0, updated_at = CURRENT_TIMESTAMP
            WHERE user_id = ? AND next_round_mass = ?`).bind(userId, storedMass).run();
          if (consumed.meta?.changes === 1) initialMass = storedMass;
        }
      } catch (e) {
        console.error("Game room booster load failed:", e);
      }
    }

    const pellets = await this.getPellets();
    const round = await this.getRoundTimes();
    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    const player = {
      id: userId,
      name: safeName(identity.name) || "Pilot",
      x: 1300 + (Math.random() - 0.5) * 240,
      y: 900 + (Math.random() - 0.5) * 240,
      mass: initialMass,
      color: ["#6be7ff", "#ff91bd", "#a78bfa", "#72efbd", "#ffc46b"][players.length % 5],
      is_owner: identity.is_owner === true,
      speed_boost_until: speedBoostUntil,
      lastUpdate: Date.now()
    };

    server.serializeAttachment(player);
    this.ctx.acceptWebSocket(server);
    const bots = await this.getBots(players.length + 1);
    server.send(JSON.stringify({
      type: "welcome",
      self: player,
      world: WORLD,
      players: [...players, player, ...bots],
      pellets,
      ...round,
      bot_count: bots.length,
      real_player_count: players.length + 1,
      manual_bots_enabled: (await this.ctx.storage.get("admin_bots_override")) === true
    }));
    this.broadcast({ type: "player_joined", player }, server);
    this.broadcast({ type: "state", server_time: Date.now(), players: [...players, player, ...bots], bot_count: bots.length, real_player_count: players.length + 1 }, server);
    return new Response(null, { status: 101, webSocket: client });
  }

  broadcast(payload, except = null) {
    const data = JSON.stringify(payload);
    for (const socket of this.ctx.getWebSockets()) {
      if (socket === except) continue;
      try { socket.send(data); } catch {}
    }
  }

  webSocketMessage(socket, message) {
    return this.runSerial(() => this.processWebSocketMessage(socket, message));
  }

  async processWebSocketMessage(socket, message) {
    let player;
    try { player = socket.deserializeAttachment(); } catch { return; }
    if (!player || !player.id) return;

    let data;
    try {
      const raw = typeof message === "string" ? message : new TextDecoder().decode(message);
      if (raw.length > 1024) return;
      data = JSON.parse(raw);
    } catch { return; }
    if (!data || !["move", "eject", "admin_bots"].includes(data.type)) return;

    const now = Date.now();
    if (!this.roundEndsAt) {
      const persistedStart = await this.ctx.storage.get("round_started_at");
      if (Number.isFinite(persistedStart)) {
        this.roundStartedAt = persistedStart;
        this.roundEndsAt = persistedStart + ROUND_DURATION_MS;
      }
    }
    if (this.roundEndsAt && now >= this.roundEndsAt) {
      await this.finishRound();
      return;
    }
    if (data.type === "admin_bots") {
      if (player.is_owner !== true) return;
      const enabled = data.enabled === true;
      await this.ctx.storage.put("admin_bots_override", enabled ? true : null);
      await this.syncBots(this.getPlayers().length);
      return;
    }
    const sinceLastInput = now - (player.lastUpdate || now);
    if (sinceLastInput < (data.type === "eject" ? 250 : 35)) return;
    const dx = clamp(Number(data.dx), -1, 1);
    const dy = clamp(Number(data.dy), -1, 1);
    const magnitude = Math.hypot(dx, dy);

    if (data.type === "eject") {
      if (player.mass < 15 || magnitude < 0.001) return;
      const pellets = await this.getPellets();
      const nextId = pellets.reduce((max, pellet) => Math.max(max, pellet.id), 0) + 1;
      const nx = dx / magnitude;
      const ny = dy / magnitude;
      const radius = 10 + Math.sqrt(player.mass) * 1.7;
      pellets.push({
        id: nextId,
        x: clamp(player.x + nx * (radius + 12), 3, WORLD.width - 3),
        y: clamp(player.y + ny * (radius + 12), 3, WORLD.height - 3),
        r: 6,
        color: player.color
      });
      player.mass -= 5;
      player.lastUpdate = now;
      socket.serializeAttachment(player);
      await this.ctx.storage.put("pellets", pellets);
      this.pelletsDirty = true;
      this.broadcast({
        type: "state",
        server_time: now,
        players: this.getPlayers().map(item => item.id === player.id ? player : item),
        pellets
      });
      this.lastBroadcastAt = now;
      this.pelletsDirty = false;
      return;
    }

    const elapsed = clamp(sinceLastInput, 0, 100) / 1000;
    const boostMultiplier = player.speed_boost_until > now ? 1.25 : 1;
    const speed = (data.boost === true ? 310 : 230) * boostMultiplier / Math.sqrt(Math.max(1, player.mass / 10));
    if (magnitude > 0.001) {
      player.x = clamp(player.x + (dx / magnitude) * speed * elapsed, 0, WORLD.width);
      player.y = clamp(player.y + (dy / magnitude) * speed * elapsed, 0, WORLD.height);
    }
    player.lastUpdate = now;

    const pellets = await this.getPellets();
    const radius = 10 + Math.sqrt(player.mass) * 1.7;
    let gained = 0;
    for (let i = pellets.length - 1; i >= 0; i--) {
      const pellet = pellets[i];
      if (Math.hypot(player.x - pellet.x, player.y - pellet.y) <= radius + pellet.r) {
        pellets.splice(i, 1);
        gained++;
      }
    }
    if (gained) {
      player.mass = Math.min(100000, player.mass + gained * 0.16);
      let nextId = pellets.reduce((max, pellet) => Math.max(max, pellet.id), 0) + 1;
      while (pellets.length < PELLET_COUNT) pellets.push(randomPellet(nextId++));
      await this.ctx.storage.put("pellets", pellets);
    }

    let updatedProfile = null;
    if (gained) {
      try { updatedProfile = await this.recordPelletRewards(player, gained); } catch { /* Gameplay continues if the profile store is temporarily unavailable. */ }
    }

    socket.serializeAttachment(player);
    if (gained) this.pelletsDirty = true;
    if (now - this.lastBroadcastAt >= 50) {
      const snapshot = {
        type: "state",
        server_time: now,
        players: this.getPlayers().map(item => item.id === player.id ? player : item),
        ...(this.pelletsDirty ? { pellets } : {})
      };
      this.broadcast(snapshot);
      this.lastBroadcastAt = now;
      this.pelletsDirty = false;
    }
    if (updatedProfile) {
      try { socket.send(JSON.stringify({ type: "profile", profile: updatedProfile })); } catch {}
    }
    await this.updateBots(now);
  }

  webSocketClose(socket) {
    return this.remove(socket);
  }

  webSocketError(socket) {
    return this.remove(socket);
  }

  async remove(socket) {
    let player;
    try { player = socket.deserializeAttachment(); } catch { return; }
    if (!player || !player.id) return;
    this.broadcast({ type: "player_left", user_id: player.id }, socket);
    const remaining = this.getPlayers().filter(item => item.id !== player.id);
    const bots = await this.getBots(remaining.length);
    if (!remaining.length) {
      await this.ctx.storage.put("round_started_at", null);
      await this.ctx.storage.put("admin_bots_override", null);
      await this.ctx.storage.put("ai_bots", []);
    }
    this.broadcast({
      type: "state",
      server_time: Date.now(),
      players: [...remaining, ...bots],
      bot_count: bots.length,
      real_player_count: remaining.length,
      manual_bots_enabled: (await this.ctx.storage.get("admin_bots_override")) === true
    });
  }
}

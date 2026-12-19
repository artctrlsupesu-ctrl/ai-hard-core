const MAX_PLAYERS = 32;
const WORLD = { width: 2600, height: 1800 };
const PELLET_COUNT = 220;
const BASE_MASS = 32;
const PELLET_MASS = 1.2;
const BOOSTER_COSTS = Object.freeze({ magnet: 18, shield: 24, surge: 22, harvest: 28, pulse: 35, phase: 30 });
const BOOSTER_DURATIONS = Object.freeze({ magnet: 6500, shield: 5500, surge: 3500, harvest: 7000, pulse: 18000, phase: 4500 });

export function massDecayRate(mass) {
  const value = Math.max(BASE_MASS, Number(mass) || BASE_MASS);
  if (value <= BASE_MASS) return 0;
  if (value < 500) return Math.pow(value / 500, 1.3);
  if (value < 1000) return Math.pow(value / 500, 2);
  if (value < 10000) return 4 * Math.pow(value / 1000, Math.log(12.5) / Math.log(10));
  return 50 * Math.pow(value / 10000, 1.1);
}

export function decayMass(mass, seconds) {
  const value = Math.max(BASE_MASS, Number(mass) || BASE_MASS);
  return Math.max(BASE_MASS, value - massDecayRate(value) * Math.max(0, Number(seconds) || 0));
}

function radiusForMass(mass) {
  return Math.max(8, Math.sqrt(Math.max(1, Number(mass) || 1)) * 5.2);
}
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
    if (!payload || !/^[0-9]{1,24}$/.test(String(payload.user_id)) ||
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

  async ensureProfileTable() {
    const db = this.env.Allcore_Baza_dannih;
    if (!db) return false;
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
    return true;
  }

  async getPlayerProfile(userId, displayName = "Pilot") {
    const db = this.env.Allcore_Baza_dannih;
    if (!db || !await this.ensureProfileTable()) return { coins: 30, xp: 0 };
    const profile = await db.prepare(`
      SELECT display_name, xp, coins, pellets_collected, mass_gained
      FROM VoidPlayerProfiles WHERE user_id = ?
    `).bind(String(userId)).first();
    if (profile) return profile;
    await this.savePlayerCoins({ id: String(userId), name: displayName, coins: 30 });
    return { display_name: displayName, xp: 0, coins: 30, pellets_collected: 0, mass_gained: 0 };
  }

  async recordPelletRewards(player, count) {
    const db = this.env.Allcore_Baza_dannih;
    if (!db || count <= 0) return null;
    await this.ensureProfileTable();
    await db.prepare(`
      INSERT INTO VoidPlayerProfiles (user_id, display_name, xp, coins, pellets_collected, mass_gained)
      VALUES (?, ?, ?, CAST(? / 5 AS INTEGER), ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET
        display_name = excluded.display_name,
        xp = VoidPlayerProfiles.xp + excluded.xp,
        coins = VoidPlayerProfiles.coins +
          CAST((VoidPlayerProfiles.pellets_collected + excluded.pellets_collected) / 5 AS INTEGER) -
          CAST(VoidPlayerProfiles.pellets_collected / 5 AS INTEGER),
        pellets_collected = VoidPlayerProfiles.pellets_collected + excluded.pellets_collected,
        mass_gained = VoidPlayerProfiles.mass_gained + excluded.mass_gained,
        updated_at = CURRENT_TIMESTAMP
    `).bind(player.id, player.name, count, count, count, count * PELLET_MASS).run();
    return await this.getPlayerProfile(player.id);
  }

  async savePlayerCoins(player) {
    const db = this.env.Allcore_Baza_dannih;
    if (!db) return;
    await this.ensureProfileTable();
    await db.prepare(`
      INSERT INTO VoidPlayerProfiles (user_id, display_name, coins)
      VALUES (?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET coins = excluded.coins, updated_at = CURRENT_TIMESTAMP
    `).bind(player.id, player.name, Math.max(0, Math.floor(player.coins || 0))).run();
  }

  async resolvePlayerCollisions(socket, player, now) {
    player.boosters ||= {};
    const active = (boosters, id) => (Number(boosters?.[id]) || 0) > now;
    const sockets = this.ctx.getWebSockets();
    for (const otherSocket of sockets) {
      if (otherSocket === socket) continue;
      let other;
      try { other = otherSocket.deserializeAttachment(); } catch { continue; }
      if (!other?.id) continue;
      other.boosters ||= {};
      const distance = Math.hypot(player.x - other.x, player.y - other.y);
      const playerRadius = radiusForMass(player.mass);
      const otherRadius = radiusForMass(other.mass);
      if (player.mass >= other.mass * 1.18 && distance < playerRadius - otherRadius * 0.25) {
        if (active(other.boosters, "shield")) {
          other.boosters.shield = 0;
          otherSocket.serializeAttachment(other);
        } else if (active(other.boosters, "phase")) {
          player.x = Math.random() * WORLD.width;
          player.y = Math.random() * WORLD.height;
        } else {
          player.mass = Math.min(100000, player.mass + other.mass * 0.72);
          other.mass = BASE_MASS;
          other.x = WORLD.width / 2 + (Math.random() - 0.5) * 240;
          other.y = WORLD.height / 2 + (Math.random() - 0.5) * 240;
          other.boosters = { magnet: 0, shield: 0, surge: 0, harvest: 0, pulse: 0, phase: 0 };
          otherSocket.serializeAttachment(other);
        }
      } else if (other.mass >= player.mass * 1.18 && distance < otherRadius - playerRadius * 0.25) {
        if (active(player.boosters, "shield")) {
          player.boosters.shield = 0;
        } else if (active(player.boosters, "phase")) {
          other.x = Math.random() * WORLD.width;
          other.y = Math.random() * WORLD.height;
          otherSocket.serializeAttachment(other);
        } else {
          other.mass = Math.min(100000, other.mass + player.mass * 0.72);
          otherSocket.serializeAttachment(other);
          player.mass = BASE_MASS;
          player.x = WORLD.width / 2 + (Math.random() - 0.5) * 240;
          player.y = WORLD.height / 2 + (Math.random() - 0.5) * 240;
          player.boosters = { magnet: 0, shield: 0, surge: 0, harvest: 0, pulse: 0, phase: 0 };
        }
      }
    }
  }

  async activateBooster(socket, player, id) {
    if (!Object.hasOwn(BOOSTER_COSTS, id)) return;
    const now = Date.now();
    player.boosters ||= {};
    const activeUntil = Number(player.boosters[id]) || 0;
    const cost = BOOSTER_COSTS[id];
    if (activeUntil > now || Number(player.coins || 0) < cost) {
      try { socket.send(JSON.stringify({ type: "booster_error", reason: activeUntil > now ? "cooldown" : "not_enough_coins" })); } catch {}
      return;
    }
    player.coins = Math.max(0, Number(player.coins || 0) - cost);
    player.boosters[id] = now + BOOSTER_DURATIONS[id];
    if (id === "pulse") {
      const pellets = await this.getPellets();
      let gained = 0;
      for (let i = pellets.length - 1; i >= 0 && gained < 8; i--) {
        const pellet = pellets[i];
        if (Math.hypot(player.x - pellet.x, player.y - pellet.y) <= 150) {
          pellets.splice(i, 1);
          gained++;
        }
      }
      player.mass = Math.min(100000, player.mass + gained * PELLET_MASS);
      let nextId = pellets.reduce((max, pellet) => Math.max(max, pellet.id), 0) + 1;
      while (pellets.length < PELLET_COUNT) pellets.push(randomPellet(nextId++));
      await this.ctx.storage.put("pellets", pellets);
      this.pelletsDirty = true;
    }
    await this.savePlayerCoins(player);
    socket.serializeAttachment(player);
    this.broadcast({
      type: "state",
      server_time: now,
      players: this.getPlayers(),
      ...(this.pelletsDirty ? { pellets: await this.getPellets() } : {})
    });
    this.pelletsDirty = false;
    try { socket.send(JSON.stringify({ type: "profile", profile: await this.getPlayerProfile(player.id) })); } catch {}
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

    const pellets = await this.getPellets();
    const profile = await this.getPlayerProfile(userId, safeName(identity.name) || "Pilot");
    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    const player = {
      id: userId,
      name: safeName(identity.name) || "Pilot",
      x: 1300 + (Math.random() - 0.5) * 240,
      y: 900 + (Math.random() - 0.5) * 240,
      mass: BASE_MASS,
      coins: Math.max(0, Number(profile.coins) || 0),
      boosters: { magnet: 0, shield: 0, surge: 0, harvest: 0, pulse: 0, phase: 0 },
      color: ["#6be7ff", "#ff91bd", "#a78bfa", "#72efbd", "#ffc46b"][players.length % 5],
      lastUpdate: Date.now()
    };

    server.serializeAttachment(player);
    this.ctx.acceptWebSocket(server);
    server.send(JSON.stringify({
      type: "welcome",
      self: player,
      world: WORLD,
      players: [...players, player],
      pellets
    }));
    this.broadcast({ type: "player_joined", player }, server);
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
    if (!data || !["move", "booster"].includes(data.type)) return;
    if (data.type === "booster") {
      await this.activateBooster(socket, player, data.id);
      return;
    }

    const now = Date.now();
    const sinceLastInput = now - (player.lastUpdate || now);
    if (sinceLastInput < 35) return;
    const elapsed = clamp(sinceLastInput, 0, 1000) / 1000;
    const dx = clamp(Number(data.dx), -1, 1);
    const dy = clamp(Number(data.dy), -1, 1);
    const magnitude = Math.hypot(dx, dy);
    player.boosters ||= {};
    const active = id => (Number(player.boosters[id]) || 0) > now;
    const speed = 60 * (2.8 / (1 + Math.sqrt(Math.max(1, player.mass)) / 26)) *
      (data.boost === true ? 1.45 : 1) * (active("surge") ? 1.18 : 1);
    if (magnitude > 0.001) {
      player.x = clamp(player.x + (dx / magnitude) * speed * elapsed, 0, WORLD.width);
      player.y = clamp(player.y + (dy / magnitude) * speed * elapsed, 0, WORLD.height);
    }
    player.lastUpdate = now;

    const pellets = await this.getPellets();
    const radius = radiusForMass(player.mass);
    if (active("magnet")) {
      for (const pellet of pellets) {
        const dx = player.x - pellet.x, dy = player.y - pellet.y, distance = Math.hypot(dx, dy);
        if (distance > radius + 3 && distance < radius + 125 && distance > 0.001) {
          const step = Math.min(distance, 6.6);
          pellet.x += dx / distance * step;
          pellet.y += dy / distance * step;
        }
      }
    }
    let gained = 0;
    for (let i = pellets.length - 1; i >= 0; i--) {
      const pellet = pellets[i];
      if (Math.hypot(player.x - pellet.x, player.y - pellet.y) <= radius + pellet.r + 3) {
        pellets.splice(i, 1);
        gained++;
      }
    }
    if (gained) {
      player.mass = Math.min(100000, player.mass + gained * PELLET_MASS * (active("harvest") ? 1.6 : 1));
      let nextId = pellets.reduce((max, pellet) => Math.max(max, pellet.id), 0) + 1;
      while (pellets.length < PELLET_COUNT) pellets.push(randomPellet(nextId++));
      await this.ctx.storage.put("pellets", pellets);
    }

    let updatedProfile = null;
    if (gained) {
      try {
        updatedProfile = await this.recordPelletRewards(player, gained);
        if (updatedProfile) player.coins = Math.max(0, Number(updatedProfile.coins) || 0);
      } catch { /* Gameplay continues if the profile store is temporarily unavailable. */ }
    }
    await this.resolvePlayerCollisions(socket, player, now);
    player.mass = decayMass(player.mass, elapsed);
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
  }

  webSocketClose(socket) {
    this.remove(socket);
  }

  webSocketError(socket) {
    this.remove(socket);
  }

  remove(socket) {
    let player;
    try { player = socket.deserializeAttachment(); } catch { return; }
    if (player && player.id) {
      this.broadcast({ type: "player_left", user_id: player.id }, socket);
    }
  }
}

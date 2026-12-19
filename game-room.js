const MAX_PLAYERS = 32;\n\nfunction base64UrlEncode(bytes) {\n  let binary = "";\n  for (const byte of bytes) binary += String.fromCharCode(byte);\n  return btoa(binary).replace(/\\+/g, "-").replace(/\\//g, "_").replace(/=+$/g, "");\n}\n\nfunction base64UrlDecode(value) {\n  const padded = value.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - value.length % 4) % 4);\n  const binary = atob(padded);\n  return Uint8Array.from(binary, char => char.charCodeAt(0));\n}\n\nexport async function createGameTicket(payload, secret) {\n  const encoded = base64UrlEncode(new TextEncoder().encode(JSON.stringify(payload)));\n  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);\n  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(encoded));\n  return encoded + "." + base64UrlEncode(new Uint8Array(signature));\n}\n\nasync function verifyGameTicket(ticket, secret) {\n  if (!secret || typeof ticket !== "string" || ticket.length > 2048) return null;\n  const parts = ticket.split(".");\n  if (parts.length !== 2) return null;\n  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);\n  let payload;\n  try {\n    const valid = await crypto.subtle.verify("HMAC", key, base64UrlDecode(parts[1]), new TextEncoder().encode(parts[0]));\n    if (!valid) return null;\n    payload = JSON.parse(new TextDecoder().decode(base64UrlDecode(parts[0])));\n  } catch { return null; }\n  if (!payload || !/^\\d{1,24}$/.test(String(payload.user_id)) || !/^[a-z0-9-]{1,32}$/.test(payload.room) || !Number.isFinite(payload.exp) || payload.exp < Date.now()) return null;\n  return payload;\n}
const WORLD = { width: 2600, height: 1800 };
const TICK_MS = 50;

function safeName(value) {
  return typeof value === "string" ? value.replace(/[<>\u0000-\u001f]/g, "").trim().slice(0, 24) : "";
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, Number.isFinite(value) ? value : min));
}

export class GameRoom {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.sockets = new Map();
    this.pellets = [];
    this.started = false;
    this.tickHandle = null;
    this.sequence = 0;
  }

  seedPellets() {
    if (this.pellets.length) return;
    for (let i = 0; i < 260; i++) {
      this.pellets.push({
        id: i + 1,
        x: Math.random() * WORLD.width,
        y: Math.random() * WORLD.height,
        r: 3,
        color: ["#73dfff", "#8e91ff", "#d18cff", "#5affc3"][i % 4]
      });
    }
  }

  async fetch(request) {
    if (request.headers.get("Upgrade") !== "websocket") {
      return new Response("WebSocket upgrade required", { status: 426 });
    }

    const url = new URL(request.url);
    const ticket = url.searchParams.get("ticket");
    const identity = await verifyGameTicket(ticket, this.env.CORE_ACCESS_KEY);
    if (!identity || identity.room !== url.searchParams.get("room")) {
      return new Response("Invalid or expired game ticket", { status: 401 });
    }
    const userId = String(identity.user_id);
    const name = safeName(identity.name) || "Pilot";
    if (this.sockets.size >= MAX_PLAYERS) {
      return new Response("Room is full", { status: 409 });
    }
    for (const player of this.sockets.values()) {
      if (player.id === userId) {
        return new Response("Already connected", { status: 409 });
      }
    }

    this.seedPellets();
    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    const player = {
      id: userId,
      name,
      x: 1300 + (Math.random() - 0.5) * 240,
      y: 900 + (Math.random() - 0.5) * 240,
      mass: 10,
      color: ["#6be7ff", "#ff91bd", "#a78bfa", "#72efbd", "#ffc46b"][this.sequence++ % 5],
      lastUpdate: Date.now()
    };

    this.ctx.acceptWebSocket(server);
    this.sockets.set(server, player);
    server.send(JSON.stringify({
      type: "welcome",
      self: player,
      world: WORLD,
      players: [...this.sockets.values()],
      pellets: this.pellets
    }));
    this.broadcast({ type: "player_joined", player }, server);
    this.startHeartbeat();

    return new Response(null, { status: 101, webSocket: client });
  }

  startHeartbeat() {
    if (this.started) return;
    this.started = true;
    this.tickHandle = setInterval(() => {
      const now = Date.now();
      for (const [socket, player] of this.sockets) {
        if (now - player.lastUpdate > 15000) {
          try { socket.close(1001, "Idle timeout"); } catch {}
          this.sockets.delete(socket);
        }
      }
      this.broadcast({
        type: "state",
        server_time: now,
        players: [...this.sockets.values()],
        pellets: this.pellets
      });
      if (!this.sockets.size) {
        clearInterval(this.tickHandle);
        this.tickHandle = null;
        this.started = false;
      }
    }, TICK_MS);
  }

  broadcast(payload, except = null) {
    const data = JSON.stringify(payload);
    for (const socket of this.sockets.keys()) {
      if (socket === except) continue;
      try { socket.send(data); } catch {}
    }
  }

  webSocketMessage(socket, message) {
    const player = this.sockets.get(socket);
    if (!player) return;
    let data;
    try { data = JSON.parse(message); } catch { return; }
    if (!data || data.type !== "move") return;

    player.x = clamp(data.x, 0, WORLD.width);
    player.y = clamp(data.y, 0, WORLD.height);
    player.lastUpdate = Date.now();

    if (Array.isArray(data.eaten)) {
      const ids = new Set(data.eaten.filter(Number.isSafeInteger).slice(0, 12));
      if (ids.size) {
        const before = this.pellets.length;
        this.pellets = this.pellets.filter(p => !ids.has(p.id));
        player.mass += (before - this.pellets.length) * 0.16;
      }
    }

    webSocketClose(socket) {
    this.remove(socket);
  }

  webSocketError(socket) {
    this.remove(socket);
  }

  remove(socket) {
    const player = this.sockets.get(socket);
    if (!player) return;
    this.sockets.delete(socket);
    this.broadcast({ type: "player_left", user_id: player.id });
    if (!this.sockets.size && this.tickHandle) {
      clearInterval(this.tickHandle);
      this.tickHandle = null;
      this.started = false;
    }
  }
}

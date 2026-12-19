const MAX_PLAYERS = 32;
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

    const userId = request.headers.get("X-Game-User-Id") || "";
    const name = safeName(request.headers.get("X-Game-Name")) || "Pilot";
    if (!/^\d{1,24}$/.test(userId)) {
      return new Response("Unauthorized", { status: 401 });
    }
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
    player.mass = clamp(data.mass, 10, 10000);
    player.lastUpdate = Date.now();

    if (Array.isArray(data.eaten)) {
      const ids = new Set(data.eaten.filter(Number.isSafeInteger).slice(0, 12));
      if (ids.size) {
        this.pellets = this.pellets.filter(p => !ids.has(p.id));
      }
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

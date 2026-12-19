// Phantom Lab fixtures: deterministic local substitutes for Cloudflare services.
// Nothing in this module connects to production resources or sends real Telegram messages.

export const PHANTOM = Object.freeze({
  coreAccessKey: "phantom-core-access-key",
  botToken: "123456:PHANTOM_BOT_TOKEN",
  ownerTelegramId: "700000001",
  otherTelegramId: "700000002",
  webhookSecret: "phantom-webhook-secret"
});

export function createPhantomD1(options = {}) {
  const tables = options.tables || [
    "Agents", "CoreAgentCapabilities", "CoreAgentLinks", "CoreAgentMemory",
    "CoreAgentMessages", "CoreApprovals", "CoreLogs", "CoreMemory",
    "CoreProjectAgents", "CoreProjectFiles", "CoreProjects", "CoreSettings",
    "CoreTasks", "VoidPlayerProfiles"
  ];
  const agents = options.agents || [
    { id: 1, name: "Imperator", role: "Coordinator", model: "@cf/zai-org/glm-4.7-flash", description: "Central coordinator", is_active: 1 },
    { id: 2, name: "Architect", role: "System Architect", model: "@cf/zai-org/glm-4.7-flash", description: "Architecture and technical design", is_active: 1 },
    { id: 3, name: "Backend", role: "Backend Engineer", model: "@cf/zai-org/glm-4.7-flash", description: "Worker, API and database", is_active: 1 },
    { id: 4, name: "Frontend", role: "Frontend Engineer", model: "@cf/zai-org/glm-4.7-flash", description: "Mini App and interface", is_active: 1 },
    { id: 5, name: "QA", role: "Quality Engineer", model: "@cf/zai-org/glm-4.7-flash", description: "Testing and regression", is_active: 1 },
    { id: 6, name: "Security", role: "Security Engineer", model: "@cf/zai-org/glm-4.7-flash", description: "Threat modeling and access control", is_active: 1 }
  ];
  const calls = [];
  const processedUpdates = new Map();
  const profiles = new Map();
  const task = options.task ? { ...options.task } : {
    id: 1, title: "Перевір стан системи", description: "Локальна перевірка без зовнішніх змін.",
    assigned_agent: "Imperator", priority: 2, status: "pending", result: null
  };

  class PhantomStatement {
    constructor(sql) { this.sql = String(sql); this.values = []; }
    bind(...values) { this.values = values; return this; }
    async first() {
      calls.push({ kind: "first", sql: this.sql, values: this.values });
      if (/SELECT\s+1/i.test(this.sql)) return { ok: 1 };
      if (this.sql.includes("COUNT(*)")) return { total: 0 };
      if (/FROM\s+VoidPlayerProfiles/i.test(this.sql)) return profiles.get(String(this.values[0])) || null;
      if (this.sql.includes("FROM Agents")) return agents.find(agent => agent.name === this.values[0]) || null;
      if (this.sql.includes("FROM CoreTasks")) return String(task.id) === String(this.values[0]) ? { ...task } : null;
      if (this.sql.includes("FROM TelegramProcessedUpdates")) return processedUpdates.get(Number(this.values[0])) || null;
      throw new Error("Phantom D1 received an unsupported first() query: " + this.sql);
    }
    async all() {
      calls.push({ kind: "all", sql: this.sql, values: this.values });
      if (/sqlite_master/i.test(this.sql)) {
        return { results: tables.map(name => ({ name })) };
      }
      if (/FROM\s+Agents/i.test(this.sql)) return { results: agents };
      if (/FROM\s+(CoreMemory|CoreAgentMemory)/i.test(this.sql)) return { results: [] };
      if (/FROM\s+CoreAgentCapabilities/i.test(this.sql) ||
          /FROM\s+CoreAgentLinks/i.test(this.sql)) return { results: [] };
      if (/FROM\s+VoidPlayerProfiles/i.test(this.sql)) {
        const rows = [...profiles.values()].sort((a, b) =>
          b.xp - a.xp || b.coins - a.coins || b.pellets_collected - a.pellets_collected
        );
        return { results: rows.slice(0, 20).map(({ display_name, xp, coins, pellets_collected }) =>
          ({ display_name, xp, coins, pellets_collected })
        ) };
      }
      throw new Error("Phantom D1 received an unsupported all() query: " + this.sql);
    }
    async run() {
      calls.push({ kind: "run", sql: this.sql, values: this.values });
      if (/INSERT INTO VoidPlayerProfiles\s*\(user_id, display_name, coins\)/i.test(this.sql)) {
        const [userId, displayName, coins] = this.values;
        const old = profiles.get(String(userId));
        profiles.set(String(userId), {
          display_name: displayName,
          xp: old?.xp || 0,
          coins: Number(coins || 0),
          pellets_collected: old?.pellets_collected || 0,
          mass_gained: old?.mass_gained || 0
        });
        return { success: true, meta: { changes: 1 } };
      }
      if (this.sql.includes("INSERT INTO VoidPlayerProfiles")) {
        const [userId, displayName, xp, _coinInput, pellets, mass] = this.values;
        const old = profiles.get(String(userId));
        const oldPellets = old?.pellets_collected || 0;
        const newPellets = Number(pellets || 0);
        const earnedCoins = Math.floor((oldPellets + newPellets) / 5) - Math.floor(oldPellets / 5);
        profiles.set(String(userId), {
          display_name: displayName,
          xp: (old?.xp || 0) + Number(xp || 0),
          coins: (old?.coins || 0) + earnedCoins,
          pellets_collected: oldPellets + newPellets,
          mass_gained: (old?.mass_gained || 0) + Number(mass || 0)
        });
        return { success: true, meta: { changes: 1 } };
      }
      if (this.sql.includes("INSERT OR IGNORE INTO TelegramProcessedUpdates")) {
        const id = Number(this.values[0]);
        if (processedUpdates.has(id)) return { success: true, meta: { changes: 0 } };
        processedUpdates.set(id, {
          status: "processing", response_text: null,
          chat_id: String(this.values[1]), user_id: String(this.values[2])
        });
        return { success: true, meta: { changes: 1 } };
      }
      if (this.sql.includes("UPDATE TelegramProcessedUpdates")) {
        const id = Number(this.values.at(-1));
        const existing = processedUpdates.get(id);
        if (!existing) return { success: true, meta: { changes: 0 } };
        if (this.sql.includes("SET status = 'processing'")) {
          if (existing.status !== "failed") return { success: true, meta: { changes: 0 } };
          existing.status = "processing";
        } else {
          if (existing.status !== "processing") return { success: true, meta: { changes: 0 } };
          existing.status = this.values[0];
          existing.response_text = this.values[1];
        }
        return { success: true, meta: { changes: 1 } };
      }
      if (this.sql.includes("UPDATE CoreTasks")) {
        const nextStatus = this.values[0];
        const taskId = this.values.at(-1);
        if (String(task.id) !== String(taskId)) return { success: true, meta: { changes: 0 } };
        if (this.sql.includes("status IN ('pending', 'failed')")) {
          if (!["pending", "failed"].includes(task.status)) return { success: true, meta: { changes: 0 } };
          task.status = "running";
        } else if (this.sql.includes("status = 'running'")) {
          if (task.status !== "running") return { success: true, meta: { changes: 0 } };
          task.status = nextStatus;
          task.result = this.values[1];
        }
        return { success: true, meta: { changes: 1 } };
      }
      return { success: true, meta: { changes: 1, last_row_id: 1 } };
    }
  }

  return {
    calls,
    task,
    processedUpdates,
    profiles,
    prepare(sql) { return new PhantomStatement(sql); },
    async batch(statements) {
      const results = [];
      for (const statement of statements) results.push(await statement.run());
      return results;
    }
  };
}

export function createPhantomDurableObjectNamespace() {
  const rooms = new Map();
  return {
    rooms,
    idFromName(name) { return { name: String(name) }; },
    get(id) {
      const name = id.name;
      if (!rooms.has(name)) {
        rooms.set(name, {
          async fetch(request) {
            return new Response(JSON.stringify({
              phantom: true,
              room: name,
              upgrade: request.headers.get("Upgrade")
            }), { status: 200, headers: { "Content-Type": "application/json" } });
          }
        });
      }
      return rooms.get(name);
    }
  };
}

export function createPhantomEnvironment(overrides = {}) {
  const db = createPhantomD1();
  const aiCalls = [];
  const env = {
    CORE_ACCESS_KEY: PHANTOM.coreAccessKey,
    IMPERATOR_OWNER_TELEGRAM_ID: PHANTOM.ownerTelegramId,
    TELEGRAM_BOT_TOKEN: PHANTOM.botToken,
    TELEGRAM_WEBHOOK_SECRET: PHANTOM.webhookSecret,
    Allcore_Baza_dannih: db,
    GAME_ROOMS: createPhantomDurableObjectNamespace(),
    Imperator: {
      async run(model, input) {
        aiCalls.push({ model, input });
        return { choices: [{ message: { role: "assistant", content: "PHANTOM AI RESPONSE" } }] };
      }
    },
    __phantom: { db, aiCalls }
  };
  return Object.assign(env, overrides);
}

export async function createTelegramInitData(botToken, user, now = Math.floor(Date.now() / 1000)) {
  const params = new URLSearchParams({
    auth_date: String(now),
    user: JSON.stringify(user)
  });
  const encoder = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    "raw", encoder.encode("WebAppData"),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
  );
  const secret = await crypto.subtle.sign("HMAC", baseKey, encoder.encode(botToken));
  const signingKey = await crypto.subtle.importKey(
    "raw", secret, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
  );
  const checkString = [...params.entries()]
    .sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
    .map(([key, value]) => key + "=" + value)
    .join("\n");
  const digest = await crypto.subtle.sign("HMAC", signingKey, encoder.encode(checkString));
  params.set("hash", [...new Uint8Array(digest)]
    .map(byte => byte.toString(16).padStart(2, "0")).join(""));
  return params.toString();
}

export function installPhantomTelegramApi(options = {}) {
  const originalFetch = globalThis.fetch;
  const calls = [];
  let webhookUrl = options.webhookUrl || "";
  let failNextSendMessage = !!options.failNextSendMessage;
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    if (!url.startsWith("https://api.telegram.org/bot")) {
      throw new Error("Phantom Lab blocked outbound network request: " + url);
    }
    const method = url.split("/").pop();
    calls.push({ method, body: init.body ? JSON.parse(init.body) : null });
    if (method === "getMe") {
      return Response.json({ ok: true, result: {
        id: 123456, username: "PhantomBot", first_name: "Phantom",
        can_join_groups: false, supports_inline_queries: false
      } });
    }
    if (method === "getWebhookInfo") {
      return Response.json({ ok: true, result: {
        url: webhookUrl, pending_update_count: 0, max_connections: 40
      } });
    }
    if (method === "setWebhook") {
      webhookUrl = JSON.parse(init.body).url;
      return Response.json({ ok: true, result: true });
    }
    if (method === "sendMessage") {
      if (failNextSendMessage) {
        failNextSendMessage = false;
        return Response.json({ ok: false, description: "Simulated Telegram delivery outage." }, { status: 502 });
      }
      return Response.json({ ok: true, result: { message_id: calls.length, chat: { id: JSON.parse(init.body).chat_id } } });
    }
    return Response.json({ ok: false, description: "Unsupported phantom Telegram method." }, { status: 400 });
  };
  return {
    calls,
    restore() { globalThis.fetch = originalFetch; },
    get webhookUrl() { return webhookUrl; }
  };
}

import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const workerModule = await import(new URL("../index.js", import.meta.url));
const worker = workerModule.default;

test("public live count aggregates real connected players without exposing identities", async () => {
  const calls = [];
  const env = {
    CORE_ACCESS_KEY: "internal-secret",
    GAME_ROOMS: {
      idFromName(name) { return name; },
      get(name) { return { async fetch(request) {
        calls.push({ room: name, key: request.headers.get("X-Asterion-Internal-Key") });
        const players = name === "orbit-01"
          ? [{ player_id: "shared-player" }, { player_id: "second-player" }]
          : [{ player_id: "shared-player" }];
        return new Response(JSON.stringify({ success: true, online_count: players.length, players }), { status: 200 });
      } }; }
    }
  };
  const response = await worker.fetch(new Request("https://worker.test/game/online"), env);
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.online_count, 2, "the same account connected to two rooms is counted once");
  assert.equal(data.rooms.length, 2);
  assert.deepEqual(calls.map(call => call.room).sort(), ["nebula-02", "orbit-01"]);
  assert.ok(calls.every(call => call.key === "internal-secret"));
  assert.equal(JSON.stringify(data).includes("private-id"), false);
});

test("Worker exports the existing GameRoom Durable Object class", () => {
  assert.equal(typeof workerModule.GameRoom, "function");
});

test("ASTERION release notices hide engineering commit titles and provide a one-tap update button URL", () => {
  const notice = workerModule.createAsterionReleaseNotice(
    "v1.2.1",
    "https://ai-hard-core.artctrlsupesu.workers.dev/play",
    [
      "Fix reduced-motion assertion in illustrated UI test",
      "Додали 12 тематичних стилів оформлення.",
      "test: update release regression suite",
      "Оновили фони, кнопки й звуки для кожної теми."
    ]
  );
  assert.deepEqual(notice.changes, [
    "Додали 12 тематичних стилів оформлення.",
    "Оновили фони, кнопки й звуки для кожної теми."
  ]);
  assert.match(notice.message, /🚀 ASTERION — ОНОВЛЕННЯ/);
  assert.match(notice.message, /Версія: v1\.2\.1/);
  assert.doesNotMatch(notice.message, /Fix reduced-motion|assertion|regression suite|workflow|commit/i);
  assert.match(notice.updateUrl, /[?&]update=v1\.2\.1/);
  const fallback = workerModule.createAsterionReleaseNotice("v1.2.2", "https://ai-hard-core.artctrlsupesu.workers.dev/play", ["Fix test assertion"]);
  assert.ok(fallback.changes.length >= 2);
  assert.match(fallback.updateUrl, /update=v1\.2\.2/);
});

test("Telegram release announcement retries versions previously recorded with zero deliveries", async () => {
  let sentMessages = 0;
  let savedDeliveryCount = 0;
  const db = {
    prepare(sql) {
      const statement = {
        values: [],
        bind(...values) { this.values = values; return this; },
        async first() {
          if (sql.includes("SELECT version, delivered_count")) {
            return { version: "v1.8.0", delivered_count: 0 };
          }
          throw new Error("Unexpected first query: " + sql);
        },
        async all() {
          if (sql.includes("FROM TelegramReleaseSubscribers")) {
            return { results: [{ chat_id: "123456789" }] };
          }
          throw new Error("Unexpected all query: " + sql);
        },
        async run() {
          if (sql.includes("UPDATE TelegramReleaseAnnouncements")) {
            savedDeliveryCount = this.values[0];
          }
          return { meta: { changes: 1 } };
        }
      };
      return statement;
    }
  };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, options = {}) => {
    assert.match(String(url), /api\.telegram\.org\/bot.+\/sendMessage/);
    const payload = JSON.parse(options.body);
    assert.equal(String(payload.chat_id), "123456789");
    assert.match(payload.text, /v1\.8\.0/);
    assert.match(payload.reply_markup.inline_keyboard[0][0].web_app.url, /update=v1\.8\.0/);
    sentMessages++;
    return new Response(JSON.stringify({ ok: true, result: { message_id: 99 } }), {
      status: 200, headers: { "Content-Type": "application/json" }
    });
  };
  try {
    const response = await worker.fetch(new Request("https://worker.test/telegram/release-announcement", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": "Bearer correct-key"
      },
      body: JSON.stringify({ version: "v1.8.0", url: "https://asterion.test/play", changes: ["Оновили арену."] })
    }), {
      CORE_ACCESS_KEY: "correct-key",
      TELEGRAM_BOT_TOKEN: "test-bot-token",
      Allcore_Baza_dannih: db
    });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.duplicate, undefined);
    assert.equal(body.pending, false);
    assert.equal(body.recipients, 1);
    assert.equal(body.delivered, 1);
    assert.equal(body.failed, 0);
    assert.equal(sentMessages, 1);
    assert.equal(savedDeliveryCount, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Imperator backend authorization is strictly bound to the configured owner ID", async () => {
  const source = await readFile(new URL("../index.js", import.meta.url), "utf8");
  assert.match(source, /function hasImperatorAccess\(user, env\)\s*\{\s*const ownerId = String\(env\.IMPERATOR_OWNER_TELEGRAM_ID \|\| env\.TELEGRAM_ALLOWED_USER_ID \|\| ""\)\.trim\(\);\s*const id = String\(user\?\.id \|\| ""\)\.trim\(\);\s*return !!ownerId && !!id && id === ownerId;/);
  assert.doesNotMatch(source.match(/function hasImperatorAccess\(user, env\)[\s\S]*?\n\}/)?.[0] || "", /IMPERATOR_DELEGATE_IDS/);
  assert.match(source, /if \(!hasImperatorAccess\(telegramAuth\.user, env\)\)\s*\{\s*return error\("Imperator access is restricted to the configured owner only\.", 403\);/);
});

test("guest and Telegram room-ticket routes reject arbitrary room allocation", async () => {
  const guest = await worker.fetch(new Request("https://worker.test/game/guest-ticket", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ room: "attacker-created-room", device_key: "a".repeat(64) })
  }), {});
  assert.equal(guest.status, 404);

  const telegram = await worker.fetch(new Request("https://worker.test/game/room-ticket", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ room: "attacker-created-room", initData: "" })
  }), {});
  assert.equal(telegram.status, 404);
});

test("GET /play serves the ASTERION Mini App from Worker static assets", async () => {
  let requestedPath = "";
  const response = await worker.fetch(
    new Request("https://worker.test/play"),
    {
      ASSETS: {
        async fetch(request) {
          requestedPath = new URL(request.url).pathname;
          return new Response("<!doctype html><title>ASTERION</title>", {
            status: 200,
            headers: { "Content-Type": "text/html; charset=utf-8" }
          });
        }
      }
    }
  );

  assert.equal(response.status, 200);
  assert.equal(requestedPath, "/index.html");
  assert.match(response.headers.get("Cache-Control") || "", /no-store/);
  assert.match(await response.text(), /ASTERION/);
});

test("GET / returns the Worker identity and online status", async () => {
  const response = await worker.fetch(
    new Request("https://worker.test/"),
    {}
  );

  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.system, "AI HARD CORE");
  assert.equal(body.coordinator, "Imperator");
  assert.equal(body.status, "online");
});

test("Telegram chat preflight allows the Mini App origin and requested headers", async () => {
  const response = await worker.fetch(
    new Request("https://worker.test/telegram/chat", {
      method: "OPTIONS",
      headers: {
        Origin: "https://ai-hard-core.artctrlsupesu.workers.dev/play",
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "content-type,x-telegram-init-data"
      }
    }),
    {}
  );

  assert.equal(response.status, 204);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), "*");
  assert.match(response.headers.get("Access-Control-Allow-Methods") || "", /POST/);
  assert.equal(
    response.headers.get("Access-Control-Allow-Headers"),
    "content-type,x-telegram-init-data"
  );
  assert.equal(response.headers.get("Access-Control-Max-Age"), "86400");
});

test("OPTIONS without a preflight request still returns the standard CORS policy", async () => {
  const response = await worker.fetch(
    new Request("https://worker.test/chat", { method: "OPTIONS" }),
    {}
  );

  assert.equal(response.status, 204);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), "*");
  assert.match(response.headers.get("Access-Control-Allow-Methods") || "", /POST/);
});


test("Telegram authentication accepts the existing CosmosAsterionBot secret alias", async () => {
  const response = await worker.fetch(
    new Request("https://worker.test/telegram/chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Telegram-Init-Data": "user=not-json"
      },
      body: JSON.stringify({ message: "Привіт" })
    }),
    { CosmosAsterionBot: "configured-bot-token" }
  );

  assert.equal(response.status, 401);
  const body = await response.json();
  assert.equal(body.error, "Invalid Telegram init data.");
});

test("GET /panel serves the Imperator interface", async () => {
  const response = await worker.fetch(
    new Request("https://worker.test/panel"),
    {}
  );

  assert.equal(response.status, 200);
  assert.match(response.headers.get("Content-Type") || "", /text\/html/);
  assert.match(await response.text(), /IMPERATOR/);
});

test("protected API refuses requests when the server key is not configured", async () => {
  const response = await worker.fetch(
    new Request("https://worker.test/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: "Тест" })
    }),
    {}
  );

  assert.equal(response.status, 503);
  const body = await response.json();
  assert.equal(body.success, false);
});

test("protected API rejects an incorrect bearer token", async () => {
  const response = await worker.fetch(
    new Request("https://worker.test/chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": "Bearer wrong-key"
      },
      body: JSON.stringify({ message: "Тест" })
    }),
    { CORE_ACCESS_KEY: "correct-key" }
  );

  assert.equal(response.status, 401);
  const body = await response.json();
  assert.equal(body.error, "Unauthorized.");
});

test("public health response does not expose internal table names or record counts", async () => {
  const response = await worker.fetch(
    new Request("https://worker.test/health"),
    {}
  );

  assert.equal(response.status, 503);
  const body = await response.json();
  assert.equal(body.status, "degraded");
  assert.deepEqual(body.checks, { database: false, workers_ai: false, ai_fallback_configured: false });
  assert.equal("tables" in body, false);
  assert.equal("errors" in body, false);
});

test("all operational API routes require the bearer key before accessing D1", async () => {
  const routes = [
    ["GET", "/api/agents"],
    ["POST", "/api/agents"],
    ["GET", "/api/tasks"],
    ["POST", "/api/tasks"],
    ["POST", "/api/tasks/1/run"],
    ["GET", "/api/messages"],
    ["POST", "/api/messages"],
    ["GET", "/api/memory"],
    ["POST", "/api/memory"],
    ["GET", "/api/approvals"],
    ["POST", "/api/approvals"],
    ["POST", "/api/approvals/1/review"]
  ];

  for (const [method, path] of routes) {
    const response = await worker.fetch(
      new Request("https://worker.test" + path, {
        method,
        headers: { "Content-Type": "application/json" },
        body: method === "POST" ? "{}" : undefined
      }),
      { CORE_ACCESS_KEY: "correct-key" }
    );

    assert.equal(response.status, 401, method + " " + path);
    const body = await response.json();
    assert.equal(body.error, "Unauthorized.", method + " " + path);
  }
});

test("status and Imperator self-improvement requests force tool use", async () => {
  const tableNames = [
    "Agents", "CoreAgentCapabilities", "CoreAgentLinks", "CoreAgentMemory",
    "CoreAgentMessages", "CoreApprovals", "CoreLogs", "CoreMemory",
    "CoreProjectAgents", "CoreProjectFiles", "CoreProjects", "CoreSettings",
    "CoreTasks"
  ];

  class MockStatement {
    constructor(sql) { this.sql = sql; }
    bind(...values) { this.values = values; return this; }
    async first() {
      if (this.sql.includes("SELECT 1")) return { ok: 1 };
      if (this.sql.includes("COUNT(*)")) return { total: 0 };
      throw new Error("Unexpected first query: " + this.sql);
    }
    async all() {
      if (this.sql.includes("sqlite_master")) {
        return { results: tableNames.map(name => ({ name })) };
      }
      if (this.sql.includes("FROM Agents")) {
        return { results: [{
          id: 1, name: "Imperator", role: "Coordinator",
          model: "@cf/zai-org/glm-4.7-flash", description: "",
          is_active: 1
        }] };
      }
      if (this.sql.includes("FROM CoreMemory") ||
          this.sql.includes("FROM CoreAgentMemory")) {
        return { results: [] };
      }
      throw new Error("Unexpected all query: " + this.sql);
    }
    async run() { return { meta: { changes: 1, last_row_id: 1 } }; }
  }

  const db = { prepare: sql => new MockStatement(sql) };
  let aiCalls = 0;
  const env = {
    CORE_ACCESS_KEY: "correct-key",
    Allcore_Baza_dannih: db,
    Imperator: {
      async run(model, options) {
        aiCalls++;
        assert.equal(model, "@cf/zai-org/glm-4.7-flash");
        assert.ok(Array.isArray(options.messages));
        if (aiCalls === 1) {
          assert.equal(options.tool_choice, "required");
          assert.ok(options.tools.some(
            tool => tool.function?.name === "get_system_status"
          ));
          return {
            choices: [{
              message: {
                role: "assistant",
                content: null,
                tool_calls: [{
                  id: "call-status",
                  type: "function",
                  function: {
                    name: "get_system_status",
                    arguments: "{}"
                  }
                }]
              }
            }]
          };
        }
        return {
          choices: [{
            message: { role: "assistant", content: "Перевірка завершена." }
          }]
        };
      }
    }
  };

  const response = await worker.fetch(
    new Request("https://worker.test/chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": "Bearer correct-key"
      },
      body: JSON.stringify({ message: "Який в тебе стан на зараз?" })
    }),
    env
  );

  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.success, true);
  assert.equal(body.tool_calls_made, 1);
  assert.equal(body.answer, "Перевірка завершена.");
  assert.equal(body.answer_metadata.filetype, "text");
  assert.equal(body.answer_metadata.mime_type, "text/plain");
  assert.equal(body.answer_metadata.charset, "utf-8");
  assert.equal(body.answer_metadata.locale, "uk");
  assert.equal(aiCalls, 2);

  aiCalls = 0;
  const improvementResponse = await worker.fetch(
    new Request("https://worker.test/chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": "Bearer correct-key"
      },
      body: JSON.stringify({ message: "Дороби Імператора повноцінно." })
    }),
    env
  );
  assert.equal(improvementResponse.status, 200);
  const improvementBody = await improvementResponse.json();
  assert.equal(improvementBody.tool_calls_made, 1);
  assert.equal(improvementBody.answer, "Перевірка завершена.");
  assert.equal(aiCalls, 2);

  aiCalls = 0;
  const resumeResponse = await worker.fetch(
    new Request("https://worker.test/chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": "Bearer correct-key"
      },
      body: JSON.stringify({ message: "Віднови роботу та продовжуй." })
    }),
    env
  );
  assert.equal(resumeResponse.status, 200);
  const resumeBody = await resumeResponse.json();
  assert.equal(resumeBody.tool_calls_made, 1);
  assert.equal(resumeBody.tool_execution_status, "tools_executed");
  assert.equal(aiCalls, 2);
});

test("Imperator can read a GitHub file through the read-only tool", async () => {
  const tableNames = [
    "Agents", "CoreAgentCapabilities", "CoreAgentLinks", "CoreAgentMemory",
    "CoreAgentMessages", "CoreApprovals", "CoreLogs", "CoreMemory",
    "CoreProjectAgents", "CoreProjectFiles", "CoreProjects", "CoreSettings",
    "CoreTasks"
  ];

  class MockStatement {
    constructor(sql) { this.sql = sql; }
    bind(...values) { this.values = values; return this; }
    async first() {
      if (this.sql.includes("SELECT 1")) return { ok: 1 };
      if (this.sql.includes("COUNT(*)")) return { total: 0 };
      throw new Error("Unexpected first query: " + this.sql);
    }
    async all() {
      if (this.sql.includes("sqlite_master")) {
        return { results: tableNames.map(name => ({ name })) };
      }
      if (this.sql.includes("FROM Agents")) {
        return { results: [{
          id: 1, name: "Imperator", role: "Coordinator",
          model: "@cf/zai-org/glm-4.7-flash", description: "",
          is_active: 1
        }] };
      }
      if (this.sql.includes("FROM CoreMemory") ||
          this.sql.includes("FROM CoreAgentMemory")) return { results: [] };
      throw new Error("Unexpected all query: " + this.sql);
    }
    async run() { return { meta: { changes: 1, last_row_id: 1 } }; }
  }

  const db = { prepare: sql => new MockStatement(sql) };
  const originalFetch = globalThis.fetch;
  let githubRequest;
  globalThis.fetch = async (url, options) => {
    githubRequest = { url: String(url), options };
    return new Response(JSON.stringify({
      type: "file",
      path: "README.md",
      sha: "abc123",
      size: 14,
      content: Buffer.from("# Імператор\n").toString("base64")
    }), {
      status: 200,
      headers: { "Content-Type": "application/json" }
    });
  };

  let aiCalls = 0;
  const env = {
    CORE_ACCESS_KEY: "correct-key",
    GITHUB_TOKEN: "github-test-token",
    Allcore_Baza_dannih: db,
    Imperator: {
      async run(model, options) {
        aiCalls++;
        if (aiCalls === 1) {
          return {
            choices: [{
              message: {
                role: "assistant",
                content: null,
                tool_calls: [{
                  id: "call-read-file",
                  type: "function",
                  function: {
                    name: "github_read_file",
                    arguments: JSON.stringify({ path: "README.md", ref: "main" })
                  }
                }]
              }
            }]
          };
        }
        const toolMessage = options.messages.find(message =>
          message.role === "tool" && message.tool_call_id === "call-read-file"
        );
        assert.ok(toolMessage);
        const toolResult = JSON.parse(toolMessage.content);
        assert.equal(toolResult.success, true);
        assert.equal(toolResult.content, "# Імператор\n");
        return {
          choices: [{
            message: { role: "assistant", content: "Файл прочитано." }
          }]
        };
      }
    }
  };

  try {
    const response = await worker.fetch(
      new Request("https://worker.test/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": "Bearer correct-key"
        },
        body: JSON.stringify({ message: "Прочитай README на GitHub." })
      }),
      env
    );

    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.tool_calls_made, 1);
    assert.equal(body.answer, "Файл прочитано.");
    assert.ok(githubRequest.url.includes("/repos/artctrlsupesu-ctrl/ai-hard-core/contents/README.md"));
    assert.equal(
      githubRequest.options.headers.Authorization,
      "Bearer github-test-token"
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("private GitHub read-only tools authenticate with the configured Worker token", async () => {
  const tableNames = [
    "Agents", "CoreAgentCapabilities", "CoreAgentLinks", "CoreAgentMemory",
    "CoreAgentMessages", "CoreApprovals", "CoreLogs", "CoreMemory",
    "CoreProjectAgents", "CoreProjectFiles", "CoreProjects", "CoreSettings",
    "CoreTasks"
  ];

  class MockStatement {
    constructor(sql) { this.sql = sql; }
    bind(...values) { this.values = values; return this; }
    async first() {
      if (this.sql.includes("SELECT 1")) return { ok: 1 };
      if (this.sql.includes("COUNT(*)")) return { total: 0 };
      throw new Error("Unexpected first query: " + this.sql);
    }
    async all() {
      if (this.sql.includes("sqlite_master")) return { results: tableNames.map(name => ({ name })) };
      if (this.sql.includes("FROM Agents")) return { results: [{
        id: 1, name: "Imperator", role: "Coordinator",
        model: "@cf/zai-org/glm-4.7-flash", description: "", is_active: 1
      }] };
      if (this.sql.includes("FROM CoreMemory") || this.sql.includes("FROM CoreAgentMemory")) return { results: [] };
      throw new Error("Unexpected all query: " + this.sql);
    }
    async run() { return { meta: { changes: 1, last_row_id: 1 } }; }
  }

  const requests = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, options = {}) => {
    requests.push({ url: String(url), headers: options.headers || {} });
    if (String(url).includes("/contents/index.js?")) {
      return new Response(JSON.stringify({
        type: "file",
        path: "index.js",
        sha: "public-file-sha",
        size: 14,
        content: Buffer.from("export default 1;").toString("base64")
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    return new Response(JSON.stringify([
      { name: "index.js", path: "index.js", type: "file", size: 14 }
    ]), { status: 200, headers: { "Content-Type": "application/json" } });
  };

  let aiCalls = 0;
  const env = {
    CORE_ACCESS_KEY: "correct-key",
    GITHUB_TOKEN: "private-repo-test-token",
    Allcore_Baza_dannih: { prepare: sql => new MockStatement(sql) },
    Imperator: {
      async run(model, options) {
        aiCalls++;
        if (aiCalls === 1) return {
          choices: [{ message: { role: "assistant", content: null, tool_calls: [{
            id: "call-public-file",
            type: "function",
            function: {
              name: "github_read_file",
              arguments: JSON.stringify({ path: "index.js", ref: "feat/imperator-ai-worker-team" })
            }
          }] } }]
        };
        if (aiCalls === 2) {
          const fileMessage = options.messages.find(message =>
            message.role === "tool" && message.tool_call_id === "call-public-file"
          );
          const fileResult = JSON.parse(fileMessage.content);
          assert.equal(fileResult.success, true);
          assert.equal(fileResult.access_mode, "authenticated");
          assert.equal(fileResult.content, "export default 1;");
          return {
            choices: [{ message: { role: "assistant", content: null, tool_calls: [{
              id: "call-public-directory",
              type: "function",
              function: {
                name: "github_list_directory",
                arguments: JSON.stringify({ path: "", ref: "feat/imperator-ai-worker-team" })
              }
            }] } }]
          };
        }
        const directoryMessage = options.messages.find(message =>
          message.role === "tool" && message.tool_call_id === "call-public-directory"
        );
        const directoryResult = JSON.parse(directoryMessage.content);
        assert.equal(directoryResult.success, true);
        assert.equal(directoryResult.access_mode, "authenticated");
        assert.equal(directoryResult.entries[0].path, "index.js");
        return { choices: [{ message: { role: "assistant", content: "Публічний репозиторій прочитано." } }] };
      }
    }
  };

  try {
    const response = await worker.fetch(
      new Request("https://worker.test/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": "Bearer correct-key"
        },
        body: JSON.stringify({ message: "Прочитай файл index.js та покажи корінь репозиторію GitHub." })
      }),
      env
    );
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.tool_calls_made, 2);
    assert.equal(body.tool_execution_status, "tools_executed");
    assert.equal(body.answer, "Публічний репозиторій прочитано.");
    assert.equal(requests.length, 2);
    assert.ok(requests.every(request => request.headers.Authorization === "Bearer private-repo-test-token"));
    assert.ok(requests.every(request => request.headers.Accept === "application/vnd.github+json"));
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test("Imperator provisions nine specialized workers and delegates to them in parallel", async () => {
  const tableNames = [
    "Agents", "CoreAgentCapabilities", "CoreAgentLinks", "CoreAgentMemory",
    "CoreAgentMessages", "CoreApprovals", "CoreLogs", "CoreMemory",
    "CoreProjectAgents", "CoreProjectFiles", "CoreProjects", "CoreSettings",
    "CoreTasks"
  ];
  const agents = new Map([["Imperator", {
    id: 1, name: "Imperator", role: "Coordinator",
    model: "@cf/zai-org/glm-4.7-flash", description: "", is_active: 1
  }]]);
  let teamMessages = 0;

  class MockStatement {
    constructor(sql) { this.sql = sql; this.values = []; }
    bind(...values) { this.values = values; return this; }
    async first() {
      if (this.sql.includes("SELECT 1")) return { ok: 1 };
      if (this.sql.includes("COUNT(*)")) return { total: 0 };
      if (this.sql.includes("FROM Agents WHERE name")) {
        return agents.get(this.values[0]) || null;
      }
      throw new Error("Unexpected first query: " + this.sql);
    }
    async all() {
      if (this.sql.includes("sqlite_master")) {
        return { results: tableNames.map(name => ({ name })) };
      }
      if (this.sql.includes("FROM Agents")) {
        return { results: [...agents.values()] };
      }
      if (this.sql.includes("CoreAgentCapabilities") ||
          this.sql.includes("CoreAgentLinks") ||
          this.sql.includes("FROM CoreMemory") ||
          this.sql.includes("FROM CoreAgentMemory")) {
        return { results: [] };
      }
      throw new Error("Unexpected all query: " + this.sql);
    }
    async run() {
      if (this.sql.includes("INSERT INTO Agents")) {
        const [name, role, model, description] = this.values;
        agents.set(name, {
          id: agents.size + 1, name, role, model, description, is_active: 1
        });
      }
      if (this.sql.includes("INSERT INTO CoreAgentMessages")) teamMessages++;
      return { meta: { changes: 1, last_row_id: 1 } };
    }
  }

  const db = { prepare: sql => new MockStatement(sql) };
  let workerCalls = 0;
  const workerTasks = [];
  let coordinatorCalls = 0;
  const env = {
    CORE_ACCESS_KEY: "correct-key",
    Allcore_Baza_dannih: db,
    Imperator: {
      async run(model, options) {
        assert.equal(model, "@cf/zai-org/glm-4.7-flash");
        const systemMessage = options.messages?.[0]?.content || "";
        if (["auto", "required"].includes(options.tool_choice) && coordinatorCalls === 0) {
          coordinatorCalls++;
          assert.ok(options.tools.some(
            tool => tool.function?.name === "delegate_to_team"
          ));
          return {
            choices: [{
              message: {
                role: "assistant",
                content: null,
                tool_calls: [{
                  id: "call-team",
                  type: "function",
                  function: {
                    name: "delegate_to_team",
                    arguments: JSON.stringify({
                      task: "Проаналізуйте архітектуру нового Task Engine.",
                      evidence_context: "Перевірений факт: index.js містить Task Engine."
                    })
                  }
                }]
              }
            }]
          };
        }
        if (systemMessage.includes("ТВОЯ СПЕЦІАЛІЗАЦІЯ")) {
          workerCalls++;
          workerTasks.push(options.messages?.[1]?.content || "");
          return {
            choices: [{
              message: { role: "assistant", content: "Окремий висновок робочого агента." }
            }]
          };
        }
        return {
          choices: [{
            message: { role: "assistant", content: "Команда завершила аналіз." }
          }]
        };
      }
    }
  };

  const response = await worker.fetch(
    new Request("https://worker.test/chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": "Bearer correct-key"
      },
      body: JSON.stringify({ message: "Залучи команду розробників." })
    }),
    env
  );

  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.success, true);
  assert.match(body.answer, /^Команда завершила аналіз\./);
  for (const name of [
    "Architect AI", "Programmer AI", "Backend Developer AI", "Frontend Developer AI",
    "QA Engineer AI", "Security Engineer AI", "Game Designer AI",
    "Game Balance AI", "UI Visual Designer AI"
  ]) {
    assert.ok(body.answer.includes(name), "final answer should include " + name);
  }
  assert.equal(body.tool_calls_made, 1);
  assert.equal(body.agent_runs_made, 9);
  assert.equal(coordinatorCalls, 1);
  assert.equal(workerCalls, 9);
  assert.equal(workerTasks.length, 9);
  assert.ok(workerTasks.every(task => task.includes("Перевірений факт: index.js")));
  for (const focus of [
    "Архітектура:", "Програмування:", "Backend:", "Frontend та UX:", "QA:", "Security:",
    "Геймдизайн:", "Баланс:", "Візуальний дизайн:"
  ]) {
    assert.equal(workerTasks.filter(task => task.includes(focus)).length, 1, focus);
  }
  assert.equal(teamMessages, 9);
  assert.equal(agents.size, 10);
  for (const name of [
    "Architect AI", "Programmer AI", "Backend Developer AI", "Frontend Developer AI",
    "QA Engineer AI", "Security Engineer AI", "Game Designer AI",
    "Game Balance AI", "UI Visual Designer AI"
  ]) {
    assert.equal(agents.has(name), true, name);
  }
});


test("approved GitHub branch actions execute once after owner approval", async () => {
  const approval = {
    id: 7,
    agent_name: "Imperator",
    action_type: "github_create_branch",
    proposed_changes: JSON.stringify({
      branch_name: "imperator/approval-test",
      base_ref: "main"
    }),
    status: "pending"
  };
  const events = [];
  const db = {
    prepare(sql) {
      const statement = {
        values: [],
        bind(...values) { this.values = values; return this; },
        async first() {
          if (sql.includes("SELECT * FROM CoreApprovals")) return { ...approval };
          throw new Error("Unexpected first query: " + sql);
        },
        async run() {
          if (sql.includes("UPDATE CoreApprovals")) {
            if (sql.includes("SET status = ?, reviewed_at")) {
              if (approval.status !== "pending") return { meta: { changes: 0 } };
              approval.status = this.values[0];
            } else if (sql.includes("SET status = 'execution_failed'")) {
              approval.status = "execution_failed";
            }
          }
          if (sql.includes("INSERT INTO CoreLogs")) events.push(this.values);
          return { meta: { changes: 1, last_row_id: events.length } };
        }
      };
      return statement;
    }
  };

  const originalFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (url, options = {}) => {
    requests.push({ url: String(url), method: options.method || "GET" });
    if ((options.method || "GET") === "GET") {
      return new Response(JSON.stringify({
        object: { sha: "base-commit-sha" }
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    return new Response(JSON.stringify({
      ref: "refs/heads/imperator/approval-test",
      object: { sha: "created-commit-sha" }
    }), { status: 201, headers: { "Content-Type": "application/json" } });
  };

  try {
    const request = () => new Request(
      "https://worker.test/api/approvals/7/review",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": "Bearer correct-key"
        },
        body: JSON.stringify({ status: "approved" })
      }
    );
    const env = {
      CORE_ACCESS_KEY: "correct-key",
      GITHUB_TOKEN: "test-token",
      Allcore_Baza_dannih: db
    };

    const response = await worker.fetch(request(), env);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.success, true);
    assert.equal(body.status, "approved");
    assert.equal(body.execution.executed, true);
    assert.equal(body.execution.branch, "imperator/approval-test");
    assert.equal(requests.length, 2);
    assert.equal(requests[0].method, "GET");
    assert.equal(requests[1].method, "POST");
    assert.equal(approval.status, "approved");

    const repeated = await worker.fetch(request(), env);
    assert.equal(repeated.status, 409);
    assert.equal(requests.length, 2);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("rejected GitHub approval never performs an external request", async () => {
  const approval = {
    id: 8,
    agent_name: "Imperator",
    action_type: "github_create_branch",
    proposed_changes: JSON.stringify({
      branch_name: "imperator/rejected-test",
      base_ref: "main"
    }),
    status: "pending"
  };
  const db = {
    prepare(sql) {
      return {
        values: [],
        bind(...values) { this.values = values; return this; },
        async first() {
          if (sql.includes("SELECT * FROM CoreApprovals")) return { ...approval };
          throw new Error("Unexpected first query: " + sql);
        },
        async run() {
          if (sql.includes("UPDATE CoreApprovals")) approval.status = this.values[0];
          return { meta: { changes: 1, last_row_id: 1 } };
        }
      };
    }
  };

  const originalFetch = globalThis.fetch;
  let fetchCalled = false;
  globalThis.fetch = async () => {
    fetchCalled = true;
    throw new Error("Rejected action must not call GitHub.");
  };

  try {
    const response = await worker.fetch(
      new Request("https://worker.test/api/approvals/8/review", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": "Bearer correct-key"
        },
        body: JSON.stringify({ status: "rejected" })
      }),
      {
        CORE_ACCESS_KEY: "correct-key",
        GITHUB_TOKEN: "test-token",
        Allcore_Baza_dannih: db
      }
    );

    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.status, "rejected");
    assert.equal(body.execution.executed, false);
    assert.equal(fetchCalled, false);
    assert.equal(approval.status, "rejected");
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test("approved GitHub pull request action creates a PR from a feature branch", async () => {
  const approval = {
    id: 9,
    agent_name: "Imperator",
    action_type: "github_create_pull_request",
    proposed_changes: JSON.stringify({
      head: "imperator/feature-work",
      base: "main",
      title: "Implement approved feature",
      body: "Automated changes reviewed and approved."
    }),
    status: "pending"
  };
  const db = {
    prepare(sql) {
      return {
        values: [],
        bind(...values) { this.values = values; return this; },
        async first() {
          if (sql.includes("SELECT * FROM CoreApprovals")) return { ...approval };
          throw new Error("Unexpected first query: " + sql);
        },
        async run() {
          if (sql.includes("UPDATE CoreApprovals")) {
            if (sql.includes("SET status = ?, reviewed_at")) approval.status = this.values[0];
            if (sql.includes("SET status = 'execution_failed'")) approval.status = "execution_failed";
          }
          return { meta: { changes: 1, last_row_id: 1 } };
        }
      };
    }
  };

  const originalFetch = globalThis.fetch;
  let requestDetails;
  globalThis.fetch = async (url, options = {}) => {
    requestDetails = { url: String(url), method: options.method, body: JSON.parse(options.body) };
    return new Response(JSON.stringify({
      number: 42,
      html_url: "https://github.com/artctrlsupesu-ctrl/ai-hard-core/pull/42"
    }), { status: 201, headers: { "Content-Type": "application/json" } });
  };

  try {
    const response = await worker.fetch(
      new Request("https://worker.test/api/approvals/9/review", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": "Bearer correct-key"
        },
        body: JSON.stringify({ status: "approved" })
      }),
      {
        CORE_ACCESS_KEY: "correct-key",
        GITHUB_TOKEN: "test-token",
        Allcore_Baza_dannih: db
      }
    );

    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.execution.executed, true);
    assert.equal(body.execution.pull_request_number, 42);
    assert.equal(requestDetails.method, "POST");
    assert.match(requestDetails.url, /\/pulls$/);
    assert.equal(requestDetails.body.head, "imperator/feature-work");
    assert.equal(requestDetails.body.base, "main");
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test("Mini App Play command returns a game-launch signal without invoking AI", async () => {
  const botToken = "configured-bot-token";
  const params = new URLSearchParams();
  params.set("auth_date", String(Math.floor(Date.now() / 1000)));
  params.set("user", JSON.stringify({ id: 7, first_name: "Owner" }));
  const checkString = [...params.entries()]
    .sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
    .map(([key, value]) => key + "=" + value)
    .join("\n");
  const baseKey = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode("WebAppData"),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const secret = await crypto.subtle.sign(
    "HMAC",
    baseKey,
    new TextEncoder().encode(botToken)
  );
  const signingKey = await crypto.subtle.importKey(
    "raw",
    secret,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const digest = await crypto.subtle.sign(
    "HMAC",
    signingKey,
    new TextEncoder().encode(checkString)
  );
  params.set("hash", [...new Uint8Array(digest)]
    .map(byte => byte.toString(16).padStart(2, "0"))
    .join(""));

  let aiCalls = 0;
  const response = await worker.fetch(
    new Request("https://worker.test/telegram/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: "Плей", initData: params.toString() })
    }),
    {
      CosmosAsterionBot: botToken,
      IMPERATOR_OWNER_TELEGRAM_ID: "7",
      Imperator: { async run() { aiCalls++; throw new Error("AI must not run for Play."); } }
    }
  );

  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.command, "play");
  assert.equal(body.launch_game, true);
  assert.equal(body.answer, "Запускаю ASTERION.");
  assert.equal(body.tool_execution_status, "not_required");
  assert.equal(aiCalls, 0);
});

test("Telegram Mini App can send signed initData in a simple text/plain JSON POST", async () => {
  const response = await worker.fetch(
    new Request("https://worker.test/telegram/chat", {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=UTF-8" },
      body: JSON.stringify({ message: "Привіт", initData: "user=not-json" })
    }),
    { CosmosAsterionBot: "configured-bot-token" }
  );

  assert.equal(response.status, 401);
  const body = await response.json();
  assert.equal(body.error, "Invalid Telegram init data.");
});


test("Imperator refuses to claim an operational task was done without tool execution", async () => {
  class MockStatement {
    constructor(sql) { this.sql = sql; }
    bind() { return this; }
    async first() { return { ok: 1 }; }
    async all() {
      if (this.sql.includes("sqlite_master")) return { results: [] };
      return { results: [] };
    }
    async run() { return { meta: { changes: 1, last_row_id: 1 } }; }
  }
  const db = { prepare: sql => new MockStatement(sql) };
  let aiCalls = 0;
  const env = {
    CORE_ACCESS_KEY: "correct-key",
    Allcore_Baza_dannih: db,
    Imperator: {
      async run(model, options) {
        aiCalls++;
        if (aiCalls === 1) {
          assert.equal(options.tool_choice, "required");
        }
        return {
          choices: [{ message: { role: "assistant", content: "Аудит завершено, усе перевірено." } }]
        };
      }
    }
  };

  const response = await worker.fetch(
    new Request("https://worker.test/chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": "Bearer correct-key"
      },
      body: JSON.stringify({ message: "Проведи аудит репозиторію GitHub." })
    }),
    env
  );

  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(aiCalls, 1);
  assert.equal(body.tool_calls_made, 0);
  assert.equal(body.tool_execution_status, "not_verified");
  assert.match(body.answer, /не можу підтвердити виконання/i);
});

test("Imperator marks tool failures as partial and warns against claiming completion", async () => {
  class MockStatement {
    constructor(sql) { this.sql = sql; }
    bind() { return this; }
    async first() {
      if (this.sql.includes("SELECT 1")) return { ok: 1 };
      return null;
    }
    async all() {
      if (this.sql.includes("sqlite_master")) return { results: [] };
      return { results: [] };
    }
    async run() { return { meta: { changes: 1, last_row_id: 1 } }; }
  }
  const db = { prepare: sql => new MockStatement(sql) };
  let aiCalls = 0;
  const env = {
    CORE_ACCESS_KEY: "correct-key",
    Allcore_Baza_dannih: db,
    Imperator: {
      async run(model, options) {
        aiCalls++;
        if (aiCalls === 1) {
          return {
            choices: [{
              message: {
                role: "assistant",
                content: null,
                tool_calls: [{
                  id: "call-github",
                  type: "function",
                  function: {
                    name: "github_list_directory",
                    arguments: JSON.stringify({ path: "", ref: "feat/imperator-ai-worker-team" })
                  }
                }]
              }
            }]
          };
        }
        return {
          choices: [{
            message: { role: "assistant", content: "Аудит повністю виконано, проблем немає." }
          }]
        };
      }
    }
  };

  const response = await worker.fetch(
    new Request("https://worker.test/chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": "Bearer correct-key"
      },
      body: JSON.stringify({ message: "Проведи аудит репозиторію GitHub." })
    }),
    env
  );

  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(aiCalls, 2);
  assert.equal(body.tool_calls_made, 1);
  assert.equal(body.tool_execution_status, "partial_or_failed");
  assert.match(body.answer, /виклик\(и\) інструментів завершилися помилкою/i);
  assert.match(body.answer, /не вважай відповідні частини завдання виконаними/i);
});

test("Imperator can read personal and shared memory separately", async () => {
  const tableNames = [
    "Agents", "CoreAgentCapabilities", "CoreAgentLinks", "CoreAgentMemory",
    "CoreAgentMessages", "CoreApprovals", "CoreLogs", "CoreMemory",
    "CoreProjectAgents", "CoreProjectFiles", "CoreProjects", "CoreSettings",
    "CoreTasks"
  ];
  class MockStatement {
    constructor(sql) { this.sql = sql; this.values = []; }
    bind(...values) { this.values = values; return this; }
    async first() {
      if (this.sql.includes("SELECT 1")) return { ok: 1 };
      if (this.sql.includes("COUNT(*)")) return { total: 1 };
      throw new Error("Unexpected first query: " + this.sql);
    }
    async all() {
      if (this.sql.includes("sqlite_master")) {
        return { results: tableNames.map(name => ({ name })) };
      }
      if (this.sql.includes("FROM Agents")) {
        return { results: [{
          id: 1, name: "Imperator", role: "Coordinator",
          model: "@cf/zai-org/glm-4.7-flash", description: "", is_active: 1
        }] };
      }
      if (this.sql.includes("FROM CoreMemory")) {
        return { results: [{ category: "system", title: "Shared fact", content: "Shared memory value" }] };
      }
      if (this.sql.includes("FROM CoreAgentMemory")) {
        return { results: [{ memory_type: "imperator_tool", title: "Personal fact", content: "Personal memory value", importance: 5 }] };
      }
      throw new Error("Unexpected all query: " + this.sql);
    }
    async run() { return { meta: { changes: 1, last_row_id: 1 } }; }
  }
  const db = { prepare: sql => new MockStatement(sql) };
  let aiCalls = 0;
  const env = {
    CORE_ACCESS_KEY: "correct-key",
    Allcore_Baza_dannih: db,
    Imperator: {
      async run(model, options) {
        aiCalls++;
        if (aiCalls === 1) {
          assert.equal(options.tool_choice, "auto");
          assert.ok(options.tools.some(tool => tool.function?.name === "read_memory"));
          return {
            choices: [{
              message: {
                role: "assistant",
                content: null,
                tool_calls: [{
                  id: "call-memory",
                  type: "function",
                  function: {
                    name: "read_memory",
                    arguments: JSON.stringify({ agent_name: "Imperator" })
                  }
                }]
              }
            }]
          };
        }
        const toolMessage = options.messages.find(message =>
          message.role === "tool" && message.content.includes("Personal memory value")
        );
        assert.ok(toolMessage, "personal memory should be returned to the coordinator");
        assert.ok(toolMessage.content.includes("Shared memory value"));
        return {
          choices: [{
            message: { role: "assistant", content: "Пам'ять перевірена." }
          }]
        };
      }
    }
  };
  const response = await worker.fetch(
    new Request("https://worker.test/chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": "Bearer correct-key"
      },
      body: JSON.stringify({ message: "Перевір мою пам'ять." })
    }),
    env
  );
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.success, true);
  assert.equal(body.tool_calls_made, 1);
  assert.equal(body.answer, "Пам'ять перевірена.");
  assert.equal(aiCalls, 2);
});


test("ordinary greeting does not force Imperator tool calls", async () => {
  const tableNames = [
    "Agents", "CoreAgentCapabilities", "CoreAgentLinks", "CoreAgentMemory",
    "CoreAgentMessages", "CoreApprovals", "CoreLogs", "CoreMemory",
    "CoreProjectAgents", "CoreProjectFiles", "CoreProjects", "CoreSettings",
    "CoreTasks"
  ];
  class MockStatement {
    constructor(sql) { this.sql = sql; }
    bind() { return this; }
    async first() {
      if (this.sql.includes("SELECT 1")) return { ok: 1 };
      if (this.sql.includes("COUNT(*)")) return { total: 0 };
      throw new Error("Unexpected first query: " + this.sql);
    }
    async all() {
      if (this.sql.includes("sqlite_master")) return { results: tableNames.map(name => ({ name })) };
      if (this.sql.includes("FROM Agents")) return { results: [{
        id: 1, name: "Imperator", role: "Coordinator",
        model: "@cf/zai-org/glm-4.7-flash", description: "", is_active: 1
      }] };
      if (this.sql.includes("FROM CoreMemory") || this.sql.includes("FROM CoreAgentMemory")) return { results: [] };
      throw new Error("Unexpected all query: " + this.sql);
    }
    async run() { return { meta: { changes: 1, last_row_id: 1 } }; }
  }
  const db = { prepare: sql => new MockStatement(sql) };
  let aiCalls = 0;
  const env = {
    CORE_ACCESS_KEY: "correct-key",
    Allcore_Baza_dannih: db,
    Imperator: {
      async run(model, options) {
        aiCalls++;
        assert.equal(options.tool_choice, "auto");
        return { choices: [{ message: { role: "assistant", content: "Вітаю! Чим допомогти?" } }] };
      }
    }
  };
  const response = await worker.fetch(
    new Request("https://worker.test/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": "Bearer correct-key" },
      body: JSON.stringify({ message: "Привіт" })
    }),
    env
  );
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(aiCalls, 1);
  assert.equal(body.answer, "Вітаю! Чим допомогти?");
  assert.equal(body.tool_calls_made, 0);
  assert.equal(body.tool_execution_status, "not_required");
});

test("metadata detection trusts file signatures over a spoofed extension and MIME header", async () => {
  const png = Uint8Array.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a,0x00]);
  const response = await worker.fetch(
    new Request("https://worker.test/api/metadata", {
      method: "POST",
      headers: {
        "Authorization": "Bearer correct-key",
        "Content-Type": "text/plain",
        "X-File-Name": "invoice.txt"
      },
      body: png
    }),
    { CORE_ACCESS_KEY: "correct-key", Allcore_Baza_dannih: {} }
  );
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.metadata.filetype, "png");
  assert.equal(body.metadata.mime_type, "image/png");
  assert.equal(body.metadata.charset, null);
  assert.equal(body.metadata.alt, null);
  assert.equal(body.metadata.detection_source, "signature");
});

test("metadata detection recognizes BOM-marked UTF-16 text and locale from content", async () => {
  const utf16le = Uint8Array.from([
    0xff,0xfe,
    0x48,0x00,0x65,0x00,0x6c,0x00,0x6c,0x00,0x6f,0x00,
    0x20,0x00,0x66,0x00,0x72,0x00,0x6f,0x00,0x6d,0x00,
    0x20,0x00,0x74,0x00,0x68,0x00,0x65,0x00,0x20,0x00,
    0x66,0x00,0x69,0x00,0x6c,0x00,0x65,0x00
  ]);
  const response = await worker.fetch(
    new Request("https://worker.test/api/metadata", {
      method: "POST",
      headers: {
        "Authorization": "Bearer correct-key",
        "X-File-Name": "note.txt"
      },
      body: utf16le
    }),
    { CORE_ACCESS_KEY: "correct-key", Allcore_Baza_dannih: {} }
  );
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.metadata.charset, "utf-16le");
  assert.equal(body.metadata.locale, "en");
  assert.equal(body.metadata.locale_source, "content_heuristic");
});

test("metadata detection does not invent unknown formats or charset for invalid text", async () => {
  const response = await worker.fetch(
    new Request("https://worker.test/api/metadata", {
      method: "POST",
      headers: {
        "Authorization": "Bearer correct-key",
        "X-File-Name": "payload.unknown"
      },
      body: Uint8Array.from([0x00,0xff,0x01,0x02])
    }),
    { CORE_ACCESS_KEY: "correct-key", Allcore_Baza_dannih: {} }
  );
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.metadata.filetype, "unknown");
  assert.equal(body.metadata.mime_type, "application/octet-stream");
  assert.equal(body.metadata.charset, null);
  assert.equal(body.metadata.locale, null);
  assert.equal(body.metadata.alt, null);
});

test("metadata endpoint rejects payloads larger than the configured limit", async () => {
  const oversized = new Uint8Array(2 * 1024 * 1024 + 1);
  const response = await worker.fetch(
    new Request("https://worker.test/api/metadata", {
      method: "POST",
      headers: {
        "Authorization": "Bearer correct-key",
        "X-File-Name": "large.bin"
      },
      body: oversized
    }),
    { CORE_ACCESS_KEY: "correct-key", Allcore_Baza_dannih: {} }
  );
  assert.equal(response.status, 413);
});

 
test("Imperator reads message tool calls when the top-level tool_calls array is empty", async () => {
  class MockStatement {
    constructor(sql) { this.sql = sql; }
    bind() { return this; }
    async first() { return { ok: 1 }; }
    async all() {
      if (this.sql.includes("sqlite_master")) return { results: [] };
      return { results: [] };
    }
    async run() { return { meta: { changes: 1, last_row_id: 1 } }; }
  }
  const db = { prepare: sql => new MockStatement(sql) };
  let aiCalls = 0;
  const env = {
    CORE_ACCESS_KEY: "correct-key",
    GITHUB_TOKEN: "test-token",
    Allcore_Baza_dannih: db,
    Imperator: {
      async run(model, options) {
        aiCalls++;
        if (aiCalls === 1) {
          return {
            tool_calls: [],
            choices: [{
              message: {
                role: "assistant",
                content: null,
                tool_calls: [{
                  id: "call-directory",
                  type: "function",
                  function: {
                    name: "github_list_directory",
                    arguments: JSON.stringify({ path: "", ref: "feat/imperator-ai-worker-team" })
                  }
                }]
              }
            }]
          };
        }
        return {
          choices: [{ message: { role: "assistant", content: "Корінь репозиторію отримано через GitHub." } }]
        };
      }
    }
  };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify([
    { name: "index.js", path: "index.js", type: "file", size: 100 }
  ]), { status: 200, headers: { "Content-Type": "application/json" } });
  try {
    const response = await worker.fetch(
      new Request("https://worker.test/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": "Bearer correct-key"
        },
        body: JSON.stringify({ message: "Перевір файли репозиторію GitHub." })
      }),
      env
    );
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(aiCalls, 2);
    assert.equal(body.tool_calls_made, 1);
    assert.equal(body.tool_execution_status, "tools_executed");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

 
test("Imperator reports disconnected database tool results as failed", async () => {
  const db = {
    prepare(sql) {
      return {
        bind() { return this; },
        async first() {
          if (sql.includes("SELECT 1")) throw new Error("D1 unavailable");
          return null;
        },
        async all() { return { results: [] }; },
        async run() { return { meta: { changes: 1 } }; }
      };
    }
  };
  let aiCalls = 0;
  const env = {
    CORE_ACCESS_KEY: "correct-key",
    Allcore_Baza_dannih: db,
    Imperator: {
      async run() {
        aiCalls++;
        if (aiCalls === 1) {
          return {
            choices: [{
              message: {
                role: "assistant",
                content: null,
                tool_calls: [{
                  id: "call-status",
                  type: "function",
                  function: {
                    name: "get_system_status",
                    arguments: "{}"
                  }
                }]
              }
            }]
          };
        }
        return {
          choices: [{ message: { role: "assistant", content: "Система працює без проблем." } }]
        };
      }
    }
  };
  const response = await worker.fetch(
    new Request("https://worker.test/chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": "Bearer correct-key"
      },
      body: JSON.stringify({ message: "Який в тебе стан на зараз?" })
    }),
    env
  );
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(aiCalls, 2);
  assert.equal(body.tool_calls_made, 1);
  assert.equal(body.tool_execution_status, "partial_or_failed");
  assert.match(body.answer, /виклик\(и\) інструментів завершилися помилкою/i);
});

 
test("approved GitHub file update refuses to overwrite a changed target", async () => {
  const approval = {
    id: 10,
    agent_name: "Imperator",
    action_type: "github_upsert_file",
    proposed_changes: JSON.stringify({
      branch: "feat/imperator-ai-worker-team",
      path: "index.js",
      content: "replacement",
      message: "Update verified file",
      expected_sha: "sha-seen-before-approval"
    }),
    status: "pending"
  };
  const db = {
    prepare(sql) {
      return {
        values: [],
        bind(...values) { this.values = values; return this; },
        async first() {
          if (sql.includes("SELECT * FROM CoreApprovals")) return { ...approval };
          throw new Error("Unexpected first query: " + sql);
        },
        async run() {
          if (sql.includes("UPDATE CoreApprovals")) {
            if (sql.includes("SET status = ?, reviewed_at")) approval.status = this.values[0];
            if (sql.includes("SET status = 'execution_failed'")) approval.status = "execution_failed";
          }
          return { meta: { changes: 1, last_row_id: 1 } };
        }
      };
    }
  };
  const originalFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (url, options = {}) => {
    requests.push({ url: String(url), method: options.method || "GET" });
    return new Response(JSON.stringify({ sha: "different-current-sha" }), {
      status: 200, headers: { "Content-Type": "application/json" }
    });
  };
  try {
    const response = await worker.fetch(
      new Request("https://worker.test/api/approvals/10/review", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": "Bearer correct-key"
        },
        body: JSON.stringify({ status: "approved" })
      }),
      { CORE_ACCESS_KEY: "correct-key", GITHUB_TOKEN: "test-token", Allcore_Baza_dannih: db }
    );
    assert.equal(response.status, 502);
    const body = await response.json();
    assert.equal(body.status, "execution_failed");
    assert.match(body.execution.error, /changed after approval/i);
    assert.equal(requests.length, 1);
    assert.equal(requests[0].method, "GET");
    assert.equal(approval.status, "execution_failed");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("approved GitHub file update writes only the exact reviewed file version", async () => {
  const approval = {
    id: 11,
    agent_name: "Imperator",
    action_type: "github_upsert_file",
    proposed_changes: JSON.stringify({
      branch: "feat/imperator-ai-worker-team",
      path: "index.js",
      content: "replacement",
      message: "Update verified file",
      expected_sha: "reviewed-sha"
    }),
    status: "pending"
  };
  const db = {
    prepare(sql) {
      return {
        values: [],
        bind(...values) { this.values = values; return this; },
        async first() {
          if (sql.includes("SELECT * FROM CoreApprovals")) return { ...approval };
          throw new Error("Unexpected first query: " + sql);
        },
        async run() {
          if (sql.includes("UPDATE CoreApprovals")) {
            if (sql.includes("SET status = ?, reviewed_at")) approval.status = this.values[0];
            if (sql.includes("SET status = 'execution_failed'")) approval.status = "execution_failed";
          }
          return { meta: { changes: 1, last_row_id: 1 } };
        }
      };
    }
  };
  const originalFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (url, options = {}) => {
    requests.push({ url: String(url), method: options.method || "GET", body: options.body });
    if ((options.method || "GET") === "GET") {
      return new Response(JSON.stringify({ sha: "reviewed-sha" }), {
        status: 200, headers: { "Content-Type": "application/json" }
      });
    }
    return new Response(JSON.stringify({
      commit: { sha: "new-commit" },
      content: { sha: "new-content-sha" }
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  };
  try {
    const response = await worker.fetch(
      new Request("https://worker.test/api/approvals/11/review", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": "Bearer correct-key"
        },
        body: JSON.stringify({ status: "approved" })
      }),
      { CORE_ACCESS_KEY: "correct-key", GITHUB_TOKEN: "test-token", Allcore_Baza_dannih: db }
    );
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.execution.executed, true);
    assert.equal(body.execution.content_sha, "new-content-sha");
    assert.equal(requests.length, 2);
    assert.equal(requests[0].method, "GET");
    assert.equal(requests[1].method, "PUT");
    assert.equal(JSON.parse(requests[1].body).sha, "reviewed-sha");
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test("Telegram setup rejects unauthenticated requests before calling the Bot API", async () => {
  const originalFetch = globalThis.fetch;
  let apiCalls = 0;
  globalThis.fetch = async () => {
    apiCalls++;
    throw new Error("Telegram Bot API must not be called without setup authorization.");
  };
  try {
    const response = await worker.fetch(
      new Request("https://worker.test/telegram/setup", { method: "POST" }),
      { CosmosAsterionBot: "configured-bot-token", CORE_ACCESS_KEY: "core-test-key" }
    );
    assert.equal(response.status, 401);
    const body = await response.json();
    assert.equal(body.error, "Unauthorized Telegram setup request.");
    assert.equal(apiCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Telegram webhook setup uses the existing bot token alias and a derived secret", async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options = {}) => {
    calls.push({ url: String(url), options });
    if (String(url).endsWith("/getWebhookInfo")) {
      return new Response(JSON.stringify({ ok: true, result: { url: "" } }), {
        status: 200,
        headers: { "Content-Type": "application/json" }
      });
    }
    if (String(url).endsWith("/setMyCommands") ||
        String(url).endsWith("/setChatMenuButton") ||
        String(url).endsWith("/setWebhook")) {
      return new Response(JSON.stringify({ ok: true, result: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" }
      });
    }
    throw new Error("Unexpected Telegram API method: " + url);
  };

  try {
    const response = await worker.fetch(
      new Request("https://worker.test/telegram/setup", {
        method: "POST",
        headers: { Authorization: "Bearer core-test-key" }
      }),
      {
        CosmosAsterionBot: "configured-bot-token",
        CORE_ACCESS_KEY: "core-test-key"
      }
    );
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.success, true);
    assert.equal(body.webhook_url, "https://worker.test/telegram/webhook");
    assert.equal(body.checks.bot_commands, true);
    assert.equal(body.checks.persistent_game_menu, true);
    assert.equal(calls.length, 4);
    assert.match(calls[0].url, /getWebhookInfo$/);
    assert.match(calls[1].url, /setMyCommands$/);
    const commands = JSON.parse(calls[1].options.body).commands;
    assert.ok(commands.some(command => command.command === "play"));
    assert.ok(commands.some(command => command.command === "game"));
    assert.match(calls[2].url, /setChatMenuButton$/);
    const menu = JSON.parse(calls[2].options.body).menu_button;
    assert.equal(menu.type, "web_app");
    assert.equal(menu.text, "ГРАТИ В ASTERION");
    assert.equal(menu.web_app.url, "https://ai-hard-core.artctrlsupesu.workers.dev/play");
    assert.match(calls[3].url, /setWebhook$/);
    const payload = JSON.parse(calls[3].options.body);
    assert.equal(payload.url, "https://worker.test/telegram/webhook");
    assert.equal(payload.allowed_updates[0], "message");
    assert.equal(payload.drop_pending_updates, false);
    assert.match(payload.secret_token, /^[a-f0-9]{64}$/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Telegram webhook refuses an invalid secret before processing updates", async () => {
  const response = await worker.fetch(
    new Request("https://worker.test/telegram/webhook", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Telegram-Bot-Api-Secret-Token": "wrong-secret"
      },
      body: JSON.stringify({
        update_id: 1,
        message: { chat: { id: 42 }, text: "hello" }
      })
    }),
    { TELEGRAM_WEBHOOK_SECRET: "correct-secret" }
  );

  assert.equal(response.status, 401);
  const body = await response.json();
  assert.equal(body.success, false);
  assert.equal(body.error, "Unauthorized Telegram webhook.");
});

test("Telegram bot answers /start through the Bot API", async () => {
  const originalFetch = globalThis.fetch;
  let request;
  globalThis.fetch = async (url, options = {}) => {
    request = { url: String(url), options };
    return new Response(JSON.stringify({
      ok: true,
      result: { message_id: 99, chat: { id: 42 } }
    }), {
      status: 200,
      headers: { "Content-Type": "application/json" }
    });
  };

  try {
    const response = await worker.fetch(
      new Request("https://worker.test/telegram/webhook", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Telegram-Bot-Api-Secret-Token": "test-secret"
        },
        body: JSON.stringify({
          update_id: 123,
          message: {
            message_id: 1,
            from: { id: 7 },
            chat: { id: 42, type: "private" },
            text: "/start"
          }
        })
      }),
      {
        CosmosAsterionBot: "configured-bot-token",
        TELEGRAM_WEBHOOK_SECRET: "test-secret"
      }
    );

    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.ok, true);
    assert.equal(body.command, "start");
    assert.match(request.url, /\/sendMessage$/);
    const payload = JSON.parse(request.options.body);
    assert.equal(payload.chat_id, 42);
    assert.match(payload.text, /Вітаю в ASTERION/);
    assert.match(payload.text, /\/play/);
    assert.equal(payload.reply_markup.inline_keyboard[0][0].web_app.url,
      "https://ai-hard-core.artctrlsupesu.workers.dev/play");
    assert.equal(body.launch_button, true);
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test("Telegram Play command opens the VOID Mini App instead of invoking Imperator", async () => {
  const originalFetch = globalThis.fetch;
  let request;
  globalThis.fetch = async (url, options = {}) => {
    request = { url: String(url), options };
    return new Response(JSON.stringify({
      ok: true,
      result: { message_id: 100, chat: { id: 42 } }
    }), {
      status: 200,
      headers: { "Content-Type": "application/json" }
    });
  };

  try {
    const response = await worker.fetch(
      new Request("https://worker.test/telegram/webhook", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Telegram-Bot-Api-Secret-Token": "test-secret"
        },
        body: JSON.stringify({
          update_id: 124,
          message: {
            message_id: 2,
            from: { id: 7 },
            chat: { id: 42, type: "private" },
            text: "Плей"
          }
        })
      }),
      {
        CosmosAsterionBot: "configured-bot-token",
        TELEGRAM_WEBHOOK_SECRET: "test-secret"
      }
    );

    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.ok, true);
    assert.equal(body.command, "play");
    assert.equal(body.mini_app_url, "https://ai-hard-core.artctrlsupesu.workers.dev/play");
    assert.match(request.url, /\/sendMessage$/);
    const payload = JSON.parse(request.options.body);
    assert.equal(payload.chat_id, 42);
    assert.equal(payload.reply_markup.inline_keyboard[0][0].web_app.url,
      "https://ai-hard-core.artctrlsupesu.workers.dev/play");
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test("Telegram bot refuses ordinary messages from users without Imperator access", async () => {
  const originalFetch = globalThis.fetch;
  let sendCalls = 0;
  globalThis.fetch = async () => {
    sendCalls++;
    return new Response(JSON.stringify({
      ok: true,
      result: { message_id: 101, chat: { id: 42 } }
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  };
  let aiCalls = 0;
  try {
    const response = await worker.fetch(
      new Request("https://worker.test/telegram/webhook", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Telegram-Bot-Api-Secret-Token": "test-secret"
        },
        body: JSON.stringify({
          update_id: 125,
          message: {
            message_id: 3,
            from: { id: 999 },
            chat: { id: 42, type: "private" },
            text: "Перевір код"
          }
        })
      }),
      {
        CosmosAsterionBot: "configured-bot-token",
        TELEGRAM_WEBHOOK_SECRET: "test-secret",
        IMPERATOR_OWNER_TELEGRAM_ID: "7",
        Allcore_Baza_dannih: { prepare: () => { throw new Error("D1 must not be touched"); } },
        Imperator: { async run() { aiCalls++; throw new Error("AI must not run"); } }
      }
    );
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.processed, false);
    assert.equal(body.reason, "unauthorized_user");
    assert.equal(sendCalls, 1);
    assert.equal(aiCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Telegram bot forwards ordinary text to Imperator and sends the AI answer", async () => {
  const tableNames = [
    "Agents", "CoreAgentCapabilities", "CoreAgentLinks", "CoreAgentMemory",
    "CoreAgentMessages", "CoreApprovals", "CoreLogs", "CoreMemory",
    "CoreProjectAgents", "CoreProjectFiles", "CoreProjects", "CoreSettings",
    "CoreTasks"
  ];

  class MockStatement {
    constructor(sql) { this.sql = sql; }
    bind(...values) { this.values = values; return this; }
    async first() {
      if (this.sql.includes("SELECT 1")) return { ok: 1 };
      if (this.sql.includes("COUNT(*)")) return { total: 0 };
      throw new Error("Unexpected first query: " + this.sql);
    }
    async all() {
      if (this.sql.includes("sqlite_master")) {
        return { results: tableNames.map(name => ({ name })) };
      }
      if (this.sql.includes("FROM Agents")) {
        return { results: [{
          id: 1, name: "Imperator", role: "Coordinator",
          model: "@cf/zai-org/glm-4.7-flash", description: "",
          is_active: 1
        }] };
      }
      if (this.sql.includes("FROM CoreLogs")) return { results: [
        {
          message: "Ти вже перевірив доступ?",
          details: JSON.stringify({
            telegram_chat_id: 42,
            answer: "Так, доступ до системи перевірено."
          })
        },
        {
          message: "Чуже повідомлення",
          details: JSON.stringify({
            telegram_chat_id: 999,
            answer: "Цей контекст не можна показувати."
          })
        }
      ] };
      if (this.sql.includes("FROM CoreMemory") ||
          this.sql.includes("FROM CoreAgentMemory")) return { results: [] };
      throw new Error("Unexpected all query: " + this.sql);
    }
    async run() { return { meta: { changes: 1, last_row_id: 1 } }; }
  }

  const db = { prepare: sql => new MockStatement(sql) };
  const originalFetch = globalThis.fetch;
  let sentPayload;
  globalThis.fetch = async (url, options = {}) => {
    assert.match(String(url), /\/sendMessage$/);
    sentPayload = JSON.parse(options.body);
    return new Response(JSON.stringify({
      ok: true,
      result: { message_id: 100, chat: { id: 42 } }
    }), {
      status: 200,
      headers: { "Content-Type": "application/json" }
    });
  };

  try {
    const env = {
      CosmosAsterionBot: "configured-bot-token",
      TELEGRAM_WEBHOOK_SECRET: "test-secret",
      IMPERATOR_OWNER_TELEGRAM_ID: "7",
      Allcore_Baza_dannih: db,
      Imperator: {
        async run(model, options) {
          assert.equal(model, "@cf/zai-org/glm-4.7-flash");
          assert.equal(options.reasoning_effort, "high");
          assert.equal(options.chat_template_kwargs?.enable_thinking, true);
          assert.ok(options.messages.some(message =>
            message.role === "user" && message.content === "Ти вже перевірив доступ?"
          ));
          assert.ok(options.messages.some(message =>
            message.role === "assistant" && message.content === "Так, доступ до системи перевірено."
          ));
          assert.ok(!options.messages.some(message =>
            message.content === "Цей контекст не можна показувати."
          ));
          assert.ok(options.messages.some(message =>
            message.role === "user" && message.content === "Привіт, Імператоре"
          ));
          return {
            choices: [{
              message: { role: "assistant", content: "Вітаю. Я готовий допомогти." }
            }]
          };
        }
      }
    };

    const response = await worker.fetch(
      new Request("https://worker.test/telegram/webhook", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Telegram-Bot-Api-Secret-Token": "test-secret"
        },
        body: JSON.stringify({
          update_id: 124,
          message: {
            message_id: 2,
            from: { id: 7 },
            chat: { id: 42, type: "private" },
            text: "Привіт, Імператоре"
          }
        })
      }),
      env
    );

    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.ok, true);
    assert.equal(body.processed, true);
    assert.equal(body.tool_calls_made, 0);
    assert.equal(sentPayload.chat_id, 42);
    assert.equal(sentPayload.text, "Вітаю. Я готовий допомогти.");
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test("Telegram deployment setup verifies a real Imperator tool call against D1 and Workers AI", async () => {
  const tableNames = [
    "Agents", "CoreAgentCapabilities", "CoreAgentLinks", "CoreAgentMemory",
    "CoreAgentMessages", "CoreApprovals", "CoreLogs", "CoreMemory",
    "CoreProjectAgents", "CoreProjectFiles", "CoreProjects", "CoreSettings",
    "CoreTasks"
  ];

  class MockStatement {
    constructor(sql) { this.sql = sql; }
    bind(...values) { this.values = values; return this; }
    async first() {
      if (this.sql.includes("SELECT 1")) return { ok: 1 };
      if (this.sql.includes("COUNT(*)")) return { total: 0 };
      throw new Error("Unexpected first query: " + this.sql);
    }
    async all() {
      if (this.sql.includes("sqlite_master")) {
        return { results: tableNames.map(name => ({ name })) };
      }
      if (this.sql.includes("FROM Agents")) {
        return { results: [{
          id: 1, name: "Imperator", role: "Coordinator",
          model: "@cf/zai-org/glm-4.7-flash", description: "",
          is_active: 1
        }] };
      }
      if (this.sql.includes("FROM CoreMemory") ||
          this.sql.includes("FROM CoreAgentMemory")) return { results: [] };
      throw new Error("Unexpected all query: " + this.sql);
    }
    async run() { return { meta: { changes: 1, last_row_id: 1 } }; }
  }

  const originalFetch = globalThis.fetch;
  const telegramCalls = [];
  globalThis.fetch = async (url, options = {}) => {
    telegramCalls.push({ url: String(url), options });
    if (String(url).endsWith("/getWebhookInfo")) {
      return new Response(JSON.stringify({ ok: true, result: { url: "" } }), {
        status: 200,
        headers: { "Content-Type": "application/json" }
      });
    }
    if (String(url).endsWith("/setMyCommands") ||
        String(url).endsWith("/setChatMenuButton") ||
        String(url).endsWith("/setWebhook")) {
      return new Response(JSON.stringify({ ok: true, result: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" }
      });
    }
    throw new Error("Unexpected Telegram API method: " + url);
  };

  try {
    let aiCalls = 0;
    const env = {
      CosmosAsterionBot: "configured-bot-token",
      CORE_ACCESS_KEY: "core-test-key",
      Allcore_Baza_dannih: { prepare: sql => new MockStatement(sql) },
      Imperator: {
        async run(model, options) {
          aiCalls++;
          assert.equal(model, "@cf/zai-org/glm-4.7-flash");
          if (aiCalls === 1) {
            assert.equal(options.tool_choice, "required");
            return {
              choices: [{
                message: {
                  role: "assistant",
                  content: null,
                  tool_calls: [{
                    id: "smoke-status",
                    type: "function",
                    function: {
                      name: "get_system_status",
                      arguments: "{}"
                    }
                  }]
                }
              }]
            };
          }
          assert.equal(options.tool_choice, "auto");
          assert.ok(options.messages.some(message =>
            message.role === "tool" && message.tool_call_id === "smoke-status"
          ));
          return {
            choices: [{
              message: { role: "assistant", content: "Стан системи перевірено." }
            }]
          };
        }
      }
    };

    const response = await worker.fetch(
      new Request("https://worker.test/telegram/setup", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer core-test-key"
        },
        body: JSON.stringify({ verify_imperator: true })
      }),
      env
    );

    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.success, true);
    assert.equal(body.checks.database, true);
    assert.equal(body.checks.imperator_tool_call, true);
    assert.equal(body.checks.tool_calls_made, 1);
    assert.equal(aiCalls, 2);
    assert.equal(telegramCalls.length, 4);
    assert.ok(telegramCalls.some(call => call.url.endsWith("/setMyCommands")));
    assert.ok(telegramCalls.some(call => call.url.endsWith("/setChatMenuButton")));
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test("run_task gives Imperator the tool engine and records analysis-only tasks honestly", async () => {
  const task = {
    id: 71, title: "Перевірити архітектуру", description: "Лише аналіз",
    assigned_agent: "Imperator", priority: 3, status: "pending"
  };
  const agent = {
    id: 1, name: "Imperator", role: "Coordinator",
    model: "@cf/zai-org/glm-4.7-flash", description: "", is_active: 1
  };
  const tableNames = [
    "Agents", "CoreAgentCapabilities", "CoreAgentLinks", "CoreAgentMemory",
    "CoreAgentMessages", "CoreApprovals", "CoreLogs", "CoreMemory",
    "CoreProjectAgents", "CoreProjectFiles", "CoreProjects", "CoreSettings",
    "CoreTasks"
  ];
  const taskStatuses = [];
  class MockStatement {
    constructor(sql) { this.sql = sql; this.values = []; }
    bind(...values) { this.values = values; return this; }
    async first() {
      if (this.sql.includes("SELECT 1")) return { ok: 1 };
      if (this.sql.includes("COUNT(*)")) return { total: 0 };
      if (this.sql.includes("FROM CoreTasks")) return { ...task };
      if (this.sql.includes("FROM Agents")) return agent;
      throw new Error("Unexpected first query: " + this.sql);
    }
    async all() {
      if (this.sql.includes("sqlite_master")) return { results: tableNames.map(name => ({ name })) };
      if (this.sql.includes("FROM Agents")) return { results: [agent] };
      if (this.sql.includes("FROM CoreMemory") || this.sql.includes("FROM CoreAgentMemory")) return { results: [] };
      throw new Error("Unexpected all query: " + this.sql);
    }
    async run() {
      if (this.sql.includes("UPDATE CoreTasks")) {
        const status = this.sql.includes("status = 'analysis_completed'")
          ? "analysis_completed"
          : this.sql.includes("status = 'running'") ? "running" : "unknown";
        taskStatuses.push(status);
      }
      return { meta: { changes: 1, last_row_id: 1 } };
    }
  }
  let aiCalls = 0;
  const env = {
    CORE_ACCESS_KEY: "correct-key",
    Allcore_Baza_dannih: { prepare: sql => new MockStatement(sql) },
    Imperator: {
      async run(model, options) {
        aiCalls++;
        assert.equal(model, "@cf/zai-org/glm-4.7-flash");
        assert.equal(options.reasoning_effort, "high");
        assert.equal(options.chat_template_kwargs?.enable_thinking, true);
        assert.ok(options.tools.some(tool => tool.function?.name === "github_apply_patch"));
        assert.equal(options.tool_choice, "auto");
        return {
          choices: [{ message: { role: "assistant", content: "Аналіз готовий; код не змінювався." } }]
        };
      }
    }
  };
  const response = await worker.fetch(
    new Request("https://worker.test/api/tasks/71/run", {
      method: "POST",
      headers: { Authorization: "Bearer correct-key" }
    }),
    env
  );
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.status, "analysis_completed");
  assert.equal(body.completion_type, "ai_analysis_only");
  assert.equal(body.external_actions_performed, false);
  assert.equal(body.tool_execution_status, "not_required");
  assert.equal(body.tool_calls_made, 0);
  assert.equal(aiCalls, 1);
  assert.deepEqual(taskStatuses, ["running", "analysis_completed"]);
});

test("run_task reports missing Worker GitHub token instead of hallucinating a repository diagnosis", async () => {
  const task = {
    id: 72, title: "Перевірити GitHub код",
    description: "Прочитай miniapp/index.html у приватному репозиторії та знайди причину помилки.",
    assigned_agent: "Imperator", priority: 5, status: "pending"
  };
  const agent = {
    id: 1, name: "Imperator", role: "Coordinator",
    model: "@cf/zai-org/glm-4.7-flash", description: "", is_active: 1
  };
  const tableNames = [
    "Agents", "CoreAgentCapabilities", "CoreAgentLinks", "CoreAgentMemory",
    "CoreAgentMessages", "CoreApprovals", "CoreLogs", "CoreMemory",
    "CoreProjectAgents", "CoreProjectFiles", "CoreProjects", "CoreSettings",
    "CoreTasks"
  ];
  const taskStatuses = [];
  class MockStatement {
    constructor(sql) { this.sql = sql; this.values = []; }
    bind(...values) { this.values = values; return this; }
    async first() {
      if (this.sql.includes("SELECT 1")) return { ok: 1 };
      if (this.sql.includes("COUNT(*)")) return { total: 0 };
      if (this.sql.includes("FROM CoreTasks")) return { ...task };
      if (this.sql.includes("FROM Agents")) return agent;
      throw new Error("Unexpected first query: " + this.sql);
    }
    async all() {
      if (this.sql.includes("sqlite_master")) return { results: tableNames.map(name => ({ name })) };
      if (this.sql.includes("FROM Agents")) return { results: [agent] };
      if (this.sql.includes("FROM CoreMemory") || this.sql.includes("FROM CoreAgentMemory")) return { results: [] };
      throw new Error("Unexpected all query: " + this.sql);
    }
    async run() {
      if (this.sql.includes("UPDATE CoreTasks")) {
        const status = this.sql.includes("status = 'failed'")
          ? "failed"
          : this.sql.includes("status = 'running'") ? "running" : "unknown";
        taskStatuses.push(status);
      }
      return { meta: { changes: 1, last_row_id: 1 } };
    }
  }
  const originalFetch = globalThis.fetch;
  let githubCalls = 0;
  globalThis.fetch = async () => {
    githubCalls++;
    throw new Error("No GitHub request should be sent without GITHUB_TOKEN.");
  };
  let aiCalls = 0;
  const env = {
    CORE_ACCESS_KEY: "correct-key",
    Allcore_Baza_dannih: { prepare: sql => new MockStatement(sql) },
    Imperator: {
      async run(model, options) {
        aiCalls++;
        assert.equal(model, "@cf/zai-org/glm-4.7-flash");
        assert.equal(options.reasoning_effort, "high");
        if (aiCalls === 1) {
          assert.equal(options.tool_choice, "required");
          return {
            choices: [{ message: {
              role: "assistant",
              content: null,
              tool_calls: [{
                id: "github-diagnostics",
                type: "function",
                function: { name: "github_diagnostics", arguments: "{}" }
              }]
            } }]
          };
        }
        const toolMessage = options.messages.find(message =>
          message.role === "tool" && message.tool_call_id === "github-diagnostics"
        );
        assert.ok(toolMessage);
        const diagnostic = JSON.parse(toolMessage.content);
        assert.equal(diagnostic.token_configured, false);
        assert.equal(diagnostic.repository_check.failure_class, "missing_token");
        return {
          choices: [{ message: {
            role: "assistant",
            content: "GitHub доступ заблокований: у Worker не налаштовано GITHUB_TOKEN."
          } }]
        };
      }
    }
  };

  try {
    const response = await worker.fetch(
      new Request("https://worker.test/api/tasks/72/run", {
        method: "POST",
        headers: { Authorization: "Bearer correct-key" }
      }),
      env
    );
    assert.equal(response.status, 502);
    const body = await response.json();
    assert.equal(body.success, false);
    assert.match(body.error, /GITHUB_TOKEN/);
    assert.deepEqual(taskStatuses, ["running", "failed"]);
    assert.equal(githubCalls, 0);
    assert.equal(aiCalls, 2);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("nine specialists can read files and the UI designer can create a scoped PR", async () => {
  const agents = new Map();
  const specialistCalls = new Map();
  const specialistCallIds = new Map();
  let specialistToolCalls = 0;
  let specialistPatchCalls = 0;
  let savedReports = 0;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, options = {}) => {
    const target = String(url);
    assert.equal(options.headers?.Authorization, "Bearer specialist-test-token");
    let data;
    if ((!options.method || options.method === "GET") && target.includes("/contents/index.js?")) {
      data = {
        type: "file", path: "index.js", sha: "verified-specialist-file-sha",
        size: 19, content: Buffer.from("export default 'proof';").toString("base64")
      };
    } else if ((!options.method || options.method === "GET") && target.includes("/contents/miniapp/index.html?")) {
      data = {
        type: "file", path: "miniapp/index.html", sha: "verified-specialist-file-sha",
        size: 40, content: Buffer.from("<title>VOID — Cosmic Agar.io</title>").toString("base64")
      };
    } else if ((!options.method || options.method === "GET") && target.includes("/git/ref/heads/feat/void-space-miniapp")) {
      data = { object: { sha: "sha-miniapp-base" } };
    } else if (options.method === "POST" && target.endsWith("/git/refs")) {
      data = { ref: "refs/heads/fix/imperator-auto-specialist" };
    } else if (options.method === "PUT" && target.includes("/contents/miniapp/index.html")) {
      data = { commit: { sha: "sha-specialist-patch" } };
    } else if (options.method === "POST" && target.endsWith("/pulls")) {
      data = { number: 88, html_url: "https://github.com/artctrlsupesu-ctrl/ai-hard-core/pull/88" };
    } else {
      throw new Error("Unexpected GitHub request: " + options.method + " " + target);
    }
    return new Response(JSON.stringify(data), {
      status: 200, headers: { "Content-Type": "application/json" }
    });
  };

  class MockStatement {
    constructor(sql) { this.sql = sql; this.values = []; }
    bind(...values) { this.values = values; return this; }
    async first() {
      if (this.sql.includes("FROM Agents")) return agents.get(this.values[0]) || null;
      throw new Error("Unexpected first query: " + this.sql);
    }
    async all() {
      if (this.sql.includes("FROM CoreMemory") ||
          this.sql.includes("FROM CoreAgentMemory")) return { results: [] };
      throw new Error("Unexpected all query: " + this.sql);
    }
    async run() {
      if (this.sql.includes("INSERT INTO Agents")) {
        const [name, role, model, description] = this.values;
        agents.set(name, { id: agents.size + 1, name, role, model, description, is_active: 1 });
      }
      if (this.sql.includes("INSERT INTO CoreAgentMessages")) savedReports++;
      return { meta: { changes: 1, last_row_id: savedReports || 1 } };
    }
  }

  let coordinatorCalls = 0;
  const env = {
    CORE_ACCESS_KEY: "correct-key",
    GITHUB_TOKEN: "specialist-test-token",
    Allcore_Baza_dannih: { prepare: sql => new MockStatement(sql) },
    Imperator: {
      async run(model, options) {
        const system = options.messages?.[0]?.content || "";
        if (system.includes("ТВОЯ СПЕЦІАЛІЗАЦІЯ")) {
          const userTask = options.messages.find(message => message.role === "user")?.content || "";
          const focus = userTask.split("ТВОЯ ОКРЕМА ДІЛЯНКА РОБОТИ:")[1]?.trim().split("\n")[0] || system;
          const calls = specialistCalls.get(focus) || 0;
          specialistCalls.set(focus, calls + 1);
          assert.equal(options.tool_choice, calls === 0 ? "required" : "auto");
          const isVisualDesigner = system.includes("AI Game UI and Visual Experience Designer");
          if (calls === 1) {
            const readId = specialistCallIds.get(focus);
            const readMessage = options.messages.find(message =>
              message.role === "tool" && message.tool_call_id === readId
            );
            assert.ok(readMessage, "specialist must receive its own file-read result");
            const readResult = JSON.parse(readMessage.content);
            assert.equal(readResult.success, true, JSON.stringify(readResult));
          }
          assert.deepEqual(
            options.tools.map(tool => tool.function.name).sort(),
            calls === 0
              ? ["github_list_directory", "github_read_file"]
              : ["github_apply_patch", "github_list_directory", "github_read_file"]
          );
          if (calls === 0) {
            specialistToolCalls++;
            const callId = "read-" + specialistToolCalls;
            specialistCallIds.set(focus, callId);
            return {
              choices: [{ message: {
                role: "assistant", content: null,
                tool_calls: [{
                  id: callId, type: "function",
                  function: {
                    name: "github_read_file",
                    arguments: JSON.stringify(isVisualDesigner
                      ? { path: "miniapp/index.html", ref: "feat/void-space-miniapp" }
                      : { path: "index.js", ref: "feat/asterion-live-arena" })
                  }
                }]
              } }]
            };
          }
          if (isVisualDesigner && calls === 1) {
            specialistPatchCalls++;
            const readId = specialistCallIds.get(focus);
            const readMessage = options.messages.find(message =>
              message.role === "tool" && message.tool_call_id === readId
            );
            assert.ok(readMessage, "UI designer must read the exact file before patching");
            const readResult = JSON.parse(readMessage.content);
            assert.equal(readResult.success, true);
            assert.equal(readResult.ref, "feat/void-space-miniapp");
            assert.equal(readResult.sha, "verified-specialist-file-sha");
            return {
              choices: [{ message: {
                role: "assistant", content: null,
                tool_calls: [{
                  id: "patch-ui", type: "function",
                  function: {
                    name: "github_apply_patch",
                    arguments: JSON.stringify({
                      path: "miniapp/index.html",
                      base_branch: "feat/void-space-miniapp",
                      expected_sha: "verified-specialist-file-sha",
                      severity: "small",
                      replacements: [{
                        old_string: "<title>VOID — Cosmic Agar.io</title>",
                        new_string: "<title>VOID — Cosmic Agar.io · Visual polish</title>"
                      }],
                      title: "Polish VOID visual title",
                      body: "UI Visual Designer AI prepared a focused, reviewed visual polish."
                    })
                  }
                }]
              } }]
            };
          }
          if (isVisualDesigner && calls === 2) {
            const patchMessage = options.messages.find(message =>
              message.role === "tool" && message.tool_call_id === "patch-ui"
            );
            assert.ok(patchMessage, "UI designer must receive the PR tool result");
            const patchResult = JSON.parse(patchMessage.content);
            assert.equal(patchResult.success, true);
            assert.equal(patchResult.pull_request_url, "https://github.com/artctrlsupesu-ctrl/ai-hard-core/pull/88");
          }
          const readId = specialistCallIds.get(focus);
          const readMessage = options.messages.find(message =>
            message.role === "tool" && message.tool_call_id === readId
          );
          assert.ok(readMessage, "specialist must receive its own file-read result");
          const readResult = JSON.parse(readMessage.content);
          assert.equal(readResult.success, true);
          return {
            choices: [{
              message: {
                role: "assistant",
                content: "Перевірив переданий файл; висновок базується на його фактичному вмісті."
              }
            }]
          };
        }

        if (["auto", "required"].includes(options.tool_choice) && coordinatorCalls === 0) {
          coordinatorCalls++;
          return {
            choices: [{
              message: {
                role: "assistant", content: null,
                tool_calls: [{
                  id: "delegate-team", type: "function",
                  function: {
                    name: "delegate_to_team",
                    arguments: JSON.stringify({
                      task: "Незалежно перевірте реалізацію та зробіть вузький патч лише у своїй зоні, якщо він обґрунтований.",
                      evidence_context: "Перевірений факт: потрібен самостійний огляд коду."
                    })
                  }
                }]
              }
            }]
          };
        }
        return {
          choices: [{ message: { role: "assistant", content: "Команда завершила перевірку доказів." } }]
        };
      }
    }
  };

  try {
    const response = await worker.fetch(
      new Request("https://worker.test/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer correct-key" },
        body: JSON.stringify({ message: "Залучи команду для перевірки коду." })
      }),
      env
    );
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.agent_runs_made, 9, JSON.stringify(body));
    assert.equal(specialistToolCalls, 9);
    assert.equal(specialistPatchCalls, 1, JSON.stringify(body));
    assert.equal(specialistCalls.size, 9);
    assert.equal(savedReports, 9);
    assert.equal(body.external_actions_performed, true);
    assert.match(body.answer, /pull\/88/);
    assert.match(body.answer, /specialist_pr_implementation/);
    assert.match(body.answer, /read_only_tool_assisted_analysis/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Imperator automatic patch tool rejects protected paths without calling GitHub", async () => {
  const tableNames = [
    "Agents", "CoreAgentCapabilities", "CoreAgentLinks", "CoreAgentMemory",
    "CoreAgentMessages", "CoreApprovals", "CoreLogs", "CoreMemory",
    "CoreProjectAgents", "CoreProjectFiles", "CoreProjects", "CoreSettings",
    "CoreTasks"
  ];
  class MockStatement {
    constructor(sql) { this.sql = sql; }
    bind() { return this; }
    async first() {
      if (this.sql.includes("SELECT 1")) return { ok: 1 };
      if (this.sql.includes("COUNT(*)")) return { total: 0 };
      throw new Error("Unexpected first query: " + this.sql);
    }
    async all() {
      if (this.sql.includes("sqlite_master")) return { results: tableNames.map(name => ({ name })) };
      if (this.sql.includes("FROM Agents")) return { results: [{
        id: 1, name: "Imperator", role: "Coordinator",
        model: "@cf/zai-org/glm-4.7-flash", description: "", is_active: 1
      }] };
      if (this.sql.includes("FROM CoreMemory") || this.sql.includes("FROM CoreAgentMemory")) return { results: [] };
      throw new Error("Unexpected all query: " + this.sql);
    }
    async run() { return { meta: { changes: 1, last_row_id: 1 } }; }
  }

  const originalFetch = globalThis.fetch;
  let githubCalls = 0;
  globalThis.fetch = async () => {
    githubCalls++;
    throw new Error("Protected paths must be rejected before any GitHub request.");
  };
  let aiCalls = 0;
  const env = {
    CORE_ACCESS_KEY: "correct-key",
    GITHUB_TOKEN: "test-token",
    Allcore_Baza_dannih: { prepare: sql => new MockStatement(sql) },
    Imperator: {
      async run(model, options) {
        aiCalls++;
        if (aiCalls === 1) {
          assert.ok(options.tools.some(tool => tool.function?.name === "github_apply_patch"));
          return {
            choices: [{ message: {
              role: "assistant",
              content: null,
              tool_calls: [{
                id: "unsafe-auto-patch",
                type: "function",
                function: {
                  name: "github_apply_patch",
                  arguments: JSON.stringify({
                    path: ".github/workflows/deploy-worker.yml",
                    expected_sha: "expected-sha",
                    severity: "small",
                    replacements: [{ old_string: "before", new_string: "after" }],
                    title: "Unsafe workflow patch",
                    body: "Must be rejected."
                  })
                }
              }]
            } }]
          };
        }
        const toolMessage = options.messages.find(message =>
          message.role === "tool" && message.tool_call_id === "unsafe-auto-patch"
        );
        assert.ok(toolMessage);
        const result = JSON.parse(toolMessage.content);
        assert.equal(result.success, false);
        assert.match(result.error, /allowlist/);
        return { choices: [{ message: { role: "assistant", content: "Зміни не виконано." } }] };
      }
    }
  };

  try {
    const response = await worker.fetch(
      new Request("https://worker.test/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer correct-key"
        },
        body: JSON.stringify({ message: "Виправ код у workflow." })
      }),
      env
    );
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.tool_calls_made, 1);
    assert.equal(body.tool_execution_status, "partial_or_failed");
    assert.equal(githubCalls, 0);
    assert.equal(aiCalls, 2);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Imperator automatic patch creates a feature-branch PR and reports the external action", async () => {
  const tableNames = [
    "Agents", "CoreAgentCapabilities", "CoreAgentLinks", "CoreAgentMemory",
    "CoreAgentMessages", "CoreApprovals", "CoreLogs", "CoreMemory",
    "CoreProjectAgents", "CoreProjectFiles", "CoreProjects", "CoreSettings",
    "CoreTasks"
  ];
  class MockStatement {
    constructor(sql) { this.sql = sql; }
    bind() { return this; }
    async first() {
      if (this.sql.includes("SELECT 1")) return { ok: 1 };
      if (this.sql.includes("COUNT(*)")) return { total: 0 };
      throw new Error("Unexpected first query: " + this.sql);
    }
    async all() {
      if (this.sql.includes("sqlite_master")) return { results: tableNames.map(name => ({ name })) };
      if (this.sql.includes("FROM Agents")) return { results: [{
        id: 1, name: "Imperator", role: "Coordinator",
        model: "@cf/zai-org/glm-4.7-flash", description: "", is_active: 1
      }] };
      if (this.sql.includes("FROM CoreMemory") || this.sql.includes("FROM CoreAgentMemory")) return { results: [] };
      throw new Error("Unexpected all query: " + this.sql);
    }
    async run() { return { meta: { changes: 1, last_row_id: 1 } }; }
  }

  const originalFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    const method = init.method || "GET";
    requests.push({ url, method });
    let data;
    if (method === "GET" && url.includes("/contents/index.js?ref=")) {
      data = {
        path: "index.js",
        sha: "sha-current-file",
        encoding: "base64",
        content: btoa("const oldValue = 1;\n")
      };
    } else if (method === "GET" && url.includes("/git/ref/heads/feat/imperator-ai-worker-team")) {
      data = { object: { sha: "sha-feature-base" } };
    } else if (method === "POST" && url.endsWith("/git/refs")) {
      data = { ref: "refs/heads/fix/imperator-auto-test" };
    } else if (method === "PUT" && url.includes("/contents/index.js")) {
      data = { commit: { sha: "sha-patch-commit" } };
    } else if (method === "POST" && url.endsWith("/pulls")) {
      data = {
        number: 88,
        html_url: "https://github.com/artctrlsupesu-ctrl/ai-hard-core/pull/88"
      };
    } else {
      throw new Error("Unexpected GitHub request: " + method + " " + url);
    }
    return new Response(JSON.stringify(data), {
      status: 200,
      headers: { "Content-Type": "application/json" }
    });
  };

  let aiCalls = 0;
  const env = {
    CORE_ACCESS_KEY: "correct-key",
    GITHUB_TOKEN: "test-token",
    Allcore_Baza_dannih: { prepare: sql => new MockStatement(sql) },
    Imperator: {
      async run(model, options) {
        aiCalls++;
        if (aiCalls === 1) {
          assert.equal(options.tool_choice, "required");
          return {
            choices: [{ message: {
              role: "assistant",
              content: null,
              tool_calls: [{
                id: "safe-auto-patch",
                type: "function",
                function: {
                  name: "github_apply_patch",
                  arguments: JSON.stringify({
                    path: "index.js",
                    base_branch: "feat/imperator-ai-worker-team",
                    expected_sha: "sha-current-file",
                    severity: "small",
                    replacements: [{
                      old_string: "const oldValue = 1;",
                      new_string: "const oldValue = 2;"
                    }],
                    title: "Fix small Worker regression",
                    body: "Applies one verified, unique replacement."
                  })
                }
              }]
            } }]
          };
        }
        const toolMessage = options.messages.find(message =>
          message.role === "tool" && message.tool_call_id === "safe-auto-patch"
        );
        assert.ok(toolMessage);
        const result = JSON.parse(toolMessage.content);
        assert.equal(result.success, true);
        assert.equal(result.merged, false);
        assert.equal(result.pull_request_number, 88);
        return {
          choices: [{ message: {
            role: "assistant",
            content: "Створено Pull Request #88. Його не злито."
          } }]
        };
      }
    }
  };

  try {
    const response = await worker.fetch(
      new Request("https://worker.test/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer correct-key"
        },
        body: JSON.stringify({ message: "Виправ код у репозиторії." })
      }),
      env
    );
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.tool_execution_status, "tools_executed");
    assert.equal(body.external_actions_performed, true);
    assert.equal(body.tool_calls_made, 1);
    assert.equal(aiCalls, 2);
    assert.ok(requests.some(request => request.method === "POST" && request.url.endsWith("/git/refs")));
    assert.ok(requests.some(request => request.method === "PUT" && request.url.includes("/contents/index.js")));
    assert.ok(requests.some(request => request.method === "POST" && request.url.endsWith("/pulls")));
    assert.ok(!requests.some(request => request.url.includes("/heads/main")));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("GitHub diagnostics preserve safe 403 evidence without exposing the token", async () => {
  const tableNames = [
    "Agents", "CoreAgentCapabilities", "CoreAgentLinks", "CoreAgentMemory",
    "CoreAgentMessages", "CoreApprovals", "CoreLogs", "CoreMemory",
    "CoreProjectAgents", "CoreProjectFiles", "CoreProjects", "CoreSettings",
    "CoreTasks"
  ];
  class MockStatement {
    constructor(sql) { this.sql = sql; this.values = []; }
    bind(...values) { this.values = values; return this; }
    async first() {
      if (this.sql.includes("SELECT 1")) return { ok: 1 };
      if (this.sql.includes("COUNT(*)")) return { total: 0 };
      throw new Error("Unexpected first query: " + this.sql);
    }
    async all() {
      if (this.sql.includes("sqlite_master")) {
        return { results: tableNames.map(name => ({ name })) };
      }
      if (this.sql.includes("FROM Agents")) {
        return { results: [{
          id: 1, name: "Imperator", role: "Coordinator",
          model: "@cf/zai-org/glm-4.7-flash", description: "", is_active: 1
        }] };
      }
      if (this.sql.includes("FROM CoreMemory") ||
          this.sql.includes("FROM CoreAgentMemory")) return { results: [] };
      throw new Error("Unexpected all query: " + this.sql);
    }
    async run() { return { meta: { changes: 1, last_row_id: 1 } }; }
  }

  const token = "github-secret-must-never-appear";
  const originalFetch = globalThis.fetch;
  let githubCalls = 0;
  globalThis.fetch = async (url, options = {}) => {
    githubCalls++;
    assert.ok(String(url).endsWith("/repos/artctrlsupesu-ctrl/ai-hard-core"));
    assert.equal(options.headers.Authorization, "Bearer " + token);
    return new Response(JSON.stringify({
      message: "Resource not accessible by integration"
    }), {
      status: 403,
      headers: {
        "Content-Type": "application/json",
        "X-GitHub-Request-Id": "GH-REQUEST-TEST-403",
        "X-RateLimit-Remaining": "42",
        "X-RateLimit-Reset": "1900000000"
      }
    });
  };

  let aiCalls = 0;
  const env = {
    CORE_ACCESS_KEY: "correct-key",
    GITHUB_TOKEN: token,
    Allcore_Baza_dannih: { prepare: sql => new MockStatement(sql) },
    Imperator: {
      async run(model, options) {
        aiCalls++;
        if (aiCalls === 1) {
          return {
            choices: [{
              message: {
                role: "assistant",
                content: null,
                tool_calls: [{
                  id: "github-diagnostics",
                  type: "function",
                  function: {
                    name: "github_diagnostics",
                    arguments: JSON.stringify({
                      ref: "feat/imperator-execution-proof-2026-12-19"
                    })
                  }
                }]
              }
            }]
          };
        }
        const toolMessage = options.messages.find(message =>
          message.role === "tool" && message.tool_call_id === "github-diagnostics"
        );
        assert.ok(toolMessage);
        const diagnostic = JSON.parse(toolMessage.content);
        assert.equal(diagnostic.success, false);
        assert.equal(diagnostic.token_configured, true);
        assert.equal(diagnostic.repository_check.status, 403);
        assert.equal(
          diagnostic.repository_check.failure_class,
          "forbidden_or_insufficient_permissions"
        );
        assert.equal(diagnostic.repository_check.request_id, "GH-REQUEST-TEST-403");
        assert.equal(diagnostic.repository_check.rate_limit_remaining, 42);
        assert.equal(JSON.stringify(diagnostic).includes(token), false);
        return {
          choices: [{
            message: { role: "assistant", content: "Доступ GitHub перевірено; причина 403 отримана." }
          }]
        };
      }
    }
  };

  try {
    const response = await worker.fetch(
      new Request("https://worker.test/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer correct-key"
        },
        body: JSON.stringify({ message: "Перевір GitHub доступ і поясни 403." })
      }),
      env
    );
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.tool_calls_made, 1);
    assert.equal(body.tool_execution_status, "partial_or_failed");
    assert.equal(githubCalls, 1);
    assert.equal(aiCalls, 2);
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test("private GitHub file reads fail clearly without a Worker token and never make anonymous requests", async () => {
  const tableNames = [
    "Agents", "CoreAgentCapabilities", "CoreAgentLinks", "CoreAgentMemory",
    "CoreAgentMessages", "CoreApprovals", "CoreLogs", "CoreMemory",
    "CoreProjectAgents", "CoreProjectFiles", "CoreProjects", "CoreSettings",
    "CoreTasks"
  ];
  class MockStatement {
    constructor(sql) { this.sql = sql; }
    bind() { return this; }
    async first() {
      if (this.sql.includes("SELECT 1")) return { ok: 1 };
      if (this.sql.includes("COUNT(*)")) return { total: 0 };
      throw new Error("Unexpected first query: " + this.sql);
    }
    async all() {
      if (this.sql.includes("sqlite_master")) return { results: tableNames.map(name => ({ name })) };
      if (this.sql.includes("FROM Agents")) return { results: [{
        id: 1, name: "Imperator", role: "Coordinator",
        model: "@cf/zai-org/glm-4.7-flash", description: "", is_active: 1
      }] };
      if (this.sql.includes("FROM CoreMemory") || this.sql.includes("FROM CoreAgentMemory")) return { results: [] };
      throw new Error("Unexpected all query: " + this.sql);
    }
    async run() { return { meta: { changes: 1, last_row_id: 1 } }; }
  }

  const originalFetch = globalThis.fetch;
  let githubCalls = 0;
  globalThis.fetch = async () => {
    githubCalls++;
    throw new Error("A private repository must never be queried anonymously.");
  };
  let aiCalls = 0;
  const env = {
    CORE_ACCESS_KEY: "correct-key",
    Allcore_Baza_dannih: { prepare: sql => new MockStatement(sql) },
    Imperator: {
      async run(model, options) {
        aiCalls++;
        if (aiCalls === 1) {
          return { choices: [{ message: {
            role: "assistant", content: null,
            tool_calls: [{
              id: "private-read-without-token",
              type: "function",
              function: {
                name: "github_read_file",
                arguments: JSON.stringify({ path: "index.js", ref: "feat/imperator-ai-worker-team" })
              }
            }]
          } }] };
        }
        const toolMessage = options.messages.find(message =>
          message.role === "tool" && message.tool_call_id === "private-read-without-token"
        );
        assert.ok(toolMessage);
        const result = JSON.parse(toolMessage.content);
        assert.equal(result.success, false);
        assert.equal(result.failure_class, "missing_token");
        assert.equal(result.access_mode, "token_missing");
        assert.match(result.error, /GITHUB_TOKEN/);
        return { choices: [{ message: {
          role: "assistant", content: "GitHub read blocked: missing Worker token."
        } }] };
      }
    }
  };

  try {
    const response = await worker.fetch(
      new Request("https://worker.test/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer correct-key"
        },
        body: JSON.stringify({ message: "Прочитай index.js у приватному GitHub." })
      }),
      env
    );
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.tool_calls_made, 1);
    assert.equal(body.tool_execution_status, "partial_or_failed");
    assert.equal(githubCalls, 0);
    assert.equal(aiCalls, 2);
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test("GitHub diagnostics identify a missing Worker token without probing a private repository anonymously", async () => {
  const tableNames = [
    "Agents", "CoreAgentCapabilities", "CoreAgentLinks", "CoreAgentMemory",
    "CoreAgentMessages", "CoreApprovals", "CoreLogs", "CoreMemory",
    "CoreProjectAgents", "CoreProjectFiles", "CoreProjects", "CoreSettings",
    "CoreTasks"
  ];
  class MockStatement {
    constructor(sql) { this.sql = sql; this.values = []; }
    bind(...values) { this.values = values; return this; }
    async first() {
      if (this.sql.includes("SELECT 1")) return { ok: 1 };
      if (this.sql.includes("COUNT(*)")) return { total: 0 };
      throw new Error("Unexpected first query: " + this.sql);
    }
    async all() {
      if (this.sql.includes("sqlite_master")) return { results: tableNames.map(name => ({ name })) };
      if (this.sql.includes("FROM Agents")) return { results: [{
        id: 1, name: "Imperator", role: "Coordinator",
        model: "@cf/zai-org/glm-4.7-flash", description: "", is_active: 1
      }] };
      if (this.sql.includes("FROM CoreMemory") ||
          this.sql.includes("FROM CoreAgentMemory")) return { results: [] };
      throw new Error("Unexpected all query: " + this.sql);
    }
    async run() { return { meta: { changes: 1, last_row_id: 1 } }; }
  }

  const originalFetch = globalThis.fetch;
  let githubCalls = 0;
  globalThis.fetch = async () => {
    githubCalls++;
    throw new Error("Anonymous GitHub request must not be attempted for this private repository.");
  };
  let aiCalls = 0;
  const env = {
    CORE_ACCESS_KEY: "correct-key",
    Allcore_Baza_dannih: { prepare: sql => new MockStatement(sql) },
    Imperator: {
      async run(model, options) {
        aiCalls++;
        if (aiCalls === 1) {
          return {
            choices: [{
              message: {
                role: "assistant",
                content: null,
                tool_calls: [{
                  id: "missing-token-diagnostics",
                  type: "function",
                  function: {
                    name: "github_diagnostics",
                    arguments: "{}"
                  }
                }]
              }
            }]
          };
        }
        const toolMessage = options.messages.find(message =>
          message.role === "tool" &&
          message.tool_call_id === "missing-token-diagnostics"
        );
        assert.ok(toolMessage);
        const diagnostic = JSON.parse(toolMessage.content);
        assert.equal(diagnostic.success, false);
        assert.equal(diagnostic.token_configured, false);
        assert.equal(diagnostic.access_mode, "token_missing");
        assert.equal(diagnostic.repository_check.failure_class, "missing_token");
        assert.equal(diagnostic.file_check.attempted, false);
        return {
          choices: [{
            message: { role: "assistant", content: "Для приватного репозиторію потрібен Worker token." }
          }]
        };
      }
    }
  };

  try {
    const response = await worker.fetch(
      new Request("https://worker.test/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer correct-key"
        },
        body: JSON.stringify({ message: "Перевір GitHub доступ до приватного репозиторію." })
      }),
      env
    );
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.tool_calls_made, 1);
    assert.equal(body.tool_execution_status, "partial_or_failed");
    assert.equal(githubCalls, 0);
    assert.equal(aiCalls, 2);
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test("POST /game/leaderboard is a Telegram-authenticated route", async () => {
  const response = await worker.fetch(
    new Request("https://worker.test/game/leaderboard", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({})
    }),
    {}
  );

  assert.equal(response.status, 401);
  const body = await response.json();
  assert.match(body.error, /Telegram authentication is not configured/i);
});


test("Imperator chat accepts owner preferences and filters mutation tools in proposal mode", async () => {
  const source = await readFile(new URL("../index.js", import.meta.url), "utf8");
  assert.match(source, /preferences = null, proposalMode = false/);
  assert.match(source, /proposalBlockedTools/);
  assert.match(source, /IMPERATOR_TOOLS\.filter\(tool => !proposalBlockedTools\.has\(tool\.name\)\)/);
  assert.match(source, /body\.proposal_mode === true/);
  assert.match(source, /body\.preferences/);
  assert.match(source, /VOID_PROPOSAL_READY/);
});

test("GameRoom scales its AI population with real players", async () => {
  const sockets = [];
  const store = new Map();
  const ctx = {
    storage: {
      async get(key) { return store.get(key); },
      async put(key, value) { store.set(key, value); }
    },
    getWebSockets() { return sockets; }
  };
  const room = new workerModule.GameRoom(ctx, {});
  const onePlayerBots = await room.getBots(1);
  assert.equal(onePlayerBots.length, 6);
  assert.ok(onePlayerBots.every(bot => bot.is_bot === true));
  const twoPlayerBots = await room.getBots(2);
  assert.equal(twoPlayerBots.length, 8);
  assert.equal(store.get("ai_bots").length, 8);
});

test("GameRoom owner override can add AI pilots when multiple real players are present", async () => {
  const store = new Map([["admin_bots_override", true]]);
  const ctx = {
    storage: {
      async get(key) { return store.get(key); },
      async put(key, value) { store.set(key, value); }
    },
    getWebSockets() { return []; }
  };
  const room = new workerModule.GameRoom(ctx, {});
  const bots = await room.getBots(4);
  assert.equal(bots.length, 12);
});

test("GameRoom round duration is exactly five minutes", async () => {
  const store = new Map();
  const ctx = {
    storage: {
      async get(key) { return store.get(key); },
      async put(key, value) { store.set(key, value); }
    },
    getWebSockets() { return []; }
  };
  const room = new workerModule.GameRoom(ctx, {});
  const round = await room.getRoundTimes();
  assert.equal(round.round_ends_at - round.round_started_at, 300000);
});


test("POST /game/activate requires valid Telegram WebApp authentication", async () => {
  const response = await worker.fetch(
    new Request("https://worker.test/game/activate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ item_id: "boost_5m" })
    }),
    {}
  );
  assert.equal(response.status, 401);
  const body = await response.json();
  assert.match(body.error, /Telegram authentication is not configured/i);
});

test("Non-owner WebSocket players cannot enable manual AI pilots", async () => {
  const store = new Map();
  const socket = {
    deserializeAttachment() {
      return { id: "123", is_owner: false, lastUpdate: Date.now() };
    }
  };
  const ctx = {
    storage: {
      async get(key) { return store.get(key); },
      async put(key, value) { store.set(key, value); }
    },
    getWebSockets() { return []; }
  };
  const room = new workerModule.GameRoom(ctx, {});
  await room.processWebSocketMessage(socket, JSON.stringify({
    type: "admin_bots",
    enabled: true
  }));
  assert.equal(store.has("admin_bots_override"), false);
});


test("public health response reports fallback readiness without exposing configuration values", async () => {
  const db = {
    prepare(sql) {
      return {
        async first() {
          if (sql.includes("SELECT 1")) return { ok: 1 };
          return { total: 0 };
        },
        async all() {
          if (sql.includes("sqlite_master")) return { results: [] };
          return { results: [] };
        }
      };
    }
  };
  const response = await worker.fetch(
    new Request("https://worker.test/health"),
    {
      Allcore_Baza_dannih: db,
      Imperator: { async run() { return { response: "unused" }; } },
      AI_FALLBACK_API_KEY: "health-secret-must-not-leak",
      AI_FALLBACK_MODEL: "deputy-model"
    }
  );

  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.status, "ready");
  assert.deepEqual(body.checks, {
    database: true,
    workers_ai: true,
    ai_fallback_configured: true
  });
  assert.doesNotMatch(JSON.stringify(body), /health-secret-must-not-leak|deputy-model/);
});


test("POST /game/daily-leaderboard requires Telegram authentication", async () => {
  const response = await worker.fetch(
    new Request("https://worker.test/game/daily-leaderboard", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({})
    }),
    {}
  );

  assert.equal(response.status, 401);
  const body = await response.json();
  assert.match(body.error, /Telegram authentication is not configured/i);
});


test("POST /game/public-profile requires Telegram authentication", async () => {
  const response = await worker.fetch(
    new Request("https://worker.test/game/public-profile", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ user_id: "12345" })
    }),
    {}
  );

  assert.equal(response.status, 401);
  const body = await response.json();
  assert.match(body.error, /Telegram authentication is not configured/i);
});

test("POST /game/equip requires valid Telegram WebApp authentication", async () => {
  const response = await worker.fetch(
    new Request("https://worker.test/game/equip", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ item_id: "bundle_5" })
    }),
    {}
  );
  assert.equal(response.status, 401);
  const body = await response.json();
  assert.match(body.error, /Telegram authentication is not configured/i);
});


test("Telegram Stars invoice and restore routes require verified Mini App authentication", async () => {
  for (const path of ["/game/stars/invoice", "/game/stars/restore"]) {
    const response = await worker.fetch(
      new Request("https://worker.test" + path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ item_id: "bundle_5" })
      }),
      {}
    );
    assert.equal(response.status, 401);
    const body = await response.json();
    assert.match(body.error, /Telegram authentication is not configured/i);
  }
});

test("Telegram webhook rejects Stars payments with an invalid signed invoice payload", async () => {
  const response = await worker.fetch(
    new Request("https://worker.test/telegram/webhook", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Telegram-Bot-Api-Secret-Token": "test-webhook-secret"
      },
      body: JSON.stringify({
        update_id: 9001,
        message: {
          from: { id: 12345 },
          chat: { id: 12345 },
          successful_payment: {
            currency: "XTR",
            total_amount: 5,
            invoice_payload: "forged",
            telegram_payment_charge_id: "fake-charge"
          }
        }
      })
    }),
    { TELEGRAM_WEBHOOK_SECRET: "test-webhook-secret", CORE_ACCESS_KEY: "test-core-secret" }
  );
  assert.equal(response.status, 400);
  const body = await response.json();
  assert.match(body.error, /payment verification failed/i);
});


test("Telegram Stars invoice payloads are signed, bound to a user and item, and expire", async () => {
  const now = Date.now();
  const payload = await workerModule.createStarsInvoicePayload("12345", "bundle_5", now + 60_000, "test-core-secret");
  assert.deepEqual(
    await workerModule.verifyStarsInvoicePayload(payload, "test-core-secret", now),
    { user_id: "12345", item_id: "bundle_5", expires_at: now + 60_000 }
  );
  assert.equal(await workerModule.verifyStarsInvoicePayload(payload + "0", "test-core-secret", now), null);
  assert.equal(await workerModule.verifyStarsInvoicePayload(payload, "wrong-secret", now), null);
  assert.equal(await workerModule.verifyStarsInvoicePayload(payload, "test-core-secret", now + 61_000), null);
  assert.deepEqual(
    await workerModule.verifyStarsInvoicePayload(payload, "test-core-secret", now + 61_000, true),
    { user_id: "12345", item_id: "bundle_5", expires_at: now + 60_000 }
  );
});


test("Telegram Stars successful-payment webhook credits gold and boosters once even after invoice expiry", async () => {
  const now = Date.now();
  const payload = await workerModule.createStarsInvoicePayload("12345", "bundle_5", now - 60_000, "test-core-secret");
  const statements = [];
  const db = {
    prepare(sql) {
      const statement = {
        sql,
        args: [],
        bind(...args) { this.args = args; return this; },
        async run() { return { meta: { changes: 1 } }; }
      };
      statements.push(statement);
      return statement;
    },
    async batch(batch) {
      this.batchStatements = batch;
      return [{ meta: { changes: 1 } }, { meta: { changes: 1 } }, { meta: { changes: 0 } }];
    }
  };
  const response = await worker.fetch(
    new Request("https://worker.test/telegram/webhook", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Telegram-Bot-Api-Secret-Token": "test-webhook-secret"
      },
      body: JSON.stringify({
        update_id: 9002,
        message: {
          from: { id: 12345 },
          chat: { id: 12345 },
          successful_payment: {
            currency: "XTR",
            total_amount: 5,
            invoice_payload: payload,
            telegram_payment_charge_id: "telegram-charge-9002"
          }
        }
      })
    }),
    { TELEGRAM_WEBHOOK_SECRET: "test-webhook-secret", CORE_ACCESS_KEY: "test-core-secret", Allcore_Baza_dannih: db }
  );
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.payment_processed, true);
  assert.equal(body.duplicate, false);
  assert.equal(db.batchStatements.length, 7);
  assert.match(db.batchStatements[0].sql, /INSERT OR IGNORE INTO VoidStarsPayments/);
  assert.match(db.batchStatements[1].sql, /UPDATE VoidPlayerProfiles/);
  assert.ok(db.batchStatements.slice(2).every(statement => /INSERT INTO VoidInventory/.test(statement.sql)));
});



test("Telegram Stars duplicate successful-payment webhook cannot grant the same charge twice", async () => {
  const payload = await workerModule.createStarsInvoicePayload("12345", "bundle_5", Date.now() - 60_000, "test-core-secret");
  const statements = [];
  const db = {
    prepare(sql) {
      const statement = {
        sql,
        args: [],
        bind(...args) { this.args = args; return this; },
        async run() { return { meta: { changes: 1 } }; }
      };
      statements.push(statement);
      return statement;
    },
    async batch(batch) {
      this.batchStatements = batch;
      return [{ meta: { changes: 0 } }, { meta: { changes: 0 } }, { meta: { changes: 0 } }];
    }
  };
  const response = await worker.fetch(
    new Request("https://worker.test/telegram/webhook", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Telegram-Bot-Api-Secret-Token": "test-webhook-secret"
      },
      body: JSON.stringify({
        update_id: 9003,
        message: {
          from: { id: 12345 },
          chat: { id: 12345 },
          successful_payment: {
            currency: "XTR",
            total_amount: 5,
            invoice_payload: payload,
            telegram_payment_charge_id: "telegram-charge-duplicate"
          }
        }
      })
    }),
    { TELEGRAM_WEBHOOK_SECRET: "test-webhook-secret", CORE_ACCESS_KEY: "test-core-secret", Allcore_Baza_dannih: db }
  );
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.payment_processed, false);
  assert.equal(body.duplicate, true);
  assert.equal(db.batchStatements.length, 7);
  assert.match(db.batchStatements[1].sql, /claim_token = \?/);
  assert.match(db.batchStatements[2].sql, /claim_token = \?/);
});


test("Telegram Stars pre-checkout approves only the signed user's exact gold-bundle price", async () => {
  const payload = await workerModule.createStarsInvoicePayload("12345", "bundle_5", Date.now() + 60_000, "test-core-secret");
  const originalFetch = globalThis.fetch;
  let telegramCall;
  globalThis.fetch = async (url, options) => {
    telegramCall = { url: String(url), body: JSON.parse(options.body) };
    return new Response(JSON.stringify({ ok: true, result: true }), { status: 200 });
  };
  try {
    const response = await worker.fetch(
      new Request("https://worker.test/telegram/webhook", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Telegram-Bot-Api-Secret-Token": "test-webhook-secret"
        },
        body: JSON.stringify({
          update_id: 9004,
          pre_checkout_query: {
            id: "checkout-9004",
            from: { id: 12345 },
            currency: "XTR",
            total_amount: 5,
            invoice_payload: payload
          }
        })
      }),
      {
        TELEGRAM_WEBHOOK_SECRET: "test-webhook-secret",
        TELEGRAM_BOT_TOKEN: "test-bot-token",
        CORE_ACCESS_KEY: "test-core-secret"
      }
    );
    assert.equal(response.status, 200);
    assert.equal((await response.json()).approved, true);
    assert.match(telegramCall.url, /answerPreCheckoutQuery$/);
    assert.deepEqual(telegramCall.body, { pre_checkout_query_id: "checkout-9004", ok: true });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Telegram Stars pre-checkout rejects a mismatched amount and tells Telegram why", async () => {
  const payload = await workerModule.createStarsInvoicePayload("12345", "bundle_5", Date.now() + 60_000, "test-core-secret");
  const originalFetch = globalThis.fetch;
  let telegramCall;
  globalThis.fetch = async (url, options) => {
    telegramCall = { url: String(url), body: JSON.parse(options.body) };
    return new Response(JSON.stringify({ ok: true, result: true }), { status: 200 });
  };
  try {
    const response = await worker.fetch(
      new Request("https://worker.test/telegram/webhook", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Telegram-Bot-Api-Secret-Token": "test-webhook-secret"
        },
        body: JSON.stringify({
          update_id: 9005,
          pre_checkout_query: {
            id: "checkout-9005",
            from: { id: 12345 },
            currency: "XTR",
            total_amount: 1,
            invoice_payload: payload
          }
        })
      }),
      {
        TELEGRAM_WEBHOOK_SECRET: "test-webhook-secret",
        TELEGRAM_BOT_TOKEN: "test-bot-token",
        CORE_ACCESS_KEY: "test-core-secret"
      }
    );
    assert.equal(response.status, 200);
    assert.equal((await response.json()).approved, false);
    assert.equal(telegramCall.body.ok, false);
    assert.equal(telegramCall.body.pre_checkout_query_id, "checkout-9005");
    assert.match(telegramCall.body.error_message, /Платіж не пройшов перевірку/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const source = await readFile(new URL("../index.js", import.meta.url), "utf8");
const moduleUrl = "data:text/javascript;base64," + Buffer.from(source).toString("base64");
const { default: worker } = await import(moduleUrl);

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

test("OPTIONS returns CORS headers without requiring authentication", async () => {
  const response = await worker.fetch(
    new Request("https://worker.test/chat", { method: "OPTIONS" }),
    {}
  );

  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), "*");
  assert.match(response.headers.get("Access-Control-Allow-Methods") || "", /POST/);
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
  assert.deepEqual(body.checks, { database: false, workers_ai: false });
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

test("chat executes an Imperator tool call and returns the model's final answer", async () => {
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
          assert.equal(options.tool_choice, "auto");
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
      body: JSON.stringify({ message: "Перевір стан системи." })
    }),
    env
  );

  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.success, true);
  assert.equal(body.tool_calls_made, 1);
  assert.equal(body.answer, "Перевірка завершена.");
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

test("GitHub tools fail closed when the Worker secret is absent", async () => {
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

  let aiCalls = 0;
  const env = {
    CORE_ACCESS_KEY: "correct-key",
    Allcore_Baza_dannih: { prepare: sql => new MockStatement(sql) },
    Imperator: {
      async run(model, options) {
        aiCalls++;
        if (aiCalls === 1) return {
          choices: [{
            message: {
              role: "assistant",
              content: null,
              tool_calls: [{
                id: "call-no-token",
                type: "function",
                function: {
                  name: "github_read_file",
                  arguments: JSON.stringify({ path: "index.js" })
                }
              }]
            }
          }]
        };
        const toolMessage = options.messages.find(message =>
          message.role === "tool" && message.tool_call_id === "call-no-token"
        );
        const toolResult = JSON.parse(toolMessage.content);
        assert.equal(toolResult.success, false);
        assert.match(toolResult.error, /GITHUB_TOKEN/);
        return { choices: [{ message: { role: "assistant", content: "Інтеграція ще не налаштована." } }] };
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
      body: JSON.stringify({ message: "Прочитай файл index.js." })
    }),
    env
  );

  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.tool_calls_made, 1);
  assert.equal(body.answer, "Інтеграція ще не налаштована.");
});



test("Imperator provisions five specialized workers and delegates to them in parallel", async () => {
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
  let coordinatorCalls = 0;
  const env = {
    CORE_ACCESS_KEY: "correct-key",
    Allcore_Baza_dannih: db,
    Imperator: {
      async run(model, options) {
        assert.equal(model, "@cf/zai-org/glm-4.7-flash");
        const systemMessage = options.messages?.[0]?.content || "";
        if (options.tool_choice === "auto" && coordinatorCalls === 0) {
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
                    arguments: JSON.stringify({ task: "Проаналізуйте архітектуру нового Task Engine." })
                  }
                }]
              }
            }]
          };
        }
        if (systemMessage.includes("ТВОЯ СПЕЦІАЛІЗАЦІЯ")) {
          workerCalls++;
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
  assert.equal(body.answer, "Команда завершила аналіз.");
  assert.equal(body.tool_calls_made, 1);
  assert.equal(coordinatorCalls, 1);
  assert.equal(workerCalls, 5);
  assert.equal(teamMessages, 5);
  assert.equal(agents.size, 6);
  for (const name of [
    "Architect AI", "Backend Developer AI", "Frontend Developer AI",
    "QA Engineer AI", "Security Engineer AI"
  ]) {
    assert.equal(agents.has(name), true, name);
  }
});

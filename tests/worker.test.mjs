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


import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createPhantomEnvironment, createPhantomD1, createTelegramInitData, installPhantomTelegramApi, PHANTOM } from "./fixtures.mjs";

const gameRoomSource = await readFile(new URL("../../game-room-1.0.006.js", import.meta.url), "utf8");
const gameRoomUrl = "data:text/javascript;base64," + Buffer.from(gameRoomSource).toString("base64");
const workerSource = (await readFile(new URL("../../index.js", import.meta.url), "utf8"))
  .replace('"./game-room-1.0.006.js"', JSON.stringify(gameRoomUrl));
const workerUrl = "data:text/javascript;base64," + Buffer.from(workerSource).toString("base64");
const { default: worker } = await import(workerUrl);
const { verifyGameTicket } = await import(gameRoomUrl);

function request(path, init = {}) {
  return new Request("https://phantom.local" + path, init);
}

test("PHANTOM: core health is ready only with isolated D1 and AI bindings", async () => {
  const env = createPhantomEnvironment();
  const response = await worker.fetch(request("/health"), env);
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.status, "ready");
  assert.equal(body.release_readiness, "configured");
  assert.deepEqual(body.capabilities, {
    telegram_bot: true, owner_identity: true, multiplayer: true
  });
  assert.ok(env.__phantom.db.calls.length > 0);
  assert.equal(env.__phantom.aiCalls.length, 0);
});

test("PHANTOM: Telegram webhook management rejects unauthenticated requests before API access", async () => {
  const telegram = installPhantomTelegramApi();
  try {
    const env = createPhantomEnvironment();
    const status = await worker.fetch(request("/telegram/status"), env);
    const setup = await worker.fetch(request("/telegram/setup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}"
    }), env);

    assert.equal(status.status, 401);
    assert.equal(setup.status, 401);
    assert.equal(telegram.calls.length, 0);
  } finally {
    telegram.restore();
  }
});

test("PHANTOM: owner identity is verified from signed Telegram Mini App data", async () => {
  const env = createPhantomEnvironment();
  const ownerData = await createTelegramInitData(PHANTOM.botToken, {
    id: Number(PHANTOM.ownerTelegramId), first_name: "Owner"
  });
  const playerData = await createTelegramInitData(PHANTOM.botToken, {
    id: Number(PHANTOM.otherTelegramId), first_name: "Player"
  });

  const ownerResponse = await worker.fetch(request("/telegram/owner-check", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ initData: ownerData })
  }), env);
  const playerResponse = await worker.fetch(request("/telegram/owner-check", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ initData: playerData })
  }), env);

  assert.equal(ownerResponse.status, 200);
  assert.equal((await ownerResponse.json()).is_owner, true);
  assert.equal(playerResponse.status, 200);
  assert.equal((await playerResponse.json()).is_owner, false);
  assert.equal(env.__phantom.aiCalls.length, 0);
});

test("PHANTOM: player room ticket is signed, room-bound, and short-lived", async () => {
  const env = createPhantomEnvironment();
  const initData = await createTelegramInitData(PHANTOM.botToken, {
    id: Number(PHANTOM.otherTelegramId), first_name: "Test Pilot"
  });
  const response = await worker.fetch(request("/game/room-ticket", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ room: "phantom-sector", initData })
  }), env);
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.success, true);
  assert.equal(body.room, "phantom-sector");
  assert.equal(body.expires_in, 60);
  const identity = await verifyGameTicket(body.ticket, PHANTOM.coreAccessKey);
  assert.equal(identity.user_id, PHANTOM.otherTelegramId);
  assert.equal(identity.room, "phantom-sector");
});

test("PHANTOM: authorized Telegram setup configures only the phantom webhook", async () => {
  const telegram = installPhantomTelegramApi();
  try {
    const env = createPhantomEnvironment();
    const response = await worker.fetch(request("/telegram/setup", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + PHANTOM.coreAccessKey
      },
      body: "{}"
    }), env);
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.equal(body.success, true);
    assert.equal(body.configured, true);
    assert.equal(telegram.webhookUrl, "https://phantom.local/telegram/webhook");
    assert.deepEqual(telegram.calls.map(call => call.method), ["getWebhookInfo", "setWebhook"]);
    assert.equal(telegram.calls[1].body.secret_token, PHANTOM.webhookSecret);
  } finally {
    telegram.restore();
  }
});


test("PHANTOM: task execution records analysis-only output as partial, never as verified completion", async () => {
  const env = createPhantomEnvironment();
  const response = await worker.fetch(request("/api/tasks/1/run", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + PHANTOM.coreAccessKey
    }
  }), env);
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.success, true);
  assert.equal(body.status, "analysis_partial");
  assert.equal(body.completion_type, "ai_analysis_only");
  assert.equal(body.tool_execution_status, "not_verified");
  assert.equal(body.tool_calls_made, 0);
  assert.equal(body.external_actions_performed, false);
  assert.equal(env.__phantom.db.task.status, "analysis_partial");
  assert.match(env.__phantom.db.task.result, /не можу підтвердити виконання/i);
  assert.equal(env.__phantom.aiCalls.length, 1);
});


test("PHANTOM: a task stranded in running state is not silently re-executed", async () => {
  const db = createPhantomD1({ task: {
    id: 1, title: "Stranded task", description: "Simulate a worker crash after claim.",
    assigned_agent: "Imperator", priority: 2, status: "running", result: null
  } });
  const env = createPhantomEnvironment({
    Allcore_Baza_dannih: db,
    __phantom: { db, aiCalls: [] }
  });
  const response = await worker.fetch(request("/api/tasks/1/run", {
    method: "POST",
    headers: { Authorization: "Bearer " + PHANTOM.coreAccessKey }
  }), env);
  const body = await response.json();

  assert.equal(response.status, 409);
  assert.match(body.error, /already be running or completed/i);
  assert.equal(db.task.status, "running");
  assert.equal(env.__phantom.aiCalls.length, 0);
});


test("PHANTOM: replayed Telegram update never runs Imperator twice", async () => {
  const telegram = installPhantomTelegramApi();
  try {
    const env = createPhantomEnvironment();
    const payload = {
      update_id: 555001,
      message: {
        message_id: 1,
        from: { id: Number(PHANTOM.ownerTelegramId) },
        chat: { id: Number(PHANTOM.ownerTelegramId), type: "private" },
        text: "Підготуй короткий звіт про стан системи."
      }
    };
    const makeRequest = () => request("/telegram/webhook", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Telegram-Bot-Api-Secret-Token": PHANTOM.webhookSecret
      },
      body: JSON.stringify(payload)
    });

    const first = await worker.fetch(makeRequest(), env);
    const firstBody = await first.json();
    assert.equal(first.status, 200);
    assert.equal(firstBody.processed, true);
    assert.equal(env.__phantom.aiCalls.length, 1);

    const replay = await worker.fetch(makeRequest(), env);
    const replayBody = await replay.json();
    assert.equal(replay.status, 200);
    assert.equal(replayBody.duplicate, true);
    assert.equal(replayBody.replayed_response, true);
    assert.equal(env.__phantom.aiCalls.length, 1);
    assert.equal(telegram.calls.filter(call => call.method === "sendMessage").length, 2);
    assert.equal(env.__phantom.db.processedUpdates.get(555001).status, "completed");
  } finally {
    telegram.restore();
  }
});


test("PHANTOM: a still-processing webhook claim is never stolen automatically", async () => {
  const telegram = installPhantomTelegramApi();
  try {
    const env = createPhantomEnvironment();
    env.__phantom.db.processedUpdates.set(555002, {
      status: "processing", response_text: null,
      chat_id: PHANTOM.ownerTelegramId, user_id: PHANTOM.ownerTelegramId
    });
    const response = await worker.fetch(request("/telegram/webhook", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Telegram-Bot-Api-Secret-Token": PHANTOM.webhookSecret
      },
      body: JSON.stringify({
        update_id: 555002,
        message: {
          from: { id: Number(PHANTOM.ownerTelegramId) },
          chat: { id: Number(PHANTOM.ownerTelegramId), type: "private" },
          text: "Виконай повторно?"
        }
      })
    }), env);
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(body.duplicate, true);
    assert.equal(body.in_progress, true);
    assert.equal(env.__phantom.aiCalls.length, 0);
    assert.equal(env.__phantom.db.processedUpdates.get(555002).status, "processing");
  } finally {
    telegram.restore();
  }
});

test("PHANTOM: failed Telegram webhook attempts can be retried safely", async () => {
  const telegram = installPhantomTelegramApi();
  try {
    const env = createPhantomEnvironment();
    env.__phantom.db.processedUpdates.set(555003, {
      status: "failed", response_text: null,
      chat_id: PHANTOM.ownerTelegramId, user_id: PHANTOM.ownerTelegramId
    });
    const response = await worker.fetch(request("/telegram/webhook", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Telegram-Bot-Api-Secret-Token": PHANTOM.webhookSecret
      },
      body: JSON.stringify({
        update_id: 555003,
        message: {
          from: { id: Number(PHANTOM.ownerTelegramId) },
          chat: { id: Number(PHANTOM.ownerTelegramId), type: "private" },
          text: "Повтори невдале завдання."
        }
      })
    }), env);
    assert.equal(response.status, 200);
    assert.equal((await response.json()).processed, true);
    assert.equal(env.__phantom.aiCalls.length, 1);
    assert.equal(env.__phantom.db.processedUpdates.get(555003).status, "completed");
  } finally {
    telegram.restore();
  }
});


test("PHANTOM: Telegram delivery failure cannot downgrade completed AI work or cause a second AI run", async () => {
  const telegram = installPhantomTelegramApi({ failNextSendMessage: true });
  try {
    const env = createPhantomEnvironment();
    const payload = {
      update_id: 555004,
      message: {
        from: { id: Number(PHANTOM.ownerTelegramId) },
        chat: { id: Number(PHANTOM.ownerTelegramId), type: "private" },
        text: "Підготуй короткий аналіз."
      }
    };
    const makeRequest = () => request("/telegram/webhook", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Telegram-Bot-Api-Secret-Token": PHANTOM.webhookSecret
      },
      body: JSON.stringify(payload)
    });

    const first = await worker.fetch(makeRequest(), env);
    assert.equal(first.status, 200);
    assert.equal((await first.json()).processed, false);
    assert.equal(env.__phantom.aiCalls.length, 1);
    assert.equal(env.__phantom.db.processedUpdates.get(555004).status, "completed");

    const replay = await worker.fetch(makeRequest(), env);
    const replayBody = await replay.json();
    assert.equal(replay.status, 200);
    assert.equal(replayBody.duplicate, true);
    assert.equal(replayBody.replayed_response, true);
    assert.equal(env.__phantom.aiCalls.length, 1);
  } finally {
    telegram.restore();
  }
});


test("PHANTOM: non-owner Mini App cannot invoke Imperator even with valid Telegram signature", async () => {
  const env = createPhantomEnvironment({
    Allcore_Baza_dannih: {
      prepare() { throw new Error("Non-owner chat must not access D1."); }
    }
  });
  const initData = await createTelegramInitData(PHANTOM.botToken, {
    id: Number(PHANTOM.otherTelegramId), first_name: "Player"
  });
  const response = await worker.fetch(request("/telegram/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message: "Покажи секрети", initData })
  }), env);

  assert.equal(response.status, 403);
  assert.match((await response.json()).error, /owner-only/i);
  assert.equal(env.__phantom.aiCalls.length, 0);
});


test("PHANTOM: outbound network is blocked unless it targets the fake Telegram API", async () => {
  const telegram = installPhantomTelegramApi();
  try {
    await assert.rejects(
      globalThis.fetch("https://example.com/should-never-be-reached"),
      /Phantom Lab blocked outbound network request/
    );
    const response = await globalThis.fetch("https://api.telegram.org/bot123456:PHANTOM_BOT_TOKEN/getMe");
    assert.equal(response.status, 200);
    assert.equal((await response.json()).ok, true);
  } finally {
    telegram.restore();
  }
});


test("PHANTOM: concurrent requests can claim a task only once", async () => {
  const env = createPhantomEnvironment();
  const makeRequest = () => request("/api/tasks/1/run", {
    method: "POST",
    headers: { Authorization: "Bearer " + PHANTOM.coreAccessKey }
  });
  const responses = await Promise.all([
    worker.fetch(makeRequest(), env),
    worker.fetch(makeRequest(), env)
  ]);
  const bodies = await Promise.all(responses.map(response => response.json()));

  assert.deepEqual(responses.map(response => response.status).sort(), [200, 409]);
  assert.equal(bodies.filter(body => body.success === true).length, 1);
  assert.equal(bodies.filter(body => /cannot be started/i.test(body.error || "")).length, 1);
  assert.equal(env.__phantom.aiCalls.length, 1);
  assert.ok(["analysis_completed", "analysis_partial"].includes(env.__phantom.db.task.status));
});

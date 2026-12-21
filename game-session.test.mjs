import test from "node:test";
import assert from "node:assert/strict";
import { consumeGameTicket } from "./game-session.js";

const ticketId = "123e4567-e89b-42d3-a456-426614174000";

class TransactionalStorage {
  constructor() {
    this.values = new Map();
    this.tail = Promise.resolve();
  }

  async get(key) {
    return this.values.get(key);
  }

  async put(key, value) {
    this.values.set(key, structuredClone(value));
  }

  transaction(callback) {
    const run = this.tail.then(async () => {
      const snapshot = new Map(this.values);
      const txn = {
        get: async key => snapshot.get(key),
        put: async (key, value) => snapshot.set(key, structuredClone(value))
      };
      const result = await callback(txn);
      this.values = snapshot;
      return result;
    });
    this.tail = run.catch(() => {});
    return run;
  }
}

test("only one concurrent request can consume the same game ticket", async () => {
  const storage = new TransactionalStorage();
  const now = 1_800_000_000_000;
  const results = await Promise.all([
    consumeGameTicket(storage, ticketId, now + 30_000, now),
    consumeGameTicket(storage, ticketId, now + 30_000, now)
  ]);

  assert.equal(results.filter(Boolean).length, 1);
  assert.equal(results.filter(value => value === false).length, 1);
  assert.deepEqual(await storage.get("used_game_tickets"), [
    { id: ticketId, expires_at: now + 30_000 }
  ]);
});

test("expired replay entries are pruned before a new ticket is stored", async () => {
  const storage = new TransactionalStorage();
  const now = 1_800_000_000_000;
  await storage.put("used_game_tickets", [
    { id: "expired", expires_at: now - 1 },
    { id: "active", expires_at: now + 1_000 }
  ]);

  assert.equal(await consumeGameTicket(storage, ticketId, now + 30_000, now), true);
  assert.deepEqual(await storage.get("used_game_tickets"), [
    { id: "active", expires_at: now + 1_000 },
    { id: ticketId, expires_at: now + 30_000 }
  ]);
});

test("invalid or expired game tickets are rejected without storage writes", async () => {
  const storage = new TransactionalStorage();
  const now = 1_800_000_000_000;

  assert.equal(await consumeGameTicket(storage, "not-a-uuid", now + 1_000, now), false);
  assert.equal(await consumeGameTicket(storage, ticketId, now, now), false);
  assert.equal(await storage.get("used_game_tickets"), undefined);
});

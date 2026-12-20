import test from "node:test";
import assert from "node:assert/strict";
import { createRequestScopedGitHubEnv } from "../request-auth.js";

test("request-scoped GitHub environment preserves existing env when no token is supplied", () => {
  const env = { GITHUB_TOKEN: "existing-worker-token", CORE_ACCESS_KEY: "core-key" };
  assert.equal(createRequestScopedGitHubEnv(env, null), env);
  assert.equal(env.GITHUB_TOKEN, "existing-worker-token");
});

test("request-scoped GitHub token overrides only the current request without mutating shared env", () => {
  const env = { GITHUB_TOKEN: "expired-worker-token", CORE_ACCESS_KEY: "core-key" };
  const requestToken = "ghs_1234567890123456789012345678901234567890.a-b+c/d=";
  const scoped = createRequestScopedGitHubEnv(env, requestToken);

  assert.notEqual(scoped, env);
  assert.equal(scoped.GITHUB_TOKEN, requestToken);
  assert.equal(scoped.CORE_ACCESS_KEY, "core-key");
  assert.equal(env.GITHUB_TOKEN, "expired-worker-token");
  assert.equal(Object.keys(scoped).includes("GITHUB_TOKEN"), false);
  assert.equal(JSON.stringify(scoped).includes(requestToken), false);
  assert.equal(Object.getOwnPropertyDescriptor(scoped, "GITHUB_TOKEN").writable, false);
});

test("request-scoped GitHub token rejects malformed values", () => {
  const env = { CORE_ACCESS_KEY: "core-key" };
  assert.equal(createRequestScopedGitHubEnv(env, "short"), null);
  assert.equal(createRequestScopedGitHubEnv(env, "bad token with spaces and length more than twenty"), null);
  assert.equal(createRequestScopedGitHubEnv(env, "x".repeat(501)), null);
});

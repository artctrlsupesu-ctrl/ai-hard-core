import test from "node:test";
import assert from "node:assert/strict";
import { filterDeputyTools, isDeputyToolAllowed, isFallbackConfigured, runAI } from "../ai-orchestrator.js";

test("runAI keeps Workers AI as primary and does not call fallback on success", async () => {
  let primaryCalls = 0;
  let fallbackCalls = 0;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    fallbackCalls++;
    throw new Error("Fallback must not be called.");
  };
  try {
    const result = await runAI({
      Imperator: {
        async run(model, options) {
          primaryCalls++;
          assert.equal(model, "@cf/test/model");
          assert.deepEqual(options.messages, [{ role: "user", content: "hello" }]);
          return { choices: [{ message: { role: "assistant", content: "primary response" } }] };
        }
      },
      AI_FALLBACK_API_KEY: "test-secret",
      AI_FALLBACK_MODEL: "fallback-model"
    }, "@cf/test/model", {
      messages: [{ role: "user", content: "hello" }]
    });

    assert.equal(result.choices[0].message.content, "primary response");
    assert.equal(primaryCalls, 1);
    assert.equal(fallbackCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("runAI makes exactly one OpenAI-compatible fallback attempt after primary failure", async () => {
  let primaryCalls = 0;
  let fallbackCalls = 0;
  let capturedRequest;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    fallbackCalls++;
    capturedRequest = { url: String(url), options };
    return new Response(JSON.stringify({
      choices: [{ message: { role: "assistant", content: "deputy response" } }]
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  };

  try {
    const result = await runAI({
      Imperator: {
        async run() {
          primaryCalls++;
          throw new Error("Primary rate limit.");
        }
      },
      AI_FALLBACK_API_KEY: "private-test-key",
      AI_FALLBACK_MODEL: "deputy-model",
      AI_FALLBACK_BASE_URL: "https://ai.example.test/v1/"
    }, "@cf/test/model", {
      messages: [{ role: "user", content: "do work" }],
      max_completion_tokens: 321,
      tool_choice: "required",
      parallel_tool_calls: false,
      reasoning_effort: "high",
      chat_template_kwargs: { enable_thinking: true },
      tools: [{ type: "function", function: { name: "github_read_file", parameters: { type: "object" } } }]
    });

    assert.equal(result.choices[0].message.content, "deputy response");
    assert.equal(result.__imperator_ai_role, "deputy");
    assert.equal(result.__imperator_ai_provider, "default_fallback");
    assert.equal(primaryCalls, 1);
    assert.equal(fallbackCalls, 1);
    assert.equal(capturedRequest.url, "https://ai.example.test/v1/chat/completions");
    assert.equal(capturedRequest.options.headers.Authorization, "Bearer private-test-key");
    const payload = JSON.parse(capturedRequest.options.body);
    assert.equal(payload.model, "deputy-model");
    assert.equal(payload.max_tokens, 321);
    assert.equal(payload.tool_choice, "required");
    assert.equal(payload.parallel_tool_calls, false);
    assert.equal(payload.reasoning_effort, undefined);
    assert.equal(payload.chat_template_kwargs, undefined);
    assert.equal(payload.tools.length, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("runAI does not retry or loop when fallback is not configured", async () => {
  let primaryCalls = 0;
  await assert.rejects(
    runAI({
      Imperator: {
        async run() {
          primaryCalls++;
          throw new Error("Primary unavailable.");
        }
      }
    }, "@cf/test/model", { messages: [] }),
    /fallback provider is not configured/
  );
  assert.equal(primaryCalls, 1);
});

test("runAI rejects insecure fallback URLs without making a network request", async () => {
  let fallbackCalls = 0;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    fallbackCalls++;
    throw new Error("Network request must not happen.");
  };
  try {
    await assert.rejects(
      runAI({
        Imperator: { async run() { throw new Error("Primary unavailable."); } },
        AI_FALLBACK_API_KEY: "secret",
        AI_FALLBACK_MODEL: "deputy-model",
        AI_FALLBACK_BASE_URL: "http://insecure.example.test/v1"
      }, "@cf/test/model", { messages: [] }),
      /must use HTTPS/
    );
    assert.equal(fallbackCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("runAI uses fallback when primary returns an empty response", async () => {
  let fallbackCalls = 0;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    fallbackCalls++;
    return new Response(JSON.stringify({
      choices: [{ message: { role: "assistant", content: "recovered" } }]
    }), { status: 200 });
  };
  try {
    const result = await runAI({
      Imperator: { async run() { return { choices: [{ message: { content: "" } }] }; } },
      AI_FALLBACK_API_KEY: "secret",
      AI_FALLBACK_MODEL: "deputy-model"
    }, "@cf/test/model", { messages: [{ role: "user", content: "hello" }] });
    assert.equal(result.choices[0].message.content, "recovered");
    assert.equal(fallbackCalls, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test("runAI records a failover event in CoreLogs without storing credentials", async () => {
  const writes = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({
    choices: [{ message: { role: "assistant", content: "recovered" } }]
  }), { status: 200 });
  const db = {
    prepare(sql) {
      assert.match(sql, /INSERT INTO CoreLogs/);
      return {
        bind(...values) {
          writes.push(values);
          return { async run() { return { success: true }; } };
        }
      };
    }
  };

  try {
    await runAI({
      Imperator: { async run() { throw new Error("Primary unavailable."); } },
      AI_FALLBACK_API_KEY: "must-not-be-logged",
      AI_FALLBACK_MODEL: "deputy-model",
      Allcore_Baza_dannih: db
    }, "@cf/test/model", {
      messages: [{ role: "user", content: "test" }],
      max_completion_tokens: 321
    });

    assert.equal(writes.length, 1);
    assert.equal(writes[0][0], "Imperator");
    assert.equal(writes[0][1], "ai_provider_failover");
    assert.match(writes[0][3], /"outcome":"success"/);
    assert.doesNotMatch(writes[0][3], /must-not-be-logged/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test("runAI redacts credentials from persisted provider failure details", async () => {
  const writes = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response("rate limited", { status: 429 });
  const db = {
    prepare() {
      return {
        bind(...values) {
          writes.push(values);
          return { async run() { return { success: true }; } };
        }
      };
    }
  };
  try {
    await assert.rejects(
      runAI({
        Imperator: { async run() { throw new Error("Bearer primary-secret-value"); } },
        AI_FALLBACK_API_KEY: "fallback-secret-value",
        AI_FALLBACK_MODEL: "deputy-model",
        Allcore_Baza_dannih: db
      }, "@cf/test/model", { messages: [{ role: "user", content: "test" }] }),
      /Primary and all configured fallback AI providers are unavailable/
    );
    assert.equal(writes.length, 1);
    assert.doesNotMatch(writes[0][3], /primary-secret-value|fallback-secret-value/);
    assert.match(writes[0][3], /"primary_error":"[^"]+"/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test("isFallbackConfigured requires a key, model, and secure endpoint", () => {
  assert.equal(isFallbackConfigured({}), false);
  assert.equal(isFallbackConfigured({
    AI_FALLBACK_API_KEY: "secret",
    AI_FALLBACK_MODEL: "deputy-model"
  }), true);
  assert.equal(isFallbackConfigured({
    AI_FALLBACK_API_KEY: "secret",
    AI_FALLBACK_MODEL: "deputy-model",
    AI_FALLBACK_BASE_URL: "http://insecure.example.test/v1"
  }), false);
});


test("runAI tries configured fallback providers once each in priority order", async () => {
  const attempts = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    attempts.push({ url: String(url), auth: options.headers.Authorization, body: JSON.parse(options.body) });
    if (attempts.length === 1) {
      return new Response("temporarily unavailable", { status: 503 });
    }
    return new Response(JSON.stringify({
      choices: [{ message: { role: "assistant", content: "second provider recovered" } }]
    }), { status: 200 });
  };
  try {
    const result = await runAI({
      Imperator: { async run() { throw new Error("Primary unavailable."); } },
      OPENAI_API_KEY: "openai-secret",
      GROQ_API_KEY: "groq-secret",
      AI_FALLBACK_PROVIDERS_JSON: JSON.stringify([
        {
          id: "groq",
          api_key_binding: "GROQ_API_KEY",
          base_url: "https://api.groq.com/openai/v1",
          model: "openai/gpt-oss-120b",
          priority: 20
        },
        {
          id: "openai",
          api_key_binding: "OPENAI_API_KEY",
          base_url: "https://api.openai.com/v1",
          model: "gpt-6-luna",
          max_tokens_field: "max_completion_tokens",
          priority: 10
        }
      ])
    }, "@cf/test/model", {
      messages: [{ role: "user", content: "test" }],
      max_completion_tokens: 321
    });

    assert.equal(result.choices[0].message.content, "second provider recovered");
    assert.equal(attempts.length, 2);
    assert.equal(attempts[0].url, "https://api.openai.com/v1/chat/completions");
    assert.equal(attempts[0].auth, "Bearer openai-secret");
    assert.equal(attempts[0].body.max_completion_tokens, 321);
    assert.equal(attempts[0].body.max_tokens, undefined);
    assert.equal(attempts[1].url, "https://api.groq.com/openai/v1/chat/completions");
    assert.equal(attempts[1].auth, "Bearer groq-secret");
    assert.equal(attempts[1].body.max_tokens, 321);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("runAI rejects a fallback chain larger than the bounded provider limit", async () => {
  let fallbackCalls = 0;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    fallbackCalls++;
    throw new Error("No fallback call expected.");
  };
  try {
    const entries = [1, 2, 3].map(index => ({
      id: "provider-" + index,
      api_key_binding: "PROVIDER_" + index + "_KEY",
      base_url: "https://provider" + index + ".example/v1",
      model: "model-" + index,
      priority: index
    }));
    await assert.rejects(
      runAI({
        Imperator: { async run() { throw new Error("Primary unavailable."); } },
        PROVIDER_1_KEY: "one",
        PROVIDER_2_KEY: "two",
        PROVIDER_3_KEY: "three",
        AI_FALLBACK_PROVIDERS_JSON: JSON.stringify(entries)
      }, "@cf/test/model", { messages: [] }),
      /must contain one or two entries/
    );
    assert.equal(fallbackCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test("runAI accepts Workers AI responses with top-level tool calls", async () => {
  let fallbackCalls = 0;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    fallbackCalls++;
    throw new Error("Fallback must not be called.");
  };
  try {
    const result = await runAI({
      Imperator: {
        async run() {
          return {
            choices: [{ message: { role: "assistant", content: null } }],
            tool_calls: [{
              id: "top-level-tool-call",
              type: "function",
              function: { name: "read_status", arguments: "{}" }
            }]
          };
        },
      },
      AI_FALLBACK_API_KEY: "secret",
      AI_FALLBACK_MODEL: "fallback-model"
    }, "@cf/test/model", { messages: [{ role: "user", content: "check" }] });
    assert.equal(result.tool_calls[0].id, "top-level-tool-call");
    assert.equal(fallbackCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test("fallback Deputy receives only the explicit safe tool allowlist", async () => {
  const originalFetch = globalThis.fetch;
  let payload;
  globalThis.fetch = async (_url, options) => {
    payload = JSON.parse(options.body);
    return new Response(JSON.stringify({
      choices: [{ message: { role: "assistant", content: "safe deputy" } }]
    }), { status: 200 });
  };
  const tools = [
    { type: "function", function: { name: "github_read_file", parameters: { type: "object" } } },
    { type: "function", function: { name: "delete_production_database", parameters: { type: "object" } } },
    { type: "function", function: { name: "github_apply_patch", parameters: { type: "object" } } }
  ];
  try {
    const result = await runAI({
      Imperator: { async run() { throw new Error("Primary unavailable."); } },
      AI_FALLBACK_API_KEY: "fallback-secret",
      AI_FALLBACK_MODEL: "deputy-model"
    }, "@cf/test/model", { messages: [], tools, tool_choice: "required" });
    assert.equal(result.__imperator_ai_role, "deputy");
    assert.deepEqual(payload.tools.map(tool => tool.function.name), ["github_read_file", "github_apply_patch"]);
    assert.equal(payload.tool_choice, "required");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Deputy permission helper rejects unapproved critical operations", () => {
  assert.equal(isDeputyToolAllowed("github_read_file"), true);
  assert.equal(isDeputyToolAllowed("github_apply_patch"), true);
  assert.equal(isDeputyToolAllowed("request_approval"), true);
  assert.equal(isDeputyToolAllowed("delete_production_database"), false);
  assert.equal(isDeputyToolAllowed("deploy_production"), false);
  const filtered = filterDeputyTools([
    { type: "function", function: { name: "github_read_file" } },
    { type: "function", function: { name: "rotate_secrets" } }
  ]);
  assert.deepEqual(filtered.map(tool => tool.function.name), ["github_read_file"]);
});

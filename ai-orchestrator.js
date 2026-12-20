const DEFAULT_FALLBACK_BASE_URL = "https://api.openai.com/v1";
const FALLBACK_TIMEOUT_MS = 30_000;

function safeErrorMessage(error) {
  const raw = error instanceof Error ? error.message : "Provider request failed.";
  return String(raw)
    .replace(/Bearer\s+[^\s]+/gi, "Bearer [redacted]")
    .replace(/(api[_-]?key|token|secret)\s*[:=]\s*[^\s,;]+/gi, "$1=[redacted]")
    .slice(0, 300);
}

async function recordFailoverEvent(env, outcome, details) {
  const db = env?.Allcore_Baza_dannih;
  if (!db || typeof db.prepare !== "function") return;
  try {
    await db.prepare(`
      INSERT INTO CoreLogs
      (agent_name, event_type, message, details)
      VALUES (?, ?, ?, ?)
    `).bind(
      "Imperator",
      "ai_provider_failover",
      outcome === "success"
        ? "Основний AI недоступний; запит передано резервному провайдеру."
        : outcome === "not_configured"
          ? "Основний AI недоступний; резервний провайдер не налаштований."
          : "Основний і резервний AI-провайдери недоступні.",
      JSON.stringify(details)
    ).run();
  } catch (error) {
    console.error("AI failover log write failed:", safeErrorMessage(error));
  }
}

export function isFallbackConfigured(env) {
  try {
    return !!getFallbackConfig(env);
  } catch {
    return false;
  }
}

function hasUsableResponse(result) {
  if (!result || typeof result !== "object") return false;
  if (Array.isArray(result.choices) && result.choices.length > 0) {
    const message = result.choices[0]?.message;
    return !!message && (
      (typeof message.content === "string" && message.content.trim().length > 0) ||
      (Array.isArray(message.tool_calls) && message.tool_calls.length > 0)
    );
  }
  return ["response", "output", "text"].some(
    key => typeof result[key] === "string" && result[key].trim().length > 0
  ) || (Array.isArray(result.tool_calls) && result.tool_calls.length > 0);
}

function getFallbackConfig(env) {
  const apiKey = typeof env?.AI_FALLBACK_API_KEY === "string"
    ? env.AI_FALLBACK_API_KEY.trim()
    : "";
  const model = typeof env?.AI_FALLBACK_MODEL === "string"
    ? env.AI_FALLBACK_MODEL.trim()
    : "";
  if (!apiKey || !model) return null;

  const rawBaseUrl = typeof env.AI_FALLBACK_BASE_URL === "string" &&
    env.AI_FALLBACK_BASE_URL.trim()
    ? env.AI_FALLBACK_BASE_URL.trim()
    : DEFAULT_FALLBACK_BASE_URL;

  let baseUrl;
  try {
    baseUrl = new URL(rawBaseUrl);
  } catch {
    throw new Error("AI fallback base URL is invalid.");
  }
  if (baseUrl.protocol !== "https:" || baseUrl.username || baseUrl.password) {
    throw new Error("AI fallback base URL must use HTTPS and contain no embedded credentials.");
  }

  return {
    apiKey,
    model,
    endpoint: baseUrl.toString().replace(/\/$/, "") + "/chat/completions"
  };
}

async function callFallbackProvider(config, options) {
  const payload = {
    model: config.model,
    messages: Array.isArray(options?.messages) ? options.messages : [],
    stream: false
  };

  const maxTokens = Number(options?.max_completion_tokens ?? options?.max_tokens);
  if (Number.isFinite(maxTokens) && maxTokens > 0) {
    payload.max_tokens = Math.floor(maxTokens);
  }
  if (Array.isArray(options?.tools)) payload.tools = options.tools;
  if (options?.tool_choice !== undefined) payload.tool_choice = options.tool_choice;
  if (typeof options?.parallel_tool_calls === "boolean") {
    payload.parallel_tool_calls = options.parallel_tool_calls;
  }

  let response;
  try {
    response = await fetch(config.endpoint, {
      method: "POST",
      headers: {
        "Authorization": "Bearer " + config.apiKey,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(FALLBACK_TIMEOUT_MS)
    });
  } catch {
    throw new Error("AI fallback provider request failed or timed out.");
  }

  if (!response.ok) {
    throw new Error("AI fallback provider returned HTTP " + response.status + ".");
  }

  let result;
  try {
    result = await response.json();
  } catch {
    throw new Error("AI fallback provider returned invalid JSON.");
  }
  if (!hasUsableResponse(result)) {
    throw new Error("AI fallback provider returned no usable message or tool call.");
  }
  return result;
}

/**
 * Execute one primary Workers AI attempt, then at most one optional
 * OpenAI-compatible fallback attempt. No recursive retries or hidden loops.
 *
 * Bindings/secrets expected for fallback:
 * - AI_FALLBACK_API_KEY (secret)
 * - AI_FALLBACK_MODEL (text variable)
 * - AI_FALLBACK_BASE_URL (optional HTTPS base URL, defaults to OpenAI v1)
 */
export async function runAI(env, model, options = {}) {
  let primaryError = null;
  if (env?.Imperator && typeof env.Imperator.run === "function") {
    try {
      const result = await env.Imperator.run(model, options);
      if (hasUsableResponse(result)) return result;
      primaryError = new Error("Primary Workers AI returned no usable response.");
    } catch (error) {
      primaryError = error instanceof Error
        ? error
        : new Error("Primary Workers AI request failed.");
    }
  } else {
    primaryError = new Error("Primary Workers AI binding Imperator is unavailable.");
  }

  const config = getFallbackConfig(env);
  if (!config) {
    await recordFailoverEvent(env, "not_configured", {
      from: "cloudflare_workers_ai",
      to: null,
      outcome: "fallback_not_configured",
      primary_error: safeErrorMessage(primaryError)
    });
    throw new Error(
      "Primary AI unavailable; fallback provider is not configured. " +
      safeErrorMessage(primaryError)
    );
  }

  const startedAt = Date.now();
  try {
    const result = await callFallbackProvider(config, options);
    const event = {
      from: "cloudflare_workers_ai",
      to: "openai_compatible",
      model: config.model,
      outcome: "success",
      duration_ms: Date.now() - startedAt
    };
    console.warn(JSON.stringify({ event: "ai_provider_failover", ...event }));
    await recordFailoverEvent(env, "success", event);
    return result;
  } catch (fallbackError) {
    const event = {
      from: "cloudflare_workers_ai",
      to: "openai_compatible",
      model: config.model,
      outcome: "failed",
      primary_error: safeErrorMessage(primaryError),
      fallback_error: safeErrorMessage(fallbackError)
    };
    console.error(JSON.stringify({ event: "ai_provider_failover", ...event }));
    await recordFailoverEvent(env, "failed", event);
    throw new Error(
      "Both primary and fallback AI providers are unavailable. " +
      "Primary: " + event.primary_error +
      " Fallback: " + event.fallback_error
    );
  }
}

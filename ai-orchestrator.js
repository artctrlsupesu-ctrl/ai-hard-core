const DEFAULT_FALLBACK_BASE_URL = "https://api.openai.com/v1";
const FALLBACK_TIMEOUT_MS = 30_000;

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
    throw new Error(
      "Primary AI unavailable; fallback provider is not configured. " +
      (primaryError?.message || "Primary request failed.")
    );
  }

  const startedAt = Date.now();
  try {
    const result = await callFallbackProvider(config, options);
    console.warn(JSON.stringify({
      event: "ai_provider_failover",
      from: "cloudflare_workers_ai",
      to: "openai_compatible",
      model: config.model,
      outcome: "success",
      duration_ms: Date.now() - startedAt
    }));
    return result;
  } catch (fallbackError) {
    console.error(JSON.stringify({
      event: "ai_provider_failover",
      from: "cloudflare_workers_ai",
      to: "openai_compatible",
      model: config.model,
      outcome: "failed",
      primary_error: primaryError?.message || "Primary request failed.",
      fallback_error: fallbackError?.message || "Fallback request failed."
    }));
    throw new Error(
      "Both primary and fallback AI providers are unavailable. " +
      "Primary: " + (primaryError?.message || "failed") +
      " Fallback: " + (fallbackError?.message || "failed")
    );
  }
}

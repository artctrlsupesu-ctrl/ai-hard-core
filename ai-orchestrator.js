const DEFAULT_FALLBACK_BASE_URL = "https://api.openai.com/v1";
const FALLBACK_TIMEOUT_MS = 12_000;
const MAX_FALLBACK_PROVIDERS = 2;

const DEPUTY_ALLOWED_TOOL_NAMES = new Set([
  "github_list_directory",
  "github_read_file",
  "github_diagnostics",
  "get_system_status",
  "list_agents",
  "list_tasks",
  "create_task",
  "run_task",
  "delegate_to_agent",
  "save_memory",
  "read_memory",
  "delegate_to_team",
  "github_apply_patch",
  "request_approval"
]);

export function isDeputyToolAllowed(name) {
  return typeof name === "string" && DEPUTY_ALLOWED_TOOL_NAMES.has(name);
}

export function filterDeputyTools(tools) {
  if (!Array.isArray(tools)) return [];
  return tools.filter(tool => isDeputyToolAllowed(
    tool?.function?.name || tool?.name
  ));
}

function restrictDeputyOptions(options = {}) {
  const restricted = { ...options };
  if (Array.isArray(options.tools)) {
    const tools = filterDeputyTools(options.tools);
    if (tools.length) {
      restricted.tools = tools;
    } else {
      delete restricted.tools;
      delete restricted.tool_choice;
    }
  }
  return restricted;
}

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


function getFallbackConfigs(env) {
  const rawChain = typeof env?.AI_FALLBACK_PROVIDERS_JSON === "string"
    ? env.AI_FALLBACK_PROVIDERS_JSON.trim()
    : "";
  if (!rawChain) {
    const single = getFallbackConfig(env);
    return single ? [{
      ...single,
      id: "default_fallback",
      priority: 100,
      maxTokensField: env?.AI_FALLBACK_MAX_TOKENS_FIELD === "max_completion_tokens"
        ? "max_completion_tokens"
        : "max_tokens"
    }] : [];
  }

  let entries;
  try {
    entries = JSON.parse(rawChain);
  } catch {
    throw new Error("AI fallback provider list is invalid JSON.");
  }
  if (!Array.isArray(entries) || entries.length === 0 ||
      entries.length > MAX_FALLBACK_PROVIDERS) {
    throw new Error("AI fallback provider list must contain one or two entries.");
  }

  const providers = [];
  for (const entry of entries) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry) ||
        entry.enabled === false) continue;
    const id = typeof entry.id === "string" ? entry.id.trim() : "";
    const model = typeof entry.model === "string" ? entry.model.trim() : "";
    const keyBinding = typeof entry.api_key_binding === "string"
      ? entry.api_key_binding.trim()
      : "";
    if (!/^[a-z0-9][a-z0-9_-]{0,63}$/i.test(id) ||
        !/^[A-Z][A-Z0-9_]{1,63}$/.test(keyBinding) ||
        !model) continue;
    const hasKeyBinding = Object.prototype.hasOwnProperty.call(env, keyBinding);
    const apiKey = hasKeyBinding && typeof env[keyBinding] === "string"
      ? env[keyBinding].trim()
      : "";
    if (!apiKey) continue;

    const base = typeof entry.base_url === "string" ? entry.base_url.trim() : "";
    let baseUrl;
    try {
      baseUrl = new URL(base);
    } catch {
      continue;
    }
    if (baseUrl.protocol !== "https:" || baseUrl.username || baseUrl.password) continue;

    providers.push({
      id,
      apiKey,
      model,
      endpoint: baseUrl.toString().replace(/\/$/, "") + "/chat/completions",
      maxTokensField: entry.max_tokens_field === "max_completion_tokens"
        ? "max_completion_tokens"
        : "max_tokens",
      priority: Number.isFinite(Number(entry.priority)) ? Number(entry.priority) : 100
    });
  }

  return providers
    .sort((a, b) => a.priority - b.priority)
    .slice(0, MAX_FALLBACK_PROVIDERS);
}

export function isFallbackConfigured(env) {
  try {
    return getFallbackConfigs(env).length > 0;
  } catch {
    return false;
  }
}

function hasUsableResponse(result) {
  if (!result || typeof result !== "object") return false;
  if (Array.isArray(result.tool_calls) && result.tool_calls.length > 0) return true;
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
    payload[config.maxTokensField || "max_tokens"] = Math.floor(maxTokens);
  }
  if (Array.isArray(options?.tools) && options.tools.length > 0) payload.tools = options.tools;
  if (payload.tools && options?.tool_choice !== undefined) payload.tool_choice = options.tool_choice;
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
 * Execute one primary Workers AI attempt, then at most two optional
 * OpenAI-compatible fallback attempts in configured priority order. No retry loops.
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

  let providers;
  try {
    providers = getFallbackConfigs(env);
  } catch (error) {
    await recordFailoverEvent(env, "not_configured", {
      from: "cloudflare_workers_ai",
      to: null,
      outcome: "invalid_fallback_configuration",
      configuration_error: safeErrorMessage(error),
      primary_error: safeErrorMessage(primaryError)
    });
    throw new Error("AI fallback configuration is invalid: " + safeErrorMessage(error));
  }

  if (!providers.length) {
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
  const providerErrors = [];
  for (const config of providers) {
    try {
      const deputyOptions = restrictDeputyOptions(options);
      const result = await callFallbackProvider(config, deputyOptions);
      const event = {
        from: "cloudflare_workers_ai",
        to: config.id,
        model: config.model,
        outcome: "success",
        providers_attempted: providerErrors.length + 1,
        duration_ms: Date.now() - startedAt
      };
      console.warn(JSON.stringify({ event: "ai_provider_failover", ...event }));
      await recordFailoverEvent(env, "success", event);
      return {
        ...result,
        __imperator_ai_provider: config.id,
        __imperator_ai_role: "deputy"
      };
    } catch (fallbackError) {
      providerErrors.push({
        provider: config.id,
        model: config.model,
        error: safeErrorMessage(fallbackError)
      });
    }
  }

  const event = {
    from: "cloudflare_workers_ai",
    to: providers.map(provider => provider.id),
    outcome: "failed",
    providers_attempted: providers.length,
    primary_error: safeErrorMessage(primaryError),
    fallback_errors: providerErrors
  };
  console.error(JSON.stringify({ event: "ai_provider_failover", ...event }));
  await recordFailoverEvent(env, "failed", event);
  throw new Error(
    "Primary and all configured fallback AI providers are unavailable. " +
    "Primary: " + event.primary_error +
    " Fallback failures: " + providerErrors.map(x => x.provider + ": " + x.error).join("; ")
  );
}

# IMPERATOR — AI provider failover (phase 1)

## What is implemented

- Cloudflare Workers AI remains the primary provider and continues to use the existing `Imperator` binding.
- All six direct model execution call sites in `index.js` now go through `runAI` in `ai-orchestrator.js`.
- Each request attempts the primary provider once. If it throws, the binding is unavailable, or the response is unusable, the adapter tries a prioritized fallback chain. The chain is capped at eight providers and each provider is attempted once.
- Each fallback uses an OpenAI-compatible `POST /chat/completions` endpoint. The preferred configuration is a JSON provider list with per-provider API-key binding names and numeric priorities; the original single-provider variables remain supported for compatibility.
- The same messages, tools, tool choice, and token limit are forwarded. Workers-specific reasoning/template options are not sent to the fallback.
- Each fallback call has a 12-second timeout. At most two fallback calls can occur, so the fallback portion is bounded. No recursive retry loop is used.
- On success or failure, a structured event is written to `CoreLogs` when D1 is available and to Worker logs. Error strings are length-limited and credential patterns are redacted.
- The next incoming request always tries the primary provider first. This provides automatic reversion when the primary is healthy again.

## Required Cloudflare configuration

The code intentionally does not contain API credentials. Configure these values as Worker secrets/variables in the Cloudflare environment that runs the Imperator Worker:

| Name | Type | Required | Purpose |
|---|---|---:|---|
| `AI_FALLBACK_API_KEY` | Secret | Yes | API key for the chosen OpenAI-compatible provider |
| `AI_FALLBACK_MODEL` | Variable | Yes | Exact model identifier supported by that provider |
| `AI_FALLBACK_BASE_URL` | Variable | No | HTTPS API base URL for the legacy single-provider mode; defaults to `https://api.openai.com/v1` |
| `AI_FALLBACK_PROVIDERS_JSON` | Variable | No | Prioritized JSON list of up to two OpenAI-compatible providers; takes precedence over legacy single-provider variables |
| Provider-specific API key bindings | Secrets | As configured | Separate secret binding for each provider, referenced by `api_key_binding` in the JSON list |

Example commands (run in the intended Cloudflare account/environment; do not put the key in Git):

```sh
npx wrangler secret put AI_FALLBACK_API_KEY
# For multi-provider mode, create each provider key as a separate secret:
npx wrangler secret put OPENAI_API_KEY
npx wrangler secret put GROQ_API_KEY
```

The model and base URL may instead be configured as non-secret Worker variables in the Cloudflare dashboard. For a multi-provider chain, store each provider key as its own Worker secret and set `AI_FALLBACK_PROVIDERS_JSON` to a JSON array such as:

```json
[
  {"id":"gemini","api_key_binding":"GEMINI_API_KEY","base_url":"https://generativelanguage.googleapis.com/v1beta/openai","model":"gemini-3.5-flash-lite","max_tokens_field":"max_tokens","priority":10},
  {"id":"groq","api_key_binding":"GROQ_API_KEY","base_url":"https://api.groq.com/openai/v1","model":"openai/gpt-oss-20b","max_tokens_field":"max_tokens","priority":20}
]
```

Lower numeric priority is attempted first. `max_tokens_field` may be set to `max_completion_tokens` for providers that require the newer parameter; otherwise it defaults to `max_tokens`. Only providers with configured keys and valid HTTPS endpoints are considered. Use each provider's exact model name and API base URL. Providers must support the OpenAI Chat Completions request/response shape, including tool calling for full Imperator tool-loop continuity.

## Current limits — not yet complete

- No provider credentials or paid account are provisioned by this code change. Failover remains inactive until either the legacy single-provider settings or the prioritized provider-list variable plus at least one referenced provider secret are configured.
- This phase switches the model for the current inference call and preserves that call's supplied context. It does not yet create a durable cross-session execution snapshot or transfer a running task to another independent agent process.
- The adapter does not yet query provider quota, billing, tariffs, or remaining account balance. It uses failure-triggered failover and a manually prioritized provider list rather than predictive quota-based routing.
- The fallback receives the same tools as the primary call. A separate Deputy permission policy and role isolation are a later phase.
- The provider adapter assumes an OpenAI-compatible endpoint. Other provider protocols require dedicated adapters.
- A provider may not support every tool schema or token parameter identically; verify with the actual configured provider before enabling it in Production.

## Verification

Automated tests cover primary success, one-shot fallback, no configured fallback, HTTPS-only endpoint validation, and recovery from an unusable primary response. CI must pass the full Worker validation suite before merge or deployment.


## Free-tier presets

When `AI_FALLBACK_PROVIDERS_JSON` is not set, the Worker automatically detects these optional secrets and uses only providers whose key is present:

| Secret binding | Provider preset | Model |
|---|---|---|
| `GEMINI_API_KEY` | Google Gemini API | `gemini-3.5-flash-lite` |
| `GROQ_API_KEY` | GroqCloud | `openai/gpt-oss-20b` |
| `SAMBANOVA_API_KEY` | SambaNova | `gpt-oss-120b` |
| `OPENROUTER_API_KEY` | OpenRouter | `openrouter/free` |

No key is embedded in source code. Create a provider key in its official console and add it to the Cloudflare Worker as a secret with the exact binding name above. Free-tier eligibility, quotas, and model availability are controlled by the provider and can change; the adapter does not bypass provider limits. Without at least one configured provider secret, the Worker correctly reports that fallback is not configured.

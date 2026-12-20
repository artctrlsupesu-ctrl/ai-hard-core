# IMPERATOR — AI provider failover (phase 1)

## What is implemented

- Cloudflare Workers AI remains the primary provider and continues to use the existing `Imperator` binding.
- All six direct model execution call sites in `index.js` now go through `runAI` in `ai-orchestrator.js`.
- Each request attempts the primary provider once. If it throws, the binding is unavailable, or the response is unusable, the adapter tries a prioritized fallback chain. The chain is capped at two providers and each provider is attempted once.
- Each fallback uses an OpenAI-compatible `POST /chat/completions` endpoint. The preferred configuration is a JSON provider list with per-provider API-key binding names and numeric priorities; the original single-provider variables remain supported for compatibility.
- The same conversation messages and token limit are forwarded. Tools are filtered through an explicit Deputy allowlist before reaching a fallback provider; Workers-specific reasoning/template options are not sent.
- Each fallback call has a 12-second timeout. At most two fallback calls can occur, so the fallback portion is bounded. No recursive retry loop is used.
- On success or failure, a structured event is written to `CoreLogs` when D1 is available and to Worker logs. Error strings are length-limited and credential patterns are redacted.
- The next incoming request always tries the primary provider first. This provides automatic reversion when the primary is healthy again.

## Required Cloudflare configuration

The code intentionally does not contain API credentials. Configure these values as Worker secrets/variables in the Cloudflare environment that runs the Imperator Worker:

| Name | Type | Required | Purpose |
|---|---|---:|---|
| `AI_FALLBACK_API_KEY` | Secret | Legacy mode only | API key for the single-provider compatibility mode |
| `AI_FALLBACK_MODEL` | Variable | Yes | Exact model identifier supported by that provider |
| `AI_FALLBACK_BASE_URL` | Variable | No | HTTPS API base URL for the legacy single-provider mode; defaults to `https://api.openai.com/v1` |
| `AI_FALLBACK_PROVIDERS_JSON` | Variable | No | Prioritized JSON list of up to two OpenAI-compatible providers; takes precedence over legacy single-provider variables |
| `OPENAI_API_KEY` | Secret | Optional | Activates the first-priority OpenAI fallback when present |
| `GROQ_API_KEY` | Secret | Optional | Activates the second-priority Groq fallback when present |
| Other provider-specific bindings | Secrets | Optional | Any additional secret binding referenced by `api_key_binding` in the JSON list |

Example commands (run in the intended Cloudflare account/environment; do not put the key in Git):

```sh
npx wrangler secret put AI_FALLBACK_API_KEY
# For multi-provider mode, create each provider key as a separate secret:
npx wrangler secret put OPENAI_API_KEY
npx wrangler secret put GROQ_API_KEY
```

The active Worker configuration now predefines a two-provider chain in `wrangler.toml`: OpenAI `gpt-6-luna` at priority 10, then Groq `openai/gpt-oss-120b` at priority 20. This non-secret configuration is deployed with the Worker. A provider is activated only when its referenced secret exists. Add one or both secrets in the Cloudflare Worker environment; no API key is stored in Git. To change the provider list, edit the non-secret Worker variable or `wrangler.toml` and deploy after validation. The equivalent JSON is:

```json
[
  {"id":"openai","api_key_binding":"OPENAI_API_KEY","base_url":"https://api.openai.com/v1","model":"gpt-6-luna","max_tokens_field":"max_completion_tokens","priority":10},
  {"id":"groq","api_key_binding":"GROQ_API_KEY","base_url":"https://api.groq.com/openai/v1","model":"openai/gpt-oss-120b","max_tokens_field":"max_tokens","priority":20}
]
```

Lower numeric priority is attempted first. `max_tokens_field` may be set to `max_completion_tokens` for providers that require the newer parameter; otherwise it defaults to `max_tokens`. Only providers with configured keys and valid HTTPS endpoints are considered. Use each provider's exact model name and API base URL. Providers must support the OpenAI Chat Completions request/response shape, including tool calling for full Imperator tool-loop continuity.

## Current limits — not yet complete

- No provider credentials or paid account are provisioned by this code change. Failover remains inactive until either the legacy single-provider settings or the prioritized provider-list variable plus at least one referenced provider secret are configured.
- This phase switches the model for the current inference call and preserves that call's supplied context. It does not yet create a durable cross-session execution snapshot or transfer a running task to another independent agent process.
- The adapter does not yet query provider quota, billing, tariffs, or remaining account balance. It uses failure-triggered failover and a manually prioritized provider list rather than predictive quota-based routing.
- The fallback is explicitly marked as the Deputy. It can inspect repository files/status, read memory, create and run internal tasks, delegate read-only analysis, request approval, and open constrained code PRs. The Worker rejects tool calls outside the allowlist. It has no tool for merging PRs, deploying Production, changing secrets, or editing CI/CD, database schemas, or Worker configuration.
- The provider adapter assumes an OpenAI-compatible endpoint. Other provider protocols require dedicated adapters.
- A provider may not support every tool schema or token parameter identically; verify with the actual configured provider before enabling it in Production.

## Verification

Automated tests cover primary success, one-shot fallback, provider priority, bounded provider count, HTTPS-only endpoint validation, credential redaction, safe-tool filtering, and recovery from an unusable primary response. The current Code Watch run still reports Workers AI quota exhaustion (error 4006) when the daily neuron allocation is consumed. The fallback remains inactive until at least one provider secret is added. CI must pass the full Worker validation suite before merge or deployment.

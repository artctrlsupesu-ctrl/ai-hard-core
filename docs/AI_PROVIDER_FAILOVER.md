# IMPERATOR — AI provider failover (phase 1)

## What is implemented

- Cloudflare Workers AI remains the primary provider and continues to use the existing `Imperator` binding.
- All six direct model execution call sites in `index.js` now go through `runAI` in `ai-orchestrator.js`.
- Each request attempts the primary provider once. If it throws, the binding is unavailable, or the response is unusable, the adapter makes at most one fallback request.
- The fallback uses an OpenAI-compatible `POST /chat/completions` endpoint.
- The same messages, tools, tool choice, and token limit are forwarded. Workers-specific reasoning/template options are not sent to the fallback.
- Fallback calls have a 30-second timeout. No recursive retry loop is used.
- On success or failure, a structured event is written to `CoreLogs` when D1 is available and to Worker logs. Error strings are length-limited and credential patterns are redacted.
- The next incoming request always tries the primary provider first. This provides automatic reversion when the primary is healthy again.

## Required Cloudflare configuration

The code intentionally does not contain API credentials. Configure these values as Worker secrets/variables in the Cloudflare environment that runs the Imperator Worker:

| Name | Type | Required | Purpose |
|---|---|---:|---|
| `AI_FALLBACK_API_KEY` | Secret | Yes | API key for the chosen OpenAI-compatible provider |
| `AI_FALLBACK_MODEL` | Variable | Yes | Exact model identifier supported by that provider |
| `AI_FALLBACK_BASE_URL` | Variable | No | HTTPS API base URL; defaults to `https://api.openai.com/v1` |

Example commands (run in the intended Cloudflare account/environment; do not put the key in Git):

```sh
npx wrangler secret put AI_FALLBACK_API_KEY
npx wrangler secret put AI_FALLBACK_MODEL
npx wrangler secret put AI_FALLBACK_BASE_URL
```

The last two may instead be configured as non-secret Worker variables in the Cloudflare dashboard. Use the provider's exact model name and API base URL. The provider must support the OpenAI Chat Completions request/response shape, including tool calling for full Imperator tool-loop continuity.

## Current limits — not yet complete

- No provider credentials or paid account are provisioned by this code change. Failover remains inactive until the three settings above are configured.
- This phase switches the model for the current inference call and preserves that call's supplied context. It does not yet create a durable cross-session execution snapshot or transfer a running task to another independent agent process.
- The adapter does not yet query provider quota, billing, tariffs, or remaining account balance. It uses failure-triggered failover rather than predictive quota-based routing.
- The fallback receives the same tools as the primary call. A separate Deputy permission policy and role isolation are a later phase.
- The provider adapter assumes an OpenAI-compatible endpoint. Other provider protocols require dedicated adapters.
- A provider may not support every tool schema or token parameter identically; verify with the actual configured provider before enabling it in Production.

## Verification

Automated tests cover primary success, one-shot fallback, no configured fallback, HTTPS-only endpoint validation, and recovery from an unusable primary response. CI must pass the full Worker validation suite before merge or deployment.

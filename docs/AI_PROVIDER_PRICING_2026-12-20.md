# AI provider inventory and pricing snapshot — 2026-12-20

This is an initial shortlist for IMPERATOR, not an exhaustive audit of every provider or every model. Prices are USD per 1 million tokens unless stated otherwise. Verify the provider dashboard and current contract before enabling a paid fallback.

## Current primary

| Provider / model | Context | Input | Output | Limits / notes |
|---|---:|---:|---:|---|
| Cloudflare Workers AI — `@cf/zai-org/glm-4.7-flash` | 131,072 tokens | $0.0605 | $0.40 | Function calling, reasoning, multilingual; current code uses this as the primary model. |

Cloudflare Workers AI includes 10,000 Neurons/day on Free and Paid Workers plans. Usage above the free allocation on Workers Paid is $0.011 per 1,000 Neurons; daily allocation resets at 00:00 UTC. The model catalog expresses the model-specific price in token terms and neuron terms. The model remains available on Free according to Cloudflare's July 2026 model-access notice.

## Candidate independent fallback providers

| Provider / model | Context | Input | Output | Published limits / capabilities |
|---|---:|---:|---:|---|
| Groq — `openai/gpt-oss-120b` | 131,072 tokens | $0.33 | $0.71 | 65,536 max completion tokens; Developer tier lists 250K TPM and 1K RPM; model card lists tool use and reasoning. OpenAI-compatible endpoint: `https://api.groq.com/openai/v1`. |
| OpenAI — `gpt-6-luna` | 1.05M tokens | $0.10 | $0.50 | 128K max output tokens on the official API pricing page. |
| Anthropic — Claude Sonnet 5.5 | Provider-specific | $2.00 | $10.00 | Native Anthropic API; would require a dedicated adapter unless an OpenAI-compatible gateway is used. |

## Practical conclusions

1. Keep Workers AI GLM-4.7-Flash as primary for now: it is already wired into the Worker, supports tool calling, and has a low published token price.
2. Groq GPT-OSS 120B is a plausible independent emergency fallback because its model explicitly supports tool use and Groq exposes an OpenAI-compatible API. It costs more per token than the current primary.
3. OpenAI GPT-6 Luna has a lower published token price than Groq GPT-OSS 120B and a much larger context window. Its exact tool-call behavior and compatibility with the current Imperator tool schemas must be verified in a real account before selecting it as Deputy.
4. Claude Sonnet 5.5 is a higher-cost option; it should not be the first cost-optimized fallback without a dedicated Anthropic adapter and a reason to pay the premium.
5. A pricing table is not a quota monitor. The current adapter detects request failure and falls back; it does not query provider billing balances, live quota, rate-limit headers, or remaining credits. These require separate authenticated integrations and provider-specific policy.
6. Provider price alone is not a quality ranking. Before production selection, run the same tool-calling benchmark and context-retention tests across candidate models, then compare latency, failure rate, token cost, and tool-call correctness.

## Source links

- Cloudflare GLM-4.7-Flash model card: https://developers.cloudflare.com/workers-ai/models/glm-4.7-flash/
- Cloudflare Workers AI pricing: https://developers.cloudflare.com/workers-ai/platform/pricing/
- Cloudflare Workers AI model access / paid plan notice: https://developers.cloudflare.com/changelog/post/2026-07-28-models-require-workers-paid/
- Groq supported models, pricing, context and rate limits: https://console.groq.com/docs/models
- Groq GPT-OSS 120B model card: https://console.groq.com/docs/model/openai/gpt-oss-120b
- OpenAI API pricing: https://developers.openai.com/api/docs/pricing
- Anthropic API pricing: https://platform.claude.com/docs/en/about-claude/pricing

## Not yet verified

- No provider API key was added to Cloudflare.
- No paid provider account or billing method was created.
- No live model request was made against Groq, OpenAI, or Anthropic.
- No live rate-limit/quota headers or billing balance were queried.
- No provider was selected as the production Deputy.

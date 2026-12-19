# Imperator production deployment — 2026-12-19

Worker source branch: `feat/imperator-ai-worker-team`

Source commit: `eac381bf568b4cd2c36805ed587211a9f012240e`

Changes:
- Route Telegram `Play`, `/play`, and `Грати` to the VOID Mini App.
- Normalize legacy D1 agent model labels to the configured Workers AI model.
- Fail clearly for private GitHub reads when the Worker secret `GITHUB_TOKEN` is absent; never issue anonymous requests to the private repository.

Validation before deployment:
- Worker syntax check: passed.
- Wrangler dry-run: passed.
- Worker tests: 40/40 passed.
- Cloudflare Pages preview: passed.

Deployment requires the existing Cloudflare production credentials. GitHub repository access remains blocked until the Worker secret `GITHUB_TOKEN` is configured with Contents: Read access to this private repository.

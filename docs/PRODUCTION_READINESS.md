# Production readiness runbook

This document describes the controlled release path for AI HARD CORE and the frozen VOID 1.0.0 baseline.

## Release boundaries

- `main` is not changed by this workflow.
- `release/void-v1.0.0-baseline` is the frozen VOID 1.0.0 source. Do not develop gameplay or visual changes on this branch.
- `feat/void-game-expansion` contains the Worker, Imperator, API, multiplayer service integration, tests, and release workflows.
- Do not deploy or merge automatically. A repository owner must review the pull request and explicitly authorize production release.

## Required GitHub Actions secret

Create or rotate the repository Actions secret `CLOUDFLARE_API_TOKEN`. Do not paste the token into chat, commits, workflow files, or logs.

The token must be scoped to the Cloudflare account used by this project and include:
- Cloudflare Pages: Edit (or the equivalent Pages write permission).
- Workers Scripts: Edit for the Worker deployment workflow.
- Account access for the intended Cloudflare account.

The previous Pages deployment failed with Cloudflare API authentication error 10000 on the Pages projects endpoint. A successful Wrangler identity lookup alone does not prove Pages write permission.

## Required Worker configuration

Confirm these bindings/secrets in the intended production Worker:
- D1 binding `Allcore_Baza_dannih`.
- Workers AI binding `Imperator`.
- Durable Object binding `GAME_ROOMS` and its migration for `GameRoom`.
- Secret `CORE_ACCESS_KEY`.
- Bot token secret `CosmosAsterionBot` or `TELEGRAM_BOT_TOKEN`.
- Secret `IMPERATOR_OWNER_TELEGRAM_ID` containing the owner's numeric Telegram ID.

Never record secret values in this file or in Git.

## Security hardening applied

- Telegram webhook management routes (`/telegram/status` and `/telegram/setup`) require the `Authorization: Bearer CORE_ACCESS_KEY` header. The webhook receiver remains protected by Telegram's secret-token header.
- Public health output reports whether Telegram, owner identity, and multiplayer configuration are present without returning secret values. Core health and full release readiness are separate signals.
- Restricted ordinary Telegram bot chat messages to `IMPERATOR_OWNER_TELEGRAM_ID`; public `/start` and `/help` remain available, while non-owner messages cannot reach D1 or Workers AI through the Imperator command channel.

## Pre-release checks

1. Review PR #7 and confirm the head branch is `feat/void-game-expansion`.
2. Require the Worker validation workflow to pass: syntax check, Wrangler dry-run, and all regression tests.
3. Confirm the frozen baseline branch still points to its reviewed commit. Do not merge feature work into it.
4. After the reviewed Worker code is released, run the Telegram webhook setup with the optional Imperator smoke test enabled.
5. Check `GET /health`. The core status only confirms D1 + Workers AI; inspect `capabilities` and `release_readiness` separately for Telegram bot token, owner identity, and multiplayer configuration.
6. Publish the frozen VOID 1.0.0 source using the dedicated manual Pages workflow.
7. Test with two distinct Telegram accounts: owner-only Imperator controls, normal player access, multiplayer room connection, reconnect, profile persistence, and leaderboard.
8. Verify logs and D1 records. Do not announce launch until the two-account smoke test succeeds.

## Manual workflow availability

GitHub's `workflow_dispatch` workflows are manually runnable only when the workflow file exists on the repository's default branch. The new release workflow is currently on the feature branch and is preparatory until the PR is reviewed and the workflow is made available on the default branch.

## Rollback

- Worker rollback: redeploy the last known-good Worker version from Cloudflare's deployment history.
- Pages rollback: redeploy the last known-good Pages deployment from Cloudflare Pages deployment history.
- Never overwrite the frozen `release/void-v1.0.0-baseline` branch to roll forward or back.

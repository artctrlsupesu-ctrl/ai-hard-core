# Imperator scheduled repository bridge

The repository inbox is polled by the existing Cloudflare Worker. GitHub Actions runners are not part of this path.

## Flow

1. The Worker Cron Trigger runs once per minute.
2. It reads `imperator/inbox/*.md` from `feat/asterion-live-arena`.
3. On its first run, it records the existing inbox files as a baseline and does not execute old tasks.
4. New or revised inbox files are eligible only when the latest GitHub commit for that file was authored by `artctrlsupesu-ctrl`.
5. The bridge sends one task per run to the existing authenticated `/chat` endpoint.
6. A Markdown report is committed to `imperator/outbox/`. The filename includes the source blob SHA so retries do not overwrite earlier reports.

## Required Worker configuration

The existing `ai-hard-core` Worker must have:

- `GITHUB_TOKEN`: fine-grained token with Contents read/write access to `artctrlsupesu-ctrl/ai-hard-core`.
- `CORE_ACCESS_KEY`: the same secret already used to authenticate the private `/chat` endpoint.
- `Allcore_Baza_dannih`: existing D1 binding.

The Cron Trigger is declared in `wrangler.jsonc` as `* * * * *`.

The Cloudflare API token used by the existing `Configure Worker GitHub integration` workflow must be authorized to write Worker secrets. Cloudflare documents `Workers Scripts Write` (or a broader Workers Editor/Admin role) for the Worker secret endpoint. The previous configuration run reached the secret-upload step but Cloudflare returned `No access to the specified resource`; the token scope and selected account must be checked before activation.

## Safety and retry behavior

- Only Markdown files in the inbox are considered.
- Only owner-authored file commits are executed.
- Existing inbox files are baselined on first run; they are not replayed automatically.
- One task is processed per minute.
- A D1 lease prevents overlapping runs.
- Failed tasks are retried up to three times; stale processing leases are recovered.
- The bridge does not merge pull requests, change production branches, or deploy the Worker.
- The old push-triggered GitHub Actions bridge is removed so an inbox commit no longer depends on a hosted runner.

## Activation

The code and Cron Trigger take effect only after this branch is merged into the active Worker branch and the Worker is deployed with the two existing secrets. Deployment and secret presence must be verified in Cloudflare; a GitHub commit alone is not proof of activation.

# Imperator task inbox

This folder is the repository-based task handoff area.

## Submit a task

1. Create a new Markdown file in `imperator/inbox/`, for example `imperator/inbox/asterion-balance-audit.md`.
2. Write one clear task, context, constraints, and expected result.
3. Commit and push the file to `feat/asterion-live-arena` (or the bridge branch while testing).
4. GitHub Actions sends the task to the configured Imperator Worker.
5. The response is committed to `imperator/outbox/<task-name>.md`.

Do not put passwords, API keys, access tokens, or other secrets in task files.

## Important current limitation

The currently deployed Worker `/chat` endpoint uses its Workers AI binding to produce an analytical text response. It does not currently expose the repository-editing/tool-execution loop through this endpoint. Therefore an outbox response is an analysis/report, not proof that code was changed or deployed.

A follow-up Worker integration must connect this inbox to the actual Imperator tool executor and return verified tool results before tasks can autonomously modify code.

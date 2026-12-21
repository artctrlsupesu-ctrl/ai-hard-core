# Imperator task inbox

This folder is the repository-based task handoff area.

## Submit a task

1. Create a new Markdown file in `imperator/inbox/`, for example `imperator/inbox/asterion-balance-audit.md`.
2. Describe the task, relevant context, constraints, and expected deliverable. Keep it under 3,900 characters.
3. Commit and push the file to `feat/asterion-live-arena`.
4. GitHub Actions sends the task text to the protected Worker `/chat` endpoint, along with a short-lived GitHub Actions token in `X-Imperator-GitHub-Token`.
5. The Imperator tool loop can use the repository tools available to the Worker. Its answer and execution metadata are committed to `imperator/outbox/<task-name>.md`.

## Safety

- Only pushes made by the repository owner account are processed.
- The Worker access key is read from the repository Actions secret `CORE_ACCESS_KEY`.
- GitHub token is passed only for the request; never put credentials in task files.
- Review Imperator's outbox report and code diffs before merging or deploying changes.
- A report is not proof of deployment; verify production separately.

## Operational prerequisites

- The workflow must be merged into `feat/asterion-live-arena`.
- Cloudflare Worker production must be deployed from the matching code revision.
- Repository Settings → Secrets and variables → Actions must contain `CORE_ACCESS_KEY`, matching the Worker secret. Never paste the value into chat or commit it.

# AI Team Bridge — Asterion

## Roles

- **GPT-6 (ChatGPT):** product/technical architecture, task breakdown, review of proposed changes, acceptance criteria.
- **Claude:** independent code reviewer and implementation assistant through its GitHub repository connection. On a Free web account, this is a human-mediated handoff; it is not a background API service.
- **Imperator:** runtime coordinator inside the Cloudflare Worker; delegates to its configured agents and tools, records execution in D1, and reports verifiable outcomes.
- **GitHub repository:** shared source of truth for code, task briefs, review reports, and proposed patches.

## Current operating mode (no additional paid API)

1. GPT-6 or the owner creates a Markdown task in `imperator/inbox/` or a review brief in `ai-team/inbox/`.
2. The owner opens the task in Claude with the repository connected and asks Claude to inspect the exact branch and return a report or a patch proposal. Claude must not claim it committed changes unless GitHub shows the commit.
3. Imperator tasks are submitted through the existing `.github/workflows/imperator-bridge.yml` workflow. The workflow calls the protected Worker endpoint and writes the response to `imperator/outbox/`.
4. GPT-6 reviews reports and diffs, defines acceptance criteria, and checks test/deployment evidence.
5. Only reviewed changes are merged or deployed. A green workflow or a written report alone is not proof that production changed.

## Important limitations

- ChatGPT's GitHub connection is available to GPT-6 in this conversation; it does not expose a persistent GPT-6 process or a reusable API key to the Worker.
- Claude's browser chat is not callable by the Worker. Automatic Claude invocation requires an Anthropic API key and a dedicated Anthropic Messages API adapter; do not treat the existing OpenAI-compatible fallback as a native Claude adapter.
- ChatGPT subscriptions and Claude web subscriptions do not include API credits by default.
- The current Imperator inbox workflow depends on GitHub Actions runners. If a runner is unavailable, the inbox file remains a valid task brief, but automated processing has not happened.

## Required report format

Every agent must distinguish:
- **Verified:** observed in the exact branch/file/log/test.
- **Inferred:** plausible but not directly verified.
- **Blocked:** requires credentials, service access, or an owner action.
- **Changed:** exact file paths and commit SHA.
- **Not done:** work not performed.

Never paste secrets, tokens, passwords, or private user data into task files or reports.

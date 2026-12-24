# Imperator task: verify AI team bridge readiness

Branch: `feat/asterion-live-arena`

Read `docs/AI_TEAM_BRIDGE.md`, `.github/workflows/imperator-bridge.yml`, and the current Worker integration relevant to `/chat`.

## Objective
Report the actual state of the GPT-6 / Claude / Imperator collaboration handoff. Do not modify application code, secrets, Cloudflare settings, production, or deploy anything.

## Verify
1. Whether this inbox task was received by the Worker and whether agent/tool execution actually occurred.
2. Whether the repository inbox workflow is enabled and whether its latest run reached a runner, executed steps, called the Worker, and wrote an outbox report. If GitHub Actions cannot run, state the exact observed blocker.
3. Whether Imperator can read/write repository files through its current request-scoped GitHub token.
4. Which safe, no-cost manual steps are required for Claude Free to review this same branch and return a report/patch proposal.
5. What exact missing credential or code adapter would be required for automatic Claude API invocation. Do not request or expose secret values.

## Output
Return a concise Ukrainian report with sections: VERIFIED, BLOCKED, READY NOW, NEXT ACTION. Include exact file paths, run IDs, and commit SHAs where available. Do not claim a task was executed merely because this file exists.
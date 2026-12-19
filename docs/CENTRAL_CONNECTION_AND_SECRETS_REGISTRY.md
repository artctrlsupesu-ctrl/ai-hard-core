# CENTRAL CONNECTION & SECRETS REGISTRY
## AI HARD CORE / IMPERATOR

**Purpose:** the single operational reference for credentials, permissions, integrations, ownership, synchronization, and automated connection checks.

## 1. Security model

- Secret values MUST NOT be committed to source code, documentation, workflow output, issue comments, Telegram, or chat.
- Secret values live only in GitHub Actions Secrets or Cloudflare Worker Secrets.
- This registry records names, owners, purposes, scopes, consumers, and verification procedures; it is not a secret store.
- Imperator may use only credentials explicitly provisioned to the Worker runtime.
- ChatGPT does not inherit access to GitHub or Cloudflare secrets. It can use only the connected tools and permissions explicitly available in its session.
- Every integration check must report status and a safe diagnostic, never a credential value.
- Do not rotate, revoke, or overwrite a production credential until all consumers and recovery steps have been verified.

## 2. Credential registry

| Name | Authoritative storage | Runtime / consumer | Purpose | Verification |
|---|---|---|---|---|
| `CLOUDFLARE_ACCOUNT_ID` | GitHub Actions Secret | Wrangler deployment and secret-sync workflows | Identifies the Cloudflare account | Non-empty; account-scoped API calls |
| `CLOUDFLARE_API_TOKEN` | GitHub Actions Secret | Wrangler and Cloudflare API checks | Deploy Worker, update Worker secrets, and deploy Pages | Token verify endpoint; Workers and Pages API permission checks; actual write/deploy workflow |
| `WORKER_GITHUB_TOKEN` | GitHub Actions Secret | Secret-sync workflow | Fine-grained GitHub access used by the Worker | Authenticated GitHub API request and repository access check |
| `GITHUB_TOKEN` | Cloudflare Worker Secret | Worker runtime (`env.GITHUB_TOKEN`) | GitHub API access for Imperator tools | Imperator `github_diagnostics` tool call |
| `CORE_ACCESS_KEY` | Cloudflare Worker Secret; GitHub Actions Secret when CI needs to call protected Worker endpoints | Worker authentication, Code Watch, protected automation | Authorizes internal requests to the Worker | Authenticated `/api/agents` request and post-deploy smoke test |

### Storage notes

- `CLOUDFLARE_ACCOUNT_ID` is an identifier, not a password, but is kept in Actions Secrets for consistent deployment configuration.
- The GitHub `WORKER_GITHUB_TOKEN` is copied to the Worker as `GITHUB_TOKEN` by the protected workflow. The value is never printed.
- `CORE_ACCESS_KEY` is currently a Worker runtime credential. The CI secret of the same name is optional for synchronization but required by workflows that call authenticated Worker endpoints. If it is absent from GitHub, the registry reports that gap and MUST NOT replace the existing Worker secret with an empty value.
- Do not assume that a GitHub secret exists merely because a Worker secret exists. Secret values cannot be read back from either platform.

## 3. Required permissions

### GitHub fine-grained token (`WORKER_GITHUB_TOKEN`)

Grant access only to repository `artctrlsupesu-ctrl/ai-hard-core`.

Minimum permissions for current Imperator tools:
- Metadata: Read
- Contents: Read and write (only because the approved patch tool creates feature branches/commits)
- Pull requests: Read and write (to open repair PRs)

Do not grant organization administration, Actions secrets access, workflow administration, or unrelated repository access unless a separately reviewed feature requires it. The token must have an expiry and an owner responsible for renewal.

### Cloudflare API token (`CLOUDFLARE_API_TOKEN`)

The same Actions token is used for Worker and Pages deployment. It therefore needs both:
- Workers Scripts: Edit, scoped to the `ai-hard-core` Worker or the smallest supported account scope.
- Cloudflare Pages: Edit/Write, scoped to the `void-agario` project or the smallest supported account scope.
- Account Resources: include only the account containing these resources.

A read-only API check cannot prove write access. The actual Wrangler secret update/deploy is the write-permission test. A failed write must be reported as a permission failure; do not repeatedly retry it.

## 4. Automated connection checks

The `Connection Registry Audit` workflow runs manually, on relevant pushes, on a schedule, and after a successful Worker deployment. It must:

1. Check required secret presence without printing values.
2. Verify the Cloudflare API token is active.
3. Check Cloudflare access to the Worker and Pages project independently.
4. Verify `WORKER_GITHUB_TOKEN` can authenticate to GitHub and access this repository.
5. Synchronize `WORKER_GITHUB_TOKEN` to Worker secret `GITHUB_TOKEN` without logging its value.
6. Synchronize `CORE_ACCESS_KEY` only when its GitHub Actions secret is present; otherwise preserve the existing Worker secret and report the CI synchronization gap.
7. Verify Worker health and protected API authentication when the CI key is available.
8. Ask Imperator to run `github_diagnostics` and require evidence of an actual tool call.
9. Fail with the exact integration name and safe status when a check fails.
10. Re-run only after a permission or configuration change; never spin on a known permission failure.

## 5. Imperator responsibilities

Imperator must:
- understand each registered credential's purpose and authorized consumers;
- diagnose missing credentials, authentication failures, permission denials, and unavailable services separately;
- use the least-privilege identity available;
- create a tracked issue or repair plan when a human-controlled credential or permission change is required;
- perform only explicitly authorized, reversible configuration operations;
- verify each operation using a separate read/health check;
- never request, reveal, echo, store, or include secret values in generated patches, logs, Telegram messages, or reports.

Imperator must not claim that an integration works merely because a secret is present. It must require a successful authenticated request or tool execution.

## 6. Specialist permissions

| Role | Allowed responsibility | Explicit restriction |
|---|---|---|
| Programmer AI | Read integration code, tests, and configuration; propose narrow code changes | No credential access or secret rotation |
| System administrator | Inspect service health, deployment state, bindings, and safe configuration metadata | No unrestricted access to credential values |
| Auditor | Verify secret presence signals, permissions, workflow evidence, and policy compliance | Read-only; cannot rotate or revoke credentials |
| Imperator | Coordinate checks, assign specialists, and execute approved automation | No broad account administration; no unapproved credential changes |

Each specialist receives only the tools and data required for its task. Tool permissions are enforced by the runtime and platform, not merely by this document.

## 7. Rotation and recovery

- Rotation is a separate controlled operation, not part of routine health checks.
- Generate internal keys with a cryptographically secure generator and the exact format required by the consuming code.
- Update every dependent store through a protected workflow; never send the value through chat or Telegram.
- Validate the new credential before revoking the old one.
- For `CORE_ACCESS_KEY`, account for Code Watch, deployment smoke tests, Telegram setup, internal Worker calls, and any other bearer-authenticated clients.
- For Cloudflare and GitHub tokens, use tokens issued by their respective platforms; random strings are not valid substitutes.
- On failure, preserve the last known working production credential and stop the rotation.

## 8. Current known configuration gaps

This section is a status snapshot, not a statement that all integrations are healthy:
- The Worker runtime has a `CORE_ACCESS_KEY`; the corresponding GitHub Actions secret was not present in the latest inspected configuration. Protected CI checks therefore need that secret to be provisioned before they can authenticate to the Worker.
- The current Cloudflare token previously failed a Worker secret write with `No access to the specified resource`. The registry audit must separately test Workers and Pages permissions; Pages deployment success alone does not prove Worker access.
- The GitHub token secret is provisioned as `WORKER_GITHUB_TOKEN`; the registry workflow verifies its live repository access before synchronizing it to the Worker.

## 9. Success criteria

The registry is operational only when the audit workflow proves:
- all required secret-presence checks pass;
- Cloudflare Worker and Pages permissions are independently confirmed;
- GitHub token authentication and repository access succeed;
- Worker health and authenticated API checks succeed;
- Imperator performs a real GitHub diagnostic tool call;
- no secret value appears in logs, artifacts, issues, or messages.

**This document is the central configuration and policy reference. It is never a secret vault.**

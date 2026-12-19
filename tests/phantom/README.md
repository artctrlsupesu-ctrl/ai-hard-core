# AI HARD CORE — Phantom Lab

Phantom Lab is a local, deterministic integration-test environment for the Worker.
It replaces Cloudflare D1, Workers AI, Durable Objects, and Telegram Bot API with
in-memory test doubles. It is intentionally incapable of reaching production
Cloudflare resources or sending messages to real Telegram users.

## Run

Requires Node.js 22:

```sh
node --test tests/phantom/*.test.mjs
```

Launch the interactive local Telegram-like console (synthetic owner and fake Bot API only):

```sh
node tests/phantom/telegram-simulator.mjs
```

Type `/start`, `/help`, or an ordinary message for Imperator. Type `/exit` to stop.
This is a local simulator, not a real Telegram bot account.

Run the full repository suite as usual:

```sh
node --test
```

## Isolation guarantees

- Uses the `phantom.local` host in test requests.
- Uses synthetic Telegram IDs and a synthetic bot token.
- Uses an in-memory D1 substitute; no real database binding is loaded.
- Uses deterministic Workers AI responses; no model request is sent.
- Uses a fake Telegram Bot API and blocks every other outbound network request
  during the test; restores the original fetch implementation afterward.
- Uses an in-memory Durable Object namespace.
- Never reads repository secrets or Cloudflare credentials.
- Does not change `game-room.js`, Mini App assets, or the frozen VOID 1.0.0 baseline.

## Current coverage

- Core readiness and capability reporting.
- Authentication gates for Telegram webhook status/setup.
- Signed Telegram Mini App owner identity, including rejection of non-owner access to the private Imperator chat.
- Player room-ticket signing and room binding.
- Safe Telegram webhook setup against the fake Bot API.
- Task execution truthfulness when no tool was actually called.
- Protection against silently re-running a task that is already marked running, including two concurrent attempts to claim the same task.
- Telegram webhook update deduplication: a replay cannot invoke Imperator a second time; completed replies can be replayed from stored state, including after a simulated Telegram delivery failure.

## Extension rules

Add a regression test before changing a behavior. Keep all test identities and
secrets synthetic. Do not add a deployment command or production URL to this lab.
Any test requiring real Telegram, Cloudflare, D1, or Workers AI access belongs in
a separately approved staging smoke-test workflow, never in Phantom Lab.

## Known lifecycle gap

A task can remain in `running` if the Worker process is interrupted after the atomic claim and before the completion/failure update. Current behavior correctly refuses a duplicate execution (HTTP 409), but there is no lease/heartbeat or owner-controlled stale-task recovery yet. Phantom Lab preserves this as an explicit regression test. Do not auto-reset stale tasks until a durable lease/attempt model and migration are designed and reviewed.

## Telegram webhook replay protection

The Worker now stores Telegram update IDs in a dedicated `TelegramProcessedUpdates` table. A unique primary key provides an atomic claim, completed responses are persisted for safe replay, failed attempts can be retried, and processing claims are never stolen automatically. Completion/failure writes are conditional on the row still being in `processing`, so a delivery error cannot downgrade a completed AI execution and trigger it again.

This reduces duplicate AI execution from Telegram webhook retries. It does not promise exactly-once delivery to Telegram: sending a reply can still be retried, and external side effects must continue to use explicit approval/idempotency at their own boundary. A Worker crash can leave a row in `processing`; automatic time-based takeover is intentionally disabled because a long-running live Worker has no heartbeat and must not be executed twice. Recovery of a stranded row must be an explicit, audited owner operation after confirming the original execution is no longer active.


## Coverage boundary

This branch exercises the Worker game API and the actual `GameRoom` server logic with a simulated WebSocket runtime. It does not render or automate the browser Mini App itself. Browser UI assets, canvas rendering, touch controls, and Telegram WebView behavior need a separate browser-level harness and the complete Mini App asset bundle. Do not report those UI checks as passed based on the server-side tests.

# VOID owner-only Imperator access

The Mini App hides the Imperator entry by default and reveals it only after the
Worker validates Telegram WebApp initData and confirms the Telegram user ID
against the Worker secret `IMPERATOR_OWNER_TELEGRAM_ID`.

The Worker independently enforces the same owner check on `POST /telegram/chat`.
Hiding a button is not treated as an authorization boundary.

## Required production configuration

Set the Cloudflare Worker secret `IMPERATOR_OWNER_TELEGRAM_ID` to the numeric
Telegram user ID of the game owner. Do not use a username: usernames can change.
Keep the value private and never put it in Mini App HTML or source control.

Until this secret is configured, the Imperator entry stays hidden and Imperator
chat requests are denied to everyone (fail closed).

The game-room ticket endpoint separately validates Telegram initData and signs
short-lived room tickets with the existing `CORE_ACCESS_KEY` Worker secret.
The Durable Object binding and SQLite class migration are declared in
`wrangler.jsonc`.

## Release gate

Before production deployment:
- configure `IMPERATOR_OWNER_TELEGRAM_ID` in Cloudflare Worker secrets;
- confirm the owner sees the Imperator entry;
- confirm a second Telegram account does not see it;
- confirm a non-owner POST to `/telegram/chat` receives HTTP 403;
- complete multiplayer client integration and test two real Telegram accounts.

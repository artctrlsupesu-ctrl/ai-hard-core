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


## Owner secret setup helper

A GitHub Actions workflow named **Configure Imperator Owner** is included at
`.github/workflows/configure-imperator-owner.yml`. Run it manually with the
numeric Telegram ID in the `owner_telegram_id` input. It validates the value
and writes it to Cloudflare as `IMPERATOR_OWNER_TELEGRAM_ID`; the ID is not
committed to source code. The workflow requires the existing GitHub Actions
secret `CLOUDFLARE_API_TOKEN`.

## VOID multiplayer and rewards

The Mini App now has separate Solo and Multiplayer entry paths. Multiplayer
uses Telegram-authenticated, short-lived room tickets and a Durable Object
WebSocket room. The server computes movement from direction inputs, handles
pellet collisions, and calculates mass; clients do not submit pellet IDs or
mass rewards. Rooms support up to 32 connected players.

Server-earned pellets add 1 XP and 2 coins per pellet to the D1-backed
`VoidPlayerProfiles` record. The Mini App reads the authenticated profile and
updates the reward display as the server reports new rewards.

This is a multiplayer foundation, not a production release. Before enabling it,
run CI, deploy the Durable Object migration, configure the owner secret, and
test two separate Telegram accounts in the same room.


## Multiplayer stability and presentation

Room mutations (ticketed joins and movement messages) are serialized inside each
Durable Object so simultaneous clients cannot collect the same pellet or bypass
the room-capacity/duplicate-session checks through overlapping asynchronous work.
State snapshots are throttled to at most 20 per second per room. Pellet arrays are
sent only when the pellet field changes, rather than on every movement update.
The Mini App interpolates remote player positions and displays a room minimap
with the local pilot and connected players.

The Durable Object uses the Hibernation WebSocket API and connection attachments
for player state. No periodic timer is installed, allowing idle rooms to hibernate.

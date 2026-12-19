# VOID — Cosmic Agar.io Mini App

Telegram Mini App for the VOID space-cell arena game. Current development release: **1.0.3**.

## Included
- Versioned release policy: `1.0.0` is frozen forever; patch versions advance `1.0.1` … `1.0.9`, then `1.1.0` … `1.1.9`, then `1.2.0`, and so on. Every change gets its own version; never overwrite the frozen `1.0.0` baseline.
- Ukrainian is the default interface language; English can be selected in Settings and is saved locally.
- Visible solo growth: each collected energy pellet adds 2.4 mass units, and ship radius scales with the square root of mass.
- Mass-conserving cell splitting, up to 16 cells, with a 9-second merge lock and automatic re-merge attraction.
- Cosmic Nova/Rift hazards that burst a sufficiently massive cell into four equal fragments without deleting its total mass.
- AI rivals also collect pellets and grow; eating requires at least an 18% mass advantage.
- Full-screen animated starfield, nebula backdrop, shooting stars and responsive VOID menu.
- Solo arena with collectible pellets, AI cells, growth, mouse steering and a floating touch joystick that appears wherever the player touches the playfield.
- Six active booster slots (magnet, shield, surge, double harvest, pulse and phase), with cooldowns and a small local prototype-credit economy.
- Landscape-orientation and fullscreen controls, plus left/right booster placement saved on the device.
- Optional, low-volume procedural ambient space drone generated locally with Web Audio; no external music track or copyrighted recording is loaded.
- Multiplayer rooms using Telegram-authenticated short-lived tickets and a Durable Object WebSocket endpoint.
- Server-authoritative movement, pellet collection and mass rewards; persistent D1-backed XP and coins.
- Multiplayer player interpolation, room occupancy HUD and minimap.
- Authenticated global leaderboard and persistent local interface settings.
- Owner-only Imperator entry: hidden by default and revealed only after the Worker verifies Telegram WebApp `initData`.
- Imperator chat routed through the Worker; browser code never receives `CORE_ACCESS_KEY` or the Telegram bot token.

## Cloudflare Pages
Create a Pages project connected to this repository:
- Production branch: `feat/void-space-miniapp` for initial preview, or the eventual release branch.
- Root directory: `miniapp`.
- Framework preset: None.
- Build command: leave empty.
- Build output directory: `.`.

The resulting Pages URL is the HTTPS URL to configure as the Telegram Mini App URL in BotFather.

## Worker secrets
The Worker must be deployed with these secrets:
- `TELEGRAM_BOT_TOKEN` (or the existing `CosmosAsterionBot` alias) — token from BotFather.
- `IMPERATOR_OWNER_TELEGRAM_ID` — the owner's numeric Telegram user ID; this is the server-enforced owner allowlist for Imperator.
- `CORE_ACCESS_KEY` — signs short-lived multiplayer tickets and protects internal APIs.
- The D1 binding, Workers AI binding and `GAME_ROOMS` Durable Object binding must also be deployed.

The Mini App sends Telegram's signed `initData` to:
`https://ai-hard-core.artctrlsupesu.workers.dev/telegram/chat`

The Worker validates Telegram's HMAC signature and freshness, then compares the authenticated Telegram user ID with `IMPERATOR_OWNER_TELEGRAM_ID` before invoking the Imperator tool loop. Non-owner requests receive HTTP 403.

## Release status and remaining checks
- The multiplayer client and Durable Object room implementation are present in the development branches; they are not considered production-ready until the Worker and SQLite migration are deployed and tested with two separate Telegram accounts.
- Configure `IMPERATOR_OWNER_TELEGRAM_ID` as a Worker secret before enabling owner-only Imperator access.
- The Pages source branch is `feat/void-space-miniapp`. A successful GitHub Actions run is required to publish it; a source commit alone does not update the public Pages site.
- BotFather's Mini App URL must point to the successfully published Pages URL.
- Do not treat the current Pages deployment as updated until the deployment workflow completes successfully.

## Current implementation scope

The Mini App includes Solo and Multiplayer modes. Multiplayer uses the Worker and `GameRoom` Durable Object; it is not live until the Worker deployment, Durable Object migration, Pages publication and two-account end-to-end test all succeed. The current public Pages deployment may still be an older build.


## VOID 1.0.3 Telegram entry integration
- The Worker `/start` command sends a Web App launch button in private chats. Configure `VOID_MINI_APP_URL` to the successfully published Pages URL before enabling the new client for all users.
- The start button does not grant access to the owner-only Imperator command channel.

## VOID 1.0.2 playable mechanics release
- Version 1.0.0 remains the frozen reference; this branch is the separate 1.0.2 work copy.
- The six boosters are currently Solo-only. Their costs are 8–18 local prototype credits; one credit is earned for every five collected pellets. Effects last 5–10 seconds (pulse has a 14-second cooldown). These are initial tuning values, not final multiplayer economy.
- The prototype wallet is stored in this browser's local storage. It is deliberately separate from the server-backed multiplayer coins until a secure server purchase/activation endpoint is implemented.
- Multiplayer retains its server-authoritative movement and coin rewards; the client disables Solo boosters in multiplayer to prevent client-side stat manipulation.
- The ambient track is synthesized locally at very low volume and only starts after the user enables it.
- Browser rendering and real Telegram WebView/touch testing still need a dedicated browser automation run and device verification. The new deterministic mass/split/hazard rules have unit tests; a full browser physics run and two-account multiplayer test are still required.

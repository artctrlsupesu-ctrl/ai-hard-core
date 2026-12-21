# VOID — Cosmic Agar.io Mini App

Telegram Mini App prototype for the VOID space Agar.io game.

## Included
- Full-screen animated starfield, nebula backdrop, shooting stars and responsive VOID menu.
- Multiplayer-only arena with two fixed rooms, collectible pellets, growth and an always-visible mobile virtual joystick during active play.
- Touch movement by holding the joystick or pressing and holding anywhere on the arena in the desired direction; desktop movement follows the pointer.
- Split, eject-mass and boost controls are grouped on the right side of the arena.
- Multiplayer rooms using Telegram-authenticated short-lived tickets and a Durable Object WebSocket endpoint.
- Server-authoritative movement, pellet collection and mass rewards; persistent D1-backed XP and coins.
- Multiplayer player interpolation, five-minute server-authoritative rounds, room occupancy HUD and minimap.
- Adaptive server-side AI pilots: automatically enabled for one real player, removed at two or more; owner can manually enable them at any time.
- Authenticated global leaderboard and persistent local interface settings.
- Owner-only Imperator entry: hidden by default and revealed only after the Worker verifies Telegram WebApp `initData`.
- Imperator chat routed through the Worker; browser code never receives `CORE_ACCESS_KEY` or the Telegram bot token.
- Owner preferences for tone, response length, project ideas, web-sourced ideas and specialist visibility; improvement requests use an approval-first phantom proposal flow.
- Coin shop boosters are consumable from inventory; the speed booster, pellet magnet, efficient eject and next-round mass kits are applied server-side.
- The manual dash has a server-authoritative 100-point stamina reserve: it drains while held and regenerates after release; the arena HUD shows the current charge.
- A resource workshop crafts all five consumable boosters from biomass, alloy and energy. Round settlement grants bounded resources from measured activity, with idempotent claims.
- Arena events are surfaced in the HUD with a live countdown. Gravity anomalies, meteor warning/impact zones, the hunter drone, and space-darkness visibility are rendered in the arena; active booster timers are visible during play.
- Cosmetic items in all four equipment slots can be equipped from inventory; cosmetic purchases also expose Telegram Stars checkout and purchase restoration.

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
- `TELEGRAM_BOT_TOKEN` — token from BotFather.
- `TELEGRAM_ALLOWED_USER_ID` — the owner's numeric Telegram user ID.
- Existing `CORE_ACCESS_KEY`, D1 binding and Workers AI binding remain required for the core.

The Mini App sends Telegram's signed `initData` to:
`https://ai-hard-core.artctrlsupesu.workers.dev/telegram/chat`

The Worker validates Telegram's HMAC signature, freshness and owner ID before invoking the existing Imperator tool loop.

## Release status and remaining checks
- The Worker is deployed to Cloudflare production. Automated smoke tests verify health, guest-ticket issuance, Durable Object WebSocket handshake and authoritative player movement from a WebSocket `move` input.
- The Pages client is deployed to `https://void-agario.pages.dev/`; the latest verified deployment includes the visible joystick and direct touch-to-move fallback.
- Full multiplayer acceptance is still pending: test with two separate real Telegram accounts/devices, verify player-to-player movement, collision/eating, round completion, resource grants, booster crafting, and persistence. A single guest smoke test is not a substitute for that acceptance test.
- Configure `IMPERATOR_OWNER_TELEGRAM_ID` as a Worker secret before enabling owner-only Imperator access.
- The Pages source branch is `feat/void-space-miniapp`. A successful GitHub Actions run is required to publish it; a source commit alone does not update the public Pages site.
- BotFather's Mini App URL must point to the successfully published Pages URL.
- Do not treat the current Pages deployment as updated until the deployment workflow completes successfully.

<!-- Cloudflare Pages production deployment trigger: 2026-12-21 -->

Release source: `feat/void-space-miniapp`. The app is a multiplayer-only Agar.io-style game with five-minute rounds; server AI pilots adapt to the number of real users.

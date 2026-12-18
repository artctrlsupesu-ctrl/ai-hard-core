# VOID — Cosmic Agar.io Mini App

Telegram Mini App prototype for the VOID space Agar.io game.

## Included
- Full-screen animated starfield, nebula-style backdrop and shooting stars.
- VOID loading screen and four-section main menu.
- Playable single-player arena prototype with pellets, AI cells, growth and touch/mouse steering.
- Settings and local prototype leaderboard.
- Development room with Imperator and the five AI workers.
- Server-side Telegram Web App `initData` verification before chat access. The browser never receives `CORE_ACCESS_KEY` or the Telegram bot token.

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

## Current prototype limitations
- Arena is local single-player with simulated bot cells; network multiplayer and global leaderboard are not implemented yet.
- Telegram chat requires the Worker update and the two Telegram secrets above to be deployed.
- No production deployment, PR merge, or BotFather configuration is performed by this repository change.

<!-- Cloudflare Pages production deployment trigger: 2026-12-19 -->

Release source: `feat/void-space-miniapp`. The app is a local single-player Agar.io-style game; network multiplayer is not enabled.

# VOID game changelog

## 1.0.006 — Unified solo and multiplayer balance
- Applied the same size-scaled mass upkeep curve in server-authoritative multiplayer: 500 mass loses 1/s, 1,000 loses 4/s, and 10,000 loses 50/s; the 32-mass starter reserve is protected.
- Matched multiplayer pellet gain to 1.2 mass and reduced the shared pellet field to 220.
- Matched booster prices, durations, and pulse limit to Solo; purchases and effects are validated server-side.
- Matched starting credits and the one-credit-per-five-pellets reward rate across Solo and multiplayer.
- Added server-authoritative magnet, harvest, surge, shield, phase, and pulse effects, plus player-eating and defensive interactions.
- Preserved the frozen original `game-room.js`; the 1.0.006 Worker imports a separate `game-room-1.0.006.js` release file.
- Updated the Telegram launch target to the 1.0.006 Pages preview.


## 1.0.4 — Mobile performance pass
- Capped canvas rendering density at 1.5× device pixel ratio to reduce GPU fill and memory pressure on phones.
- Reduced solo arena pellets from 620 to 320 and bots from 12 to 6.
- Recalculated bot pellet targets every 10 simulation frames instead of scanning the full pellet set every frame.
- Limited pellet and grid drawing to the visible camera area and removed per-pellet canvas glow filters.
- Paused starfield drawing while the game is active; the background remains available in menus.
- Pointed the Telegram `/start` fallback to the 1.0.4 branch preview so bot testing opens the optimized build.
- Preserved gameplay rules, mass progression, controls, and the frozen 1.0.0 baseline.


## 1.0.3 — Public Telegram launch entry
- Added a public `/start` experience with a dedicated **🚀 ГРАТИ У VOID** Telegram Mini App button for private chats.
- The game URL is configurable with the Worker `VOID_MINI_APP_URL` environment variable; it falls back to the existing public Pages address.
- Kept Imperator's command channel private and owner-only; public game access does not grant access to administrative AI controls.
- Group `/start` messages receive a safe text response without a private-chat-only Web App button.

## 1.0.2 — Playable mechanics and bilingual interface
- Fixed solo movement input so the ship stops when touch input is released; no idle drift.
- Made energy pickup progression visible: +2.4 mass per pellet, with ship radius derived from mass.
- Added mass-conserving split cells, up to 16 cells, and a 9-second merge lock with regrouping attraction.
- Added Nova/Rift cosmic hazards that burst large cells into four equal fragments while conserving total mass.
- Added AI rival pellet collection and growth; eating requires an 18% mass advantage. A consumed cell transfers its mass to the rival; other split cells survive, and temporary effects reset between rounds.
- Added Ukrainian-default / English-selectable interface and local language persistence.
- Kept all new cell/hazard mechanics in Solo mode; multiplayer remains server-authoritative and unchanged.

## 1.0.1 — Mobile controls and prototype boosters
- Added floating touch joystick, landscape/fullscreen controls, left/right booster placement and optional procedural ambient audio.
- Added six Solo-only prototype boosters and local prototype credits.

## 1.0.0 — Frozen baseline
- Original playable VOID baseline. This version is immutable and must never be overwritten.

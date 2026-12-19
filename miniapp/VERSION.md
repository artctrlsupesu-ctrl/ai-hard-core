# VOID — version baseline

## First game version: 1.0.0

This is the first complete game version selected by the creator as the VOID 1.0.0 baseline, based on the development snapshot from 2026-12-19.

### Approved visual direction
- Deep-space background with blue/purple nebula atmosphere.
- Glowing player cells and collectible energy particles.
- Compact HUD with mass, XP/coins, room status and minimap.
- Mobile virtual joystick.
- SPLIT and BOOST touch controls.
- Dark glass-style menus and panels.

The generated concept image is the approved visual reference, not a screenshot of the running application.

### Features represented in the source snapshot
- Solo arena with collectible pellets and AI cells.
- Multiplayer room client flow using Telegram WebApp authentication and WebSocket tickets.
- XP/coin profile display and leaderboard client.
- Mobile joystick and BOOST/SPLIT controls.
- Owner-only Imperator entry, gated by the Worker owner-check endpoint.
- Imperator command panel with five specialist roles.

### Technical verification status
- Source snapshot preserved on branch release/void-v1.0.0-baseline.
- Latest known CI on the source snapshot: 47 tests passed.
- This is the creator-designated game version 1.0.0 baseline; production publication and live multiplayer verification are separate outstanding deployment tasks.
- Worker deployment, Pages publication, production owner-secret configuration, and two-account multiplayer verification remain outstanding.

## Versioning policy
Keep version 1.0.0 as an immutable baseline. Future development must branch from it and preserve prior milestones.

Use semantic versioning:
- 1.0.1, 1.0.2, ... — backward-compatible fixes.
- 1.1.0, 1.2.0, ... — backward-compatible features and improvements.
- 2.0.0 — a major release with significant changes or compatibility breaks.

Never overwrite the 1.0.0 baseline when advancing the game.
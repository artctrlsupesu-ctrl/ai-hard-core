# VOID — version baseline

## Current baseline: v0.01

This branch preserves the first agreed VOID game baseline, based on the tested development snapshot from 2026-12-19.

### Visual direction
Use the approved cosmic/neon arena concept as the visual reference:
- deep-space background with blue/purple nebula atmosphere;
- glowing player cells and collectible energy particles;
- compact HUD with mass, XP/coins, room status and minimap;
- mobile virtual joystick;
- SPLIT and BOOST touch controls;
- dark glass-style menus and panels.

The generated concept image is a visual reference, not a screenshot of the running application.

### Baseline features in source
- Solo arena with collectible pellets and AI cells.
- Multiplayer room client flow using Telegram WebApp authentication and WebSocket tickets.
- XP/coin profile display and leaderboard client.
- Mobile joystick and BOOST/SPLIT controls.
- Owner-only Imperator entry, gated by the Worker owner-check endpoint.
- Imperator command panel with five specialist roles.

### Release and verification status
- Source snapshot is preserved on branch release/void-v0.01-baseline.
- This is a development baseline, not a production release.
- Latest known CI on the source snapshot: 47 tests passed.
- Worker deployment, Pages publication, production owner-secret configuration, and two-account multiplayer verification remain outstanding.

## Version progression
Keep this baseline unchanged. Develop future versions on separate branches and record each accepted milestone.

Suggested sequence:
- v0.01 — first preserved baseline (this snapshot)
- v0.02, v0.03, ... — incremental improvements and fixes
- v0.10 — first substantial feature milestone
- v0.20 ... v0.90 — continued development milestones
- v1.00 — first stable, production-verified release

Do not overwrite this baseline when advancing versions.
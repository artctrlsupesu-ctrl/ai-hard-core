# ASTERION gameplay balance — verified implementation snapshot

Updated: 2026-12-26. This document describes the current source code on `feat/asterion-live-arena`; it is not a claim that these are Agar.io's proprietary values.

## Current server-authoritative rules

| System | Current ASTERION implementation |
|---|---|
| Initial arena | 500 × 500 world units |
| Dynamic arena | Expands with mass/population pressure, up to 2,250 × 2,250; coordinates are scaled together and resize is rate-limited |
| New player | 20 mass |
| Manual respawn | 10 mass (current code; consistency review required; no design rationale is confirmed) |
| Food | 280 initial pellets; each pellet gives 1–3 mass |
| Food field | Target count scales with arena area, capped at 18,000 pellets |
| Food replenishment | 4 pellets/s on 500 × 500, scaling with the square root of area up to 7.5 pellets/s |
| Cell radius | `8 + 3.2 × sqrt(mass)` world units |
| Movement | `110 × (10 / mass)^0.18` world units/s before temporary boosts |
| PvP | A cell must have at least 1.12× the opponent's mass and satisfy the radius-based overlap test |
| Manual split | Minimum cell mass 30; at most 16 cells; total mass is conserved |
| Merge | 12-second delay; proximity-based merge |
| Virus | Radius 34; mass threshold 180; splits a cell into up to 6 fragments, bounded by the 16-cell cap |
| Virus feeding | 7 ejected pellets create another virus; room cap 20 |
| Ejection | Costs 5 mass (4 with the efficiency effect); ejected pellet carries that mass |
| Passive mass drain | Nonlinear, server-side, proportional across all of a player's fragments; minimum total mass 10 |
| Hunger anchors | 500 mass → 2 mass/s; 1,000 → 8 mass/s; 10,000 → 100 mass/s; capped at 300 mass/s |
| Simulation | 20 Hz active-room simulation; directional input becomes stale after 250 ms |
| AI | 6–16 AI pilots based on human population; AI pays the same hunger and uses the same PvP resolver |

## Simulation evidence\n\n`game-bot-simulation.js` provides a deterministic, model-level sandbox that reuses the production movement-speed, cell-radius, hunger, and boost-energy constants. Its simplified agent navigation, pellet contacts, and PvP encounters are not a replay of the live Durable Object room. Its reports are suitable for repeatable comparative balance experiments, not proof of live-server outcomes. `tests/game-bot-simulation.test.mjs` runs 1,000 seeded matches across eight behavioral profiles and asserts telemetry coverage.\n\n## Important known gaps

1. New-player spawn coordinates were previously hard-coded around (1,300, 900), outside the 500 × 500 starting arena. This release changes spawn generation to use the current world bounds and adds a regression test.
2. New players start at 20 mass while manual respawns start at 10. This is a real rules difference and remains a balance decision; it must not be hidden by documentation.
3. Arena coins and boosters are server-side contact pickups. Clan resources are currently awarded from match results through idempotent round claims and a clan ledger; they are not yet physical clan-resource pickups on the map.
4. AI pilots are functional arena bots, but they do not yet have clan membership/roles or clan-aware cooperation. They should not be represented as clan members until that is implemented.
5. The published game rooms currently share the same simulation module/config. Mode-specific win conditions and rewards may differ, but no separate independently tuned physics configuration should be introduced.

## Balance and performance guardrails

- Keep mass, collision, pickup and reward authority on the server.
- Keep one shared `GAMEPLAY_CONFIG` for all room types.
- Preserve spatial broad phases for PvP, pellets and viruses, deterministic candidate ordering, 20 Hz simulation, stale-input cutoff and bounded AI update frequency.
- Do not tune hunger, pellet rewards or respawn rates from intuition alone. Record match telemetry (time-to-100/500/1,000 mass, survival time, peak mass, pellet intake, ejection and virus events) before changing the established anchors.
- Separate normal passive hunger from anti-team/anti-feed penalties; do not silently add an Agar.io-style penalty without evidence and tests.

## Change discipline

Any balance change must update the configuration, focused unit tests, this document and the reference-research notes together. Production deployment and real-device checks are separate acceptance gates; a passing unit suite alone does not prove mobile performance.

# ASTERION gameplay balance — verified implementation snapshot

Updated: 2026-12-26. This document describes the current source code on `feat/asterion-live-arena`; it is not a claim that these are Agar.io's proprietary values.

## Current server-authoritative rules

| System | Current ASTERION implementation |
|---|---|
| Initial arena | 500 × 500 world units |
| Dynamic arena | Expands with mass/population pressure, up to 3,600 × 3,600; coordinates are scaled together and resize is rate-limited |
| New player | 20 mass |
| Manual respawn | 10 mass (current code; consistency review required; no design rationale is confirmed) |
| Food | 50 initial pellets; each pellet gives 1–3 mass |
| Food field | Fixed target of 50 pellets, including after arena expansion |
| Food replenishment | 2 pellets/s on 500 × 500, scaling with the square root of area up to 4 pellets/s |
| Cell radius | `8 + 3.2 × sqrt(mass)` world units |
| Movement | `110 × (10 / mass)^0.18` world units/s before temporary boosts |
| PvP | A cell must have at least 1.12× the opponent's mass and satisfy the radius-based overlap test |
| Manual split | Minimum cell mass 30; at most 16 cells; total mass is conserved |
| Merge | 12-second delay; proximity-based merge |
| Virus | Radius 34; mass threshold 180; splits a cell into up to 4 fragments, bounded by the 16-cell cap; field target scales from 1 to 4 with arena area, with minimum spacing and legacy-field normalization |
| Virus feeding | 7 ejected pellets can create a virus while the total virus field remains below the shared cap of 4 |
| Ejection | Costs 5 mass (4 with the efficiency effect); ejected pellet carries that mass |
| Passive mass drain | Nonlinear, server-side, proportional across all of a player's fragments; minimum total mass 10 |
| Hunger anchors | 500 mass → 1 mass/s; 1,000 → 4 mass/s; 10,000 → 50 mass/s; capped at 150 mass/s |
| Simulation | 20 Hz active-room simulation; directional input becomes stale after 250 ms; Classic FFA arena events are bonus-only (double energy) and occur after 60–90 s, then every 90–120 s |
| AI | 6–16 AI pilots based on human population; guardian/scout/harvester clan roles; tactical boost use; shared server PvP and hunger rules |

## Simulation evidence\n\n`game-bot-simulation.js` provides a deterministic, model-level sandbox that reuses the production movement-speed, cell-radius, hunger, and boost-energy constants. Its simplified agent navigation, pellet contacts, and PvP encounters are not a replay of the live Durable Object room. Its reports are suitable for repeatable comparative balance experiments, not proof of live-server outcomes. `tests/game-bot-simulation.test.mjs` runs 1,000 seeded matches across eight behavioral profiles and asserts telemetry coverage.\n\n## Latest model-based balance run (2026-12-26)

The recorded balance evidence contains four iterative batches of 1,000 matches each (baseline plus iterations 2–4), followed by a separate 1,000-match five-scenario matrix: **5,000 deterministic model matches total**. The last iterative batch used 30-second matches, eight behavioral profiles and seed 20261226; the matrix used 200 matches per scenario and seed 20261228. These are model-level matches, not live Durable Object replays. The current Worker CI separately completed 381 tests with zero failures.

| Profile | Win share | Avg. survival | Avg. kills | Death rate |
|---|---:|---:|---:|---:|
| Newcomer | 7.7% | 22.96 s | 0.194 | 44.5% |
| Collector | 13.7% | 24.46 s | 0.359 | 38.8% |
| Aggressive | 15.8% | 24.18 s | 0.495 | 38.6% |
| Cautious | 3.0% | 27.91 s | 0.133 | 15.6% |
| Tactician | 19.6% | 24.46 s | 0.559 | 36.7% |
| Veteran | 12.2% | 24.09 s | 0.383 | 38.5% |
| Team heuristic | 12.5% | 24.52 s | 0.328 | 36.9% |
| Competitive | 15.5% | 24.75 s | 0.440 | 37.3% |

Average survivors: 5.11 per match. Aggressive win share fell from 41.2% in the first baseline to 15.8% after two strategy adjustments. Cautious win share rose from 0.1% to 3.0%, while remaining the strongest survival profile. The model still shows a cautious-play trade-off; it should be tested against richer player and team scenarios before production balance decisions.

Reports:
- `reports/asterion-balance-baseline-2026-12-26.json`
- `reports/asterion-balance-iteration-2-2026-12-26.json`
- `reports/asterion-balance-iteration-3-2026-12-26.json`
- `reports/asterion-balance-iteration-4-2026-12-26.json`

These are deterministic sandbox results, not live-server telemetry. The team profile remains a heuristic cooperation approximation, not a real multi-agent clan simulation. The sandbox does not model the complete production room, economy, matchmaking, viruses, or live player population.

## Important known gaps

1. New-player spawn coordinates were previously hard-coded around (1,300, 900), outside the 500 × 500 starting arena. This release changes spawn generation to use the current world bounds and adds a regression test.
2. New players start at 20 mass while manual respawns start at 10. The 50% respawn mass is an explicit death penalty in the current rules; it is preserved until telemetry supports changing it.
3. Arena coins and boosters are server-side contact pickups. Clan resources are also physical arena pickups. The server records authenticated pickup claims, clan resource balances and ledger entries; round-result claims remain idempotent.
4. AI pilots receive clan affiliations from the D1 roster. Guardian bots escort clanmates and assess nearby threats; scouts forage beyond an ally's immediate food pocket; harvesters prioritize food; aggressive hunters and endangered bots use server-side boost energy. This is still lightweight tactical cooperation, not full squad pathfinding or coordinated split attacks.
5. The published game rooms currently share the same simulation module/config. Mode-specific win conditions and rewards may differ, but no separate independently tuned physics configuration should be introduced.

## Audio and ability controls

The Mini App exposes six server-backed booster slots: speed/warp, magnet/singularity magnet, eject efficiency, double mass, shield, and absorption lens. Each slot resolves to an owned inventory item; the server remains authoritative for activation and cooldowns. The original chiptune soundtrack supports 0–300% music volume, independent music/SFX toggles, and throttled event cues for food, boost, collision, rewards, booster activation, split, and ejection.

## Balance and performance guardrails

- Keep mass, collision, pickup and reward authority on the server.
- Keep one shared `GAMEPLAY_CONFIG` for all room types.
- Preserve spatial broad phases for PvP, pellets and viruses, deterministic candidate ordering, 20 Hz simulation, stale-input cutoff and bounded AI update frequency. AI movement and collection now use a shared spatial pellet index per bot update rather than rescanning the entire food field for every bot. A maximum-field regression exercised 16 AI pilots against 18,000 pellets in 58 ms in the GitHub Actions Node test environment; this is a local harness benchmark, not a live Durable Object latency guarantee.
- Do not tune hunger, pellet rewards or respawn rates from intuition alone. Record match telemetry (time-to-100/500/1,000 mass, survival time, peak mass, pellet intake, ejection and virus events) before changing the established anchors.
- Separate normal passive hunger from anti-team/anti-feed penalties; do not silently add an Agar.io-style penalty without evidence and tests.

## Simulation accounting correction (2026-12-26)

The balance sandbox now records the unique winning agent ID and increments exactly one win per match. Earlier reports grouped wins by strategy name; that can overcount if a scenario contains multiple bots using the same strategy. The stored eight-bot runs have one bot per strategy and are unaffected by this specific correction. Larger-bot-count reports generated before this fix must not be used for win-rate comparisons.

A regression test runs 40 matches with 16 bots (two agents per strategy) and asserts that the sum of strategy wins is exactly 40.

## Historical five-scenario balance matrix (2026-12-26)

A second, broader automated pass completed **1,000 matches across five configurations** (200 each; seed 20261228). GitHub Actions run: https://github.com/artctrlsupesu-ctrl/ai-hard-core/actions/runs/51909122684

| Scenario | Arena | Bots | Pellets | Avg. survivors |
|---|---:|---:|---:|---:|
| Baseline | 1,200² | 8 | 24 | 4.985 |
| Sparse food | 1,200² | 8 | 12 | 4.755 |
| Dense food | 1,200² | 8 | 48 | 5.080 |
| Crowded | 1,200² | 16 | 48 | 6.310 |
| Large arena | 2,200² | 8 | 48 | 6.915 |

Findings:
- The large arena had the highest survival but substantially lower food density; this reduced encounters and growth. A larger world must receive food proportional to area if the intended experience is not a sparse survival mode.
- Dense food improved aggressive bots' win count to 48/200 and survival to 26.15 seconds. Aggressive advantage is therefore scenario-dependent.
- Cautious bots had the best survival in every scenario but converted relatively few matches into wins.
- Crowded 16-bot matches increased elimination pressure: newcomer death rate was 68%, and the current team heuristic's death rate was 73.25%. The team profile is not coordinated team AI; that remains an explicit gap.
- The crowded scenario has two bots per strategy. Strategy-level observation counts are 400 agents per profile; the win counts still sum to exactly 200 unique match winners after the winner-ID accounting fix.

The simulator now exposes each agent's unique ID and counts only the actual winning agent. A regression test verifies exactly one win per match even when strategies repeat. The complete measured matrix is in `reports/asterion-balance-matrix-2026-12-26.json`.

These remain deterministic model-level results, not live room telemetry or real-device tests. No production PvP constants were changed solely from this sandbox.

## Current production-aligned matrix

`runSimulationMatrix()` now tests the live starter field (500×500, 8 bots, 50 pellets), sparse and dense food sensitivity (25/75 pellets), crowded play (16 bots, 50 pellets), and an expanded 1,200-unit arena with the same fixed 50-pellet field. This explicitly tests the production fixed-count food rule rather than extrapolating from the obsolete 24/48-pellet, 1,200-unit baseline. The refreshed CI report is required before any combat or hunger tuning is promoted.

## Change discipline

Any balance change must update the configuration, focused unit tests, this document and the reference-research notes together. Production deployment and real-device checks are separate acceptance gates; a passing unit suite alone does not prove mobile performance.

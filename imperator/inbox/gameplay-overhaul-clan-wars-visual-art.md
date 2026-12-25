# Imperator task — ASTERION Gameplay Overhaul

Owner instruction: execute the ASTERION GAMEPLAY OVERHAUL implementation contract in docs/ASTERION_GAMEPLAY_OVERHAUL.md. This is an implementation task, not a request for a concept-only report.

## Immediate priorities
1. Audit current game mode entry, game-room lifecycle, player session, round settlement, rating/leaderboard, clan APIs/schema, booster rules, and current tests. Map actual existing features before modifying.
2. Deliver a polished "Play → choose mode" screen with three large illustrated mode cards. Use locally hosted original artwork in miniapp/game-art; do not use emoji-only or remote placeholder art. Standard mode must continue into the existing arena. Ranked and Clan must clearly disclose any server-side capability not yet implemented; do not fake playable modes or award false points.
3. Implement ranked mode end-to-end: server-owned MMR, season points, leagues, opponent matching, result settlement, anti-boosting, history, tests.
4. Implement Clan Wars end-to-end: 5v5/10-minute dedicated match, sector capture, energy-core collection/delivery, central reactor objective, clan matchmaking/rating, disconnect handling, idempotent rewards, tests.
5. Audit and reconcile the existing gameplay systems: movement, mass, size, speed, hunger, food, viruses, arena events, boosters, inventory, economy, quests, daily rewards, achievements, clan resources/facilities. Document each system's inputs, outputs, owner, persistence, and cross-system effects.
6. Keep accounts, guest identities, existing balances, inventories, and clan records intact. Add only backward-compatible schema changes. Do not reset user data.
7. Have Architect, Backend, Frontend, Game Designer, Game Balance, UI Visual Designer, QA, and Security specialists work on separate deliverables. Imperator must verify their evidence and integrate the results; do not invent agent work or test outcomes.

## Art direction is mandatory
- Standard card: open cosmic exploration / cyan-blue.
- Ranked card: violet competitive crystal / champion emblem.
- Clan card: teal-gold alliance fleet.
- Clan Wars battle art: wide arena with two faction gates and a glowing central reactor.
- Add league insignias, objective icons, result screen illustrations, and seasonal reward art as those features are implemented.
- Artwork must be original, optimized SVG/WEBP, local to the Mini App, responsive, legible, and integrated into actual screens. No stock image links, remote hotlinks, or decorative images shown only in documentation.

## Verification and release
- Each feature: tests + UI/API/server/persistence integration proof.
- Run all current Worker and Mini App tests; add regression coverage.
- Preview first; inspect logs and actual deployment URL.
- Production deployment only after all critical checks pass and no user data migration risk remains.
- Final report must distinguish shipped functionality from UI placeholders and unfinished backend work.

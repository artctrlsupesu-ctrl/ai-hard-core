# OWNER TASK — ASTERION GAMEPLAY OVERHAUL

Execute the full scope in docs/ASTERION_GAMEPLAY_OVERHAUL.md. This is a direct owner instruction to coordinate specialists and implement, not merely write a report.

Immediate deliverables:
1. Inspect current source and tests. Audit arena lifecycle, sessions, results, leaderboard, clan schema/APIs, boosters, economy, quests and persistence. Map dependencies with code evidence.
2. Implement Play → three-mode selection (Standard / Ranked / Clan). Standard continues into the existing arena. Ranked and Clan must not be presented as playable until their authoritative server flows are complete.
3. Implement Ranked end-to-end: server-owned MMR, seasonal points, eight leagues, matchmaking, result history, anti-boosting, idempotent rewards and tests.
4. Implement Clan Wars end-to-end: 5v5 / 10 minutes, sector capture, energy-core collection and delivery, central reactor control, clan matchmaking/rating, disconnect/forfeit handling and one-time rewards.
5. Audit and reconcile mass, movement, hunger, food, viruses, events, boosters, inventory, shop, quests, achievements, daily rewards, clans, facilities and progression. Preserve all existing accounts, balances, items and clan data; use additive migrations only.
6. Involve Architect, Backend, Frontend, Game Designer, Game Balance, UI Visual Designer, QA and Security separately. Read and verify each result; do not invent delegation or test outcomes.

MANDATORY ART DIRECTION:
- Integrate original local ASTERION artwork into actual game screens, not only documentation.
- Standard: cyan-blue cosmic exploration.
- Ranked: violet champion crystal / league insignia.
- Clan: teal-gold alliance fleet.
- Clan Wars: wide battlefield, opposing gates, capture sectors and central reactor.
- Add matching objective icons, match-result art, season reward art and league badges as each mechanic ships.
- Optimize SVG/WEBP, include alt text, responsive crops and readable text overlays. No remote hotlinks or emoji-only placeholder cards.

Release gates:
- UI → API/WebSocket → authoritative server state → D1 persistence → UI verified for each mechanic.
- Run existing Worker and Mini App suites plus new integration/anti-abuse tests.
- Preview first; production only after tests, migration safety and deployment checks pass.
- Report shipped vs partial vs blocked precisely. Do not call a menu card a completed game mode.

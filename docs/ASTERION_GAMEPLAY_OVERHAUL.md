# ASTERION GAMEPLAY OVERHAUL — Implementation Contract

## Product goal
Extend the existing ASTERION game without replacing its working arena, accounts, economy, inventory, clans, or Telegram Mini App. Treat every feature as an end-to-end system: UI → authenticated API/WebSocket → authoritative server state → persistence → UI.

## Three game modes
1. **Standard** — existing casual arena and onboarding. No ranked MMR changes. Existing account progression and explicitly allowed rewards remain.
2. **Ranked** — separate server-owned matchmaking, MMR, seasonal rating, eight leagues (Bronze, Silver, Gold, Platinum, Diamond, Master, Elite, Legend), match history, and anti-boosting checks. Never derive rating from mass alone. Use placement, survival, objective participation, opponent strength, and match integrity. Keep MMR separate from seasonal points.
3. **Clan** — clan-only queue, two opposing clans, team roster validation, ready checks, match history, clan rating, personal participation score, and clan rewards. Non-clan players must be guided to clan discovery/creation and cannot join a clan match under another clan.

## Clan Wars — initial rules
- First playable format: 5v5, 10-minute match, dedicated arena instance. Do not enable 10v10 until load tests pass.
- Teams score through three objective loops: capture/hold energy sectors; collect energy cores and deliver them to their own base; contest a central reactor that periodically activates and yields high-value control points.
- Support four recommended play styles (attacker, defender, scout, support) without hard class locks.
- Server owns objective capture, scoring, match clock, team assignment, match result, clan rating, and rewards.
- Handle disconnects, reconnects, forfeits, empty teams, draw conditions, duplicate submissions, and one-time reward settlement.
- Clan size must not create an automatic advantage: matchmaking uses active roster strength and only equal-sized eligible squads enter the same format.

## Art direction — required shipped assets
All primary mode cards must use original, locally hosted ASTERION artwork, not emoji-only cards, stock placeholders, or remote image URLs:
- Standard: exploration / open cosmic arena, cool cyan-blue palette.
- Ranked: competitive crystal / champion insignia, violet palette.
- Clan: two fleets / alliance reactor, teal-gold palette.
- Clan Wars arena: wide battlefield illustration with opposing faction gates, energy sectors, and central reactor.
Use responsive cover crops, dark readability overlays, subtle parallax or glow, and reduced-motion fallbacks. Assets must load from the same Pages deployment and have alt text. Extend the same visual language to ranked league badges, clan war objectives, result panels, and seasonal rewards.

## Integration and safety
- Preserve current player IDs, guest-device identities, clan membership, balances, inventory, and progression. Additive migrations only; never reset or backfill existing balances destructively.
- Standard match rewards must not modify ranked MMR.
- Ranked and clan rewards must be idempotent and server-settled.
- Competitive matches must use server time and authoritative state; never trust client-submitted scores.
- Define booster allow/deny rules per mode. Competitive modes must not permit paid advantages.
- Audit movement, split/eject, collisions, absorption, hunger, pellets, viruses, events, boosters, quests, achievements, inventory, shop, referrals, daily rewards, and clan facilities for cross-system consistency.
- Add telemetry/event logs sufficient to diagnose a match without exposing secrets or personal data.
- Mobile-first Telegram Android/iOS and browser support; test safe areas, portrait/landscape, scroll, reconnect, and touch controls.

## Delivery gates
Do not call a mode implemented because its menu card exists. Each mode must pass a real end-to-end test and have explicit server capabilities. Until then, show a clear "in development" state and never award fake rating or clan points.
- Unit and integration tests for all state transitions and anti-abuse rules.
- Multiplayer smoke tests and concurrency/load tests for queue, objectives, and reward settlement.
- Migration/backward-compatibility tests with existing player and clan records.
- CI green, preview deployment verified, and production deployment explicitly confirmed.
- Report completed, partial, blocked, tested, and deployed items separately.

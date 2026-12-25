# Agar.io reference research for ASTERION

Research date: 2026-12-26

## Scope and confidence

Agar.io is a live commercial game. Its complete authoritative server code and internal balance tables are not publicly documented in the sources reviewed here. Public help pages describe the player-facing rules; store release notes document feature and seasonal updates; community discussions and open-source competition clones provide historical observations or independent implementations, not proof of current Miniclip server constants.

ASTERION must therefore reproduce observable design principles and measured player-facing behavior, not claim to have copied hidden formulas.

## Officially documented gameplay

Miniclip's help article describes the core loop: control one or more cells, collect agar and consume smaller cells, avoid larger cells, and split a cell once it has sufficient mass. It also explains that web and mobile versions are separate player pools even though their gameplay is described as identical. Battle Royale adds a shrinking safe area and elimination rules; Rush is a timed mass-gathering mode.

Source: https://support.miniclip.com/hc/en-us/articles/4404685562641-How-to-start-playing-Agar-io

Confidence: high for the listed player-facing rules; the article does not publish exact map dimensions, radius equations, decay constants or collision thresholds.

## Public update history and evolving progression

The App Store version-history snapshot reviewed for this research lists seasonal/event updates and collectible tokens used across arenas and potions, alongside premium seasonal passes/gates and exclusive cosmetic rewards. The visible history includes seasonal entries such as Snow & Sparkles (December 2025), Bugs World Adventure (February 2026), Moo Moo Season (March 2026), and Squish Squad Season (May 2026). These notes establish that the modern game has an ongoing seasonal collection/progression layer; they do not establish combat physics values.

Source: https://apps.apple.com/us/app/agar-io/id995999703

A separate version-history aggregator lists releases across 2024–2026, including 26.6.0 in April 2026 and earlier 2.30.x / 2.29.x releases. Treat aggregator dates as secondary metadata and verify against the store listing when making a release-specific claim.

Source: https://gameupdatenotifier.com/g/agario

Confidence: high that seasonal content and collectible progression are part of the documented modern update pattern; medium for third-party release chronology.

### Public store chronology (2024–2026)

The official App Store version history exposes a useful product-direction timeline:

- **2024:** Eggstravaganza Adventure, Alien Invasion Adventure, Flashback Seasons, Agar.io Games Adventure, Safari Season, Odyssey Adventure and Cosmic Conquest Adventure. Notes repeatedly describe collecting event tokens in arenas/potions and exchanging them for themed rewards.
- **2025:** Lunar New Year Season, Once Upon a Cell Adventure, the 10th Anniversary event, Summer Adventure, Odyssey Adventure, Arctic Season and Snow & Sparkles Adventure. The 10th Anniversary notes explicitly add missions, event currency, a limited-time prize shop and Evolution Skins that change as a cell grows.
- **2026:** Bugs World Adventure, Moo Moo Season and Squish Squad Season. The visible notes continue the same pattern: tokens collected across arenas and potions, plus a premium Golden Pass/Gate and exclusive skins/rewards.

The visible notes emphasize seasons, collection loops, cosmetics and monetization. They do not publish changes to mass decay, collision ratios, virus radii, pellet values or movement equations. Therefore ASTERION should borrow the *shape* of the progression loop (time-limited event currency and cosmetic rewards) without assuming the underlying combat balance changed in the same way.

Source: https://apps.apple.com/us/app/agar-io/id995999703

## Historical community measurements and reports

The long-running 2015 Reddit mechanics guide reports several player-observed rules from that period: passive mass loss increases with cell size; a roughly 25% mass advantage was needed for absorption in the tested version; the split cap was 16; and ejected mass returned less mass than the amount spent. The author explicitly warned that some information could become outdated. These are historical community measurements, not current official specifications.

Source: https://www.reddit.com/r/Agario/comments/34x2fa/game_mechanics_explained_in_depth_numbers_and/

Community threads from 2024 discuss faster mass loss at high mass and a separate anti-teaming drain associated with repeated feeding/splitting behavior. Reports are anecdotal and may refer to specific modes or versions; they support separating ordinary passive decay from anti-team penalties, not copying an exact formula.

Sources:
- https://www.reddit.com/r/Agario/comments/1c4m8ce/size_decay/
- https://www.reddit.com/r/Agario/comments/1gdsqr1/what_is_happening_here/

Confidence: medium for broad principles; low for exact numbers and trigger thresholds.

## Open-source reference implementation — useful but not authoritative

The Mail.Ru mini-AI-cups Agar.io rules file documents the rules of that competition environment: a square-root mass speed curve, a 1.2 absorption mass ratio, 16 fragments, a 15-unit ejection cost, and configured virus dimensions/mass. This is an independent game/competition specification, not Miniclip's production code. It is useful as a transparent comparison point for how Agar-like mechanics are commonly modelled, but its constants must never be labelled official Agar.io constants.

Source: https://github.com/MailRuChamps/miniaicups/blob/master/agario/RULES.md

Confidence: high for the competition rules themselves; not evidence of Miniclip's current live rules.

## Academic AgarCL research environment — additional measurable reference

A paper submitted for ICLR 2026 introduces AgarCL, a research environment based on Agar.io. It explicitly describes the reference loop and visual principles: pellets grant mass; cells absorb smaller cells; mass decays over time faster for larger cells; larger cells move more slowly; the camera zooms out as mass increases; viruses either split or shield depending on cell size; splitting/ejection are tactical actions. Its figures include top-down arena renderings of pellets, player cells and viruses, which are useful for visual proportion studies but do not publish a universal world-unit scale.

The paper's AgarCL implementation uses these *research-environment* constants: pellet gain 1 mass, virus mass 100, starting mass 25, a 0.2% per-second passive mass decay, and a virus-feed split after seven feeds. It also describes a 14-cell split ceiling and a virus-related anti-farming decay penalty. These values are specific to the authors' research environment and should not be presented as the current Miniclip production server's hidden constants. The paper itself notes that the research environment uses heuristic bots and is a single-agent setting.

Source: https://openreview.net/pdf/41fcf7e682e377cee9e93fabb1a361d221a90b51.pdf (The Cell Must Go On: Agar.io for Continual Reinforcement Learning, under review at ICLR 2026; see gameplay description and Section 3.1).

Confidence: high for the AgarCL simulator's published parameters; medium for using them as a proxy for the live commercial game.

## Reference principles to apply in ASTERION

1. **Mass-to-size:** use a square-root relationship for cell radius/diameter so visual area grows approximately with mass. Do not scale radius linearly with mass.
2. **Mass-to-speed:** heavier cells should move more slowly. A square-root inverse is a documented pattern in an independent Agar-like ruleset; the exact live Agar.io exponent is not verified.
3. **Absorption:** require a clear mass advantage plus meaningful overlap. Historical community observations suggest a 1.25 mass ratio; an independent competition ruleset uses 1.2. Neither proves the current official threshold. ASTERION's current 1.12 ratio is more permissive and should be evaluated with match telemetry before changing.
4. **Passive decay:** high-mass cells should face meaningful upkeep; decay should be separate from anti-teaming/anti-feed penalties. No reliable current official numeric formula was found.
5. **Viruses:** create tactical risk for large cells and defensive cover for small cells. Virus mass, radius, feeding threshold, fragmentation and spawn schedule are version/mode dependent and not publicly verified as current constants.
6. **Ejection and splitting:** splitting should redistribute mass rather than create it; ejection should have a clear mass cost and a lower recoverable amount if the game economy requires a loss.
7. **Progression:** seasonal collectibles and cosmetics can provide long-term return goals without permanent combat advantages.
8. **Modes:** keep the physics shared; vary win conditions, safe-zone rules, team identity and reward settlement instead of silently changing cell physics per mode.

## ASTERION source audit snapshot

The implementation snapshot and known gaps are maintained in [GAMEPLAY_BALANCE.md](GAMEPLAY_BALANCE.md). Key verified values include 20 starting mass, 1–3 mass food, a 500 × 500 initial arena, a 20 Hz authoritative simulation, a 16-cell cap, a 1.12 PvP mass ratio, 34-unit viruses, and server-side mass hunger anchored at 500/1,000/10,000 mass.

The audit also identified these implementation gaps against the requested design:
- Physical coins and boosters are already collected by server-side collision; clan resource objects are not yet spawned as arena pickups.
- Clan resources are currently granted at round settlement with unique round claims and a ledger.
- AI pilots are server-managed and use the common absorption resolver, but they are not yet assigned to a clan or given clan-aware cooperation.
- Mode-specific physics should remain prohibited; the shared simulation module is the common authority.

## Copyright and implementation boundary

Use original ASTERION code, original artwork and original sound. Do not copy Agar.io assets, skins, UI, branding, proprietary source code or text. This document is research, not a claim of exact source-level reproduction.

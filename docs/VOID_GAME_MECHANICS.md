# ASTERION — mechanics research and implementation boundary

Research snapshot: 2026-12-20. The reference is the legacy VK/browser game commonly listed as “Агарио: Голодные Игры” / “Yummy: Hungry Games”. Public descriptions and archived reviews are incomplete; they do not expose the original server formulas. ASTERION implements functional analogues, not copied assets, branding, or source code.

## Publicly documented reference mechanics

| Mechanic | Evidence found | Confidence |
|---|---|---|
| Collect colored plankton/pellets to grow | Multiple game descriptions | High |
| Absorb smaller rival cells; avoid larger rivals | Game description and contemporary review | High |
| Split cell to chase or escape | Controls list: Space; gameplay descriptions | High |
| Shoot/eject mass with W | Controls list and green-virus description | High |
| Green spiky virus can split a large cell into many pieces; small cells can use it as cover | Archived 2015 review | Medium |
| Larger cells move more slowly; mass can decay over time | Archived 2015 review | Medium |
| Collect coins; shop offers skins and upgrades; progression unlocks boosters | Browser game description | High |
| ASDFG (and in some mirrors Q) activate boosters | Several controls lists | Medium |
| VIP status and time-limited cosmetic/emote options existed in some versions | Archived Android description | Medium |
| Real-time multiplayer was a core selling point | Archived Android description | High |

## Unknown / not verified

The original exact mass/speed equations, split cap, merge delay, virus feed threshold, virus spawn schedule, booster effects and cooldowns, progression XP curve, VIP pricing, match modes, and anti-cheat rules were not established from reliable public documentation. Do not label ASTERION's values as original-game values.

## ASTERION implementation in this stage

- Player mass is represented as independent server-owned cells.
- A split divides eligible cell mass evenly, applies a directional impulse, and caps a player at 16 cells.
- Cells become merge-eligible after a 15-second delay and merge when they overlap closely enough.
- PvP absorption requires a 1.15 mass ratio and a collision threshold based on cell radii. Candidate cell pairs are narrowed through a spatial bucket broad phase; candidate indices are processed in original order to preserve the previous deterministic absorption results.
- Mass economy follows the broad Agar.io-style loop without copying its proprietary formulas: a new pilot starts at 10 mass; normal food adds 0.16 mass per pellet; absorbing an eligible rival transfers that rival cell's full mass; ejecting mass costs 5 from the source cell (4 while the efficiency effect is active) and creates a moving pellet with the same mass; splitting and virus fragmentation conserve the player's total mass. The double-energy event multiplies normal food gains, not ejected mass.
- AI population is based on living human pilots, not merely connected sockets: three AI pilots appear when exactly one human is alive and are removed when two or more humans are alive. The owner-only manual override can deliberately force bots into a populated room. Bots use the same server-authoritative cell absorption resolver, pursue individually edible cells, evade individually dangerous cells, collect ordinary food and full-value ejected mass, and remain eliminated for two seconds before respawning. They do not currently use manual split/eject actions or participate fully in virus and arena-hazard mechanics.
- A fully eliminated human pilot is not automatically respawned. The server sends a match summary with survival time, mass at elimination, best mass in the life and round, player eliminations, pellets, and estimated total XP (live pellet XP plus the round reward estimate). The player explicitly chooses to continue at 10 mass or leave. Gameplay inputs are rejected while eliminated so split/eject cannot recreate cells before that choice.
- PvP statistics count a player as eaten only when all of that player's cells have been consumed; absorbing one fragment from a multi-cell pilot adds its mass but does not count as a full player elimination.
- The manual dash is a separate server-authoritative stamina mechanic: a full 100-point reserve drains at 50 points/second while directional boost input is held, then regenerates at 20 points/second after release. A dash multiplies movement speed by 1.55; the purchased speed booster independently multiplies speed by 1.1. Dash energy is included in the short reconnect snapshot and resets on respawn.
- Telegram pilots can activate owned boosters during a live round from the quick-access HUD or desktop A/S/D/F/G hotkeys without leaving the room. The client debounces the room-state refresh beyond the server's one-second sync limit; guest pilots do not see Telegram-only booster controls.
- Passive mass decay is intentionally not enabled in this build. Its threshold and rate need match telemetry from actual matches; adding an arbitrary decay constant now could punish growth before the food/PvP/ejection economy is measured. This remains a balance task, not a claim that the game already has Agar.io's decay behavior.
- Player pellet collection also uses a spatial bucket broad phase with stable original pellet indices. Candidate indices are processed in the same reverse-array order as the former splice-based scan; consumed pellets are compacted only after all player cells are processed. A deterministic test compares the indexed hit order against the brute-force reference across hundreds of pellets and overlapping collection passes.
- Movement and cell state are simulated server-side at a 20 Hz active-room tick; stale directional input becomes neutral after 250 ms.
- Multiplayer is restricted server-side to the two published rooms (`orbit-01` and `nebula-02`), with a 32-player cap per room; guest and Telegram tickets for arbitrary room names are rejected to prevent unbounded Durable Object allocation. Signed room tickets carry unique IDs, expire after 90 seconds, and are consumed once by the room Durable Object to reject replay attempts.
- The active round deadline is reconstructed from persisted `round_started_at` whenever the Durable Object resumes, so a room restart cannot leave a round running indefinitely.
- Unexpected disconnects force a final server-side participant-stat snapshot before the socket is removed; the 60-second recovery snapshot remains bound to the same round.
- Speed decreases with the square root of cell mass; temporary speed boost uses the implemented 1.1 multiplier.
- The Canvas arena backdrop is procedural and room-aware: `orbit-01` uses a cool orbital palette, `nebula-02` uses a violet nebula palette, and active gravity, double-energy, darkness, meteor, and hunter events tint and decorate the scene. It uses no remote image assets and reduces star density on low graphics quality.
- Round and arena-event rewards that cannot be committed during a temporary D1 outage remain in Durable Object storage and retry with idempotent claim keys on later simulation ticks; a DO restart does not discard the pending worklist. Durable Object alarms also trigger retries while the room has no connected WebSockets, so pending rewards do not depend on a player returning.
- The room seeds 12 green virus hazards. A cell with mass 125 or more that collides with a virus is split into up to 8 fragments (subject to the 16-cell cap); smaller cells can use the virus as cover.
- Ejected mass travels server-side. Seven ejected pellets fed into a virus create another virus, up to a room cap of 20. Mass exists only in the live match; the account stores no cumulative mass resource. A completed round records its peak mass as `best_score` for leaderboards and personal records.
- The legacy shop item ID `boost_5m` is retained for existing inventory compatibility; its actual configured duration is 10 seconds, not five minutes.
- Five server-authoritative random events are implemented: gravity anomaly, double energy, space darkness, meteor shower, and hunter.
- The miniapp now displays live event titles, descriptions, and countdowns; gravity zones, meteor warning/impact rings, and the hunter are drawn in world space. Space darkness masks the arena outside the pilot's visibility radius and filters distant minimap markers. Live speed, magnet, and eject booster timers appear in the HUD.
- The in-match HUD also ranks the five largest pilots from authoritative room state, updates on each simulation broadcast, and highlights the local pilot. Player names are inserted as text nodes, not HTML.
- Round completion sends each participant a server-ranked result with peak score, match statistics, XP and a small round-completion gold reward. The Mini App displays the result and distinguishes a temporarily pending D1 reward from a settled reward.
- The first event is scheduled 18–26 seconds after a round begins; later events are scheduled 28–42 seconds after the previous event ends. Each event lasts up to 20 seconds.
- Gravity anomaly applies a bounded pull toward a 250-unit zone. Double energy doubles the mass gained from normal pellets; ejected mass is not multiplied. Space darkness applies a client-side visibility vignette. Meteor shower warns about three impact zones and can damage each player at most once per meteor without reducing a starter cell below 10 mass. Hunter pursues nearby pilots; a sufficiently large cell can defeat it.
- Event participation is tracked in Durable Object storage. Completion awards 5 XP and 10 coins to participants; defeating the hunter awards 15 XP and 30 coins. A unique `VoidPlayerEventClaims` key prevents duplicate claims, and per-round completed-event IDs prevent replayed completion after a Durable Object restart from double-counting survival stats. Legacy `Void*` D1 table names remain unchanged for data compatibility.
- Cosmetic equipment is split into independent `skin`, `trail`, `absorb_effect`, and `profile_frame` slots. Equip operations clear only the matching item type. Server-side allowlists map item IDs to fixed colors; clients cannot supply CSS or arbitrary color values.
- Trails use at most eight client-side position samples per player and are disabled at minimum graphics quality. Absorption bursts are short-lived visual-only effects derived from server-generated PvP events. Profile frames are rendered only from two fixed frame IDs in public profiles.
- Telegram Stars checkout supports combat boosters and cosmetics and uses XTR invoices. Invoice payloads are HMAC-signed with the Worker secret, pre-checkout is validated against Telegram user ID, item ID, currency, exact price and invoice expiry. A successful-payment webhook still verifies the signature, user, item, currency, exact price and unique Telegram charge ID, but tolerates delayed delivery after the invoice expiry so a completed payment is not rejected solely because Telegram delivered its update late. Inventory restoration is based on persisted payment records. Live payment verification still requires a real Telegram Stars test transaction after webhook deployment.
- These are ASTERION's initial balance constants, not claims about the reference game's source formulas.

## Latest automated verification checkpoint

- Worker regression suite: 267 tests passed, 0 failed on the latest completed validation run.
- Mini App regression suite: 51 tests passed, 0 failed; the feature-branch preview deployment completed successfully.
- Cloudflare Worker bundle validation passed. Production Worker deployment and live production smoke testing remain skipped; this checkpoint is not a production release.

## Remaining release verification

1. Production CI now issues two independent guest tickets, connects both WebSockets to the same Durable Object room, verifies that each pilot sees the other, and confirms independent authoritative movement. Still run two real Telegram accounts end to end to verify PvP, reconnect, round settlement and duplicate-reward protection. Automated tests cover restoring the round deadline after a Durable Object restart and finalizing the round at that deadline.
2. Test the Mini App on physical Android devices at low, medium and high graphics settings; confirm cosmetic effects remain bounded on low-end hardware.
3. Automated coverage now includes 3,600 consecutive 20 Hz simulation ticks (three simulated minutes) with 32 players at 16 cells each. PvP absorption, pellet collection, virus collisions, and ejected-mass virus feeding use spatial-bucket broad phases; deterministic regression tests compare PvP and virus candidate ordering against their reference behavior. This synthetic test does not replace a sustained load test against deployed Durable Objects and real WebSockets: measure CPU time, storage pressure, latency, reconnects, and both rooms under concurrent load before increasing room capacity.
4. Run a real Telegram Stars test transaction after deployment, verify the pre-checkout webhook subscription, duplicate webhook delivery and purchase restoration.
5. Tune mass decay, progression and gold rewards only after collecting telemetry from real matches.

## Sources

- Browser game overview, controls and boosters: https://igru.net/igry-agario/igra-agario-golodnye-igry.html
- Archived 2015 review describing mass decay, split/merge behavior and green spikes: https://iggrock.ru/post/10950
- Controls and virus behavior from archived Android description: https://4apk.ru/game/arcade/agario-golodnye-igry.html
- Legacy controls list including W, Space and ASDFG: https://allackony.net/agario-golodnye-igry/
- VK community reference for the legacy game: https://wvw.remarka.city/groups/agario-golodnye-igry

## Copyright boundary

Use only the broad game concepts and independently implemented rules. Do not copy original art, names, sounds, UI assets, source code, or proprietary text.


## Fair progression and competitive balance
- Account level is progression identity only: it must not multiply cell mass, movement speed, absorption ratio, health, dash stamina, or booster potency.
- Every combat booster remains available through the same gold / Telegram Stars shop regardless of account level. Level milestones should grant cosmetics, profile frames, titles, emotes, or other non-combat rewards only.
- New-player protection and room matchmaking must use recent match performance / rating and queue population, never lifetime XP as a proxy for combat strength. Until a rating-based queue is implemented, the published rooms remain open rooms and must not be described as skill-based matchmaking.
- Combat consumables must remain time-limited and capped by server-side effect limits. Avoid permanent account-level combat upgrades.
- Balance telemetry should compare win rate and survival time by experience cohorts, but cohort data is diagnostic and must not itself grant combat bonuses.


## Clans and shared supplies
- A Telegram-authenticated player can found one clan or join one existing clan. Clan tags are unique, 2–5 uppercase alphanumeric characters, and are prefixed to the pilot name in multiplayer room tickets.
- A clan supports up to 50 members and has a 6,000-credit starting treasury. The clan treasury is a shared gold balance, separate from personal gold ownership, and can purchase boosters and cosmetic items into shared clan storage; members can claim stored items into their own inventory.
- Clan chat supports ordinary text, booster requests, and booster offers. Offering a booster atomically debits the donor's owned booster inventory before publishing a claimable message. Only a member of that same clan can claim it, and a message can be claimed once.
- New player profiles temporarily start with 3,000 gold for testing. This is a first-account initialization value; existing balances are not automatically topped up. The starting balance and prices are not final and will be tuned after gameplay testing.
- Clan founding, membership, treasury, chat and item-transfer data are stored in D1 tables prefixed with `VoidClan`. Membership is unique per Telegram user.
- Clan moderation (officer permissions, kicks, invites, ownership transfer and leaving a clan) remains a later feature; the current build provides founding, joining, member chat and shared item exchange.


## Booster economy — two-currency model

ASTERION has exactly two currencies:
- **Gold** — the in-game currency. The current testing balance remains 3,000 gold for new profiles; this is temporary and is not the final economy.
- **Telegram Stars** — premium payments handled by Telegram through XTR invoices. The game does not imitate or store a Telegram Stars balance.

There are no biomass, alloy, energy, crafting materials, recipes, or workshop. Match mass is never a wallet balance or crafting ingredient. It is used during play and saved only as a round peak score / leaderboard record.

The eight server-authoritative combat boosters are purchasable directly with gold or Telegram Stars:

| Booster | Gold | Stars | Duration | Effect |
|---|---:|---:|---:|---|
| Impulse drive | 120 | 5 | 10 s | +10% movement speed |
| Particle magnet | 200 | 8 | 10 s | Pulls pellets from up to 2.1 cell radii |
| Efficient ejection | 200 | 8 | 10 s | Ejection costs 4 instead of 5 mass |
| Warp drive | 300 | 10 | 20 s | +10% movement speed |
| Singularity magnet | 380 | 15 | 25 s | Pulls pellets from up to 2.1 cell radii |
| Double metabolism | 320 | 12 | 8 s | Doubles collected pellet mass |
| Phase shield | 260 | 12 | 6 s | Prevents being absorbed by other players |
| Absorption lens | 280 | 12 | 7 s | +35% player absorption reach |

The eight booster gold prices total 2,060. These values are provisional for testing, not final balance. Gold is no longer awarded for every pellet; pellet collection adds gameplay mass and XP only. A completed round currently awards one gold. The intended long-term source is scarce coin pickups during matches (roughly one or two per five-minute match); the pickup system and economy balance remain follow-up work.

Purchase debits gold and credits inventory in one D1 batch. Telegram Stars payments use signed XTR invoice payloads, validate the Telegram user, item, currency, exact price and unique charge ID, and restore paid boosters and cosmetics from persisted payment records. Activation consumes one inventory unit and writes its effect in the same gated batch. The room loads persistent booster timestamps on join and on rate-limited `sync_boosters`; gameplay checks effects on the server. The client shows duration, inventory quantity and active countdowns.

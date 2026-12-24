# ASTERION gameplay balance

This pass targets fair solo play first, then scales the AI population with human activity.

## Main issues found
- Food replenishment was guarded by the old 200-pellet threshold. Once the field dropped below that threshold, the room stopped replacing consumed pellets and the arena could starve.
- Solo rooms spawned 24 AI pilots on a 500x500 map. That created too much competition for the available food.
- AI movement used a fixed 24 world units every 150 ms (about 160 units/s), independent of mass and faster than the player movement model.
- Player speed used an inverse square-root mass curve, making large pilots lose maneuverability too quickly.

## Current targets
- Food: 280 pellets at 500x500, 420 at 750x750, capped at 1,200.
- AI: 6 opponents for solo play; +2 for each additional human; capped at 16.
- Fresh pilot mass: 20. Restored sessions keep their saved mass.
- Bot movement: same mass-dependent speed curve as human pilots; bot mass capped at 500.
- Movement: 110 base speed with a gradual mass curve (power 0.18); dash 1.25x; timed speed effect 1.08x.
- PvP: 1.12 mass ratio; slightly more forgiving contact distance.
- Virus: triggers at 180 mass and creates 6 fragments; merge delay 12 seconds.
- Arena pickups: shorter effect windows and 15-second respawn.

## Safety constraints
- Shop prices, Stars offers, player profiles, saved progress, clan data and paid-currency balances are not changed.
- All authoritative movement, absorption, food rewards and pickup effects remain server-side.
- The food refill helper only adds missing pellets; it does not delete existing room objects.

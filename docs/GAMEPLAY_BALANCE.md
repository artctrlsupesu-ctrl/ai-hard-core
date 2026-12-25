# ASTERION gameplay balance

## Balance pass — mass, hunger, food and arena scale

- Fresh pilots start at 20 mass; recoverable sessions retain their saved mass.
- Food pellets award 1–3 mass instead of 1–10. Existing stored pellets are migrated into that range.
- The initial field remains dense (280 pellets on a 500×500 arena), but consumed pellets no longer respawn instantly.
- Food density scales with arena area up to 8,000 pellets; respawn scales with square-root arena area from 4 to 6 pellets/second to avoid starvation on expanded maps.
- Hunger is authoritative on the server and drains mass using a nonlinear curve: 0.0035 × mass^0.8 per second, with a 10-mass floor. Hunger is applied proportionally across split cells, so splitting cannot avoid upkeep.
- AI pilots also pay hunger upkeep and consume the same replenished food pool.
- Arena target size interpolates continuously through 1,000 → 750×750, 5,000 → 1,000×1,000 and 10,000 → 1,250×1,250 mass milestones. Combined room mass and human population also contribute; the hard cap is 2,250×2,250.
- Live arena resizing is rate-limited to 12 world units/second with a 250 ms persistence cadence instead of jumping by 250 units at a threshold. Player, bot, food, virus, booster and coin coordinates are scaled together; WebSocket attachments are refreshed.
- A three-minute worst-case food simulation includes all 280 initial pellets and continuous double-energy collection; the stricter 6-pellet/second refill ceiling keeps the three-minute worst-case food reward at 8,180 mass, including double-energy.

## Protected systems

Shop prices, Stars offers, inventory, player profiles, saved progression, clan data and paid-currency balances are unchanged. Movement, PvP, boosts, food absorption and hunger remain server-authoritative.

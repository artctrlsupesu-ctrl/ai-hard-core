# ASTERION gameplay balance

## Balance pass — mass, hunger, food and arena scale

- Fresh pilots start at 20 mass; recoverable sessions retain their saved mass.
- Food pellets award 1–3 mass instead of 1–10. Existing stored pellets are migrated into that range.
- The initial field remains dense (280 pellets on a 500×500 arena), but consumed pellets no longer respawn instantly.
- Food replenishes at 4 pellets/second on the base arena, scaling with arena area up to 12/second.
- Hunger is authoritative on the server and drains mass using a nonlinear curve: 0.0035 × mass^0.8 per second. The loss grows with player size while retaining a 10-mass floor.
- Hunger is applied proportionally across split cells, so splitting cannot avoid upkeep.
- Arena milestones use the largest active pilot and total active room mass: 1,000 → 750×750, 5,000 → 1,000×1,000, 10,000 → 1,250×1,250. Player population can expand the arena further, with the existing hard tier cap.
- AI pilots also pay hunger upkeep and consume the same replenished food pool.

## Protected systems

Shop prices, Stars offers, inventory, player profiles, saved progression, clan data and paid-currency balances are unchanged. Movement, PvP, boosts, food absorption and hunger remain server-authoritative. Existing player and object coordinates are preserved by the arena scaling routine.

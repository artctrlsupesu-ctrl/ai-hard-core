export const ECONOMY_CONFIG = Object.freeze({
  startingGold: 1000,
  commonResources: Object.freeze([
    Object.freeze({ id: "biomass", name: "Біомаса", startingAmount: 5 }),
    Object.freeze({ id: "alloy", name: "Сплав", startingAmount: 5 }),
    Object.freeze({ id: "energy", name: "Енергія", startingAmount: 5 })
  ]),
  boosterPriceAnchor: 1000
});

export const GAME_SHOP_ITEMS = Object.freeze([
  Object.freeze({
    id: "boost_5m", name: "Імпульсний бустер", type: "booster",
    description: "Швидкість +25% на 5 хвилин.", price: 120,
    effect: "speed_boost", durationMs: 300000
  }),
  Object.freeze({
    id: "mass_kit", name: "Набір маси", type: "booster",
    description: "+20 маси на наступний раунд.", price: 180,
    effect: "next_round_mass", amount: 20
  }),
  Object.freeze({
    id: "pellet_magnet", name: "Магніт біомаси", type: "booster",
    description: "Радіус збору частинок +20% на 10 секунд.", price: 200,
    effect: "pellet_magnet", durationMs: 10000
  }),
  Object.freeze({
    id: "eject_efficiency", name: "Ефективний викид", type: "booster",
    description: "Викидання коштує 3 замість 5 маси протягом 10 секунд.", price: 200,
    effect: "eject_efficiency", durationMs: 10000
  }),
  Object.freeze({
    id: "respawn_reserve", name: "Резерв відродження", type: "booster",
    description: "+10 стартової маси на наступний раунд.", price: 300,
    effect: "next_round_mass", amount: 10
  }),
  Object.freeze({
    id: "skin_azure", name: "Azure", type: "skin",
    description: "Космічний блакитний корпус.", price: 250
  }),
  Object.freeze({
    id: "skin_nebula", name: "Nebula", type: "skin",
    description: "Фіолетове сяйво туманності.", price: 400
  }),
  Object.freeze({
    id: "skin_solar", name: "Solar", type: "skin",
    description: "Золоте сонячне забарвлення.", price: 600
  })
]);

export const BOOSTER_PRICE_TOTAL = GAME_SHOP_ITEMS
  .filter(item => item.type === "booster")
  .reduce((sum, item) => sum + item.price, 0);

if (BOOSTER_PRICE_TOTAL !== ECONOMY_CONFIG.boosterPriceAnchor) {
  throw new Error("VOID economy price anchor mismatch.");
}

export async function ensureNewPlayerEconomy(db, userId, displayName) {
  const result = await db.prepare(`
    INSERT OR IGNORE INTO VoidPlayerProfiles (user_id, display_name, coins)
    VALUES (?, ?, ?)
  `).bind(String(userId), String(displayName || "Pilot"), ECONOMY_CONFIG.startingGold).run();

  const created = Number(result?.meta?.changes) === 1;
  if (created) {
    for (const resource of ECONOMY_CONFIG.commonResources) {
      await db.prepare(`
        INSERT OR IGNORE INTO VoidPlayerResources (user_id, resource_key, quantity)
        VALUES (?, ?, ?)
      `).bind(String(userId), resource.id, resource.startingAmount).run();
    }
  }
  return created;
}

export function withGoldAlias(profile) {
  if (!profile) return profile;
  return { ...profile, gold: Number(profile.coins) || 0 };
}

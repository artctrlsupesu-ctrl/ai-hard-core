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
    description: "Швидкість +10% на 10 секунд.", price: 120,
    effect: "speed_boost", durationMs: 10000
  }),
  Object.freeze({
    id: "mass_kit", name: "Набір маси", type: "booster",
    description: "+5 маси на наступний раунд.", price: 180,
    effect: "next_round_mass", amount: 5
  }),
  Object.freeze({
    id: "pellet_magnet", name: "Магніт біомаси", type: "booster",
    description: "Радіус збору частинок +10% на 10 секунд.", price: 200,
    effect: "pellet_magnet", durationMs: 10000
  }),
  Object.freeze({
    id: "eject_efficiency", name: "Ефективний викид", type: "booster",
    description: "Викидання коштує 4 замість 5 маси протягом 10 секунд.", price: 200,
    effect: "eject_efficiency", durationMs: 10000
  }),
  Object.freeze({
    id: "respawn_reserve", name: "Резерв відродження", type: "booster",
    description: "+3 стартової маси на наступний раунд.", price: 300,
    effect: "next_round_mass", amount: 3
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
  }),
  Object.freeze({ id: "trail_comet", name: "Comet Trail", type: "trail", description: "Блакитний слід за клітиною.", price: 280, stars_price: 20 }),
  Object.freeze({ id: "trail_nebula", name: "Nebula Trail", type: "trail", description: "Фіолетовий космічний слід.", price: 420, stars_price: 30 }),
  Object.freeze({ id: "absorb_pulse", name: "Pulse Absorption", type: "absorb_effect", description: "Короткий бірюзовий імпульс поглинання.", price: 320, stars_price: 25 }),
  Object.freeze({ id: "absorb_nova", name: "Nova Absorption", type: "absorb_effect", description: "Золотий спалах під час поглинання.", price: 480, stars_price: 35 }),
  Object.freeze({ id: "frame_cyan", name: "Cyan Frame", type: "profile_frame", description: "Блакитна рамка публічного профілю.", price: 350, stars_price: 25 }),
  Object.freeze({ id: "frame_gold", name: "Solar Frame", type: "profile_frame", description: "Золота рамка публічного профілю.", price: 550, stars_price: 40 })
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


export const QUEST_CONFIG = Object.freeze({
  dailyRewardGold: 50,
  dailyQuests: Object.freeze([
    Object.freeze({
      id: "scavenger",
      name: "Планктонний збір",
      description: "Збери 20 частинок за день.",
      stat: "pellets_collected",
      target: 20,
      rewardGold: 25
    }),
    Object.freeze({
      id: "growth",
      name: "Нарощування маси",
      description: "Набери 5 одиниць маси за день.",
      stat: "mass_gained",
      target: 5,
      rewardGold: 30
    }),
    Object.freeze({
      id: "predator",
      name: "Мисливець",
      description: "Поглинь одного суперника за день.",
      stat: "players_eaten",
      target: 1,
      rewardGold: 40
    })
  ])
});

export function getKyivDateKey(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Kyiv",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return values.year + "-" + values.month + "-" + values.day;
}

export function getDailyQuestProgress(stats = {}, claimedIds = []) {
  const claimed = new Set(claimedIds);
  return QUEST_CONFIG.dailyQuests.map(quest => {
    const raw = Number(stats[quest.stat]) || 0;
    const progress = Math.min(quest.target, Math.max(0, raw));
    const isClaimed = claimed.has(quest.id);
    return {
      ...quest,
      progress,
      completed: progress >= quest.target,
      claimed: isClaimed,
      claimable: progress >= quest.target && !isClaimed
    };
  });
}

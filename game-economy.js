export const ECONOMY_CONFIG = Object.freeze({
  startingGold: 3000,
  commonResources: Object.freeze([
    Object.freeze({ id: "biomass", name: "Біомаса", startingAmount: 5 }),
    Object.freeze({ id: "alloy", name: "Сплав", startingAmount: 5 }),
    Object.freeze({ id: "energy", name: "Енергія", startingAmount: 5 })
  ]),
  boosterPriceAnchor: 2540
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
    description: "Магніт притягує частинки з відстані до 2,1 радіуса клітини протягом 10 секунд.", price: 200,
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
    id: "warp_drive", name: "Варп-прискорювач", type: "booster",
    description: "Швидкість +10% на 20 секунд. Подовжує активний імпульс.", price: 300,
    effect: "speed_boost", durationMs: 20000
  }),
  Object.freeze({
    id: "singularity_magnet", name: "Магніт сингулярності", type: "booster",
    description: "Посилений магніт притягує частинки з відстані до 2,1 радіуса клітини протягом 25 секунд.", price: 380,
    effect: "pellet_magnet", durationMs: 25000
  }),
  Object.freeze({
    id: "double_mass", name: "Подвійний метаболізм", type: "booster",
    description: "Подвоює масу, отриману зі звичайних частинок, протягом 8 секунд.", price: 320,
    effect: "double_mass", durationMs: 8000
  }),
  Object.freeze({
    id: "shield_pulse", name: "Фазовий щит", type: "booster",
    description: "Захищає від поглинання іншими гравцями протягом 6 секунд.", price: 260,
    effect: "shield", durationMs: 6000
  }),
  Object.freeze({
    id: "absorb_lens", name: "Лінза поглинання", type: "booster",
    description: "Збільшує радіус поглинання суперників на 35% протягом 7 секунд.", price: 280,
    effect: "absorb_radius", durationMs: 7000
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

export const GAME_CRAFT_RECIPES = Object.freeze([
  Object.freeze({ id: "craft_speed_boost", item_id: "boost_5m", name: "Імпульсний бустер", cost: Object.freeze({ biomass: 2, alloy: 1, energy: 2 }) }),
  Object.freeze({ id: "craft_mass_kit", item_id: "mass_kit", name: "Набір маси", cost: Object.freeze({ biomass: 4, alloy: 1, energy: 2 }) }),
  Object.freeze({ id: "craft_pellet_magnet", item_id: "pellet_magnet", name: "Магніт біомаси", cost: Object.freeze({ biomass: 3, alloy: 1, energy: 2 }) }),
  Object.freeze({ id: "craft_eject_efficiency", item_id: "eject_efficiency", name: "Ефективний викид", cost: Object.freeze({ biomass: 1, alloy: 3, energy: 2 }) }),
  Object.freeze({ id: "craft_respawn_reserve", item_id: "respawn_reserve", name: "Резерв відродження", cost: Object.freeze({ biomass: 2, alloy: 2, energy: 2 }) }),
  Object.freeze({ id: "craft_warp_drive", item_id: "warp_drive", name: "Варп-прискорювач", cost: Object.freeze({ biomass: 3, alloy: 2, energy: 3 }) }),
  Object.freeze({ id: "craft_singularity_magnet", item_id: "singularity_magnet", name: "Магніт сингулярності", cost: Object.freeze({ biomass: 3, alloy: 2, energy: 3 }) }),
  Object.freeze({ id: "craft_double_mass", item_id: "double_mass", name: "Подвійний метаболізм", cost: Object.freeze({ biomass: 4, alloy: 2, energy: 3 }) }),
  Object.freeze({ id: "craft_shield_pulse", item_id: "shield_pulse", name: "Фазовий щит", cost: Object.freeze({ biomass: 2, alloy: 3, energy: 3 }) }),
  Object.freeze({ id: "craft_absorb_lens", item_id: "absorb_lens", name: "Лінза поглинання", cost: Object.freeze({ biomass: 3, alloy: 3, energy: 2 }) })
]);

export function calculateRoundResourceReward(participant = {}, isWinner = false) {
  const pellets = Math.max(0, Number(participant.pellets_collected) || 0);
  const eaten = Math.max(0, Number(participant.players_eaten) || 0);
  const events = Math.max(0, Number(participant.events_survived) || 0);
  const hunterDefeats = Math.max(0, Number(participant.hunter_defeats) || 0);
  return {
    biomass: Math.min(8, 1 + Math.floor(pellets / 25)),
    alloy: Math.min(5, Math.floor(eaten / 2) + (isWinner ? 2 : 0)),
    energy: Math.min(5, 1 + Math.floor(events / 2) + Math.min(2, hunterDefeats))
  };
}

export const BOOSTER_PRICE_TOTAL = GAME_SHOP_ITEMS
  .filter(item => item.type === "booster")
  .reduce((sum, item) => sum + item.price, 0);

if (BOOSTER_PRICE_TOTAL !== ECONOMY_CONFIG.boosterPriceAnchor) {
  throw new Error("VOID economy price anchor mismatch.");
}

export async function purchaseInventoryItem(db, userId, item) {
  if (!db || typeof db.batch !== "function" || !userId ||
      !item || typeof item.id !== "string" || typeof item.type !== "string" ||
      !Number.isSafeInteger(item.price) || item.price <= 0) {
    return { success: false, error: "Invalid purchase request." };
  }

  // D1 batch runs both statements in one transaction. SQLite changes() gates
  // the inventory credit on the immediately preceding conditional gold debit.
  const results = await db.batch([
    db.prepare(`
      UPDATE VoidPlayerProfiles
      SET coins = coins - ?, updated_at = CURRENT_TIMESTAMP
      WHERE user_id = ? AND coins >= ?
    `).bind(item.price, String(userId), item.price),
    db.prepare(`
      INSERT INTO VoidInventory (user_id, item_id, item_type, quantity)
      SELECT ?, ?, ?, 1
      WHERE changes() = 1
      ON CONFLICT(user_id, item_id) DO UPDATE
      SET quantity = VoidInventory.quantity + 1
    `).bind(String(userId), item.id, item.type)
  ]);

  if (Number(results?.[0]?.meta?.changes) !== 1) {
    return { success: false, error: "Not enough gold." };
  }
  if (Number(results?.[1]?.meta?.changes) !== 1) {
    throw new Error("Purchase debit completed without granting the inventory item.");
  }
  return { success: true, item_id: item.id };
}

async function applyClaimedGoldReward(db, claimSql, claimArgs, userId, rewardGold, duplicateMessage) {
  if (!db || typeof db.batch !== "function" || !userId ||
      !Number.isSafeInteger(rewardGold) || rewardGold <= 0) {
    return { success: false, error: "Invalid reward claim." };
  }
  const results = await db.batch([
    db.prepare(claimSql).bind(...claimArgs),
    db.prepare(`
      UPDATE VoidPlayerProfiles
      SET coins = coins + ?, updated_at = CURRENT_TIMESTAMP
      WHERE user_id = ? AND changes() = 1
    `).bind(rewardGold, String(userId))
  ]);
  if (Number(results?.[0]?.meta?.changes) !== 1) {
    return { success: false, error: duplicateMessage };
  }
  if (Number(results?.[1]?.meta?.changes) !== 1) {
    throw new Error("Reward claim was recorded without crediting gold.");
  }
  return { success: true, reward_gold: rewardGold };
}

export async function claimQuestGoldReward(db, userId, date, quest) {
  if (!quest || typeof quest.id !== "string" || !date) {
    return { success: false, error: "Invalid quest reward claim." };
  }
  return applyClaimedGoldReward(
    db,
    "INSERT OR IGNORE INTO VoidQuestClaims (user_id, claim_date, quest_id, reward_gold) VALUES (?, ?, ?, ?)",
    [String(userId), String(date), quest.id, quest.rewardGold],
    userId,
    quest.rewardGold,
    "Quest reward already claimed."
  );
}

export async function claimDailyGoldReward(db, userId, date, rewardGold) {
  if (!date) return { success: false, error: "Invalid daily reward claim." };
  return applyClaimedGoldReward(
    db,
    "INSERT OR IGNORE INTO VoidDailyClaims (user_id, claim_date, reward_gold) VALUES (?, ?, ?)",
    [String(userId), String(date), rewardGold],
    userId,
    rewardGold,
    "Daily reward already claimed."
  );
}

export async function activateInventoryBooster(db, userId, item, now = Date.now()) {
  if (!db || typeof db.batch !== "function" || !userId ||
      !item || typeof item.id !== "string" || item.type !== "booster") {
    return { success: false, error: "Invalid booster activation request." };
  }

  let effectStatement;
  if (["speed_boost", "pellet_magnet", "eject_efficiency", "double_mass", "shield", "absorb_radius"].includes(item.effect)) {
    if (!Number.isSafeInteger(item.durationMs) || item.durationMs <= 0 ||
        !Number.isFinite(now) || now < 0) {
      return { success: false, error: "Invalid booster duration." };
    }
    if (item.effect === "speed_boost") {
      effectStatement = db.prepare(`
        UPDATE VoidPlayerBoosters
        SET speed_boost_until = MAX(speed_boost_until, ?) + ?, updated_at = CURRENT_TIMESTAMP
        WHERE user_id = ? AND changes() = 1
      `).bind(now, item.durationMs, String(userId));
    } else {
      const columns = {
        pellet_magnet: "pellet_magnet_until",
        eject_efficiency: "eject_efficiency_until",
        double_mass: "double_mass_until",
        shield: "shield_until",
        absorb_radius: "absorb_radius_until"
      };
      const column = columns[item.effect];
      effectStatement = db.prepare(`
        UPDATE VoidPlayerBoosterEffects
        SET ${column} = MAX(${column}, ?) + ?, updated_at = CURRENT_TIMESTAMP
        WHERE user_id = ? AND changes() = 1
      `).bind(now, item.durationMs, String(userId));
    }
  } else if (item.effect === "next_round_mass") {
    if (!Number.isSafeInteger(item.amount) || item.amount <= 0) {
      return { success: false, error: "Invalid booster amount." };
    }
    effectStatement = db.prepare(`
      UPDATE VoidPlayerBoosters
      SET next_round_mass = MIN(90, next_round_mass + ?), updated_at = CURRENT_TIMESTAMP
      WHERE user_id = ? AND changes() = 1
    `).bind(item.amount, String(userId));
  } else {
    return { success: false, error: "Unsupported booster effect." };
  }

  const results = await db.batch([
    db.prepare(`
      UPDATE VoidInventory
      SET quantity = quantity - 1
      WHERE user_id = ? AND item_id = ? AND item_type = 'booster' AND quantity >= 1
    `).bind(String(userId), item.id),
    effectStatement,
    db.prepare(`
      DELETE FROM VoidInventory
      WHERE user_id = ? AND item_id = ? AND item_type = 'booster' AND quantity <= 0
    `).bind(String(userId), item.id)
  ]);

  if (Number(results?.[0]?.meta?.changes) !== 1) {
    return { success: false, error: "Booster is not in your inventory." };
  }
  if (Number(results?.[1]?.meta?.changes) !== 1) {
    throw new Error("Booster was consumed but its effect was not applied.");
  }
  return { success: true, item_id: item.id };
}

export async function craftInventoryItem(db, userId, recipe, itemType = "booster") {
  if (!db || typeof db.batch !== "function" || !userId ||
      !recipe || typeof recipe.id !== "string" || typeof recipe.item_id !== "string" ||
      typeof itemType !== "string") {
    return { success: false, error: "Invalid crafting request." };
  }
  const ingredients = Object.entries(recipe.cost || {})
    .filter(([key, amount]) => /^[a-z_]{1,24}$/.test(key) && Number.isSafeInteger(amount) && amount > 0);
  if (!ingredients.length || ingredients.length !== Object.keys(recipe.cost || {}).length) {
    return { success: false, error: "Invalid crafting recipe." };
  }

  const caseSql = ingredients.map(() => "WHEN ? THEN ?").join(" ");
  const keySql = ingredients.map(() => "?").join(", ");
  const updateArgs = [
    ...ingredients.flatMap(([key, amount]) => [key, amount]),
    String(userId),
    ...ingredients.map(([key]) => key),
    ...ingredients.flatMap(([key, amount]) => [key, amount]),
    String(userId),
    ...ingredients.map(([key]) => key),
    ...ingredients.flatMap(([key, amount]) => [key, amount])
  ];
  const results = await db.batch([
    db.prepare(`
      UPDATE VoidPlayerResources
      SET quantity = quantity - CASE resource_key ${caseSql} ELSE 0 END,
          updated_at = CURRENT_TIMESTAMP
      WHERE user_id = ?
        AND resource_key IN (${keySql})
        AND quantity >= CASE resource_key ${caseSql} ELSE 0 END
        AND (SELECT COUNT(*) FROM VoidPlayerResources
             WHERE user_id = ? AND resource_key IN (${keySql})
               AND quantity >= CASE resource_key ${caseSql} ELSE 0 END) = ${ingredients.length}
    `).bind(...updateArgs),
    db.prepare(`
      INSERT INTO VoidInventory (user_id, item_id, item_type, quantity)
      SELECT ?, ?, ?, 1
      WHERE changes() = ${ingredients.length}
      ON CONFLICT(user_id, item_id) DO UPDATE
      SET quantity = VoidInventory.quantity + 1
    `).bind(String(userId), recipe.item_id, itemType)
  ]);

  if (Number(results?.[0]?.meta?.changes) !== ingredients.length) {
    return { success: false, error: "Not enough crafting resources." };
  }
  if (Number(results?.[1]?.meta?.changes) !== 1) {
    throw new Error("Crafting resources were consumed without granting the item.");
  }
  return { success: true, item_id: recipe.item_id };
}

export async function ensureNewPlayerEconomy(db, userId, displayName) {
  const result = await db.prepare(`
    INSERT OR IGNORE INTO VoidPlayerProfiles (user_id, display_name, coins)
    VALUES (?, ?, ?)
  `).bind(String(userId), String(displayName || "Pilot"), ECONOMY_CONFIG.startingGold).run();

  const created = Number(result?.meta?.changes) === 1;
  // Idempotent resource initialization also upgrades profiles created before the resource system existed.
  for (const resource of ECONOMY_CONFIG.commonResources) {
    await db.prepare(`
      INSERT OR IGNORE INTO VoidPlayerResources (user_id, resource_key, quantity)
      VALUES (?, ?, ?)
    `).bind(String(userId), resource.id, resource.startingAmount).run();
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


// XP thresholds grow by 50 per level: 100 XP for level 2, then 150, 200, etc.
export function getPlayerLevelProgress(totalXp = 0) {
  let remaining = Math.max(0, Math.floor(Number(totalXp) || 0));
  let level = 1;
  let requiredXp = 100;
  while (remaining >= requiredXp && level < 10000) {
    remaining -= requiredXp;
    level += 1;
    requiredXp = 100 + (level - 1) * 50;
  }
  return {
    level,
    current_level_xp: remaining,
    next_level_xp: requiredXp,
    progress: Math.max(0, Math.min(1, remaining / requiredXp)),
    total_xp: Math.max(0, Math.floor(Number(totalXp) || 0))
  };
}


// Account level is intentionally cosmetic/progression-only. Never feed this
// result into combat stats, movement, mass, absorption, or booster potency.
export function getPlayerLevelRewards(level = 1) {
  const safeLevel = Math.max(1, Math.min(10000, Math.floor(Number(level) || 1)));
  const milestones = [
    { level: 5, reward: "profile_frame_bronze", type: "cosmetic" },
    { level: 10, reward: "title_veteran", type: "cosmetic" },
    { level: 20, reward: "emote_signal", type: "cosmetic" },
    { level: 35, reward: "profile_frame_aurora", type: "cosmetic" },
    { level: 50, reward: "title_elite_pilot", type: "cosmetic" },
    { level: 75, reward: "emote_supernova", type: "cosmetic" },
    { level: 100, reward: "profile_frame_singularity", type: "cosmetic" }
  ];
  return milestones.filter(item => item.level <= safeLevel);
}

export const ECONOMY_CONFIG = Object.freeze({
  // Starter balance: enough for five highest-priced boosters.
  startingGold: 1000,
  boosterPriceAnchor: 1220
});

export const GAME_SHOP_ITEMS = Object.freeze([
  Object.freeze({
    id: "boost_5m", name: "Імпульсний розгін", type: "booster",
    description: "Швидкість +10% на 10 секунд.", price: 100,
    effect: "speed_boost", durationMs: 10000, maxStackDurationMs: 30000
  }),
  Object.freeze({
    id: "pellet_magnet", name: "Магніт частинок", type: "booster",
    description: "Магніт притягує частинки з відстані до 2,1 радіуса клітини протягом 10 секунд.", price: 130,
    effect: "pellet_magnet", durationMs: 10000, maxStackDurationMs: 30000
  }),
  Object.freeze({
    id: "eject_efficiency", name: "Ефективний викид", type: "booster",
    description: "Викидання коштує 4 замість 5 маси протягом 10 секунд.", price: 130,
    effect: "eject_efficiency", durationMs: 10000, maxStackDurationMs: 30000
  }),
  Object.freeze({
    id: "warp_drive", name: "Варп-прискорювач", type: "booster",
    description: "Швидкість +10% на 20 секунд. Подовжує активний імпульс.", price: 180,
    effect: "speed_boost", durationMs: 20000, maxStackDurationMs: 30000
  }),
  Object.freeze({
    id: "singularity_magnet", name: "Магніт сингулярності", type: "booster",
    description: "Посилений магніт притягує частинки з відстані до 2,1 радіуса клітини протягом 25 секунд.", price: 200,
    effect: "pellet_magnet", durationMs: 25000, maxStackDurationMs: 45000
  }),
  Object.freeze({
    id: "double_mass", name: "Подвійний метаболізм", type: "booster",
    description: "Подвоює масу з кожної підібраної частинки протягом 8 секунд.", price: 180,
    effect: "double_mass", durationMs: 8000, maxStackDurationMs: 16000
  }),
  Object.freeze({
    id: "shield_pulse", name: "Фазовий щит", type: "booster",
    description: "Захищає від поглинання іншими гравцями протягом 6 секунд.", price: 160,
    effect: "shield", durationMs: 6000, maxStackDurationMs: 12000
  }),
  Object.freeze({
    id: "absorb_lens", name: "Лінза поглинання", type: "booster",
    description: "Збільшує радіус поглинання суперників на 35% протягом 7 секунд.", price: 140,
    effect: "absorb_radius", durationMs: 7000, maxStackDurationMs: 14000
  }),
  Object.freeze({
    id: "skin_azure", name: "Azure", type: "skin",
    description: "Аватар швидкості: +2% до руху. Балансний пасивний бонус.", price: 250
  }),
  Object.freeze({
    id: "skin_nebula", name: "Nebula", type: "skin",
    description: "Аватар поглинання: +4% до радіуса поглинання. Балансний пасивний бонус.", price: 400
  }),
  Object.freeze({
    id: "skin_solar", name: "Solar", type: "skin",
    description: "Сонячне ядро: +5% до відновлення енергії ривка. Балансний пасивний бонус.", price: 600
  }),
  Object.freeze({ id: "trail_comet", name: "Comet Trail", type: "trail", description: "Блакитний слід за клітиною.", price: 280 }),
  Object.freeze({ id: "trail_nebula", name: "Nebula Trail", type: "trail", description: "Фіолетовий космічний слід.", price: 420 }),
  Object.freeze({ id: "absorb_pulse", name: "Pulse Absorption", type: "absorb_effect", description: "Короткий бірюзовий імпульс поглинання.", price: 320 }),
  Object.freeze({ id: "absorb_nova", name: "Nova Absorption", type: "absorb_effect", description: "Золотий спалах під час поглинання.", price: 480 }),
  Object.freeze({ id: "frame_cyan", name: "Cyan Frame", type: "profile_frame", description: "Блакитна рамка публічного профілю.", price: 350 }),
  Object.freeze({ id: "frame_gold", name: "Solar Frame", type: "profile_frame", description: "Золота рамка публічного профілю.", price: 550 })
]);


export const GAME_STARS_OFFERS = Object.freeze([
  Object.freeze({ id: "gold_1", name: "Малий запас", description: "500 золота для перших покупок.", stars: 1, gold: 500, items: Object.freeze([]) }),
  Object.freeze({ id: "gold_2", name: "Пілотський запас", description: "1200 золота з невеликим бонусом.", stars: 2, gold: 1200, items: Object.freeze([]) }),
  Object.freeze({ id: "bundle_5", name: "Стартовий набір", description: "3000 золота та 5 різних бустерів. Акційна пропозиція.", stars: 5, gold: 3000, badge: "АКЦІЯ", items: Object.freeze([
    Object.freeze({ id: "boost_5m", quantity: 1 }),
    Object.freeze({ id: "pellet_magnet", quantity: 1 }),
    Object.freeze({ id: "eject_efficiency", quantity: 1 }),
    Object.freeze({ id: "double_mass", quantity: 1 }),
    Object.freeze({ id: "shield_pulse", quantity: 1 })
  ]) }),
  Object.freeze({ id: "bundle_10", name: "Експедиційний набір", description: "7000 золота та 10 бустерів.", stars: 10, gold: 7000, items: Object.freeze([
    Object.freeze({ id: "boost_5m", quantity: 2 }),
    Object.freeze({ id: "pellet_magnet", quantity: 2 }),
    Object.freeze({ id: "eject_efficiency", quantity: 2 }),
    Object.freeze({ id: "double_mass", quantity: 2 }),
    Object.freeze({ id: "shield_pulse", quantity: 2 })
  ]) }),
  Object.freeze({ id: "bundle_20", name: "Набір Супернової", description: "16000 золота та 20 бустерів — найбільша пропозиція магазину.", stars: 20, gold: 16000, badge: "МАКСІМУМ", items: Object.freeze([
    Object.freeze({ id: "boost_5m", quantity: 4 }),
    Object.freeze({ id: "pellet_magnet", quantity: 4 }),
    Object.freeze({ id: "eject_efficiency", quantity: 4 }),
    Object.freeze({ id: "double_mass", quantity: 4 }),
    Object.freeze({ id: "shield_pulse", quantity: 4 })
  ]) })
]);

export function getStarsOffer(offerId) {
  return GAME_STARS_OFFERS.find(offer => offer.id === String(offerId || "")) || null;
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

export const CRAFT_RECIPES = Object.freeze([
  Object.freeze({ id: "craft_warp_drive", name: "Варп-прискорювач", output_item_id: "warp_drive", ingredients: Object.freeze([Object.freeze({ item_id: "boost_5m", quantity: 1 }), Object.freeze({ item_id: "pellet_magnet", quantity: 1 })]) }),
  Object.freeze({ id: "craft_singularity_magnet", name: "Магніт сингулярності", output_item_id: "singularity_magnet", ingredients: Object.freeze([Object.freeze({ item_id: "pellet_magnet", quantity: 2 })]) }),
  Object.freeze({ id: "craft_double_mass", name: "Подвійний метаболізм", output_item_id: "double_mass", ingredients: Object.freeze([Object.freeze({ item_id: "boost_5m", quantity: 1 }), Object.freeze({ item_id: "eject_efficiency", quantity: 1 })]) })
]);

export async function craftInventoryItem(db, userId, recipeId) {
  if (!db?.batch || !userId || typeof recipeId !== "string") return { success: false, error: "Некоректний запит на крафт." };
  const recipe = CRAFT_RECIPES.find(item => item.id === recipeId);
  if (!recipe) return { success: false, error: "Невідомий рецепт." };
  const output = GAME_SHOP_ITEMS.find(item => item.id === recipe.output_item_id);
  if (!output) return { success: false, error: "Результат рецепта недоступний." };
  const ingredients = recipe.ingredients, ids = ingredients.map(item => item.item_id);
  const caseSql = "CASE item_id " + ingredients.map(() => "WHEN ? THEN ?").join(" ") + " ELSE 0 END";
  const caseArgs = ingredients.flatMap(item => [item.item_id, item.quantity]);
  const placeholders = ids.map(() => "?").join(", "), count = ingredients.length;
  const statements = [
    db.prepare("UPDATE VoidInventory SET quantity = quantity - (" + caseSql + ") WHERE user_id = ? AND item_id IN (" + placeholders + ") AND quantity >= (" + caseSql + ") AND (SELECT COUNT(*) FROM VoidInventory WHERE user_id = ? AND item_id IN (" + placeholders + ") AND quantity >= (" + caseSql + ")) = ?").bind(...caseArgs, String(userId), ...ids, ...caseArgs, String(userId), ...ids, ...caseArgs, count),
    db.prepare("INSERT INTO VoidInventory (user_id, item_id, item_type, quantity) SELECT ?, ?, ?, 1 WHERE changes() = ? ON CONFLICT(user_id, item_id) DO UPDATE SET quantity = MIN(1000000, VoidInventory.quantity + 1)").bind(String(userId), output.id, output.type, count),
    db.prepare("DELETE FROM VoidInventory WHERE user_id = ? AND item_id IN (" + placeholders + ") AND quantity <= 0").bind(String(userId), ...ids)
  ];
  const results = await db.batch(statements);
  if (Number(results?.[0]?.meta?.changes) !== count || Number(results?.[1]?.meta?.changes) !== 1) return { success: false, error: "Недостатньо інгредієнтів для цього рецепта." };
  return { success: true, recipe_id: recipe.id, item_id: output.id, item_name: output.name };
}
export async function activateInventoryBooster(db, userId, item, now = Date.now()) {
  if (!db || typeof db.batch !== "function" || !userId ||
      !item || typeof item.id !== "string" || item.type !== "booster") {
    return { success: false, error: "Invalid booster activation request." };
  }

  let effectStatement;
  if (["speed_boost", "pellet_magnet", "eject_efficiency", "double_mass", "shield", "absorb_radius"].includes(item.effect)) {
    if (!Number.isSafeInteger(item.durationMs) || item.durationMs <= 0 ||
        !Number.isSafeInteger(item.maxStackDurationMs) || item.maxStackDurationMs < item.durationMs ||
        !Number.isFinite(now) || now < 0) {
      return { success: false, error: "Invalid booster duration." };
    }
    if (item.effect === "speed_boost") {
      effectStatement = db.prepare(`
        UPDATE VoidPlayerBoosters
        SET speed_boost_until = MIN(?, MAX(speed_boost_until, ?) + ?), updated_at = CURRENT_TIMESTAMP
        WHERE user_id = ? AND changes() = 1
      `).bind(now + item.maxStackDurationMs, now, item.durationMs, String(userId));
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
        SET ${column} = MIN(?, MAX(${column}, ?) + ?), updated_at = CURRENT_TIMESTAMP
        WHERE user_id = ? AND changes() = 1
      `).bind(now + item.maxStackDurationMs, now, item.durationMs, String(userId));
    }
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

export async function ensureNewPlayerEconomy(db, userId, displayName) {
  const result = await db.prepare(`
    INSERT OR IGNORE INTO VoidPlayerProfiles (user_id, display_name, coins)
    VALUES (?, ?, ?)
  `).bind(String(userId), String(displayName || "Pilot"), ECONOMY_CONFIG.startingGold).run();

  return Number(result?.meta?.changes) === 1;
}

export function withGoldAlias(profile) {
  if (!profile) return profile;
  return { ...profile, gold: Number(profile.coins) || 0 };
}


export const QUEST_CONFIG = Object.freeze({
  dailyRewardGold: 35,
  dailyQuests: Object.freeze([
    Object.freeze({
      id: "scavenger",
      name: "Збір частинок",
      description: "Збери 20 частинок за день.",
      stat: "pellets_collected",
      target: 20,
      rewardGold: 15
    }),
    Object.freeze({
      id: "predator",
      name: "Мисливець",
      description: "Поглинь одного суперника за день.",
      stat: "players_eaten",
      target: 1,
      rewardGold: 25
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

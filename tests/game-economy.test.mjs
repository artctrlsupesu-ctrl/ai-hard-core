import test from "node:test";
import assert from "node:assert/strict";
import {
  BOOSTER_PRICE_TOTAL,
  ECONOMY_CONFIG,
  GAME_SHOP_ITEMS,
  ensureNewPlayerEconomy,
  withGoldAlias,
  QUEST_CONFIG,
  getDailyQuestProgress,
  getKyivDateKey,
  GAME_CRAFT_RECIPES,
  calculateRoundResourceReward,
  craftInventoryItem
} from "../game-economy.js";

test("new player economy starts with 3000 gold and no more than five common resources each", () => {
  assert.equal(ECONOMY_CONFIG.startingGold, 3000);
  assert.ok(ECONOMY_CONFIG.commonResources.length > 0);
  assert.ok(ECONOMY_CONFIG.commonResources.every(resource =>
    Number.isInteger(resource.startingAmount) &&
    resource.startingAmount >= 0 &&
    resource.startingAmount <= 5
  ));
});

test("the ten booster prices total exactly 2540 gold", () => {
  const boosters = GAME_SHOP_ITEMS.filter(item => item.type === "booster");
  assert.equal(boosters.length, 10);
  assert.equal(BOOSTER_PRICE_TOTAL, 2540);
  assert.equal(BOOSTER_PRICE_TOTAL, ECONOMY_CONFIG.boosterPriceAnchor);
});

test("booster effects remain bounded and time-limited", () => {
  const byId = Object.fromEntries(GAME_SHOP_ITEMS.map(item => [item.id, item]));
  assert.equal(byId.boost_5m.durationMs, 10000);
  assert.equal(byId.mass_kit.amount, 5);
  assert.equal(byId.pellet_magnet.durationMs, 10000);
  assert.equal(byId.eject_efficiency.durationMs, 10000);
  assert.equal(byId.respawn_reserve.amount, 3);
  assert.equal(byId.warp_drive.durationMs, 20000);
  assert.equal(byId.singularity_magnet.durationMs, 25000);
  assert.equal(byId.double_mass.durationMs, 8000);
  assert.equal(byId.shield_pulse.durationMs, 6000);
  assert.equal(byId.absorb_lens.durationMs, 7000);
  assert.equal(byId.double_mass.effect, "double_mass");
  assert.equal(byId.shield_pulse.effect, "shield");
  assert.equal(byId.absorb_lens.effect, "absorb_radius");
});

test("new player profile receives starting gold and five units of each configured resource exactly once", async () => {
  const statements = [];
  const db = {
    prepare(sql) {
      return {
        bind(...args) {
          return {
            async run() {
              statements.push({ sql, args });
              if (sql.includes("INSERT OR IGNORE INTO VoidPlayerProfiles")) return { meta: { changes: 1 } };
              return { meta: { changes: 1 } };
            }
          };
        }
      };
    }
  };
  const created = await ensureNewPlayerEconomy(db, "user-1", "Pilot");
  assert.equal(created, true);
  assert.deepEqual(statements[0].args, ["user-1", "Pilot", 3000]);
  const resourceRows = statements.filter(item => item.sql.includes("VoidPlayerResources"));
  assert.equal(resourceRows.length, 3);
  assert.ok(resourceRows.every(item => item.args[2] === 5));
});

test("existing player is not granted starting gold or resources again", async () => {
  let resourceWrites = 0;
  const db = {
    prepare(sql) {
      return {
        bind() {
          return {
            async run() {
              if (sql.includes("INSERT OR IGNORE INTO VoidPlayerProfiles")) return { meta: { changes: 0 } };
              if (sql.includes("VoidPlayerResources")) resourceWrites++;
              return { meta: { changes: 1 } };
            }
          };
        }
      };
    }
  };
  const created = await ensureNewPlayerEconomy(db, "user-2", "Pilot");
  assert.equal(created, false);
  // Legacy profiles are backfilled idempotently; INSERT OR IGNORE cannot overwrite earned balances.
  assert.equal(resourceWrites, 3);
});

test("profile exposes a gold alias without breaking legacy coins consumers", () => {
  const profile = withGoldAlias({ coins: 725, xp: 10 });
  assert.equal(profile.coins, 725);
  assert.equal(profile.gold, 725);
  assert.equal(withGoldAlias(null), null);
});


test("daily quest progress is capped, claimable once, and uses configured rewards", () => {
  const progress = getDailyQuestProgress({
    pellets_collected: 25,
    mass_gained: 7.5,
    players_eaten: 1
  }, ["growth"]);
  assert.equal(progress.length, 3);
  assert.equal(progress.find(item => item.id === "scavenger").claimable, true);
  assert.equal(progress.find(item => item.id === "scavenger").progress, 20);
  assert.equal(progress.find(item => item.id === "growth").claimed, true);
  assert.equal(progress.find(item => item.id === "growth").claimable, false);
  assert.equal(progress.find(item => item.id === "predator").rewardGold, 40);
  assert.equal(QUEST_CONFIG.dailyRewardGold, 50);
});

test("daily quest date key follows Kyiv local calendar", () => {
  assert.equal(getKyivDateKey(new Date("2026-12-20T12:00:00.000Z")), "2026-12-20");
});


test("cosmetic catalog exposes separate non-pay-to-win equipment categories", () => {
  const cosmetics = GAME_SHOP_ITEMS.filter(item => ["trail", "absorb_effect", "profile_frame"].includes(item.type));
  assert.deepEqual(new Set(cosmetics.map(item => item.type)), new Set(["trail", "absorb_effect", "profile_frame"]));
  assert.equal(new Set(cosmetics.map(item => item.id)).size, cosmetics.length);
  assert.ok(cosmetics.every(item => item.price > 0 && !item.effect && !item.amount));
});


test("Telegram Stars prices are integer XTR amounts and apply only to cosmetics", () => {
  const priced = GAME_SHOP_ITEMS.filter(item => item.stars_price !== undefined);
  assert.ok(priced.length >= 6);
  assert.ok(priced.every(item =>
    ["skin", "trail", "absorb_effect", "profile_frame"].includes(item.type) &&
    Number.isSafeInteger(item.stars_price) && item.stars_price > 0
  ));
  assert.equal(GAME_SHOP_ITEMS.filter(item => item.type === "booster" && item.stars_price !== undefined).length, 0);
});


test("daily quest rollover follows Kyiv midnight across UTC year boundary", () => {
  assert.equal(getKyivDateKey(new Date("2026-12-31T21:59:59.999Z")), "2026-12-31");
  assert.equal(getKyivDateKey(new Date("2026-12-31T22:00:00.000Z")), "2027-01-01");
});

test("daily quest rollover follows Kyiv daylight-saving offset", () => {
  assert.equal(getKyivDateKey(new Date("2026-03-28T21:59:59.999Z")), "2026-03-28");
  assert.equal(getKyivDateKey(new Date("2026-03-28T22:00:00.000Z")), "2026-03-29");
  assert.equal(getKyivDateKey(new Date("2026-10-24T20:59:59.999Z")), "2026-10-24");
  assert.equal(getKyivDateKey(new Date("2026-10-24T21:00:00.000Z")), "2026-10-25");
});

test("daily quest progress safely clamps negative and malformed statistics", () => {
  const progress = getDailyQuestProgress({
    pellets_collected: -10,
    mass_gained: "not-a-number",
    players_eaten: Number.POSITIVE_INFINITY
  });
  assert.equal(progress.find(item => item.id === "scavenger").progress, 0);
  assert.equal(progress.find(item => item.id === "growth").progress, 0);
  assert.equal(progress.find(item => item.id === "predator").progress, 1);
});


test("craft recipes are unique, affordable resource-only booster recipes", () => {
  assert.equal(GAME_CRAFT_RECIPES.length, 10);
  assert.equal(new Set(GAME_CRAFT_RECIPES.map(recipe => recipe.id)).size, 10);
  assert.ok(GAME_CRAFT_RECIPES.every(recipe =>
    recipe.item_id && Object.keys(recipe.cost).length === 3 &&
    Object.values(recipe.cost).every(amount => Number.isSafeInteger(amount) && amount > 0)
  ));
});

test("round resource rewards scale with measured play and stay capped", () => {
  assert.deepEqual(calculateRoundResourceReward({}, false), {
    biomass: 1, alloy: 0, energy: 1
  });
  assert.deepEqual(calculateRoundResourceReward({
    pellets_collected: 75, players_eaten: 4, events_survived: 6, hunter_defeats: 3
  }, true), { biomass: 4, alloy: 4, energy: 5 });
  assert.deepEqual(calculateRoundResourceReward({
    pellets_collected: 1000, players_eaten: 100, events_survived: 100, hunter_defeats: 100
  }, true), { biomass: 8, alloy: 5, energy: 5 });
});

test("crafting debits every required resource and grants the item in one atomic batch", async () => {
  let submitted;
  const db = {
    prepare(sql) { return { sql, bind(...args) { return { sql, args }; } }; },
    async batch(statements) {
      submitted = statements;
      return [{ meta: { changes: 3 } }, { meta: { changes: 1 } }];
    }
  };
  const recipe = GAME_CRAFT_RECIPES.find(item => item.id === "craft_speed_boost");
  const result = await craftInventoryItem(db, "pilot-1", recipe);
  assert.deepEqual(result, { success: true, item_id: "boost_5m" });
  assert.equal(submitted.length, 2);
  assert.ok(submitted[0].sql.includes("UPDATE VoidPlayerResources") && submitted[0].sql.includes("CASE resource_key"));
  assert.ok(submitted[1].sql.includes("INSERT INTO VoidInventory") && submitted[1].sql.includes("WHERE changes() = 3"));
  assert.equal(submitted[0].args.length, 26);
  assert.deepEqual(submitted[1].args, ["pilot-1", "boost_5m", "booster"]);
});

test("failed crafting does not debit partial resources or grant an item", async () => {
  let submitted;
  const db = {
    prepare(sql) { return { sql, bind(...args) { return { sql, args }; } }; },
    async batch(statements) {
      submitted = statements;
      return [{ meta: { changes: 0 } }, { meta: { changes: 0 } }];
    }
  };
  const result = await craftInventoryItem(db, "pilot-2", GAME_CRAFT_RECIPES[0]);
  assert.deepEqual(result, { success: false, error: "Not enough crafting resources." });
  assert.equal(submitted.length, 2);
  assert.ok(submitted[0].sql.includes("AND quantity >= CASE resource_key"));
  assert.ok(submitted[0].sql.includes("COUNT(*)") && submitted[0].sql.includes("quantity >= CASE resource_key"));
  assert.ok(submitted[1].sql.includes("WHERE changes() = 3"));
});

test("crafting rejects malformed recipes before touching the database", async () => {
  let called = false;
  const db = { async batch() { called = true; return []; } };
  const result = await craftInventoryItem(db, "pilot-3", {
    id: "bad", item_id: "boost_5m", cost: { biomass: -5 }
  });
  assert.equal(result.success, false);
  assert.equal(called, false);
});


test("gold purchase debits currency and credits inventory in one atomic D1 batch", async () => {
  let submitted;
  const db = {
    prepare(sql) {
      return { sql, bind(...args) { return { sql, args }; } };
    },
    async batch(statements) {
      submitted = statements;
      return [{ meta: { changes: 1 } }, { meta: { changes: 1 } }];
    }
  };
  const item = GAME_SHOP_ITEMS.find(entry => entry.id === "pellet_magnet");
  const result = await (await import("../game-economy.js")).purchaseInventoryItem(db, "pilot-atomic", item);
  assert.deepEqual(result, { success: true, item_id: "pellet_magnet" });
  assert.equal(submitted.length, 2);
  assert.ok(submitted[0].sql.includes("UPDATE VoidPlayerProfiles") && submitted[0].sql.includes("coins >= ?"));
  assert.ok(submitted[1].sql.includes("INSERT INTO VoidInventory") && submitted[1].sql.includes("WHERE changes() = 1") && submitted[1].sql.includes("ON CONFLICT"));
  assert.deepEqual(submitted[0].args, [item.price, "pilot-atomic", item.price]);
  assert.deepEqual(submitted[1].args, ["pilot-atomic", item.id, item.type]);
});

test("gold purchase never grants an item when the conditional debit changes no balance", async () => {
  let submitted;
  const db = {
    prepare(sql) { return { sql, bind(...args) { return { sql, args }; } }; },
    async batch(statements) {
      submitted = statements;
      return [{ meta: { changes: 0 } }, { meta: { changes: 0 } }];
    }
  };
  const item = GAME_SHOP_ITEMS.find(entry => entry.id === "boost_5m");
  const { purchaseInventoryItem } = await import("../game-economy.js");
  const result = await purchaseInventoryItem(db, "pilot-poor", item);
  assert.deepEqual(result, { success: false, error: "Not enough gold." });
  assert.equal(submitted.length, 2);
  assert.ok(submitted[1].sql.includes("WHERE changes() = 1"));
});

test("gold purchase rejects malformed item data before touching the database", async () => {
  let called = false;
  const { purchaseInventoryItem } = await import("../game-economy.js");
  const result = await purchaseInventoryItem({ async batch() { called = true; } }, "pilot-bad", {
    id: "free-gold", type: "booster", price: -100
  });
  assert.deepEqual(result, { success: false, error: "Invalid purchase request." });
  assert.equal(called, false);
});


test("booster activation consumes one inventory unit and gates the effect in the same batch", async () => {
  let submitted;
  const db = {
    prepare(sql) { return { sql, bind(...args) { return { sql, args }; } }; },
    async batch(statements) {
      submitted = statements;
      return [{ meta: { changes: 1 } }, { meta: { changes: 1 } }, { meta: { changes: 1 } }];
    }
  };
  const { activateInventoryBooster } = await import("../game-economy.js");
  const item = GAME_SHOP_ITEMS.find(entry => entry.id === "pellet_magnet");
  const result = await activateInventoryBooster(db, "pilot-boost", item, 5000);
  assert.deepEqual(result, { success: true, item_id: "pellet_magnet" });
  assert.equal(submitted.length, 3);
  assert.ok(submitted[0].sql.includes("UPDATE VoidInventory") && submitted[0].sql.includes("quantity >= 1"));
  assert.ok(submitted[1].sql.includes("UPDATE VoidPlayerBoosterEffects") && submitted[1].sql.includes("changes() = 1"));
  assert.ok(submitted[2].sql.includes("DELETE FROM VoidInventory") && submitted[2].sql.includes("quantity <= 0"));
  assert.deepEqual(submitted[0].args, ["pilot-boost", item.id]);
  assert.deepEqual(submitted[1].args, [5000, item.durationMs, "pilot-boost"]);
});

test("purchased double-mass, shield and absorb-radius boosters map to server effect columns", async () => {
  const { activateInventoryBooster } = await import("../game-economy.js");
  for (const [itemId, column] of [
    ["double_mass", "double_mass_until"],
    ["shield_pulse", "shield_until"],
    ["absorb_lens", "absorb_radius_until"]
  ]) {
    let submitted;
    const db = {
      prepare(sql) { return { sql, bind(...args) { return { sql, args }; } }; },
      async batch(statements) {
        submitted = statements;
        return [{ meta: { changes: 1 } }, { meta: { changes: 1 } }, { meta: { changes: 1 } }];
      }
    };
    const item = GAME_SHOP_ITEMS.find(entry => entry.id === itemId);
    const result = await activateInventoryBooster(db, "pilot-effects", item, 9000);
    assert.equal(result.success, true);
    assert.ok(submitted[1].sql.includes(column));
    assert.deepEqual(submitted[1].args, [9000, item.durationMs, "pilot-effects"]);
  }
});

test("booster activation does not apply an effect when inventory consumption affects no row", async () => {
  let submitted;
  const db = {
    prepare(sql) { return { sql, bind(...args) { return { sql, args }; } }; },
    async batch(statements) {
      submitted = statements;
      return [{ meta: { changes: 0 } }, { meta: { changes: 0 } }, { meta: { changes: 0 } }];
    }
  };
  const { activateInventoryBooster } = await import("../game-economy.js");
  const item = GAME_SHOP_ITEMS.find(entry => entry.id === "boost_5m");
  const result = await activateInventoryBooster(db, "pilot-empty", item, 5000);
  assert.deepEqual(result, { success: false, error: "Booster is not in your inventory." });
  assert.equal(submitted.length, 3);
  assert.ok(submitted[1].sql.includes("changes() = 1"));
});

test("booster activation validates effect values before touching inventory", async () => {
  let called = false;
  const { activateInventoryBooster } = await import("../game-economy.js");
  const result = await activateInventoryBooster({ async batch() { called = true; } }, "pilot-invalid", {
    id: "bad-booster", type: "booster", effect: "speed_boost", durationMs: -1
  }, 5000);
  assert.deepEqual(result, { success: false, error: "Invalid booster duration." });
  assert.equal(called, false);
});


test("quest reward claim records the unique claim and credits gold in one batch", async () => {
  let submitted;
  const db = {
    prepare(sql) { return { sql, bind(...args) { return { sql, args }; } }; },
    async batch(statements) {
      submitted = statements;
      return [{ meta: { changes: 1 } }, { meta: { changes: 1 } }];
    }
  };
  const { claimQuestGoldReward } = await import("../game-economy.js");
  const quest = QUEST_CONFIG.dailyQuests[0];
  const result = await claimQuestGoldReward(db, "pilot-quest", "2026-12-21", quest);
  assert.deepEqual(result, { success: true, reward_gold: quest.rewardGold });
  assert.equal(submitted.length, 2);
  assert.ok(submitted[0].sql.includes("INSERT OR IGNORE INTO VoidQuestClaims"));
  assert.ok(submitted[1].sql.includes("changes() = 1"));
  assert.deepEqual(submitted[0].args, ["pilot-quest", "2026-12-21", quest.id, quest.rewardGold]);
  assert.deepEqual(submitted[1].args, [quest.rewardGold, "pilot-quest"]);
});

test("duplicate quest claims do not credit gold", async () => {
  let submitted;
  const db = {
    prepare(sql) { return { sql, bind(...args) { return { sql, args }; } }; },
    async batch(statements) {
      submitted = statements;
      return [{ meta: { changes: 0 } }, { meta: { changes: 0 } }];
    }
  };
  const { claimQuestGoldReward } = await import("../game-economy.js");
  const result = await claimQuestGoldReward(db, "pilot-quest", "2026-12-21", QUEST_CONFIG.dailyQuests[0]);
  assert.deepEqual(result, { success: false, error: "Quest reward already claimed." });
  assert.ok(submitted[1].sql.includes("changes() = 1"));
});

test("daily reward claim records the date and credits gold in one batch", async () => {
  let submitted;
  const db = {
    prepare(sql) { return { sql, bind(...args) { return { sql, args }; } }; },
    async batch(statements) {
      submitted = statements;
      return [{ meta: { changes: 1 } }, { meta: { changes: 1 } }];
    }
  };
  const { claimDailyGoldReward } = await import("../game-economy.js");
  const result = await claimDailyGoldReward(db, "pilot-daily", "2026-12-21", QUEST_CONFIG.dailyRewardGold);
  assert.deepEqual(result, { success: true, reward_gold: QUEST_CONFIG.dailyRewardGold });
  assert.ok(submitted[0].sql.includes("INSERT OR IGNORE INTO VoidDailyClaims"));
  assert.ok(submitted[1].sql.includes("changes() = 1"));
});

test("duplicate daily reward claims do not credit gold", async () => {
  const db = {
    prepare(sql) { return { sql, bind(...args) { return { sql, args }; } }; },
    async batch() { return [{ meta: { changes: 0 } }, { meta: { changes: 0 } }]; }
  };
  const { claimDailyGoldReward } = await import("../game-economy.js");
  const result = await claimDailyGoldReward(db, "pilot-daily", "2026-12-21", QUEST_CONFIG.dailyRewardGold);
  assert.deepEqual(result, { success: false, error: "Daily reward already claimed." });
});


test("player levels use an escalating XP curve and report bounded progress", async () => {
  const { getPlayerLevelProgress } = await import("../game-economy.js");
  assert.deepEqual(getPlayerLevelProgress(0), { level: 1, current_level_xp: 0, next_level_xp: 100, progress: 0, total_xp: 0 });
  assert.equal(getPlayerLevelProgress(99).level, 1);
  assert.deepEqual(getPlayerLevelProgress(100), { level: 2, current_level_xp: 0, next_level_xp: 150, progress: 0, total_xp: 100 });
  assert.equal(getPlayerLevelProgress(249).level, 2);
  assert.equal(getPlayerLevelProgress(250).level, 3);
  assert.equal(getPlayerLevelProgress(250).next_level_xp, 200);
  assert.equal(getPlayerLevelProgress(350).current_level_xp, 100);
  assert.equal(getPlayerLevelProgress(-50).total_xp, 0);
});


test("account level milestones grant cosmetics only, never combat advantages", async () => {
  const { getPlayerLevelRewards } = await import("../game-economy.js");
  assert.deepEqual(getPlayerLevelRewards(1), []);
  assert.deepEqual(getPlayerLevelRewards(5), [
    { level: 5, reward: "profile_frame_bronze", type: "cosmetic" }
  ]);
  const rewards = getPlayerLevelRewards(100);
  assert.equal(rewards.length, 7);
  assert.ok(rewards.every(item => item.type === "cosmetic"));
  assert.equal(getPlayerLevelRewards(10000).length, 7);
  assert.equal(getPlayerLevelRewards(-20).length, 0);
});

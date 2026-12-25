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
} from "../game-economy.js";

test("new player testing balance is gold only; there are no crafting resources", () => {
  assert.equal(ECONOMY_CONFIG.startingGold, 1000);
  assert.equal("commonResources" in ECONOMY_CONFIG, false);
});

test("the eight booster prices fit the 1000-gold starter budget for five premium boosters", () => {
  const boosters = GAME_SHOP_ITEMS.filter(item => item.type === "booster");
  assert.equal(boosters.length, 8);
  assert.equal(BOOSTER_PRICE_TOTAL, 1220);
  assert.equal(Math.max(...boosters.map(item => item.price)) * 5, 1000);
  assert.equal(BOOSTER_PRICE_TOTAL, ECONOMY_CONFIG.boosterPriceAnchor);
});

test("booster effects remain bounded and time-limited", () => {
  const byId = Object.fromEntries(GAME_SHOP_ITEMS.map(item => [item.id, item]));
  assert.equal(byId.boost_5m.durationMs, 10000);
  assert.equal(byId.pellet_magnet.durationMs, 10000);
  assert.equal(byId.eject_efficiency.durationMs, 10000);
  assert.equal(byId.warp_drive.durationMs, 20000);
  assert.equal(byId.singularity_magnet.durationMs, 25000);
  assert.equal(byId.double_mass.durationMs, 8000);
  assert.equal(byId.shield_pulse.durationMs, 6000);
  assert.equal(byId.absorb_lens.durationMs, 7000);
  assert.equal(byId.double_mass.effect, "double_mass");
  assert.equal(byId.shield_pulse.effect, "shield");
  assert.equal(byId.absorb_lens.effect, "absorb_radius");
});

test("new player profile receives only the temporary testing gold balance exactly once", async () => {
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
  assert.deepEqual(statements[0].args, ["user-1", "Pilot", 1000]);
  assert.equal(statements.some(item => item.sql.includes("VoidPlayerResources")), false);
});

test("existing player is not granted starting gold again", async () => {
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
  assert.equal(resourceWrites, 0);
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
    players_eaten: 1
  }, ["growth"]);
  assert.equal(progress.length, 2);
  assert.equal(progress.find(item => item.id === "scavenger").claimable, true);
  assert.equal(progress.find(item => item.id === "scavenger").progress, 20);
  assert.equal(progress.find(item => item.id === "predator").rewardGold, 25);
  assert.equal(QUEST_CONFIG.dailyRewardGold, 35);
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


test("Telegram Stars are used only for gold packs and curated booster bundles", async () => {
  const { GAME_STARS_OFFERS, getStarsOffer } = await import("../game-economy.js");
  assert.deepEqual(GAME_STARS_OFFERS.map(offer => offer.stars), [1, 2, 5, 10, 20]);
  assert.ok(GAME_STARS_OFFERS.every(offer => offer.stars >= 1 && offer.stars <= 20));
  assert.ok(GAME_SHOP_ITEMS.every(item => item.stars_price === undefined));
  const promo = getStarsOffer("bundle_5");
  assert.equal(promo.gold, 3000);
  assert.equal(promo.items.reduce((sum, item) => sum + item.quantity, 0), 5);
  assert.equal(promo.badge, "АКЦІЯ");
  assert.equal(getStarsOffer("bundle_20").gold, 16000);
  assert.equal(getStarsOffer("unknown"), null);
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
    players_eaten: Number.POSITIVE_INFINITY
  });
  assert.equal(progress.find(item => item.id === "scavenger").progress, 0);
  assert.equal(progress.find(item => item.id === "predator").progress, 1);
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
  assert.ok(submitted[1].sql.includes("UPDATE VoidPlayerBoosterEffects") && submitted[1].sql.includes("MIN(?)") && submitted[1].sql.includes("changes() = 1"));
  assert.ok(submitted[2].sql.includes("DELETE FROM VoidInventory") && submitted[2].sql.includes("quantity <= 0"));
  assert.deepEqual(submitted[0].args, ["pilot-boost", item.id]);
  assert.deepEqual(submitted[1].args, [5000 + item.maxStackDurationMs, 5000, item.durationMs, "pilot-boost"]);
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
    assert.ok(submitted[1].sql.includes(column) && submitted[1].sql.includes("MIN(?)"));
    assert.deepEqual(submitted[1].args, [9000 + item.maxStackDurationMs, 9000, item.durationMs, "pilot-effects"]);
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
  assert.ok(submitted[1].sql.includes("changes() = 1") && submitted[1].sql.includes("MIN(?)"));
});

test("booster activation validates effect values before touching inventory", async () => {
  let called = false;
  const { activateInventoryBooster } = await import("../game-economy.js");
  const result = await activateInventoryBooster({ async batch() { called = true; } }, "pilot-invalid", {
    id: "bad-booster", type: "booster", effect: "speed_boost", durationMs: -1, maxStackDurationMs: 10000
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


test("craft recipes are fixed catalog outputs with unique positive ingredients", async () => {
  const { CRAFT_RECIPES } = await import("../game-economy.js");
  assert.ok(CRAFT_RECIPES.length >= 3);
  for (const recipe of CRAFT_RECIPES) {
    assert.ok(GAME_SHOP_ITEMS.some(item => item.id === recipe.output_item_id));
    assert.ok(recipe.ingredients.length > 0);
    assert.equal(new Set(recipe.ingredients.map(item => item.item_id)).size, recipe.ingredients.length);
    assert.ok(recipe.ingredients.every(item => Number.isSafeInteger(item.quantity) && item.quantity > 0));
  }
});

test("crafting uses one guarded inventory update and grants output only when every ingredient exists", async () => {
  let statements;
  const db = { prepare(sql) { return { sql, bind(...args) { return { sql, args }; } }; }, async batch(items) { statements = items; return [{ meta: { changes: 2 } }, { meta: { changes: 1 } }, { meta: { changes: 0 } }]; } };
  const { craftInventoryItem } = await import("../game-economy.js");
  const result = await craftInventoryItem(db, "pilot-craft", "craft_warp_drive");
  assert.equal(result.success, true);
  assert.equal(statements.length, 3);
  assert.match(statements[0].sql, /SELECT COUNT\(\*\).*quantity >= \(?CASE/s);
  assert.match(statements[1].sql, /WHERE changes\(\) = \?/);
  assert.equal(statements[1].args[1], "warp_drive");
});

test("crafting rejects unknown recipes without touching inventory", async () => {
  let batches = 0;
  const db = { prepare() { throw new Error("must not prepare"); }, async batch() { batches++; } };
  const { craftInventoryItem } = await import("../game-economy.js");
  const result = await craftInventoryItem(db, "pilot-craft", "unknown");
  assert.equal(result.success, false);
  assert.equal(batches, 0);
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


test("booster duration stacking is capped by each item's server-side maximum", () => {
  for (const item of GAME_SHOP_ITEMS.filter(entry => entry.type === "booster")) {
    assert.ok(item.maxStackDurationMs >= item.durationMs);
    assert.ok(item.maxStackDurationMs <= 45000);
  }
  assert.equal(GAME_SHOP_ITEMS.find(item => item.id === "double_mass").maxStackDurationMs, 16000);
  assert.equal(GAME_SHOP_ITEMS.find(item => item.id === "shield_pulse").maxStackDurationMs, 12000);
});

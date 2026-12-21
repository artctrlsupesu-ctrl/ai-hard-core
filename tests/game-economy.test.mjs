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
  getKyivDateKey
} from "../game-economy.js";

test("new player economy starts with exactly 1000 gold and no more than five common resources each", () => {
  assert.equal(ECONOMY_CONFIG.startingGold, 1000);
  assert.ok(ECONOMY_CONFIG.commonResources.length > 0);
  assert.ok(ECONOMY_CONFIG.commonResources.every(resource =>
    Number.isInteger(resource.startingAmount) &&
    resource.startingAmount >= 0 &&
    resource.startingAmount <= 5
  ));
});

test("the five booster prices total exactly 1000 gold", () => {
  const boosters = GAME_SHOP_ITEMS.filter(item => item.type === "booster");
  assert.equal(boosters.length, 5);
  assert.equal(BOOSTER_PRICE_TOTAL, 1000);
  assert.equal(BOOSTER_PRICE_TOTAL, ECONOMY_CONFIG.boosterPriceAnchor);
});

test("booster effects remain bounded and time-limited", () => {
  const byId = Object.fromEntries(GAME_SHOP_ITEMS.map(item => [item.id, item]));
  assert.equal(byId.boost_5m.durationMs, 10000);
  assert.equal(byId.mass_kit.amount, 5);
  assert.equal(byId.pellet_magnet.durationMs, 10000);
  assert.equal(byId.eject_efficiency.durationMs, 10000);
  assert.equal(byId.respawn_reserve.amount, 3);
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
  assert.deepEqual(statements[0].args, ["user-1", "Pilot", 1000]);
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
  assert.equal(getKyivDateKey(new Date("2026-03-28T20:59:59.999Z")), "2026-03-28");
  assert.equal(getKyivDateKey(new Date("2026-03-28T21:00:00.000Z")), "2026-03-29");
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

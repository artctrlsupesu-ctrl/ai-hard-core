import test from "node:test";
import assert from "node:assert/strict";
import {
  BOOSTER_PRICE_TOTAL,
  ECONOMY_CONFIG,
  GAME_SHOP_ITEMS,
  ensureNewPlayerEconomy,
  withGoldAlias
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

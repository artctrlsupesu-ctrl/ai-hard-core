import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { CLAN_CONFIG, CLAN_RESOURCES, CLAN_UPGRADE_COSTS, getClanLevelPerks, upgradeClan } from "../game-clans.js";

const source = await readFile(new URL("../game-clans.js", import.meta.url), "utf8");
const worker = await readFile(new URL("../index.js", import.meta.url), "utf8");
const room = await readFile(new URL("../game-room.js", import.meta.url), "utf8");

test("clan founding treasury can fund twenty cheapest boosters", () => {
  assert.equal(CLAN_CONFIG.startingTreasury, 6000);
  assert.equal(CLAN_CONFIG.maxMembers, 50);
  assert.equal(CLAN_CONFIG.maxTransferQuantity, 20);
});

test("clan membership is unique per player and tags are short uppercase identifiers", () => {
  assert.match(source, /user_id TEXT NOT NULL UNIQUE/);
  assert.match(source, /\^\[A-Z0-9\]\{2,5\}\$/);
  assert.match(source, /Ти вже перебуваєш у клані/);
});

test("booster donations debit inventory before publishing a claimable clan offer", () => {
  const offer = source.slice(source.indexOf("export async function offerClanBooster"), source.indexOf("export async function requestClanBooster"));
  assert.ok(offer.indexOf("UPDATE VoidInventory") < offer.indexOf("INSERT INTO VoidClanMessages"));
  assert.match(offer, /changes\(\) = 1/);
  assert.match(source, /status = 'open'.*booster_offer/s);
  assert.match(source, /SET status = 'claimed', claimed_by = \?/);
});

test("clan treasury purchase and claim both use guarded D1 batches", () => {
  assert.match(source, /UPDATE VoidClans SET treasury = treasury - \?/);
  assert.match(source, /INSERT INTO VoidClanInventory/);
  assert.match(source, /UPDATE VoidClanInventory SET quantity = quantity - 1/);
  assert.match(worker, /case "treasury_buy"/);
  assert.match(worker, /case "treasury_claim"/);
});

test("clan development defines three clan-only resources and balanced progression perks", () => {
  assert.deepEqual(CLAN_RESOURCES.map(item => item.id), ["core_shard", "plasma_alloy", "quantum_dust"]);
  assert.deepEqual(CLAN_UPGRADE_COSTS[1], { core_shard: 5, plasma_alloy: 3, quantum_dust: 2 });
  assert.deepEqual(getClanLevelPerks(1), { level: 1, xp_percent: 0, gold_percent: 0 });
  assert.deepEqual(getClanLevelPerks(3), { level: 3, xp_percent: 2, gold_percent: 2 });
  assert.deepEqual(getClanLevelPerks(5), { level: 5, xp_percent: 3, gold_percent: 3 });
});

test("clan upgrade requires a leader or officer and atomically spends all resources", async () => {
  let statements = [];
  const db = {
    prepare(sql) {
      return { sql, bind(...args) { this.args = args; return this; }, async first() {
        if (sql.includes("SELECT c.clan_id")) return { clan_id: "clan-1", role: "leader" };
        if (sql.includes("SELECT level FROM VoidClanDevelopment")) return { level: 1 };
        return null;
      } };
    },
    async batch(items) { statements = items; return [{ meta: { changes: 3 } }, { meta: { changes: 1 } }]; }
  };
  const result = await upgradeClan(db, "pilot-1");
  assert.equal(result.success, true);
  assert.equal(result.level, 2);
  assert.equal(statements.length, 2);
  assert.match(statements[0].sql, /SELECT COUNT\(\*\)/);
  assert.match(statements[1].sql, /changes\(\) = \?/);
});

test("match-earned clan resources are written only to clan storage and guarded by round claims", () => {
  assert.match(room, /VoidClanRoundResourceClaims/);
  assert.match(room, /INSERT INTO VoidClanResources/);
  assert.match(room, /core_shard/);
  assert.match(room, /plasma_alloy/);
  assert.match(room, /quantum_dust/);
  assert.match(room, /getClanLevelPerks/);
  assert.match(room, /claim_token = \?/);
  assert.doesNotMatch(room.slice(room.indexOf("const clanAwards"), room.indexOf("const results = await db.batch(rewardStatements)")), /VoidInventory/);
});

test("authenticated multiplayer tickets prepend the player's clan tag", () => {
  assert.match(worker, /clanPrefix = `\[\$\{clan\.tag\}\] `/);
  assert.match(worker, /name: \(clanPrefix \+ pilotName\)\.slice\(0, 24\)/);
});

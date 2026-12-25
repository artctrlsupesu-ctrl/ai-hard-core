import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { CLAN_CONFIG, CLAN_RESOURCES, CLAN_UPGRADE_COSTS, CLAN_FACILITIES, CLAN_RESEARCH, CLAN_CRAFT_RECIPES, getClanLevelPerks, upgradeClan, craftClanBooster, setClanMemberRole, leavePlayerClan, transferClanLeadership } from "../game-clans.js";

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

test("clan development defines six shared resources, balanced perks, facilities and research", () => {
  assert.deepEqual(CLAN_RESOURCES.map(item => item.id), ["core_shard", "plasma_alloy", "quantum_dust", "energy_crystal", "metal_scrap", "neutron_core"]);
  assert.deepEqual(CLAN_UPGRADE_COSTS[1], { core_shard: 5, plasma_alloy: 3, quantum_dust: 2, energy_crystal: 2, metal_scrap: 2 });
  assert.deepEqual(CLAN_FACILITIES.map(item => item.id), ["reactor", "refinery", "workshop", "laboratory", "vault"]);
  assert.equal(CLAN_FACILITIES.find(item => item.id === "workshop").max_level, 3);
  assert.ok(CLAN_RESEARCH.length >= 3);
  assert.ok(CLAN_CRAFT_RECIPES.some(item => item.output_item_id === "singularity_magnet"));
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
    async batch(items) { statements = items; return [{ meta: { changes: 5 } }, { meta: { changes: 1 } }]; }
  };
  const result = await upgradeClan(db, "pilot-1");
  assert.equal(result.success, true);
  assert.equal(result.level, 2);
  assert.equal(statements.length, 2);
  assert.match(statements[0].sql, /SELECT COUNT\(\*\)/);
  assert.ok(statements[1].sql.includes("changes() = ?"));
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

test("clan crafting spends shared resources and donated boosters before recording and granting output", async () => {
  const statements = [];
  const db = {
    prepare(sql) {
      return { sql, bind(...args) { this.args = args; return this; }, async first() {
        if (sql.includes("SELECT c.clan_id")) return { clan_id: "clan-1", role: "leader" };
        if (sql.includes("SELECT level FROM VoidClanFacilities")) return { level: 1 };
        return null;
      } };
    },
    async batch(items) { statements.push(...items); return [{meta:{changes:2}},{meta:{changes:1}},{meta:{changes:1}},{meta:{changes:1}}]; }
  };
  const result = await craftClanBooster(db, "pilot-1", "clan_craft_warp");
  assert.equal(result.success, true);
  assert.equal(result.item_id, "warp_drive");
  assert.equal(statements.length, 4);
  assert.match(statements[0].sql, /UPDATE VoidClanResources/);
  assert.match(statements[1].sql, /UPDATE VoidClanInventory/);
  assert.ok(statements[1].sql.includes("changes() = ?"));
  assert.match(statements[2].sql, /INSERT INTO VoidClanCraftClaims/);
  assert.ok(statements[3].sql.includes("EXISTS (SELECT 1 FROM VoidClanCraftClaims"));
});

test("clan crafting refuses to grant an output when ingredients are missing", async () => {
  const db = {
    prepare(sql) { return { sql, bind() { return this; }, async first() {
      if (sql.includes("SELECT c.clan_id")) return { clan_id: "clan-1", role: "leader" };
      if (sql.includes("SELECT level FROM VoidClanFacilities")) return { level: 1 };
      return null;
    } }; },
    async batch() { return [{meta:{changes:0}},{meta:{changes:0}},{meta:{changes:0}},{meta:{changes:0}}]; }
  };
  const result = await craftClanBooster(db, "pilot-1", "clan_craft_warp");
  assert.equal(result.success, false);
  assert.match(result.error, /Недостатньо ресурсів/);
});

test("clan ranks migrate safely and expose leader deputy officer member and newcomer roles", () => {
  assert.match(source, /ALTER TABLE VoidClanMembers ADD COLUMN clan_rank/);
  assert.ok(source.includes("COALESCE(m.clan_rank, m.role) AS role"));
  assert.match(source, /clan_rank TEXT NOT NULL DEFAULT 'member'/);
  assert.match(worker, /case "set_role"/);
  assert.match(worker, /case "transfer_leadership"/);
  assert.match(worker, /case "leave"/);
});

test("clan leader can assign a deputy while rank updates preserve the legacy role constraint", async () => {
  let update;
  const db = {
    prepare(sql) {
      return { sql, bind(...args) { this.args = args; return this; }, async first() {
        if (sql.includes("SELECT c.clan_id")) return this.args?.[0] === "leader"
          ? { clan_id: "clan-1", role: "leader" } : { clan_id: "clan-1", role: "member" };
        if (sql.includes("SELECT user_id FROM VoidClanMembers")) return null;
        return null;
      }, async run() { update = { sql, args: this.args }; return { meta: { changes: 1 } }; } };
    }
  };
  const result = await setClanMemberRole(db, "leader", "member", "deputy");
  assert.deepEqual(result, { success: true, user_id: "member", role: "deputy" });
  assert.match(update.sql, /SET clan_rank = \?, role = \?/);
  assert.deepEqual(update.args, ["deputy", "officer", "clan-1", "member"]);
});

test("clan leader cannot leave without transferring leadership first", async () => {
  let deleteCalled = false;
  const db = { prepare(sql) { return { bind() { return { async first() { return { clan_id: "clan-1", role: "leader" }; }, async run() { deleteCalled = true; return { meta: { changes: 1 } }; } }; } } } };
  const result = await leavePlayerClan(db, "leader");
  assert.equal(result.success, false);
  assert.equal(deleteCalled, false);
  assert.match(result.error, /передати лідерство/);
});

test("leadership transfer updates the new leader, old leader and clan owner in one batch", async () => {
  let statements;
  const db = {
    prepare(sql) { return { sql, bind(...args) { this.args = args; return this; }, async first() {
      return this.args?.[0] === "leader" ? { clan_id: "clan-1", role: "leader" } : { clan_id: "clan-1", role: "member" };
    } }; },
    async batch(items) { statements = items; return [{meta:{changes:1}},{meta:{changes:1}},{meta:{changes:1}}]; }
  };
  const result = await transferClanLeadership(db, "leader", "member");
  assert.equal(result.success, true);
  assert.equal(statements.length, 3);
  assert.match(statements[0].sql, /clan_rank = 'leader'/);
  assert.match(statements[1].sql, /clan_rank = 'officer'.*changes\(\) = 1/);
  assert.match(statements[2].sql, /UPDATE VoidClans SET leader_user_id/);
});

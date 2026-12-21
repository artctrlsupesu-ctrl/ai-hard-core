import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { CLAN_CONFIG } from "../game-clans.js";

const source = await readFile(new URL("../game-clans.js", import.meta.url), "utf8");
const worker = await readFile(new URL("../index.js", import.meta.url), "utf8");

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

test("authenticated multiplayer tickets prepend the player's clan tag", () => {
  assert.match(worker, /clanPrefix = `\[\$\{clan\.tag\}\] `/);
  assert.match(worker, /name: \(clanPrefix \+ pilotName\)\.slice\(0, 24\)/);
});

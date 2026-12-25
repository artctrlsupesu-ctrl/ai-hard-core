import test from "node:test";
import assert from "node:assert/strict";
import {
  COMPETITIVE_LEAGUES,
  DEFAULT_RANKED_RATING,
  normalizeMatchMode,
  getCompetitiveLeague,
  getRankedSeasonKey
} from "../game-competitive.js";

test("competitive mode normalization fails closed to standard", () => {
  assert.equal(normalizeMatchMode("ranked"), "ranked");
  assert.equal(normalizeMatchMode("clan"), "clan");
  assert.equal(normalizeMatchMode("STANDARD"), "standard");
  assert.equal(normalizeMatchMode("admin"), "standard");
  assert.equal(normalizeMatchMode(null), "standard");
});

test("eight competitive leagues cover every supported rating without gaps", () => {
  assert.equal(COMPETITIVE_LEAGUES.length, 8);
  assert.equal(getCompetitiveLeague(100).id, "novice");
  assert.equal(getCompetitiveLeague(799).id, "novice");
  assert.equal(getCompetitiveLeague(800).id, "bronze");
  assert.equal(getCompetitiveLeague(1000).id, "silver");
  assert.equal(getCompetitiveLeague(1200).id, "gold");
  assert.equal(getCompetitiveLeague(1400).id, "platinum");
  assert.equal(getCompetitiveLeague(1600).id, "diamond");
  assert.equal(getCompetitiveLeague(1900).id, "master");
  assert.equal(getCompetitiveLeague(2200).id, "grandmaster");
  assert.equal(getCompetitiveLeague(99999).id, "grandmaster");
  assert.equal(getCompetitiveLeague(-50).id, "novice");
});

test("new ranked profiles begin at the configured rating", () => {
  assert.equal(DEFAULT_RANKED_RATING, 1000);
});

test("ranked seasons use UTC quarter boundaries", () => {
  assert.equal(getRankedSeasonKey(new Date("2026-01-01T00:00:00.000Z")), "2026-S1");
  assert.equal(getRankedSeasonKey(new Date("2026-03-31T23:59:59.000Z")), "2026-S1");
  assert.equal(getRankedSeasonKey(new Date("2026-04-01T00:00:00.000Z")), "2026-S2");
  assert.equal(getRankedSeasonKey(new Date("2026-12-31T23:59:59.000Z")), "2026-S4");
});

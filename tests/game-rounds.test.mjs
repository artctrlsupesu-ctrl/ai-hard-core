import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateRoundReward,
  normalizeRoundParticipant,
  rankRoundParticipants
} from "../game-rounds.js";

test("round participant normalization clamps invalid and negative statistics", () => {
  const player = normalizeRoundParticipant({
    id: "pilot", name: "Pilot", mass: 0, round_peak_mass: 80,
    round_pellets_collected: -4, round_players_eaten: "2",
    round_events_survived: 1
  });
  assert.equal(player.score, 80);
  assert.equal(player.pellets_collected, 0);
  assert.equal(player.players_eaten, 2);
  assert.equal(player.events_survived, 1);
});

test("round ranking is deterministic and uses score, absorptions, then pellets", () => {
  const ranked = rankRoundParticipants([
    { id: "c", round_peak_mass: 50, round_players_eaten: 2, round_pellets_collected: 4 },
    { id: "b", round_peak_mass: 60, round_players_eaten: 0, round_pellets_collected: 1 },
    { id: "a", round_peak_mass: 50, round_players_eaten: 2, round_pellets_collected: 9 }
  ]);
  assert.deepEqual(ranked.map(player => player.id), ["b", "a", "c"]);
  assert.equal(ranked[0].is_winner, true);
  assert.equal(ranked[1].rank, 2);
});

test("round rewards are bounded by measured activity and winner status", () => {
  const participant = {
    id: "pilot", round_pellets_collected: 20,
    round_players_eaten: 1, round_events_survived: 2
  };
  assert.deepEqual(calculateRoundReward(participant, false), { xp: 14, coins: 18 });
  assert.deepEqual(calculateRoundReward(participant, true), { xp: 24, coins: 23 });
  assert.equal(calculateRoundReward({ ...participant, coins_collected: 1 }, false).coins, 18, "pickup gold is credited immediately, not again at round settlement");
  assert.equal(calculateRoundReward({ ...participant, coins_collected: 2 }, true).coins, 23);
  assert.equal(calculateRoundReward({ ...participant, coins_collected: 99 }, true).coins, 23);
});

test("round currency and XP rewards have hard per-match caps against stat inflation", () => {
  const extreme = { id: "farmer", round_pellets_collected: 999999, round_players_eaten: 999, round_events_survived: 999, coins_collected: 99 };
  assert.deepEqual(calculateRoundReward(extreme, false), { xp: 32, coins: 76 });
  assert.deepEqual(calculateRoundReward(extreme, true), { xp: 42, coins: 81 });
  const normalized = normalizeRoundParticipant(extreme);
  assert.equal(normalized.pellets_collected, 120);
  assert.equal(normalized.players_eaten, 3);
  assert.equal(normalized.events_survived, 3);
});

test("competitive rating is independent of XP and moves provisional players faster", async () => {
  const { calculateRoundRatingChanges } = await import("../game-rounds.js");
  const changes = calculateRoundRatingChanges([
    { id: "rookie", rank: 1, rating: 1000, rated_rounds: 0, xp: 0, level: 1 },
    { id: "veteran", rank: 2, rating: 1000, rated_rounds: 20, xp: 999999, level: 100 }
  ]);
  assert.equal(changes[0].rating_delta, 20);
  assert.equal(changes[1].rating_delta, -20);
  assert.equal(changes[0].rating_after, 1020);
  assert.equal(changes[1].rating_after, 980);
  assert.equal(changes[0].rated_rounds_after, 1);
  assert.equal(changes[1].rated_rounds_after, 21);
});

test("rating changes are bounded, zero-sum before rating floor, and neutral for a solo round", async () => {
  const { calculateRoundRatingChanges } = await import("../game-rounds.js");
  const changes = calculateRoundRatingChanges([
    { id: "a", rank: 1, rating: 1000, rated_rounds: 20 },
    { id: "b", rank: 2, rating: 1000, rated_rounds: 20 },
    { id: "c", rank: 3, rating: 1000, rated_rounds: 20 }
  ]);
  assert.equal(changes.reduce((sum, item) => sum + item.rating_delta, 0), 0);
  assert.ok(changes.every(item => Math.abs(item.rating_delta) <= 32));
  assert.deepEqual(calculateRoundRatingChanges([
    { id: "solo", rank: 1, rating: 1200, rated_rounds: 5 }
  ]), [{
    id: "solo", rating_before: 1200, rating_delta: 0,
    rating_after: 1200, rated_rounds_after: 5
  }]);
});

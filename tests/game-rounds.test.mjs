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
    round_mass_gained: "not-a-number", round_events_survived: 1
  });
  assert.equal(player.score, 80);
  assert.equal(player.pellets_collected, 0);
  assert.equal(player.players_eaten, 2);
  assert.equal(player.mass_gained, 0);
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
  assert.deepEqual(calculateRoundReward(participant, false), { xp: 14, coins: 25 });
  assert.deepEqual(calculateRoundReward(participant, true), { xp: 24, coins: 45 });
});

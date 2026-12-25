export const ROUND_REWARD_CONFIG = Object.freeze({
  baseXp: 5,
  baseCoins: 0,
  xpPerPellets: 10,
  xpPerAbsorption: 3,
  xpPerEvent: 2,
  winnerBonusXp: 10,
  maxRewardPellets: 120,
  maxRewardAbsorptions: 3,
  maxRewardEvents: 3,
  pelletBlockSize: 10,
  coinsPerPelletBlock: 3,
  coinsPerAbsorption: 8,
  coinsPerEvent: 2,
  winnerBonusCoins: 5,
  coinsPerPickup: 5
});

function nonNegative(value) {
  return Math.max(0, Number.isFinite(Number(value)) ? Number(value) : 0);
}

export function normalizeRoundParticipant(player) {
  if (!player || !player.id) return null;
  const finalMass = nonNegative(player.final_mass ?? player.mass);
  const peakMass = Math.max(finalMass, nonNegative(player.peak_mass ?? player.round_peak_mass));
  return {
    id: String(player.id),
    name: String(player.name || "Pilot").slice(0, 24),
    score: peakMass,
    final_mass: finalMass,
    pellets_collected: Math.min(ROUND_REWARD_CONFIG.maxRewardPellets, Math.floor(nonNegative(player.pellets_collected ?? player.round_pellets_collected))),
    players_eaten: Math.min(ROUND_REWARD_CONFIG.maxRewardAbsorptions, Math.floor(nonNegative(player.players_eaten ?? player.round_players_eaten))),
    events_survived: Math.min(ROUND_REWARD_CONFIG.maxRewardEvents, Math.floor(nonNegative(player.events_survived ?? player.round_events_survived))),
    hunter_defeats: Math.floor(nonNegative(player.hunter_defeats ?? player.round_hunter_defeats)),
    coins_collected: Math.min(2, Math.floor(nonNegative(player.coins_collected ?? player.round_coins_collected)))
  };
}

export function rankRoundParticipants(participants = []) {
  const normalized = participants.map(normalizeRoundParticipant).filter(Boolean);
  normalized.sort((a, b) =>
    b.score - a.score ||
    b.players_eaten - a.players_eaten ||
    b.pellets_collected - a.pellets_collected ||
    a.id.localeCompare(b.id)
  );
  return normalized.map((participant, index) => ({
    ...participant,
    rank: index + 1,
    is_winner: index === 0 && participant.score > 0
  }));
}

export function calculateRoundReward(participant, isWinner = false) {
  const player = normalizeRoundParticipant(participant) || {
    pellets_collected: 0, players_eaten: 0, events_survived: 0
  };
  const config = ROUND_REWARD_CONFIG;
  return {
    xp: config.baseXp +
      Math.floor(player.pellets_collected / config.xpPerPellets) +
      player.players_eaten * config.xpPerAbsorption +
      player.events_survived * config.xpPerEvent +
      (isWinner ? config.winnerBonusXp : 0),
    coins: Math.floor(player.pellets_collected / config.pelletBlockSize) * config.coinsPerPelletBlock +
      player.players_eaten * config.coinsPerAbsorption +
      player.events_survived * config.coinsPerEvent +
      player.coins_collected * config.coinsPerPickup +
      (isWinner ? config.winnerBonusCoins : 0)
  };
}

const DEFAULT_COMPETITIVE_RATING = 1000;
const RATING_PROVISIONAL_ROUNDS = 10;
const RATING_PROVISIONAL_K = 48;
const RATING_ESTABLISHED_K = 32;

function expectedHeadToHeadScore(rating, opponentRating) {
  return 1 / (1 + (10 ** ((opponentRating - rating) / 400)));
}

/**
 * Calculates zero-sum, placement-based Elo changes for one completed round.
 * Lifetime XP and account level are deliberately not inputs.
 */
export function calculateRoundRatingChanges(participants = []) {
  const normalized = participants
    .map((participant, index) => ({
      id: String(participant?.id || ""),
      rank: Math.max(1, Math.floor(Number(participant?.rank) || index + 1)),
      score: nonNegative(participant?.score ?? participant?.peak_mass),
      rating: Math.max(100, Math.min(4000,
        Math.floor(Number(participant?.rating) || DEFAULT_COMPETITIVE_RATING))),
      rated_rounds: Math.max(0, Math.floor(Number(participant?.rated_rounds) || 0))
    }))
    .filter(participant => participant.id);
  if (normalized.length < 2) {
    return normalized.map(player => ({
      id: player.id,
      rating_before: player.rating,
      rating_delta: 0,
      rating_after: player.rating,
      rated_rounds_after: player.rated_rounds
    }));
  }

  return normalized.map(player => {
    const playerK = player.rated_rounds < RATING_PROVISIONAL_ROUNDS
      ? RATING_PROVISIONAL_K
      : RATING_ESTABLISHED_K;
    let delta = 0;
    for (const opponent of normalized) {
      if (opponent.id === player.id) continue;
      const opponentK = opponent.rated_rounds < RATING_PROVISIONAL_ROUNDS
        ? RATING_PROVISIONAL_K
        : RATING_ESTABLISHED_K;
      const pairK = (playerK + opponentK) / 2;
      const actual = player.rank < opponent.rank
        ? 1
        : player.rank > opponent.rank
          ? 0
          : player.score > opponent.score ? 1 : player.score < opponent.score ? 0 : 0.5;
      delta += (pairK / (normalized.length - 1)) *
        (actual - expectedHeadToHeadScore(player.rating, opponent.rating));
    }
    const ratingDelta = Math.round(Math.max(-RATING_PROVISIONAL_K, Math.min(RATING_PROVISIONAL_K, delta)));
    return {
      id: player.id,
      rating_before: player.rating,
      rating_delta: ratingDelta,
      rating_after: Math.max(100, Math.min(4000, player.rating + ratingDelta)),
      rated_rounds_after: player.rated_rounds + 1
    };
  });
}

export const ROUND_REWARD_CONFIG = Object.freeze({
  baseXp: 5,
  baseCoins: 10,
  xpPerPellets: 10,
  xpPerAbsorption: 3,
  xpPerEvent: 2,
  winnerBonusXp: 10,
  coinsPerPellets: 5,
  coinsPerAbsorption: 5,
  coinsPerEvent: 3,
  winnerBonusCoins: 20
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
    pellets_collected: Math.floor(nonNegative(player.pellets_collected ?? player.round_pellets_collected)),
    players_eaten: Math.floor(nonNegative(player.players_eaten ?? player.round_players_eaten)),
    mass_gained: nonNegative(player.mass_gained ?? player.round_mass_gained),
    events_survived: Math.floor(nonNegative(player.events_survived ?? player.round_events_survived)),
    hunter_defeats: Math.floor(nonNegative(player.hunter_defeats ?? player.round_hunter_defeats))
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
    coins: config.baseCoins +
      Math.floor(player.pellets_collected / config.coinsPerPellets) +
      player.players_eaten * config.coinsPerAbsorption +
      player.events_survived * config.coinsPerEvent +
      (isWinner ? config.winnerBonusCoins : 0)
  };
}

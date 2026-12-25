export const CLAN_WAR_CONFIG = Object.freeze({
  teamSize: 5,
  durationMs: 10 * 60 * 1000,
  sectorCount: 3,
  captureMs: 12_000,
  energyPerPickup: 1,
  energyToScore: 3,
  reactorControlPointsPerSecond: 2,
  winRating: 24,
  lossRating: 12
});

const safeId = value => typeof value === "string" ? value.trim().slice(0, 80) : "";
const safeTeam = value => value === "alpha" || value === "beta" ? value : null;

export function createClanWarState({ matchId, alphaClanId, betaClanId, startedAt = Date.now() }) {
  const id = safeId(matchId), alpha = safeId(alphaClanId), beta = safeId(betaClanId);
  if (!id || !alpha || !beta || alpha === beta || !Number.isFinite(startedAt)) {
    throw new Error("Clan War requires a match ID, two different clans and a valid start time.");
  }
  return {
    match_id: id, status: "active", started_at: startedAt,
    ends_at: startedAt + CLAN_WAR_CONFIG.durationMs,
    clans: { alpha, beta },
    players: { alpha: [], beta: [] },
    sectors: Array.from({ length: CLAN_WAR_CONFIG.sectorCount }, (_, index) => ({
      id: "sector-" + (index + 1), owner: null, capture_team: null, capture_started_at: null
    })),
    energy: { alpha: 0, beta: 0 },
    score: { alpha: 0, beta: 0 },
    reactor: { owner: null, contested: false, last_scored_at: startedAt },
    events: []
  };
}

export function joinClanWar(state, team, playerId, now = Date.now()) {
  const side = safeTeam(team), id = safeId(playerId);
  if (!side || !id || state.status !== "active" || now >= state.ends_at) return { ok: false, reason: "invalid_or_finished" };
  const other = side === "alpha" ? "beta" : "alpha";
  if (state.players[other].includes(id)) return { ok: false, reason: "already_on_other_team" };
  if (state.players[side].includes(id)) return { ok: true, already_joined: true };
  if (state.players[side].length >= CLAN_WAR_CONFIG.teamSize) return { ok: false, reason: "team_full" };
  state.players[side].push(id);
  return { ok: true };
}

export function beginSectorCapture(state, sectorId, team, now = Date.now()) {
  const side = safeTeam(team), sector = state.sectors.find(item => item.id === sectorId);
  if (!side || !sector || state.status !== "active" || now >= state.ends_at) return false;
  sector.capture_team = side;
  sector.capture_started_at = now;
  return true;
}

export function tickSectorCapture(state, sectorId, now = Date.now()) {
  const sector = state.sectors.find(item => item.id === sectorId);
  if (!sector || !sector.capture_team || !Number.isFinite(sector.capture_started_at)) return false;
  if (now - sector.capture_started_at < CLAN_WAR_CONFIG.captureMs) return false;
  sector.owner = sector.capture_team;
  sector.capture_team = null;
  sector.capture_started_at = null;
  return true;
}

export function pickClanWarEnergy(state, team, playerId) {
  const side = safeTeam(team), id = safeId(playerId);
  if (!side || !id || state.status !== "active" || !state.players[side].includes(id)) return false;
  state.energy[side] += CLAN_WAR_CONFIG.energyPerPickup;
  return true;
}

export function deliverClanWarEnergy(state, team) {
  const side = safeTeam(team);
  if (!side || state.status !== "active" || state.energy[side] < CLAN_WAR_CONFIG.energyToScore) return false;
  state.energy[side] -= CLAN_WAR_CONFIG.energyToScore;
  state.score[side] += 10;
  return true;
}

export function setClanWarReactorControl(state, team, contested, now = Date.now()) {
  const side = contested ? null : safeTeam(team);
  if (state.status !== "active" || !Number.isFinite(now)) return false;
  scoreClanWarReactor(state, now);
  state.reactor.owner = side;
  state.reactor.contested = Boolean(contested);
  return true;
}

export function scoreClanWarReactor(state, now = Date.now()) {
  if (state.status !== "active" || state.reactor.contested || !state.reactor.owner) return 0;
  const elapsedSeconds = Math.max(0, Math.floor((Math.min(now, state.ends_at) - state.reactor.last_scored_at) / 1000));
  if (!elapsedSeconds) return 0;
  const points = elapsedSeconds * CLAN_WAR_CONFIG.reactorControlPointsPerSecond;
  state.score[state.reactor.owner] += points;
  state.reactor.last_scored_at += elapsedSeconds * 1000;
  return points;
}

export function finishClanWar(state, now = Date.now()) {
  if (state.status !== "active") return { ok: false, reason: "already_finished" };
  if (now < state.ends_at) return { ok: false, reason: "match_in_progress" };
  scoreClanWarReactor(state, now);
  state.status = "finished";
  const winner = state.score.alpha === state.score.beta ? null : state.score.alpha > state.score.beta ? "alpha" : "beta";
  return {
    ok: true, match_id: state.match_id, winner,
    scores: { ...state.score },
    rating_delta: {
      alpha: winner === null ? 0 : winner === "alpha" ? CLAN_WAR_CONFIG.winRating : -CLAN_WAR_CONFIG.lossRating,
      beta: winner === null ? 0 : winner === "beta" ? CLAN_WAR_CONFIG.winRating : -CLAN_WAR_CONFIG.lossRating
    },
    rewards: {
      alpha: winner === null ? 0 : winner === "alpha" ? 100 : 40,
      beta: winner === null ? 0 : winner === "beta" ? 100 : 40
    }
  };
}

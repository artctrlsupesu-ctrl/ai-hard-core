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


export async function ensureClanWarSchema(db) {
  if (!db) throw new Error("Clan War database is unavailable.");
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS VoidClanWarMatches (
      match_id TEXT PRIMARY KEY, alpha_clan_id TEXT NOT NULL, beta_clan_id TEXT NOT NULL,
      started_at INTEGER NOT NULL, ends_at INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'active',
      alpha_score INTEGER NOT NULL DEFAULT 0, beta_score INTEGER NOT NULL DEFAULT 0,
      winner TEXT, finalized_at INTEGER
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS VoidClanWarPlayers (
      match_id TEXT NOT NULL, clan_id TEXT NOT NULL, user_id TEXT NOT NULL,
      team TEXT NOT NULL CHECK(team IN ('alpha','beta')),
      PRIMARY KEY(match_id,user_id)
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS VoidClanWarRatings (
      clan_id TEXT PRIMARY KEY, rating INTEGER NOT NULL DEFAULT 1000,
      wins INTEGER NOT NULL DEFAULT 0, losses INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS VoidClanWarResultClaims (
      match_id TEXT NOT NULL, clan_id TEXT NOT NULL, rating_delta INTEGER NOT NULL,
      reward_gold INTEGER NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY(match_id,clan_id)
    )`)
  ]);
}

export async function saveClanWarMatch(db, state) {
  await ensureClanWarSchema(db);
  if (!state || !state.match_id || !state.clans?.alpha || !state.clans?.beta) {
    throw new Error("A valid Clan War state is required.");
  }
  const statements = [
    db.prepare(`INSERT OR IGNORE INTO VoidClanWarMatches
      (match_id,alpha_clan_id,beta_clan_id,started_at,ends_at,status)
      VALUES (?,?,?,?,?,'active')`).bind(state.match_id,state.clans.alpha,state.clans.beta,state.started_at,state.ends_at)
  ];
  for (const team of ["alpha","beta"]) {
    for (const userId of state.players[team]) {
      statements.push(db.prepare(`INSERT OR IGNORE INTO VoidClanWarPlayers
        (match_id,clan_id,user_id,team) VALUES (?,?,?,?)`)
        .bind(state.match_id,state.clans[team],userId,team));
    }
  }
  await db.batch(statements);
  return true;
}

export async function settleClanWarResult(db, result, state, now = Date.now()) {
  await ensureClanWarSchema(db);
  if (!result?.ok || state?.status !== "finished" || now < state.ends_at) {
    return { settled:false, reason:"match_not_finalized" };
  }
  const sides = ["alpha","beta"];
  const statements = [];
  for (const side of sides) {
    const clanId = state.clans[side];
    const delta = Number(result.rating_delta[side]) || 0;
    const reward = Number(result.rewards[side]) || 0;
    statements.push(db.prepare(`INSERT OR IGNORE INTO VoidClanWarRatings (clan_id) VALUES (?)`).bind(clanId));
    statements.push(db.prepare(`INSERT OR IGNORE INTO VoidClanWarResultClaims
      (match_id,clan_id,rating_delta,reward_gold) VALUES (?,?,?,?)`).bind(state.match_id,clanId,delta,reward));
    statements.push(db.prepare(`UPDATE VoidClanWarRatings SET
      rating = MAX(100, rating + ?), wins = wins + ?, losses = losses + ?,
      updated_at = CURRENT_TIMESTAMP
      WHERE clan_id = ? AND EXISTS (
        SELECT 1 FROM VoidClanWarResultClaims c
        WHERE c.match_id = ? AND c.clan_id = VoidClanWarRatings.clan_id
          AND c.rating_delta = ? AND c.reward_gold = ?
      ) AND NOT EXISTS (
        SELECT 1 FROM VoidClanWarMatches m
        WHERE m.match_id = ? AND m.status = 'settled'
      )`).bind(delta,result.winner === side ? 1 : 0,result.winner && result.winner !== side ? 1 : 0,
        clanId,state.match_id,delta,reward,state.match_id));
  }
  statements.push(db.prepare(`UPDATE VoidClanWarMatches SET status='settled',
    alpha_score=?,beta_score=?,winner=?,finalized_at=?
    WHERE match_id=? AND status='active' AND ends_at<=?`)
    .bind(state.score.alpha,state.score.beta,result.winner,now,state.match_id,now));
  const applied = await db.batch(statements);
  const final = applied[applied.length-1];
  return { settled:Number(final?.meta?.changes)===1, match_id:state.match_id, winner:result.winner };
}

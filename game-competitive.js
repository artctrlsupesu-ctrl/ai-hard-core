import { calculateRoundRatingChanges } from "./game-rounds.js";

export const COMPETITIVE_LEAGUES = Object.freeze([
  { id: "novice", name: "Новачок", min: 100, max: 799 },
  { id: "bronze", name: "Бронза", min: 800, max: 999 },
  { id: "silver", name: "Срібло", min: 1000, max: 1199 },
  { id: "gold", name: "Золото", min: 1200, max: 1399 },
  { id: "platinum", name: "Платина", min: 1400, max: 1599 },
  { id: "diamond", name: "Діамант", min: 1600, max: 1899 },
  { id: "master", name: "Майстер", min: 1900, max: 2199 },
  { id: "grandmaster", name: "Грандмайстер", min: 2200, max: 4000 }
]);

export const DEFAULT_RANKED_RATING = 1000;

export function normalizeMatchMode(value) {
  return ["standard", "ranked", "clan"].includes(value) ? value : "standard";
}

export function getCompetitiveLeague(rating) {
  const safeRating = Math.max(100, Math.min(4000, Math.floor(Number(rating) || DEFAULT_RANKED_RATING)));
  return COMPETITIVE_LEAGUES.find(league => safeRating >= league.min && safeRating <= league.max)
    || COMPETITIVE_LEAGUES[0];
}

export function getRankedSeasonKey(date = new Date()) {
  const year = date.getUTCFullYear();
  const quarter = Math.floor(date.getUTCMonth() / 3) + 1;
  return year + "-S" + quarter;
}

export async function ensureCompetitiveSchema(db) {
  if (!db) throw new Error("Competitive database is unavailable.");
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS VoidRankedProfiles (
      user_id TEXT PRIMARY KEY,
      rating INTEGER NOT NULL DEFAULT 1000 CHECK(rating BETWEEN 100 AND 4000),
      rated_rounds INTEGER NOT NULL DEFAULT 0 CHECK(rated_rounds >= 0),
      wins INTEGER NOT NULL DEFAULT 0 CHECK(wins >= 0),
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS VoidRankedSeasons (
      user_id TEXT NOT NULL,
      season_key TEXT NOT NULL,
      rating INTEGER NOT NULL DEFAULT 1000,
      points INTEGER NOT NULL DEFAULT 0,
      rounds_played INTEGER NOT NULL DEFAULT 0,
      wins INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY(user_id, season_key)
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS VoidRankedMatchClaims (
      match_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      rating_before INTEGER NOT NULL,
      rating_delta INTEGER NOT NULL,
      rating_after INTEGER NOT NULL,
      season_key TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY(match_id, user_id)
    )`),
    db.prepare("CREATE INDEX IF NOT EXISTS idx_void_ranked_season_leaderboard ON VoidRankedSeasons(season_key, points DESC, rating DESC)")
  ]);
}

/**
 * Settles a completed ranked match exactly once per player.
 * Call only from the authoritative server after a ranked-mode result is finalized.
 * Standard and clan matches must never call this function.
 */
export async function settleRankedMatch(db, matchId, participants, seasonKey = getRankedSeasonKey()) {
  if (!db) throw new Error("Competitive database is unavailable.");
  if (typeof matchId !== "string" || !matchId.trim()) throw new Error("A stable match ID is required.");
  if (!Array.isArray(participants) || participants.length < 2) {
    return { settled: false, reason: "not_enough_players", changes: [] };
  }
  await ensureCompetitiveSchema(db);

  const ids = participants.map(player => String(player?.id || ""));
  if (ids.some(id => !id) || new Set(ids).size !== ids.length) {
    throw new Error("Ranked match participants must have unique player IDs.");
  }

  const current = await Promise.all(ids.map(async id => {
    await db.prepare("INSERT OR IGNORE INTO VoidRankedProfiles (user_id) VALUES (?)").bind(id).run();
    await db.prepare("INSERT OR IGNORE INTO VoidRankedSeasons (user_id, season_key) VALUES (?, ?)").bind(id, seasonKey).run();
    return db.prepare(`SELECT p.user_id AS id, p.rating, p.rated_rounds,
      s.points, s.rounds_played, s.wins
      FROM VoidRankedProfiles p JOIN VoidRankedSeasons s ON s.user_id = p.user_id
      WHERE p.user_id = ? AND s.season_key = ?`).bind(id, seasonKey).first();
  }));

  const ranked = participants.map((player, index) => ({
    id: String(player.id),
    rank: Math.max(1, Math.floor(Number(player.rank) || index + 1)),
    score: Math.max(0, Number(player.score) || 0),
    rating: Number(current[index]?.rating) || DEFAULT_RANKED_RATING,
    rated_rounds: Number(current[index]?.rated_rounds) || 0
  }));
  const changes = calculateRoundRatingChanges(ranked);
  const statements = [];
  for (let i = 0; i < changes.length; i++) {
    const change = changes[i];
    const original = current[i];
    const isWinner = ranked[i].rank === 1;
    const seasonPoints = Math.max(0, Number(original.points) + change.rating_delta);
    statements.push(db.prepare(`INSERT OR IGNORE INTO VoidRankedMatchClaims
      (match_id, user_id, rating_before, rating_delta, rating_after, season_key)
      VALUES (?, ?, ?, ?, ?, ?)`).bind(matchId, change.id, change.rating_before, change.rating_delta, change.rating_after, seasonKey));
    statements.push(db.prepare(`UPDATE VoidRankedProfiles SET
      rating = ?, rated_rounds = ?, wins = wins + ?, updated_at = CURRENT_TIMESTAMP
      WHERE user_id = ? AND rated_rounds = ? AND EXISTS (SELECT 1 FROM VoidRankedMatchClaims c WHERE c.match_id = ? AND c.user_id = VoidRankedProfiles.user_id AND c.rating_before = ? AND c.rating_after = ?)`).bind(change.rating_after, change.rated_rounds_after, isWinner ? 1 : 0, change.id, Number(original.rated_rounds) || 0, matchId, change.rating_before, change.rating_after));
    statements.push(db.prepare(`UPDATE VoidRankedSeasons SET
      rating = ?, points = ?, rounds_played = rounds_played + 1, wins = wins + ?, updated_at = CURRENT_TIMESTAMP
      WHERE user_id = ? AND season_key = ? AND rounds_played = ? AND EXISTS (SELECT 1 FROM VoidRankedMatchClaims c WHERE c.match_id = ? AND c.user_id = VoidRankedSeasons.user_id AND c.rating_before = ? AND c.rating_after = ?)`).bind(change.rating_after, seasonPoints, isWinner ? 1 : 0, change.id, seasonKey, Number(original.rounds_played) || 0, matchId, change.rating_before, change.rating_after));
  }
  const results = await db.batch(statements);
  const applied = [];
  for (let i = 0; i < changes.length; i++) {
    const profileUpdate = results[i * 3 + 1];
    const seasonUpdate = results[i * 3 + 2];
    applied.push(Number(profileUpdate?.meta?.changes) === 1 && Number(seasonUpdate?.meta?.changes) === 1);
  }
  const claims = await db.prepare("SELECT user_id, rating_before, rating_delta, rating_after FROM VoidRankedMatchClaims WHERE match_id = ? ORDER BY user_id").bind(matchId).all();
  const allApplied = applied.every(Boolean);
  return {
    settled: allApplied,
    duplicate: !allApplied && applied.every(value => !value),
    match_id: matchId,
    season_key: seasonKey,
    changes: claims.results || []
  };
}

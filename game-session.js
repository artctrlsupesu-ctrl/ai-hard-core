export const PLAYER_RECOVERY_TTL_MS = 60_000;
export const GAME_TICKET_REPLAY_WINDOW_MS = 90_000;

export async function consumeGameTicket(storage, ticketId, expiresAt, now = Date.now()) {
  if (!storage || typeof storage.get !== "function" || typeof storage.put !== "function") return false;
  if (typeof ticketId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(ticketId) ||
      !Number.isFinite(expiresAt) || expiresAt <= now ||
      expiresAt > now + GAME_TICKET_REPLAY_WINDOW_MS + 5_000) return false;

  const consume = async (store) => {
    const stored = await store.get("used_game_tickets");
    const active = Array.isArray(stored)
      ? stored.filter(entry => entry && Number.isFinite(entry.expires_at) && entry.expires_at > now)
      : [];
    if (active.some(entry => entry.id === ticketId)) return false;
    active.push({ id: ticketId, expires_at: expiresAt });
    await store.put("used_game_tickets", active);
    return true;
  };

  // The check-and-write must share one Durable Object transaction. Otherwise
  // two concurrent WebSocket upgrades could both observe an unused ticket.
  if (typeof storage.transaction === "function") {
    return storage.transaction(consume);
  }

  // Compatibility for lightweight test doubles and non-DO adapters. Production
  // GameRoom storage exposes transaction(), so the replay guard is atomic there.
  return consume(storage);
}

export function isRecoverablePlayerState(saved, roundStartedAt, now = Date.now(), expectedUserId = null) {
  if (!saved || typeof saved !== "object") return false;
  if (!saved.id || saved.leaving === true) return false;
  if (expectedUserId !== null && String(saved.id) !== String(expectedUserId)) return false;
  if (!Number.isFinite(saved.saved_at) || !Number.isFinite(roundStartedAt)) return false;
  if (!Number.isFinite(saved.x) || saved.x < 0 || saved.x > 2600 ||
      !Number.isFinite(saved.y) || saved.y < 0 || saved.y > 1800 ||
      !Number.isFinite(saved.mass) || saved.mass < 0) return false;
  if (!Array.isArray(saved.cells) || saved.cells.length > 16) return false;
  const cellIds = new Set();
  let cellMass = 0;
  if (!saved.cells.every(cell => {
    if (!cell || typeof cell !== "object" ||
        typeof cell.id !== "string" || !cell.id || cell.id.length > 128 ||
        cellIds.has(cell.id) ||
        !Number.isFinite(cell.x) || cell.x < 0 || cell.x > 2600 ||
        !Number.isFinite(cell.y) || cell.y < 0 || cell.y > 1800 ||
        !Number.isFinite(cell.mass) || cell.mass < 0) return false;
    cellIds.add(cell.id);
    cellMass += cell.mass;
    return Number.isFinite(cellMass);
  })) return false;
  if (saved.cells.length === 0) {
    if (saved.eliminated !== true || saved.mass !== 0) return false;
  } else {
    if (saved.eliminated === true) return false;
    const massTolerance = Math.max(1e-6, Math.abs(saved.mass) * 1e-9);
    if (Math.abs(cellMass - saved.mass) > massTolerance) return false;
  }
  const age = now - saved.saved_at;
  return age >= 0 && age <= PLAYER_RECOVERY_TTL_MS &&
    saved.round_started_at === roundStartedAt;
}

export function createRecoverablePlayerState(player, roundStartedAt, savedAt = Date.now()) {
  return {
    id: String(player.id),
    name: String(player.name || "Pilot"),
    x: Number(player.x) || 0,
    y: Number(player.y) || 0,
    mass: Math.max(0, Number(player.mass) || 0),
    color: String(player.color || "#73dfff"),
    speed_boost_until: Number(player.speed_boost_until) || 0,
    boost_energy: Math.max(0, Math.min(100, Number.isFinite(Number(player.boost_energy)) ? Number(player.boost_energy) : 100)),
    pellet_magnet_until: Number(player.pellet_magnet_until) || 0,
    eject_efficiency_until: Number(player.eject_efficiency_until) || 0,
    ability_cooldowns: {
      dash: Number(player.ability_cooldowns?.dash) || 0,
      shield: Number(player.ability_cooldowns?.shield) || 0,
      impulse: Number(player.ability_cooldowns?.impulse) || 0,
      absorb: Number(player.ability_cooldowns?.absorb) || 0
    },
    mass_action_cooldowns: {
      teleport: Number(player.mass_action_cooldowns?.teleport) || 0,
      recoil: Number(player.mass_action_cooldowns?.recoil) || 0
    },
    cells: Array.isArray(player.cells) ? player.cells.map(cell => ({
      ...cell,
      vx: 0,
      vy: 0
    })) : [],
    eliminated: player.eliminated === true,
    eliminated_at: Number(player.eliminated_at) || 0,
    respawn_at: Number(player.respawn_at) || 0,
    cell_sequence: Number(player.cell_sequence) || 0,
    arena_events_survived: Number(player.arena_events_survived) || 0,
    arena_hunter_defeats: Number(player.arena_hunter_defeats) || 0,
    round_events_survived: Number(player.round_events_survived) || 0,
    round_completed_event_ids: Array.isArray(player.round_completed_event_ids)
      ? player.round_completed_event_ids.map(String).slice(-16)
      : [],
    round_hunter_defeats: Number(player.round_hunter_defeats) || 0,
    round_pellets_collected: Number(player.round_pellets_collected) || 0,
    round_players_eaten: Number(player.round_players_eaten) || 0,
    round_mass_gained: Number(player.round_mass_gained) || 0,
    round_peak_mass: Number(player.round_peak_mass) || Number(player.mass) || 0,
    round_joined_at: Number(player.round_joined_at) || savedAt,
    life_started_at: Number(player.life_started_at) || savedAt,
    life_peak_mass: Number(player.life_peak_mass) || Number(player.mass) || 0,
    death_summary: player.death_summary && typeof player.death_summary === "object" ? player.death_summary : null,
    round_started_at: roundStartedAt,
    saved_at: savedAt
  };
}

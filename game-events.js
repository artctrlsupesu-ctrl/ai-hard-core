import { cellRadius, ensurePlayerCells, syncPlayerTotals } from "./game-simulation.js";

export const ARENA_EVENT_CONFIG = Object.freeze({
  durationMs: 20_000,
  firstEventMinDelayMs: 60_000,
  firstEventMaxDelayMs: 90_000,
  nextEventMinDelayMs: 90_000,
  nextEventMaxDelayMs: 120_000,
  eventTypes: Object.freeze([
    "gravity_anomaly",
    "double_energy",
    "space_darkness",
    "meteor_shower",
    "hunter"
  ])
});

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, Number.isFinite(value) ? value : min));
}

function randomValue(random) {
  const value = Number(random());
  return Number.isFinite(value) ? clamp(value, 0, 0.999999999) : 0.5;
}

function randomPoint(world, random) {
  const width = Math.max(1, Number(world?.width) || 2600);
  const height = Math.max(1, Number(world?.height) || 1800);
  return {
    x: Math.round(100 + randomValue(random) * Math.max(1, width - 200)),
    y: Math.round(100 + randomValue(random) * Math.max(1, height - 200))
  };
}

export function getNextArenaEventAt(now = Date.now(), first = false, random = Math.random) {
  const min = first ? ARENA_EVENT_CONFIG.firstEventMinDelayMs : ARENA_EVENT_CONFIG.nextEventMinDelayMs;
  const max = first ? ARENA_EVENT_CONFIG.firstEventMaxDelayMs : ARENA_EVENT_CONFIG.nextEventMaxDelayMs;
  return Math.max(0, Number(now) || 0) + Math.round(min + randomValue(random) * (max - min));
}

export function createArenaEvent(now = Date.now(), world = { width: 2600, height: 1800 }, random = Math.random, mode = "classic_ffa") {
  // Classic FFA keeps the Agar.io loop readable: events are occasional bonuses,
  // never hostile hunters, meteors, darkness or forced movement.
  const types = mode === "classic_ffa" ? ["double_energy"] : ARENA_EVENT_CONFIG.eventTypes;
  const type = types[Math.floor(randomValue(random) * types.length)] || types[0];
  const point = randomPoint(world, random);
  const event = {
    id: type + "-" + Math.max(0, Math.floor(Number(now) || 0)) + "-" + Math.floor(randomValue(random) * 1_000_000),
    type,
    title: "",
    description: "",
    starts_at: Number(now) || Date.now(),
    ends_at: (Number(now) || Date.now()) + ARENA_EVENT_CONFIG.durationMs
  };

  if (type === "gravity_anomaly") {
    event.title = "Гравітаційна аномалія";
    event.description = "Нестабільна зона притягує клітини до свого центру.";
    event.zone = { ...point, radius: 250, strength: 115 };
  } else if (type === "double_energy") {
    event.title = "Подвійна енергія";
    event.description = "Звичайні частинки дають удвічі більше маси.";
    event.multiplier = 2;
  } else if (type === "space_darkness") {
    event.title = "Космічна темрява";
    event.description = "Видимість обмежена зоною навколо твого корабля.";
    event.visibility_radius = 285;
  } else if (type === "meteor_shower") {
    event.title = "Метеоритний дощ";
    event.description = "Уникай позначених зон удару. Кожен метеорит завдає обмеженої шкоди.";
    event.meteors = [0, 1, 2].map(index => {
      const meteorPoint = randomPoint(world, random);
      return {
        id: index + 1,
        x: meteorPoint.x,
        y: meteorPoint.y,
        radius: 86,
        warning_ms: 2500,
        impact_at: event.starts_at + 4000 + index * 4500,
        impacted_at: 0,
        hit_player_ids: []
      };
    });
  } else {
    event.title = "Мисливець";
    event.description = "Небезпечний дрон переслідує пілотів. Сильний корабель може його знищити.";
    event.hunter = {
      x: point.x,
      y: point.y,
      radius: 34,
      mass: 125,
      speed: 112,
      last_attack_at: 0
    };
  }

  return event;
}

export function isArenaEventActive(event, now = Date.now()) {
  return !!event && typeof event.id === "string" &&
    Number.isFinite(Number(event.starts_at)) &&
    Number.isFinite(Number(event.ends_at)) &&
    Number(now) >= Number(event.starts_at) &&
    Number(now) < Number(event.ends_at);
}

export function applyArenaEvent(players, event, deltaSeconds, now = Date.now(), world = { width: 2600, height: 1800 }) {
  const result = { hunterDefeatedBy: null, meteorHits: [], changed: false };
  if (!isArenaEventActive(event, now) || !Array.isArray(players)) return result;
  const dt = clamp(Number(deltaSeconds) || 0, 0, 0.1);
  const width = Math.max(1, Number(world?.width) || 2600);
  const height = Math.max(1, Number(world?.height) || 1800);

  if (event.type === "gravity_anomaly" && event.zone) {
    const zone = event.zone;
    for (const player of players) {
      for (const cell of ensurePlayerCells(player)) {
        const dx = Number(zone.x) - cell.x;
        const dy = Number(zone.y) - cell.y;
        const distance = Math.hypot(dx, dy);
        if (distance <= 0.001 || distance >= Number(zone.radius)) continue;
        const strength = Number(zone.strength) * (1 - distance / Number(zone.radius));
        cell.vx = clamp((Number(cell.vx) || 0) + dx / distance * strength * dt, -180, 180);
        cell.vy = clamp((Number(cell.vy) || 0) + dy / distance * strength * dt, -180, 180);
        result.changed = true;
      }
    }
  }

  if (event.type === "meteor_shower" && Array.isArray(event.meteors)) {
    for (const meteor of event.meteors) {
      if (!meteor.impacted_at && now >= Number(meteor.impact_at)) {
        meteor.impacted_at = now;
        result.changed = true;
      }
      if (!meteor.impacted_at || now - Number(meteor.impacted_at) > 900) continue;
      const hitIds = new Set(Array.isArray(meteor.hit_player_ids) ? meteor.hit_player_ids.map(String) : []);
      for (const player of players) {
        if (hitIds.has(String(player.id))) continue;
        const hitCell = ensurePlayerCells(player).find(cell =>
          Math.hypot(cell.x - meteor.x, cell.y - meteor.y) <= Number(meteor.radius)
        );
        if (!hitCell) continue;
        const loss = Math.min(Math.max(0, hitCell.mass - 10), Math.max(0.5, hitCell.mass * 0.025));
        hitCell.mass -= loss;
        const dx = hitCell.x - meteor.x;
        const dy = hitCell.y - meteor.y;
        const distance = Math.hypot(dx, dy) || 1;
        hitCell.vx = clamp((Number(hitCell.vx) || 0) + dx / distance * 95, -180, 180);
        hitCell.vy = clamp((Number(hitCell.vy) || 0) + dy / distance * 95, -180, 180);
        syncPlayerTotals(player);
        hitIds.add(String(player.id));
        result.meteorHits.push(String(player.id));
        result.changed = true;
      }
      meteor.hit_player_ids = [...hitIds];
    }
  }

  if (event.type === "hunter" && event.hunter && !event.defeated_by) {
    const hunter = event.hunter;
    let target = null;
    let targetCell = null;
    let nearest = Infinity;
    for (const player of players) {
      for (const cell of ensurePlayerCells(player)) {
        const distance = Math.hypot(cell.x - hunter.x, cell.y - hunter.y);
        if (distance < nearest) {
          nearest = distance;
          target = player;
          targetCell = cell;
        }
      }
    }
    if (target && targetCell) {
      const dx = targetCell.x - hunter.x;
      const dy = targetCell.y - hunter.y;
      const distance = Math.hypot(dx, dy) || 1;
      const step = Math.min(distance, Number(hunter.speed) * dt);
      hunter.x = clamp(hunter.x + dx / distance * step, 0, width);
      hunter.y = clamp(hunter.y + dy / distance * step, 0, height);

      for (const player of players) {
        for (const cell of ensurePlayerCells(player)) {
          const collision = Math.hypot(cell.x - hunter.x, cell.y - hunter.y);
          if (collision > Number(hunter.radius) + cellRadius(cell.mass) * 0.65) continue;
          if (cell.mass >= Number(hunter.mass) * 1.15) {
            event.defeated_by = String(player.id);
            event.defeated_at = now;
            event.ends_at = Math.min(Number(event.ends_at), now + 1500);
            result.hunterDefeatedBy = String(player.id);
            result.changed = true;
            return result;
          }
          if (Number(hunter.mass) >= cell.mass * 1.15 && now - (Number(hunter.last_attack_at) || 0) >= 3000) {
            const loss = Math.min(Math.max(0, cell.mass - 10), Math.max(0.5, cell.mass * 0.04));
            if (loss > 0) {
              cell.mass -= loss;
              const pushX = cell.x - hunter.x;
              const pushY = cell.y - hunter.y;
              const pushDistance = Math.hypot(pushX, pushY) || 1;
              cell.vx = clamp((Number(cell.vx) || 0) + pushX / pushDistance * 65, -180, 180);
              cell.vy = clamp((Number(cell.vy) || 0) + pushY / pushDistance * 65, -180, 180);
              syncPlayerTotals(player);
              hunter.last_attack_at = now;
              result.changed = true;
            }
          }
        }
      }
    }
  }

  return result;
}

import { ensureNewPlayerEconomy, getKyivDateKey } from "./game-economy.js";
import { getHero, getHeroAbilityTuning, getHeroModifiers, applyChronomancerCycle, armCatastropheResonance, getPassiveImpulseSpeed, getHeroAbilityProfile, getMassResonanceProfile, HERO_DEFAULT, HEROES } from "./game-heroes.js";
import { applyCombatAttack, tickCombatStatuses, COMBAT_CONFIG } from "./game-combat.js";
import { CLAN_CONFIG, getClanLevelPerks } from "./game-clans.js";
import { applyArenaEvent, createArenaEvent, getNextArenaEventAt } from "./game-events.js";
import { calculateRoundReward, normalizeRoundParticipant, rankRoundParticipants } from "./game-rounds.js";
import { PLAYER_RECOVERY_TTL_MS, consumeGameTicket, createRecoverablePlayerState, isRecoverablePlayerState } from "./game-session.js";
import {
  GAMEPLAY_CONFIG,
  cellRadius,
  cellSpeed,
  ensurePlayerCells,
  mergePlayerCells,
  movePlayerCells,
  resolvePlayerAbsorption,
  splitPlayerCells,
  splitCellByVirus,
  syncPlayerTotals,
  applyMassHunger,
  updateBoostEnergy
} from "./game-simulation.js";

export const GAME_ROOM_IDS = Object.freeze(["orbit-01", "nebula-02"]);
export function isAllowedGameRoom(room) {
  return typeof room === "string" && GAME_ROOM_IDS.includes(room);
}

const MAX_PLAYERS = 32;
const SIMULATION_TICK_MS = 50;
const BOOSTER_SYNC_MIN_INTERVAL_MS = 1000;
const WORLD = { width: 500, height: 500 };

const PELLET_COUNT = 50;
const MAX_PELLET_COUNT = 50;
const PELLET_RESPAWN_PER_SECOND = 2;
const MAX_PELLET_RESPAWN_PER_SECOND = 4;
const MAX_VIRUS_COUNT = 4;
const MAX_ARENA_BOOSTERS = 4;
const MAX_ARENA_CLAN_RESOURCES = 6;

const HERO_ABILITY_CONFIG = Object.freeze({
  dash: { cooldownMs: 7000, durationMs: 1400 },
  shield: { cooldownMs: 14000, durationMs: 1800 },
  impulse: { cooldownMs: 10000, impulseSpeed: 480 },
  absorb: { cooldownMs: 12000, durationMs: 2200 },
  eject: { cooldownMs: 5600, impulseSpeed: 360 },
  split: { cooldownMs: 9000 },
  ultimate: { cooldownMs: 30000 }
});
const MASS_ACTION_CONFIG = Object.freeze({
  teleport: { cooldownMs: 8000, massCost: 5, distance: 88 },
  recoil: { cooldownMs: 14000, massCost: 5, radius: 220, impulseSpeed: 520 }
});

const AVATAR_STATS = Object.freeze({
  skin_azure: Object.freeze({ speedMultiplier: 1.02, absorbMultiplier: 1, boostRegenMultiplier: 1, passive: "ГІПЕРШВИДКІСТЬ · +2% РУХУ" }),
  skin_nebula: Object.freeze({ speedMultiplier: 1, absorbMultiplier: 1.04, boostRegenMultiplier: 1, passive: "СИНГУЛЯРНІСТЬ · +4% ПОГЛИНАННЯ" }),
  skin_solar: Object.freeze({ speedMultiplier: 1, absorbMultiplier: 1, boostRegenMultiplier: 1.05, passive: "СОНЯЧНЕ ЯДРО · +5% ВІДНОВЛЕННЯ РИВКА" })
});

export function getAvatarStats(skinId) {
  return AVATAR_STATS[String(skinId || "")] || Object.freeze({
    speedMultiplier: 1, absorbMultiplier: 1, boostRegenMultiplier: 1, passive: "БАЗОВИЙ КОРПУС"
  });
}

const AVATAR_MOVEMENT_CONFIGS = Object.freeze({
  skin_azure: Object.freeze({
    ...GAMEPLAY_CONFIG,
    baseSpeed: GAMEPLAY_CONFIG.baseSpeed * AVATAR_STATS.skin_azure.speedMultiplier
  }),
  skin_solar: Object.freeze({
    ...GAMEPLAY_CONFIG,
    boostEnergyRegenPerSecond: GAMEPLAY_CONFIG.boostEnergyRegenPerSecond * AVATAR_STATS.skin_solar.boostRegenMultiplier
  })
});
const HERO_MOVEMENT_CONFIGS = Object.freeze(Object.fromEntries(
  Object.entries({ default: GAMEPLAY_CONFIG, ...AVATAR_MOVEMENT_CONFIGS }).flatMap(([skinId, avatarConfig]) =>
    Object.values(HEROES).map(hero => {
      const speedMultiplier = Math.max(.85, Math.min(1.18, Number(hero.mods.speed) || 1));
      return [skinId + ":" + hero.id, Object.freeze({
        ...avatarConfig,
        baseSpeed: GAMEPLAY_CONFIG.baseSpeed * (Number(avatarConfig.baseSpeed) / GAMEPLAY_CONFIG.baseSpeed || 1) * speedMultiplier
      })];
    })
  )
));

function getArenaAreaScale(world = WORLD) {
  const width = Math.max(1, Number(world?.width) || WORLD.width);
  const height = Math.max(1, Number(world?.height) || WORLD.height);
  return (width * height) / (WORLD.width * WORLD.height);
}

export function getArenaBoosterTargetCount(world = WORLD) {
  return Math.min(MAX_ARENA_BOOSTERS, Math.max(1, Math.ceil(Math.sqrt(getArenaAreaScale(world)))));
}

export function getArenaClanResourceTargetCount(world = WORLD) {
  return Math.min(MAX_ARENA_CLAN_RESOURCES, Math.max(2, Math.ceil(1.5 * Math.sqrt(getArenaAreaScale(world)))));
}

export function getPelletTargetCount(world = WORLD) {
    // Keep a fixed, readable 50-pellet field even as the world expands.
  return PELLET_COUNT;
}

export function getPelletRespawnRate(world = WORLD) {
  const width = Math.max(1, Number(world?.width) || WORLD.width);
  const height = Math.max(1, Number(world?.height) || WORLD.height);
  const areaScale = Math.sqrt((width * height) / (WORLD.width * WORLD.height));
  return Math.min(MAX_PELLET_RESPAWN_PER_SECOND, PELLET_RESPAWN_PER_SECOND * areaScale);
}

export function getVirusTargetCount(world = WORLD) {
  const width = Math.max(1, Number(world?.width) || WORLD.width);
  const height = Math.max(1, Number(world?.height) || WORLD.height);
  const areaScale = (width * height) / (WORLD.width * WORLD.height);
  // Halve the previous hazard density: one virus on the starter map,
  // scaling with arena size and capped at four.
  return Math.min(MAX_VIRUS_COUNT, Math.max(1, Math.ceil(Math.sqrt(areaScale))));
}

export function getVirusMinimumSpacing(world = WORLD, target = getVirusTargetCount(world)) {
  const width = Math.max(1, Number(world?.width) || WORLD.width);
  const height = Math.max(1, Number(world?.height) || WORLD.height);
  const count = Math.max(1, Number(target) || 1);
  return Math.max(GAMEPLAY_CONFIG.virusRadius * 4, Math.sqrt((width * height) / count) * 0.78);
}

export function normalizeVirusField(viruses, world = WORLD) {
  if (!Array.isArray(viruses)) return 0;
  const target = getVirusTargetCount(world);
  const spacing = getVirusMinimumSpacing(world, target);
  const originalLength = viruses.length;
  const candidates = viruses
    .filter(virus => Number.isFinite(Number(virus?.x)) && Number.isFinite(Number(virus?.y)) &&
      Number(virus.x) >= 0 && Number(virus.x) <= world.width &&
      Number(virus.y) >= 0 && Number(virus.y) <= world.height)
    .slice()
    .sort((a, b) => (Number(a.id) || 0) - (Number(b.id) || 0));
  const selected = [];
  const center = { x: world.width / 2, y: world.height / 2 };

  // Farthest-point sampling keeps the most useful existing locations while
  // removing old overpopulation and nearby clusters without moving live hazards.
  while (candidates.length && selected.length < target) {
    let bestIndex = -1;
    let bestClearance = -Infinity;
    for (let index = 0; index < candidates.length; index++) {
      const candidate = candidates[index];
      const clearance = selected.length
        ? Math.min(...selected.map(item => Math.hypot(item.x - candidate.x, item.y - candidate.y)))
        : Math.hypot(candidate.x - center.x, candidate.y - center.y);
      if (clearance > bestClearance) {
        bestClearance = clearance;
        bestIndex = index;
      }
    }
    if (bestIndex < 0 || (selected.length && bestClearance < spacing)) break;
    selected.push(candidates.splice(bestIndex, 1)[0]);
  }

  viruses.splice(0, viruses.length, ...selected);
  return originalLength - viruses.length;
}

export function replenishViruses(viruses, world = WORLD, random = Math.random, maxToAdd = Infinity) {
  if (!Array.isArray(viruses)) return 0;
  const target = getVirusTargetCount(world);
  const limit = Number.isFinite(Number(maxToAdd)) ? Math.max(0, Math.floor(Number(maxToAdd))) : Infinity;
  const before = viruses.length;
  let nextId = viruses.reduce((max, virus) => Math.max(max, Number(virus?.id) || 0), 0) + 1;
  const halton = (value, base) => {
    let index = Math.max(1, Math.floor(value));
    let fraction = 1;
    let result = 0;
    while (index > 0) {
      fraction /= base;
      result += fraction * (index % base);
      index = Math.floor(index / base);
    }
    return result;
  };
  const minimumSpacing = getVirusMinimumSpacing(world, target);
  while (viruses.length < target && viruses.length - before < limit) {
    const id = nextId++;
    let point = null;
    // A candidate must pass the spacing rule. Never place a hazard merely
    // because a retry counter expired; sparse is safer than clustered.
    for (let attempt = 0; attempt < 64; attempt++) {
      const candidateId = id + attempt * target;
      const candidate = {
        x: (0.04 + halton(candidateId, 2) * 0.92) * world.width,
        y: (0.04 + halton(candidateId, 3) * 0.92) * world.height
      };
      if (viruses.every(virus =>
        Math.hypot(Number(virus.x) - candidate.x, Number(virus.y) - candidate.y) >= minimumSpacing)) {
        point = candidate;
        break;
      }
    }
    if (!point) break;
    viruses.push({ id, x: point.x, y: point.y, r: GAMEPLAY_CONFIG.virusRadius, feed_count: 0, kind: "virus" });
  }
  return viruses.length - before;
}

export function getArenaTargetSize(players = []) {
  const active = players.filter(player => player && player.eliminated !== true && Number(player.mass) > 0);
  const humans = active.filter(player => player.is_bot !== true);
  const totalMass = active.reduce((sum, player) => sum + Math.max(0, Number(player.mass) || 0), 0);
  const largestMass = active.reduce((largest, player) => Math.max(largest, Number(player.mass) || 0), 0);
  const pressure = Math.max(largestMass, totalMass * 0.5);
  // A larger baseline makes exploration meaningful from the first spawn.
  // Mass milestones open substantially more territory without teleporting entities.
  let massTarget = pressure <= 100
    ? 900
    : pressure <= 500
      ? 900 + ((pressure - 100) / 400) * 450
      : pressure <= 1000
        ? 1350 + ((pressure - 500) / 500) * 450
        : pressure <= 5000
          ? 1800 + ((pressure - 1000) / 4000) * 900
          : pressure <= 10000
            ? 2700 + ((pressure - 5000) / 5000) * 900
            : 3600;
  const populationTier = Math.floor(Math.max(0, humans.length - 2) / 4);
  const populationTarget = 900 + populationTier * 450;
  return Math.min(3600, Math.max(900, massTarget, populationTarget));
}

export function isSpawnPointInsideWorld(point, world = WORLD, margin = 8) {
  const width = Math.max(1, Number(world?.width) || WORLD.width);
  const height = Math.max(1, Number(world?.height) || WORLD.height);
  const x = Number(point?.x);
  const y = Number(point?.y);
  const safeMargin = Math.max(0, Number(margin) || 0);
  return Number.isFinite(x) && Number.isFinite(y) &&
    x >= safeMargin && x <= width - safeMargin &&
    y >= safeMargin && y <= height - safeMargin;
}

export function getSpawnPoint(world = WORLD, random = Math.random, obstacles = []) {
  const width = Math.max(1, Number(world?.width) || WORLD.width);
  const height = Math.max(1, Number(world?.height) || WORLD.height);
  const marginX = Math.min(120, width * 0.18);
  const marginY = Math.min(120, height * 0.18);
  const candidate = () => ({
    x: marginX + Math.max(0, Math.min(0.999999, Number(random()) || 0)) * Math.max(1, width - marginX * 2),
    y: marginY + Math.max(0, Math.min(0.999999, Number(random()) || 0)) * Math.max(1, height - marginY * 2)
  });
  const hazards = Array.isArray(obstacles) ? obstacles.filter(item =>
    Number.isFinite(Number(item?.x)) && Number.isFinite(Number(item?.y))) : [];
  if (!hazards.length) return candidate();
  let safest = null;
  let bestClearance = -Infinity;
  for (let attempt = 0; attempt < 48; attempt++) {
    const point = candidate();
    const clearance = hazards.reduce((minimum, item) =>
      Math.min(minimum, Math.hypot(point.x - Number(item.x), point.y - Number(item.y)) - Math.max(0, Number(item.r) || 0)),
      Infinity);
    if (clearance > bestClearance) { safest = point; bestClearance = clearance; }
    if (clearance >= 110) return point;
  }
  return safest || candidate();
}

export function replenishPellets(pellets, world = WORLD, random = Math.random, maxToAdd = Infinity) {
  if (!Array.isArray(pellets)) return 0;
  const target = getPelletTargetCount(world);
  const limit = Number.isFinite(Number(maxToAdd)) ? Math.max(0, Math.floor(Number(maxToAdd))) : Infinity;
  let nextId = pellets.reduce((max, pellet) => Math.max(max, Number(pellet?.id) || 0), 0) + 1;
  const before = pellets.length;
  while (pellets.length < target && pellets.length - before < limit) pellets.push(randomPellet(nextId++, random, world));
  return pellets.length - before;
}
const ROUND_DURATION_MS = 5 * 60 * 1000;
const MIN_BOT_COUNT = 6;
const MAX_BOT_COUNT = 16;
const BOT_NAMES = Array.from({ length: MAX_BOT_COUNT }, (_, index) => `ASTERION-${String(index + 1).padStart(2, "0")}`);

export function getBotTargetCount(realPlayerCount = 0) {
  const humans = Math.max(0, Math.floor(Number(realPlayerCount) || 0));
  return Math.min(MAX_BOT_COUNT, MIN_BOT_COUNT + Math.max(0, humans - 1) * 2);
}
const COLORS = ["#73dfff", "#8e91ff", "#d18cff", "#5affc3"];

export function getEquippedSkinColor(skinId, fallback = "#6be7ff") {
  const palette = {
    skin_azure: "#45cfff",
    skin_nebula: "#bd78ff",
    skin_solar: "#ffc857"
  };
  return palette[skinId] || fallback;
}

export function getEquippedCosmetics(items = []) {
  const allowed = {
    trail: { trail_comet: "#6fe7ff", trail_nebula: "#bd78ff" },
    absorb_effect: { absorb_pulse: "#6fffe0", absorb_nova: "#ffc857" },
    profile_frame: { frame_cyan: "#55dfff", frame_gold: "#ffc857" }
  };
  const result = { equipped_trail: "", trail_color: "", equipped_absorb_effect: "", absorb_effect_color: "", equipped_profile_frame: "" };
  for (const item of Array.isArray(items) ? items : []) {
    const type = String(item?.item_type || "");
    const id = String(item?.item_id || "");
    if (!allowed[type] || !Object.prototype.hasOwnProperty.call(allowed[type], id)) continue;
    if (type === "trail") { result.equipped_trail = id; result.trail_color = allowed[type][id]; }
    if (type === "absorb_effect") { result.equipped_absorb_effect = id; result.absorb_effect_color = allowed[type][id]; }
    if (type === "profile_frame") result.equipped_profile_frame = id;
  }
  return result;
}

function base64UrlEncode(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).split("+").join("-").split("/").join("_").split("=").join("");
}

function base64UrlDecode(value) {
  const padded = value.split("-").join("+").split("_").join("/") + "=".repeat((4 - value.length % 4) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, char => char.charCodeAt(0));
}

export async function createGameTicket(payload, secret) {
  if (!secret) throw new Error("Game ticket secret is missing.");
  const signedPayload = {
    ...payload,
    ticket_id: typeof payload.ticket_id === "string" ? payload.ticket_id : crypto.randomUUID()
  };
  const encoded = base64UrlEncode(new TextEncoder().encode(JSON.stringify(signedPayload)));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(encoded));
  return encoded + "." + base64UrlEncode(new Uint8Array(signature));
}

export async function verifyGameTicket(ticket, secret) {
  if (!secret || typeof ticket !== "string" || ticket.length > 2048) return null;
  const parts = ticket.split(".");
  if (parts.length !== 2) return null;
  try {
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
    const valid = await crypto.subtle.verify("HMAC", key, base64UrlDecode(parts[1]), new TextEncoder().encode(parts[0]));
    if (!valid) return null;
    const payload = JSON.parse(new TextDecoder().decode(base64UrlDecode(parts[0])));
    if (!payload || !(/^[0-9]{1,24}$/.test(String(payload.user_id)) || /^guest-[a-f0-9]{64}$/.test(String(payload.user_id))) ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(payload.ticket_id || "")) ||
        !isAllowedGameRoom(payload.room) ||
        !Number.isFinite(payload.exp) || payload.exp < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

function safeName(value) {
  return typeof value === "string" ? [...value].filter(char => char.charCodeAt(0) >= 32 && char !== "<" && char !== ">").join("").trim().slice(0, 24) : "";
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, Number.isFinite(value) ? value : min));
}

// Stable-index spatial broad phase for pellet collection. The original array order
// is preserved (reverse scan) so overlapping cells consume pellets deterministically.
export function createPelletSpatialIndex(pellets, requestedBucketSize = 128) {
  const bucketSize = Math.max(32, Number(requestedBucketSize) || 128);
  const buckets = new Map();
  const consumed = new Set();
  const maxPelletRadius = pellets.reduce((max, pellet) =>
    Math.max(max, Math.max(0, Number(pellet?.r) || 0)), 0);
  const key = (x, y) => Math.floor(x / bucketSize) + ":" + Math.floor(y / bucketSize);

  for (let index = 0; index < pellets.length; index++) {
    const pellet = pellets[index];
    const bucket = key(Number(pellet?.x) || 0, Number(pellet?.y) || 0);
    if (!buckets.has(bucket)) buckets.set(bucket, []);
    buckets.get(bucket).push(index);
  }

  return {
    query(x, y, reach) {
      const px = Number(x) || 0;
      const py = Number(y) || 0;
      const range = Math.ceil((Math.max(0, Number(reach) || 0) + maxPelletRadius) / bucketSize);
      const bx = Math.floor(px / bucketSize);
      const by = Math.floor(py / bucketSize);
      const candidates = [];
      for (let ox = -range; ox <= range; ox++) {
        for (let oy = -range; oy <= range; oy++) {
          const nearby = buckets.get((bx + ox) + ":" + (by + oy));
          if (nearby) {
            for (const index of nearby) {
              if (!consumed.has(index)) candidates.push(index);
            }
          }
        }
      }
      candidates.sort((a, b) => b - a);
      return candidates;
    },
    consume(index) {
      consumed.add(index);
    },
    compact() {
      let removed = 0;
      for (let index = pellets.length - 1; index >= 0; index--) {
        if (!consumed.has(index)) continue;
        pellets.splice(index, 1);
        removed++;
      }
      return removed;
    }
  };
}

// Stable-order spatial index for virus collisions and ejected-mass feeding.
export function createVirusSpatialIndex(viruses, requestedBucketSize = 128) {
  const bucketSize = Math.max(32, Number(requestedBucketSize) || 128);
  const buckets = new Map();
  let maxVirusRadius = 0;
  const key = (x, y) => Math.floor(x / bucketSize) + ":" + Math.floor(y / bucketSize);

  const addAt = (virus, index) => {
    const x = Number(virus?.x) || 0;
    const y = Number(virus?.y) || 0;
    maxVirusRadius = Math.max(maxVirusRadius, Math.max(0, Number(virus?.r) || 0));
    const bucket = key(x, y);
    if (!buckets.has(bucket)) buckets.set(bucket, []);
    buckets.get(bucket).push(index);
  };

  for (let index = 0; index < viruses.length; index++) addAt(viruses[index], index);

  return {
    query(x, y, reach = 0) {
      const px = Number(x) || 0;
      const py = Number(y) || 0;
      const range = Math.ceil((Math.max(0, Number(reach) || 0) + maxVirusRadius) / bucketSize);
      const bx = Math.floor(px / bucketSize);
      const by = Math.floor(py / bucketSize);
      const candidates = [];
      for (let ox = -range; ox <= range; ox++) {
        for (let oy = -range; oy <= range; oy++) {
          const nearby = buckets.get((bx + ox) + ":" + (by + oy));
          if (nearby) candidates.push(...nearby);
        }
      }
      candidates.sort((a, b) => a - b);
      return candidates;
    },
    add(virus) {
      const index = viruses.length - 1;
      if (index < 0 || viruses[index] !== virus) {
        throw new Error("Append the virus to the source array before indexing it.");
      }
      addAt(virus, index);
    }
  };
}

export function randomPellet(id, random = Math.random, world = WORLD) {
  const mass = 1 + Math.floor(Math.max(0, Math.min(0.999999, Number(random()) || 0)) * 3);
  return {
    id,
    x: random() * world.width,
    y: random() * world.height,
    r: 2.5 + Math.sqrt(mass) * 1.1,
    mass,
    color: COLORS[id % COLORS.length]
  };
}

export const ARENA_CLAN_RESOURCE_DEFINITIONS = Object.freeze({
  core_shard: { label: "ОСКОЛОК ЯДРА", color: "#72e5ff", glyph: "✦", quantity: 1, radius: 14, respawnMs: 60000 },
  plasma_alloy: { label: "ПЛАЗМОВИЙ СПЛАВ", color: "#ff9b65", glyph: "⬡", quantity: 1, radius: 14, respawnMs: 90000 },
  quantum_dust: { label: "КВАНТОВИЙ ПИЛ", color: "#c59cff", glyph: "✧", quantity: 1, radius: 13, respawnMs: 120000 },
  energy_crystal: { label: "ЕНЕРГОКРИСТАЛ", color: "#ffe27a", glyph: "◇", quantity: 1, radius: 15, respawnMs: 100000 },
  metal_scrap: { label: "МЕТАЛЕВІ УЛАМКИ", color: "#aebdcb", glyph: "▧", quantity: 2, radius: 13, respawnMs: 50000 },
  neutron_core: { label: "НЕЙТРОННЕ ЯДРО", color: "#ff7bbd", glyph: "◉", quantity: 1, radius: 17, respawnMs: 240000 }
});

export function createArenaClanResource(id, resourceId, random = Math.random, world = WORLD, now = Date.now()) {
  const definition = ARENA_CLAN_RESOURCE_DEFINITIONS[resourceId];
  if (!definition) throw new Error("Unknown clan resource: " + resourceId);
  return {
    id: String(id), resource_id: resourceId,
    x: 100 + random() * Math.max(1, world.width - 200),
    y: 100 + random() * Math.max(1, world.height - 200),
    r: definition.radius, quantity: definition.quantity,
    spawn_at: now, collected_at: 0
  };
}

export const ARENA_BOOSTER_DEFINITIONS = Object.freeze({
  speed: { label: "ШВИДКІСТЬ", durationMs: 6000, color: "#64d9ff", glyph: "S" },
  double_mass: { label: "ПОДВІЙНА МАСА", durationMs: 5000, color: "#ffc857", glyph: "2×" },
  magnet: { label: "МАГНІТ", durationMs: 8000, color: "#78ffbd", glyph: "M" },
  shield: { label: "ЩИТ", durationMs: 5000, color: "#a98bff", glyph: "◆" },
  absorb_radius: { label: "РАДІУС", durationMs: 5000, color: "#ff83c8", glyph: "◎" }
});

export function createArenaBooster(id, type, random = Math.random, world = WORLD) {
  const definition = ARENA_BOOSTER_DEFINITIONS[type];
  if (!definition) throw new Error("Unknown arena booster type: " + type);
  return {
    id: String(id),
    type,
    x: 100 + random() * (world.width - 200),
    y: 100 + random() * (world.height - 200),
    r: 17,
    spawned_at: Date.now()
  };
}

export function applyArenaBooster(player, type, now = Date.now()) {
  const definition = ARENA_BOOSTER_DEFINITIONS[type];
  if (!definition || !player || typeof player !== "object") return false;
  const until = now + definition.durationMs;
  if (type === "speed") player.speed_boost_until = Math.max(Number(player.speed_boost_until) || 0, until);
  if (type === "double_mass") player.double_mass_until = Math.max(Number(player.double_mass_until) || 0, until);
  if (type === "magnet") player.pellet_magnet_until = Math.max(Number(player.pellet_magnet_until) || 0, until);
  if (type === "shield") player.shield_until = Math.max(Number(player.shield_until) || 0, until);
  if (type === "absorb_radius") player.absorb_radius_until = Math.max(Number(player.absorb_radius_until) || 0, until);
  player.last_arena_booster = type;
  player.last_arena_booster_at = now;
  return true;
}

const CLIENT_PLAYER_FIELDS = [
  "id", "name", "x", "y", "mass", "color", "is_bot", "eliminated", "is_owner",
  "equipped_skin", "hero_id", "avatar_speed_multiplier", "avatar_absorb_multiplier", "avatar_boost_regen_multiplier",
  "boost_energy", "boost_active", "speed_boost_until", "pellet_magnet_until",
  "eject_efficiency_until", "double_mass_until", "shield_until", "absorb_radius_until", "ability_cooldowns", "mass_action_cooldowns",
  "equipped_trail", "clan_id", "clan_tag", "combat_statuses", "combat_cooldowns", "mass_guard_until", "combat_guard_until", "combat_guard_x", "combat_guard_y", "hero_dash_until", "hero_dash_multiplier"
];

function toClientPlayerSnapshot(player) {
  if (!player || typeof player !== "object") return null;
  const snapshot = {};
  if(player.mass_color){snapshot.mass_color=player.mass_color;snapshot.mass_resonance=player.mass_resonance;snapshot.mass_tier=player.mass_tier;}
  for (const field of CLIENT_PLAYER_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(player, field)) snapshot[field] = player[field];
  }
  snapshot.cells = Array.isArray(player.cells) ? player.cells.map(cell => ({
    id: cell.id,
    x: cell.x,
    y: cell.y,
    mass: cell.mass,
    color: cell.color
  })) : [];
  return snapshot;
}

export class GameRoom {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.world = { ...WORLD };
    this.worldMassTier = null;
    this.lastWorldResizeAt = 0;
    this.pellets = null;
    this.pelletsPromise = null;
    this.viruses = null;
    this.arenaBoosters = null;
    this.arenaCoins = null;
    this.arenaCoinTablesReady = false;
    this.arenaClanResources = null;
    this.clanArenaResourceTablesReady = false;
    this.bots = undefined;
    this.adminBotsOverride = undefined;
    this.lastBotPersistAt = 0;
    this.pendingPelletRewards = new Map();
    this.lastBroadcastPellets = null;
    this.lastPelletRewardFlushAt = 0;
    this.lastPelletRefillAt = 0;
    this.pelletRefillCredit = 0;
    this.pendingPvpDailyStats = new Map();
    this.lastPvpDailyStatsFlushAt = 0;
    this.dailyStatsTableReady = false;
    this.profileTableReady = false;
    this.serialQueue = Promise.resolve();
    this.lastBroadcastAt = 0;
    this.pelletsDirty = false;
    this.lastBotUpdateAt = 0;
    this.lastBotClanSyncAt = 0;
    this.botClanAssignments = new Map();
    this.roundStartedAt = null;
    this.roundEndsAt = null;
    this.simulationTimer = null;
    this.lastSimulationAt = 0;
    this.lastPlayerPersistAt = 0;
    this.arenaEvent = null;
    this.arenaEventLoadedRound = null;
    this.nextArenaEventAt = null;
    this.arenaEventParticipants = new Map();
    this.lastArenaEventPersistAt = 0;
    this.arenaRewardTablesReady = false;
    this.roundParticipants = new Map();
    this.roundParticipantsLoadedRound = null;
    this.lastRoundParticipantsPersistAt = 0;
    this.roundRewardTablesReady = false;
    this.roomName = "unknown";
  }

  runSerial(task) {
    const result = this.serialQueue.then(task, task);
    this.serialQueue = result.catch(() => {});
    return result;
  }

  startSimulationLoop() {
    if (this.simulationTimer !== null || !this.getPlayers().length) return;
    this.simulationTimer = setTimeout(() => {
      this.simulationTimer = null;
      this.runSerial(() => this.simulationStep(Date.now()))
        .catch(error => console.error("Game simulation tick failed:", error))
        .finally(() => {
          if (this.getPlayers().length) this.startSimulationLoop();
        });
    }, SIMULATION_TICK_MS);
  }

  stopSimulationLoop() {
    if (this.simulationTimer !== null) clearTimeout(this.simulationTimer);
    this.simulationTimer = null;
    this.lastSimulationAt = 0;
  }

  async loadRoundParticipants(roundStartedAt) {
    if (this.roundParticipantsLoadedRound === roundStartedAt) return this.roundParticipants;
    const saved = await this.ctx.storage.get("round_participants");
    this.roundParticipants = new Map();
    if (Array.isArray(saved)) {
      for (const raw of saved) {
        const item = normalizeRoundParticipant(raw);
        if (!item) continue;
        this.roundParticipants.set(item.id, {
          id: item.id,
          name: item.name,
          peak_mass: item.score,
          final_mass: item.final_mass,
          pellets_collected: item.pellets_collected,
          players_eaten: item.players_eaten,
          events_survived: item.events_survived,
          hunter_defeats: item.hunter_defeats,
          coins_collected: item.coins_collected,
          completed_event_ids: Array.isArray(raw.completed_event_ids)
            ? raw.completed_event_ids.map(String).slice(-16)
            : []
        });
      }
    }
    this.roundParticipantsLoadedRound = roundStartedAt;
    return this.roundParticipants;
  }

  async trackRoundParticipant(player, now = Date.now(), force = false) {
    if (!player?.id) return null;
    const roundStartedAt = Number.isFinite(this.roundStartedAt)
      ? this.roundStartedAt
      : await this.ctx.storage.get("round_started_at");
    if (!Number.isFinite(roundStartedAt)) return null;
    await this.loadRoundParticipants(roundStartedAt);
    const normalized = normalizeRoundParticipant({
      ...player,
      peak_mass: Math.max(Number(player.round_peak_mass) || 0, Number(player.mass) || 0),
      final_mass: player.mass,
      pellets_collected: player.round_pellets_collected,
      players_eaten: player.round_players_eaten,
      events_survived: player.round_events_survived,
      hunter_defeats: player.round_hunter_defeats,
      coins_collected: player.round_coins_collected
    });
    if (!normalized) return null;
    const previous = this.roundParticipants.get(normalized.id) || {};
    const participant = {
      id: normalized.id,
      name: normalized.name,
      peak_mass: Math.max(Number(previous.peak_mass) || 0, normalized.score),
      final_mass: normalized.final_mass,
      pellets_collected: Math.max(Number(previous.pellets_collected) || 0, normalized.pellets_collected),
      players_eaten: Math.max(Number(previous.players_eaten) || 0, normalized.players_eaten),
      events_survived: Math.max(Number(previous.events_survived) || 0, normalized.events_survived),
      hunter_defeats: Math.max(Number(previous.hunter_defeats) || 0, normalized.hunter_defeats),
      coins_collected: Math.max(Number(previous.coins_collected) || 0, normalized.coins_collected),
      completed_event_ids: [...new Set([
        ...(Array.isArray(previous.completed_event_ids) ? previous.completed_event_ids : []),
        ...(Array.isArray(player.round_completed_event_ids) ? player.round_completed_event_ids.map(String) : [])
      ])].slice(-16)
    };
    this.roundParticipants.set(participant.id, participant);
    if (force || now - this.lastRoundParticipantsPersistAt >= 5000) {
      await this.ctx.storage.put("round_participants", [...this.roundParticipants.values()]);
      this.lastRoundParticipantsPersistAt = now;
    }
    return participant;
  }

  async recordRoundReward(participant, roundId, isWinner, now = Date.now()) {
    const db = this.env.Allcore_Baza_dannih;
    if (!db || !participant?.id || !roundId) return null;
    const userId = String(participant.id);
    const reward = calculateRoundReward(participant, isWinner);
    const claimToken = crypto.randomUUID();
    const statDate = getKyivDateKey(now);
    try {
      if (!this.roundRewardTablesReady) {
        await db.prepare(`
          CREATE TABLE IF NOT EXISTS VoidPlayerProfiles (
            user_id TEXT PRIMARY KEY,
            display_name TEXT NOT NULL DEFAULT 'Pilot',
            xp INTEGER NOT NULL DEFAULT 0,
            coins INTEGER NOT NULL DEFAULT 0,
            pellets_collected INTEGER NOT NULL DEFAULT 0,
              updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
          )
        `).run();
        await db.prepare(`
          CREATE TABLE IF NOT EXISTS VoidPlayerRoundClaims (
            user_id TEXT NOT NULL,
            round_id TEXT NOT NULL,
            claim_token TEXT NOT NULL,
            claimed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY(user_id, round_id)
          )
        `).run();
        await db.prepare(`
          CREATE TABLE IF NOT EXISTS VoidPlayerRoundStats (
            user_id TEXT PRIMARY KEY,
            rounds_played INTEGER NOT NULL DEFAULT 0,
            wins INTEGER NOT NULL DEFAULT 0,
            best_score REAL NOT NULL DEFAULT 0,
            total_absorptions INTEGER NOT NULL DEFAULT 0,
            total_pellets INTEGER NOT NULL DEFAULT 0,
            total_events_survived INTEGER NOT NULL DEFAULT 0,
            total_hunter_defeats INTEGER NOT NULL DEFAULT 0,
            updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
          )
        `).run();
        await db.prepare(`
          CREATE TABLE IF NOT EXISTS VoidDailyRoundStats (
            user_id TEXT NOT NULL,
            stat_date TEXT NOT NULL,
            rounds_played INTEGER NOT NULL DEFAULT 0,
            events_survived INTEGER NOT NULL DEFAULT 0,
            best_score REAL NOT NULL DEFAULT 0,
            PRIMARY KEY(user_id, stat_date)
          )
        `).run();
        await db.prepare("CREATE TABLE IF NOT EXISTS VoidClanMembers (clan_id TEXT NOT NULL, user_id TEXT NOT NULL UNIQUE, role TEXT NOT NULL DEFAULT 'member', joined_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(clan_id, user_id))").run();
        await db.prepare("CREATE TABLE IF NOT EXISTS VoidClanDevelopment (clan_id TEXT PRIMARY KEY, level INTEGER NOT NULL DEFAULT 1 CHECK(level BETWEEN 1 AND 5), xp INTEGER NOT NULL DEFAULT 0 CHECK(xp >= 0), updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
        try { await db.prepare("ALTER TABLE VoidClanDevelopment ADD COLUMN xp INTEGER NOT NULL DEFAULT 0 CHECK(xp >= 0)").run(); }
        catch (error) { if (!/duplicate column/i.test(String(error?.message || error))) throw error; }
        await db.prepare("CREATE TABLE IF NOT EXISTS VoidClanFacilities (clan_id TEXT NOT NULL, facility_id TEXT NOT NULL, level INTEGER NOT NULL DEFAULT 0 CHECK(level BETWEEN 0 AND 3), updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(clan_id, facility_id))").run();
        await db.prepare("CREATE TABLE IF NOT EXISTS VoidClanResearch (clan_id TEXT NOT NULL, research_id TEXT NOT NULL, level INTEGER NOT NULL DEFAULT 0 CHECK(level BETWEEN 0 AND 2), updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(clan_id, research_id))").run();
        await db.prepare("CREATE TABLE IF NOT EXISTS VoidClanResources (clan_id TEXT NOT NULL, resource_id TEXT NOT NULL, quantity INTEGER NOT NULL DEFAULT 0 CHECK(quantity >= 0), updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(clan_id, resource_id))").run();
        await db.prepare("CREATE TABLE IF NOT EXISTS VoidClanRoundResourceClaims (clan_id TEXT NOT NULL, user_id TEXT NOT NULL, round_id TEXT NOT NULL, resource_id TEXT NOT NULL, quantity INTEGER NOT NULL DEFAULT 1, PRIMARY KEY(user_id, round_id, resource_id))").run();
        await db.prepare("CREATE TABLE IF NOT EXISTS VoidClanResourceLedger (entry_id TEXT PRIMARY KEY, clan_id TEXT NOT NULL, user_id TEXT NOT NULL, resource_id TEXT NOT NULL, delta INTEGER NOT NULL, reason TEXT NOT NULL, period_key TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
        try { await db.prepare("ALTER TABLE VoidClanResourceLedger ADD COLUMN period_key TEXT NOT NULL DEFAULT ''").run(); }
        catch (error) { if (!/duplicate column/i.test(String(error?.message || error))) throw error; }
        this.roundRewardTablesReady = true;
      }
      await ensureNewPlayerEconomy(db, userId, participant.name);
      const clanLevel = await db.prepare("SELECT d.level, COALESCE((SELECT level FROM VoidClanFacilities WHERE clan_id = m.clan_id AND facility_id = 'reactor'), 0) AS reactor_level, COALESCE((SELECT level FROM VoidClanResearch WHERE clan_id = m.clan_id AND research_id = 'rapid_production'), 0) AS production_level FROM VoidClanMembers m LEFT JOIN VoidClanDevelopment d ON d.clan_id = m.clan_id WHERE m.user_id = ?").bind(userId).first();
      const clanPerks = getClanLevelPerks(clanLevel?.level || 1);
      reward.xp = Math.floor(reward.xp * (1 + clanPerks.xp_percent / 100));
      reward.coins = Math.floor(reward.coins * (1 + clanPerks.gold_percent / 100));
      const rewardStatements = [
        db.prepare(`
          INSERT OR IGNORE INTO VoidPlayerRoundClaims (user_id, round_id, claim_token)
          VALUES (?, ?, ?)
        `).bind(userId, String(roundId), claimToken),
        db.prepare(`
          UPDATE VoidPlayerProfiles
          SET display_name = ?, xp = xp + ?, coins = coins + ?, updated_at = CURRENT_TIMESTAMP
          WHERE user_id = ? AND EXISTS (
            SELECT 1 FROM VoidPlayerRoundClaims
            WHERE user_id = ? AND round_id = ? AND claim_token = ?
          )
        `).bind(String(participant.name || "Pilot"), reward.xp, reward.coins, userId, userId, String(roundId), claimToken),
        db.prepare(`
          INSERT OR IGNORE INTO VoidPlayerRoundStats (user_id)
          SELECT ? WHERE EXISTS (
            SELECT 1 FROM VoidPlayerRoundClaims
            WHERE user_id = ? AND round_id = ? AND claim_token = ?
          )
        `).bind(userId, userId, String(roundId), claimToken),
        db.prepare(`
          UPDATE VoidPlayerRoundStats SET
            rounds_played = rounds_played + 1,
            wins = wins + ?,
            best_score = MAX(best_score, ?),
            total_absorptions = total_absorptions + ?,
            total_pellets = total_pellets + ?,
            total_events_survived = total_events_survived + ?,
            total_hunter_defeats = total_hunter_defeats + ?,
            updated_at = CURRENT_TIMESTAMP
          WHERE user_id = ? AND EXISTS (
            SELECT 1 FROM VoidPlayerRoundClaims
            WHERE user_id = ? AND round_id = ? AND claim_token = ?
          )
        `).bind(
          isWinner ? 1 : 0,
          Number(participant.score ?? participant.peak_mass) || 0,
          Number(participant.players_eaten) || 0,
          Number(participant.pellets_collected) || 0,
          Number(participant.events_survived) || 0,
          Number(participant.hunter_defeats) || 0,
          userId, userId, String(roundId), claimToken
        ),
        db.prepare(`
          INSERT OR IGNORE INTO VoidDailyRoundStats (user_id, stat_date)
          SELECT ?, ? WHERE EXISTS (
            SELECT 1 FROM VoidPlayerRoundClaims
            WHERE user_id = ? AND round_id = ? AND claim_token = ?
          )
        `).bind(userId, statDate, userId, String(roundId), claimToken),
        db.prepare(`
          UPDATE VoidDailyRoundStats SET
            rounds_played = rounds_played + 1,
            events_survived = events_survived + ?,
            best_score = MAX(best_score, ?)
          WHERE user_id = ? AND stat_date = ? AND EXISTS (
            SELECT 1 FROM VoidPlayerRoundClaims
            WHERE user_id = ? AND round_id = ? AND claim_token = ?
          )
        `).bind(Number(participant.events_survived) || 0, Number(participant.score ?? participant.peak_mass) || 0, userId, statDate, userId, String(roundId), claimToken)
      ];
      const pelletsForClan = Math.max(0, Math.floor(Number(participant.pellets_collected) || 0));
      const killsForClan = Math.max(0, Math.floor(Number(participant.players_eaten) || 0));
      const eventsForClan = Math.max(0, Math.floor(Number(participant.events_survived) || 0));
      const reactorLevel = Math.max(0, Number(clanLevel?.reactor_level) || 0);
      const productionLevel = Math.max(0, Number(clanLevel?.production_level) || 0);
      const qualifiedMatch = pelletsForClan >= 20 || killsForClan > 0 || eventsForClan > 0;
      const clanAwards = [
        { id: "core_shard", quantity: Math.min(2, Math.floor(pelletsForClan / 40)) },
        { id: "plasma_alloy", quantity: killsForClan >= 2 ? 1 : 0 },
        { id: "quantum_dust", quantity: eventsForClan >= 2 ? 1 : 0 },
        { id: "energy_crystal", quantity: qualifiedMatch ? Math.min(3, 1 + reactorLevel + productionLevel) : 0 },
        { id: "metal_scrap", quantity: Math.min(2, Math.floor(pelletsForClan / 50)) },
        { id: "neutron_core", quantity: isWinner && killsForClan > 0 ? 1 : 0 }
      ].filter(item => item.quantity > 0);
      const clanAwardStart = rewardStatements.length;
      for (const award of clanAwards) {
        rewardStatements.push(db.prepare(`INSERT OR IGNORE INTO VoidClanRoundResourceClaims (clan_id, user_id, round_id, resource_id, quantity) SELECT m.clan_id, ?, ?, ?, ? FROM VoidClanMembers m WHERE m.user_id = ? AND EXISTS (SELECT 1 FROM VoidPlayerRoundClaims WHERE user_id = ? AND round_id = ? AND claim_token = ?) AND (? <> 'neutron_core' OR NOT EXISTS (SELECT 1 FROM VoidClanResourceLedger l WHERE l.user_id = ? AND l.resource_id = 'neutron_core' AND l.reason = 'match_reward' AND l.period_key = ?))`)
          .bind(userId, String(roundId), award.id, award.quantity, userId, userId, String(roundId), claimToken, award.id, userId, statDate));
        rewardStatements.push(db.prepare(`INSERT INTO VoidClanResources (clan_id, resource_id, quantity) SELECT clan_id, resource_id, quantity FROM VoidClanRoundResourceClaims WHERE user_id = ? AND round_id = ? AND resource_id = ? AND changes() = 1 ON CONFLICT(clan_id, resource_id) DO UPDATE SET quantity = MIN(1000 + COALESCE((SELECT level FROM VoidClanFacilities WHERE clan_id = excluded.clan_id AND facility_id = 'vault'), 0) * 500 + COALESCE((SELECT level FROM VoidClanResearch WHERE clan_id = excluded.clan_id AND research_id = 'expanded_storage'), 0) * 500, VoidClanResources.quantity + excluded.quantity), updated_at = CURRENT_TIMESTAMP`)
          .bind(userId, String(roundId), award.id));
        rewardStatements.push(db.prepare(`INSERT INTO VoidClanResourceLedger (entry_id, clan_id, user_id, resource_id, delta, reason, period_key) SELECT lower(hex(randomblob(16))), clan_id, ?, resource_id, quantity, 'match_reward', ? FROM VoidClanRoundResourceClaims WHERE user_id = ? AND round_id = ? AND resource_id = ? AND changes() = 1`)
          .bind(userId, statDate, userId, String(roundId), award.id));
      }
      const clanXp = Math.min(12, 3 + Math.min(3, Math.floor(pelletsForClan / 100)) +
        Math.min(4, killsForClan * 2) + Math.min(2, eventsForClan) + (isWinner ? 2 : 0));
      rewardStatements.push(db.prepare(`UPDATE VoidClanDevelopment SET xp = xp + MIN(?, MAX(0, ? - COALESCE((SELECT SUM(delta) FROM VoidClanResourceLedger WHERE user_id = ? AND resource_id = 'clan_xp' AND reason = 'match_xp' AND period_key = ?), 0))), updated_at = CURRENT_TIMESTAMP
        WHERE clan_id = (SELECT clan_id FROM VoidClanMembers WHERE user_id = ?)
          AND EXISTS (SELECT 1 FROM VoidPlayerRoundClaims WHERE user_id = ? AND round_id = ? AND claim_token = ?)
          AND COALESCE((SELECT SUM(delta) FROM VoidClanResourceLedger WHERE user_id = ? AND resource_id = 'clan_xp' AND reason = 'match_xp' AND period_key = ?), 0) < ?`)
        .bind(clanXp, CLAN_CONFIG.dailyMatchXpCap, userId, statDate, userId, userId, String(roundId), claimToken, userId, statDate, CLAN_CONFIG.dailyMatchXpCap));
      rewardStatements.push(db.prepare(`INSERT INTO VoidClanResourceLedger (entry_id, clan_id, user_id, resource_id, delta, reason, period_key)
        SELECT lower(hex(randomblob(16))), m.clan_id, ?, 'clan_xp',
          MIN(?, MAX(0, ? - COALESCE((SELECT SUM(delta) FROM VoidClanResourceLedger WHERE user_id = ? AND resource_id = 'clan_xp' AND reason = 'match_xp' AND period_key = ?), 0))),
          'match_xp', ?
        FROM VoidClanMembers m
        WHERE m.user_id = ?
          AND EXISTS (SELECT 1 FROM VoidPlayerRoundClaims WHERE user_id = ? AND round_id = ? AND claim_token = ?)
          AND changes() = 1`)
        .bind(userId, clanXp, CLAN_CONFIG.dailyMatchXpCap, userId, statDate, statDate, userId, userId, String(roundId), claimToken));
      const results = await db.batch(rewardStatements);
      if (Number(results?.[0]?.meta?.changes) !== 1) return { already_claimed: true };
      if (Number(results?.[1]?.meta?.changes) !== 1 ||
          Number(results?.[3]?.meta?.changes) !== 1 ||
          Number(results?.[5]?.meta?.changes) !== 1) return null;
      for (let index = 0; index < clanAwards.length; index++) {
        const offset = clanAwardStart + index * 3;
        const claimChanges = Number(results?.[offset]?.meta?.changes) || 0;
        const resourceChanges = Number(results?.[offset + 1]?.meta?.changes) || 0;
        const ledgerChanges = Number(results?.[offset + 2]?.meta?.changes) || 0;
        // Pilots outside a clan receive normal match rewards; clan resources are optional.
        if (claimChanges > 1 || resourceChanges !== claimChanges || ledgerChanges !== claimChanges) return null;
      }
      const [profile, stats] = await Promise.all([
        db.prepare(`
          SELECT display_name, xp, coins, pellets_collected
          FROM VoidPlayerProfiles WHERE user_id = ?
        `).bind(userId).first(),
        db.prepare(`
          SELECT rounds_played, wins, best_score, total_absorptions, total_pellets,
                 total_events_survived, total_hunter_defeats
          FROM VoidPlayerRoundStats WHERE user_id = ?
        `).bind(userId).first()
      ]);
      return { reward, profile, stats };
    } catch (error) {
      console.error("Round reward failed:", error);
      return null;
    }
  }

  async schedulePendingRewardAlarm(now = Date.now()) {
    const [roundRewards, eventRewards] = await Promise.all([
      this.ctx.storage.get("pending_round_rewards"),
      this.ctx.storage.get("pending_arena_event_rewards")
    ]);
    const pending = [
      ...(Array.isArray(roundRewards) ? roundRewards : []),
      ...(Array.isArray(eventRewards) ? eventRewards : [])
    ];
    if (!pending.length) {
      if (typeof this.ctx.storage.deleteAlarm === "function") {
        await this.ctx.storage.deleteAlarm();
      }
      return false;
    }
    const nextAttempt = pending.reduce((earliest, entry) => {
      const at = Number(entry?.next_attempt_at) || now;
      return Math.min(earliest, at);
    }, Infinity);
    if (typeof this.ctx.storage.setAlarm === "function") {
      await this.ctx.storage.setAlarm(Math.max(now + 1000, nextAttempt));
      return true;
    }
    return false;
  }

  async alarm() {
    const now = Date.now();
    try {
      await this.retryPendingRoundRewards(now);
      await this.retryPendingArenaEventRewards(now);
      await this.schedulePendingRewardAlarm(Date.now());
    } catch (error) {
      console.error("Pending reward alarm failed:", error);
      if (typeof this.ctx.storage.setAlarm === "function") {
        await this.ctx.storage.setAlarm(Date.now() + 30_000);
      }
    }
  }

  async retryPendingRoundRewards(now = Date.now()) {
    const pending = await this.ctx.storage.get("pending_round_rewards");
    if (!Array.isArray(pending) || !pending.length) return 0;
    const remaining = [];
    let completed = 0;
    for (const entry of pending) {
      if (!entry?.participant?.id || !entry.round_id) continue;
      if (Number(entry.next_attempt_at) > now) {
        remaining.push(entry);
        continue;
      }
      const result = await this.recordRoundReward(
        entry.participant,
        entry.round_id,
        entry.is_winner === true,
        now
      );
      if (result) {
        completed++;
        const socket = this.ctx.getWebSockets().find(candidate => {
          try { return String(candidate.deserializeAttachment()?.id) === String(entry.participant.id); }
          catch { return false; }
        });
        if (socket) {
          try {
            socket.send(JSON.stringify({
              type: "round_reward_settled",
              round_id: entry.round_id,
              reward: result.reward || null,
              profile: result.profile || null,
              already_claimed: result.already_claimed === true
            }));
          } catch {}
        }
        continue;
      }
      const attempts = Math.min(10, (Number(entry.attempts) || 0) + 1);
      const delay = Math.min(300_000, 15_000 * (2 ** Math.min(4, attempts - 1)));
      remaining.push({ ...entry, attempts, next_attempt_at: now + delay });
    }
    await this.ctx.storage.put("pending_round_rewards", remaining);
    await this.schedulePendingRewardAlarm(now);
    return completed;
  }

  async finalizeRound(roundStartedAt, now = Date.now()) {
    if (!Number.isFinite(roundStartedAt)) return [];
    await this.loadRoundParticipants(roundStartedAt);
    for (const socket of this.ctx.getWebSockets()) {
      try {
        const player = socket.deserializeAttachment();
        if (player?.id) await this.trackRoundParticipant(player, now, true);
      } catch {}
    }
    const ranked = rankRoundParticipants([...this.roundParticipants.values()]);
    const roundId = String(this.roomName || "room") + ":" + String(roundStartedAt);
    const pending = await this.ctx.storage.get("pending_round_rewards");
    const queue = new Map((Array.isArray(pending) ? pending : []).map(entry => [
      String(entry.round_id) + ":" + String(entry.participant?.id || ""),
      entry
    ]));
    for (const participant of ranked) {
      const key = roundId + ":" + participant.id;
      if (!queue.has(key)) queue.set(key, {
        round_id: roundId,
        participant,
        is_winner: participant.is_winner === true,
        attempts: 0,
        next_attempt_at: now
      });
    }
    // Persist the complete reward worklist before touching D1. A restart cannot erase unpaid rewards.
    await this.ctx.storage.put("pending_round_rewards", [...queue.values()]);
    await this.schedulePendingRewardAlarm(now);
    for (const participant of ranked) {
      const key = roundId + ":" + participant.id;
      const result = await this.recordRoundReward(participant, roundId, participant.is_winner, now);
      if (result) {
        queue.delete(key);
      } else {
        const entry = queue.get(key);
        const attempts = Math.min(10, (Number(entry?.attempts) || 0) + 1);
        const delay = Math.min(300_000, 15_000 * (2 ** Math.min(4, attempts - 1)));
        queue.set(key, { ...entry, attempts, next_attempt_at: now + delay });
      }
      const socket = this.ctx.getWebSockets().find(candidate => {
        try { return String(candidate.deserializeAttachment()?.id) === participant.id; }
        catch { return false; }
      });
      if (socket) {
        try {
          socket.send(JSON.stringify({
            type: "round_result",
            round_id: roundId,
            rank: participant.rank,
            total_players: ranked.length,
            is_winner: participant.is_winner,
            score: participant.score,
            stats: {
              pellets_collected: participant.pellets_collected,
              players_eaten: participant.players_eaten,
              events_survived: participant.events_survived,
              hunter_defeats: participant.hunter_defeats
            },
            reward: result?.reward || null,
            profile: result?.profile || null,
            already_claimed: result?.already_claimed === true,
            reward_pending: !result
          }));
        } catch {}
      }
    }
    await this.ctx.storage.put("pending_round_rewards", [...queue.values()]);
    await this.ctx.storage.put("round_participants", []);
    this.roundParticipants.clear();
    return ranked;
  }

  async loadArenaEventState(roundStartedAt) {
    if (this.arenaEventLoadedRound === roundStartedAt) return this.arenaEvent;
    this.arenaEvent = await this.ctx.storage.get("arena_event") || null;
    const storedNextAt = await this.ctx.storage.get("arena_event_next_at");
    this.nextArenaEventAt = Number.isFinite(storedNextAt)
      ? storedNextAt
      : getNextArenaEventAt(roundStartedAt, true);
    if (!Number.isFinite(storedNextAt)) {
      await this.ctx.storage.put("arena_event_next_at", this.nextArenaEventAt);
    }
    const participants = await this.ctx.storage.get("arena_event_participants");
    this.arenaEventParticipants = new Map(
      Array.isArray(participants)
        ? participants.filter(item => item && item.id).map(item => [String(item.id), {
            id: String(item.id),
            name: String(item.name || "Pilot")
          }])
        : []
    );
    this.arenaEventLoadedRound = roundStartedAt;
    return this.arenaEvent;
  }

  async recordArenaEventReward(player, event) {
    const db = this.env.Allcore_Baza_dannih;
    if (!db || !player?.id || !event?.id) return null;
    const userId = String(player.id);
    const hunterWinner = String(event.defeated_by || "") === userId;
    const reward = hunterWinner ? { xp: 15, coins: 30 } : { xp: 5, coins: 10 };
    try {
      if (!this.arenaRewardTablesReady) {
        await db.prepare(`
          CREATE TABLE IF NOT EXISTS VoidPlayerProfiles (
            user_id TEXT PRIMARY KEY,
            display_name TEXT NOT NULL DEFAULT 'Pilot',
            xp INTEGER NOT NULL DEFAULT 0,
            coins INTEGER NOT NULL DEFAULT 0,
            pellets_collected INTEGER NOT NULL DEFAULT 0,
              updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
          )
        `).run();
        await db.prepare(`
          CREATE TABLE IF NOT EXISTS VoidPlayerEventClaims (
            user_id TEXT NOT NULL,
            event_id TEXT NOT NULL,
            claim_token TEXT NOT NULL DEFAULT '',
            claimed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY(user_id, event_id)
          )
        `).run();
        await db.prepare(`
          CREATE TABLE IF NOT EXISTS VoidDailyRoundStats (
            user_id TEXT NOT NULL,
            stat_date TEXT NOT NULL,
            rounds_played INTEGER NOT NULL DEFAULT 0,
            events_survived INTEGER NOT NULL DEFAULT 0,
            best_score REAL NOT NULL DEFAULT 0,
            PRIMARY KEY(user_id, stat_date)
          )
        `).run();
        this.arenaRewardTablesReady = true;
      }
      await ensureNewPlayerEconomy(db, userId, player.name);
      const claimToken = crypto.randomUUID();
      const statDate = getKyivDateKey();
      const results = await db.batch([
        db.prepare(`
          INSERT OR IGNORE INTO VoidPlayerEventClaims (user_id, event_id, claim_token)
          VALUES (?, ?, ?)
        `).bind(userId, String(event.id), claimToken),
        db.prepare(`
          UPDATE VoidPlayerProfiles
          SET display_name = ?, xp = xp + ?, coins = coins + ?, updated_at = CURRENT_TIMESTAMP
          WHERE user_id = ? AND EXISTS (
            SELECT 1 FROM VoidPlayerEventClaims
            WHERE user_id = ? AND event_id = ? AND claim_token = ?
          )
        `).bind(String(player.name || "Pilot"), reward.xp, reward.coins, userId, userId, String(event.id), claimToken),
        db.prepare(`
          INSERT OR IGNORE INTO VoidDailyRoundStats (user_id, stat_date)
          SELECT ?, ? WHERE EXISTS (
            SELECT 1 FROM VoidPlayerEventClaims
            WHERE user_id = ? AND event_id = ? AND claim_token = ?
          )
        `).bind(userId, statDate, userId, String(event.id), claimToken),
        db.prepare(`
          UPDATE VoidDailyRoundStats
          SET events_survived = events_survived + 1
          WHERE user_id = ? AND stat_date = ? AND EXISTS (
            SELECT 1 FROM VoidPlayerEventClaims
            WHERE user_id = ? AND event_id = ? AND claim_token = ?
          )
        `).bind(userId, statDate, userId, String(event.id), claimToken)
      ]);
      if (Number(results?.[0]?.meta?.changes) !== 1) return { already_claimed: true };
      if (Number(results?.[1]?.meta?.changes) !== 1 ||
          Number(results?.[3]?.meta?.changes) !== 1) return null;
      const profile = await db.prepare(`
        SELECT display_name, xp, coins, pellets_collected
        FROM VoidPlayerProfiles WHERE user_id = ?
      `).bind(userId).first();
      return { profile, reward };
    } catch (error) {
      console.error("Arena event reward failed:", error);
      return null;
    }
  }

  async retryPendingArenaEventRewards(now = Date.now()) {
    const pending = await this.ctx.storage.get("pending_arena_event_rewards");
    if (!Array.isArray(pending) || !pending.length) return 0;
    const remaining = [];
    let completed = 0;
    for (const entry of pending) {
      if (!entry?.participant?.id || !entry.event?.id) continue;
      if (Number(entry.next_attempt_at) > now) {
        remaining.push(entry);
        continue;
      }
      const result = await this.recordArenaEventReward(entry.participant, entry.event);
      if (result) {
        completed++;
        const socket = this.ctx.getWebSockets().find(candidate => {
          try { return String(candidate.deserializeAttachment()?.id) === String(entry.participant.id); }
          catch { return false; }
        });
        if (socket) {
          try {
            socket.send(JSON.stringify({
              type: "arena_event_reward_settled",
              event_id: entry.event.id,
              reward: result.reward || null,
              profile: result.profile || null,
              already_claimed: result.already_claimed === true
            }));
          } catch {}
        }
        continue;
      }
      const attempts = Math.min(10, (Number(entry.attempts) || 0) + 1);
      const delay = Math.min(300_000, 15_000 * (2 ** Math.min(4, attempts - 1)));
      remaining.push({ ...entry, attempts, next_attempt_at: now + delay });
    }
    await this.ctx.storage.put("pending_arena_event_rewards", remaining);
    await this.schedulePendingRewardAlarm(now);
    return completed;
  }

  async completeArenaEvent(event, now = Date.now()) {
    const participants = [...this.arenaEventParticipants.values()];
    const storedPending = await this.ctx.storage.get("pending_arena_event_rewards");
    const queue = new Map((Array.isArray(storedPending) ? storedPending : []).map(entry => [
      String(entry.event?.id || "") + ":" + String(entry.participant?.id || ""),
      entry
    ]));
    for (const participant of participants) {
      const key = String(event.id) + ":" + String(participant.id);
      if (!queue.has(key)) queue.set(key, {
        event,
        participant,
        attempts: 0,
        next_attempt_at: now
      });
    }
    // Persist the reward worklist before D1 writes; event completion must not discard unpaid claims.
    await this.ctx.storage.put("pending_arena_event_rewards", [...queue.values()]);
    await this.schedulePendingRewardAlarm(now);
    for (const participant of participants) {
      const result = await this.recordArenaEventReward(participant, event);
      const key = String(event.id) + ":" + String(participant.id);
      if (result) queue.delete(key);
      else {
        const entry = queue.get(key);
        const attempts = Math.min(10, (Number(entry?.attempts) || 0) + 1);
        const delay = Math.min(300_000, 15_000 * (2 ** Math.min(4, attempts - 1)));
        queue.set(key, { ...entry, attempts, next_attempt_at: now + delay });
      }
      const participantId = String(participant.id);
      const socket = this.ctx.getWebSockets().find(candidate => {
        try { return String(candidate.deserializeAttachment()?.id) === participantId; }
        catch { return false; }
      });
      const roundParticipant = this.roundParticipants.get(participantId);
      const completedIds = new Set([
        ...(Array.isArray(roundParticipant?.completed_event_ids) ? roundParticipant.completed_event_ids : [])
      ]);
      let connectedPlayer = null;
      if (socket) {
        try { connectedPlayer = socket.deserializeAttachment(); } catch {}
        if (Array.isArray(connectedPlayer?.round_completed_event_ids)) {
          for (const id of connectedPlayer.round_completed_event_ids) completedIds.add(String(id));
        }
      }
      const alreadyCounted = completedIds.has(String(event.id));
      if (!alreadyCounted) {
        completedIds.add(String(event.id));
        if (connectedPlayer) {
          connectedPlayer.round_completed_event_ids = [...completedIds].slice(-16);
          connectedPlayer.arena_events_survived = (Number(connectedPlayer.arena_events_survived) || 0) + 1;
          connectedPlayer.round_events_survived = (Number(connectedPlayer.round_events_survived) || 0) + 1;
          socket.serializeAttachment(connectedPlayer);
          await this.trackRoundParticipant(connectedPlayer, now, true);
        } else if (roundParticipant) {
          roundParticipant.events_survived = (Number(roundParticipant.events_survived) || 0) + 1;
          roundParticipant.completed_event_ids = [...completedIds].slice(-16);
          await this.ctx.storage.put("round_participants", [...this.roundParticipants.values()]);
        }
      } else if (connectedPlayer) {
        connectedPlayer.round_completed_event_ids = [...completedIds].slice(-16);
        socket.serializeAttachment(connectedPlayer);
        await this.trackRoundParticipant(connectedPlayer, now, true);
      }
      if (socket) {
        try {
          socket.send(JSON.stringify({
            type: "arena_event_reward",
            event_id: event.id,
            event_type: event.type,
            reward: result?.reward || null,
            profile: result?.profile || null,
            reward_pending: !result,
            completed_at: now
          }));
        } catch {}
      }
    }
    await this.ctx.storage.put("pending_arena_event_rewards", [...queue.values()]);
    this.arenaEventParticipants.clear();
    await this.ctx.storage.put("arena_event_participants", []);
  }

  async updateArenaEvent(now, roundStartedAt) {
    await this.loadArenaEventState(roundStartedAt);
    if (this.arenaEvent && now >= Number(this.arenaEvent.ends_at)) {
      const finished = this.arenaEvent;
      this.broadcast({ type: "arena_event_end", event_id: finished.id });
      await this.completeArenaEvent(finished, now);
      this.arenaEvent = null;
      this.nextArenaEventAt = getNextArenaEventAt(now, false);
      await this.ctx.storage.put("arena_event", null);
      await this.ctx.storage.put("arena_event_next_at", this.nextArenaEventAt);
    }
    if (!this.arenaEvent && Number.isFinite(this.nextArenaEventAt) && now >= this.nextArenaEventAt) {
      this.arenaEvent = createArenaEvent(now, this.world);
      this.nextArenaEventAt = null;
      this.arenaEventParticipants.clear();
      await this.ctx.storage.put("arena_event", this.arenaEvent);
      await this.ctx.storage.put("arena_event_next_at", null);
      await this.ctx.storage.put("arena_event_participants", []);
      this.broadcast({ type: "arena_event_start", event: this.arenaEvent });
    }
    return this.arenaEvent;
  }

  async simulationStep(now = Date.now()) {
    const sockets = this.ctx.getWebSockets();
    if (!sockets.length) {
      await this.flushQueuedPelletRewards(now, true);
      await this.flushQueuedPvpDailyStats(now, true);
      this.stopSimulationLoop();
      return;
    }
    // Reward retries are handled by the Durable Object alarm, not every 20 Hz tick.
    let roundStartedAt = this.roundStartedAt;
    // Direct recovery/test entry points may reach a tick before getRoundTimes ran.
    if (!Number.isFinite(roundStartedAt)) {
      const persistedStart = await this.ctx.storage.get("round_started_at");
      if (Number.isFinite(persistedStart)) {
        roundStartedAt = persistedStart;
        this.roundStartedAt = persistedStart;
      }
    }
    this.roundEndsAt = Number.isFinite(roundStartedAt)
      ? roundStartedAt + ROUND_DURATION_MS
      : null;
    if (Number.isFinite(roundStartedAt)) await this.loadRoundParticipants(roundStartedAt);
    if (Number.isFinite(roundStartedAt) && now >= this.roundEndsAt) {
      await this.finishRound();
      return;
    }

    const deltaSeconds = this.lastSimulationAt
      ? clamp((now - this.lastSimulationAt) / 1000, 0, 0.1)
      : SIMULATION_TICK_MS / 1000;
    this.lastSimulationAt = now;

    const activePlayers = [];
    const socketsByPlayerId = new Map();
    for (const socket of sockets) {
      let player;
      try { player = socket.deserializeAttachment(); } catch { continue; }
      if (!player || !player.id || player.removed === true || player.leaving === true) continue;

      if (player.eliminated === true) {
        // Eliminated pilots remain in the room until they choose to respawn or leave.
      } else {
        const combatTick = tickCombatStatuses(player, deltaSeconds, now);
        if (combatTick.changed || combatTick.events.length) syncPlayerTotals(player);
        const movementInput = {
          dx: player.input_dx,
          dy: player.input_dy,
          boost: player.input_boost === true,
          updated_at: player.input_updated_at
        };
        const avatarMovementConfig = AVATAR_MOVEMENT_CONFIGS[player.equipped_skin] || GAMEPLAY_CONFIG;
        const baseMovementConfig = HERO_MOVEMENT_CONFIGS[(AVATAR_MOVEMENT_CONFIGS[player.equipped_skin] ? player.equipped_skin : "default") + ":" + (player.hero_id || HERO_DEFAULT)] || avatarMovementConfig;
        const resonance=getMassResonanceProfile(player.mass,player.hero_id);
        const dashActiveHero=Number(player.hero_dash_until)>now;
        const movementConfig={...baseMovementConfig,baseSpeed:baseMovementConfig.baseSpeed*resonance.flowMultiplier*(dashActiveHero?Math.max(1,Math.min(1.4,Number(player.hero_dash_multiplier)||1)):1)};
        const chill = player.combat_statuses?.chill, warp = player.combat_statuses?.warp;
        const combatSlow = Math.max(.3, Math.min(1,
          Number(chill?.until) > now ? Number(chill.slow) || 1 : 1,
          Number(warp?.until) > now ? Number(warp.slow) || 1 : 1));
        const tunedMovementConfig = combatSlow < 1 ? { ...movementConfig, baseSpeed: movementConfig.baseSpeed * combatSlow } : movementConfig;
        const dashActive = updateBoostEnergy(player, movementInput, deltaSeconds, now, movementConfig);
        movePlayerCells(player, {
          ...movementInput,
          boost: dashActive,
          speed_boost: Number(player.speed_boost_until) > now
        }, deltaSeconds, now, this.world, tunedMovementConfig);
        mergePlayerCells(player, now);
        activePlayers.push(player);
      }

      socket.serializeAttachment(player);
      socketsByPlayerId.set(player.id, socket);
    }

    const arenaEvent = await this.updateArenaEvent(now, roundStartedAt);
    if (arenaEvent) {
      for (const player of activePlayers) {
        this.arenaEventParticipants.set(String(player.id), {
          id: String(player.id),
          name: String(player.name || "Pilot")
        });
      }
      const eventResult = applyArenaEvent(activePlayers, arenaEvent, deltaSeconds, now, this.world);
      if (eventResult.hunterDefeatedBy) {
        const winner = activePlayers.find(player => String(player.id) === eventResult.hunterDefeatedBy);
        if (winner) {
          const primary = ensurePlayerCells(winner).reduce((largest, cell) =>
            !largest || cell.mass > largest.mass ? cell : largest, null);
          if (primary) primary.mass += 25;
          winner.arena_hunter_defeats = (Number(winner.arena_hunter_defeats) || 0) + 1;
          winner.round_hunter_defeats = (Number(winner.round_hunter_defeats) || 0) + 1;
          syncPlayerTotals(winner);
        }
      }
      if (now - this.lastArenaEventPersistAt >= 5000) {
        await this.ctx.storage.put("arena_event", arenaEvent);
        await this.ctx.storage.put("arena_event_participants", [...this.arenaEventParticipants.values()]);
        this.lastArenaEventPersistAt = now;
      }
    }

    const pellets = await this.getPellets();
    this.lastBroadcastPellets = new Map(pellets.map(pellet => [String(pellet.id), { ...pellet }]));
    const viruses = await this.getViruses();
    let pelletsChanged = false;
    let virusesChanged = false;
    const virusEvents = [];
    const virusSpatialIndex = createVirusSpatialIndex(viruses);

    for (const pellet of pellets) {
      if (pellet.kind !== "ejected") continue;
      const vx = Number(pellet.vx) || 0;
      const vy = Number(pellet.vy) || 0;
      if (Math.abs(vx) + Math.abs(vy) < 0.1) continue;
      pellet.x = clamp(pellet.x + vx * deltaSeconds, 3, this.world.width - 3);
      pellet.y = clamp(pellet.y + vy * deltaSeconds, 3, this.world.height - 3);
      const drag = Math.exp(-3.5 * deltaSeconds);
      pellet.vx = vx * drag;
      pellet.vy = vy * drag;
      pelletsChanged = true;
    }

    for (let index = pellets.length - 1; index >= 0; index--) {
      const pellet = pellets[index];
      if (pellet.kind !== "ejected") continue;
      const virusIndex = virusSpatialIndex.query(pellet.x, pellet.y, pellet.r).find(index => {
        const item = viruses[index];
        return Math.hypot(item.x - pellet.x, item.y - pellet.y) <= item.r + pellet.r;
      });
      const virus = virusIndex === undefined ? null : viruses[virusIndex];
      if (!virus) continue;
      pellets.splice(index, 1);
      pelletsChanged = true;
      virus.feed_count = (Number(virus.feed_count) || 0) + 1;
      virusesChanged = true;
      if (virus.feed_count >= GAMEPLAY_CONFIG.virusFeedCount && viruses.length < GAMEPLAY_CONFIG.maxViruses) {
        const angle = Math.atan2(Number(pellet.vy) || 0, Number(pellet.vx) || 0);
        const offset = virus.r * 2.2;
        viruses.push({
          id: viruses.reduce((max, item) => Math.max(max, item.id), 0) + 1,
          x: clamp(virus.x + Math.cos(angle) * offset, 60, this.world.width - 60),
          y: clamp(virus.y + Math.sin(angle) * offset, 60, this.world.height - 60),
          r: GAMEPLAY_CONFIG.virusRadius,
          feed_count: 0,
          kind: "virus"
        });
        virusSpatialIndex.add(viruses[viruses.length - 1]);
        virus.feed_count = 0;
        virusEvents.push({ type: "virus_created", virus_id: viruses[viruses.length - 1].id });
      }
    }

    for (const player of activePlayers) {
      const originalCellIds = ensurePlayerCells(player).map(cell => cell.id);
      for (const cellId of originalCellIds) {
        const cell = player.cells.find(item => item.id === cellId);
        if (!cell || cell.mass < GAMEPLAY_CONFIG.virusTriggerMass) continue;
        const virusIndex = virusSpatialIndex.query(cell.x, cell.y, cellRadius(cell.mass)).find(index => {
          const item = viruses[index];
          return Math.hypot(cell.x - item.x, cell.y - item.y) <= cellRadius(cell.mass) + item.r;
        });
        const virus = virusIndex === undefined ? null : viruses[virusIndex];
        if (!virus) continue;
        const fragments = splitCellByVirus(player, cellId, virus, now, undefined, this.world);
        if (fragments) {
          virusEvents.push({
            type: "virus_split",
            player_id: player.id,
            virus_id: virus.id,
            fragments
          });
        }
      }
    }

    const arenaBoosters = await this.getArenaBoosters(activePlayers, now);
    const arenaCoins = await this.getArenaCoins(activePlayers, now);
    const arenaClanResources = await this.getArenaClanResources(activePlayers, now);
    const pelletSpatialIndex = createPelletSpatialIndex(pellets);
    for (const player of activePlayers) {
      let gained = 0;
      let massChanged = false;
      for (const cell of ensurePlayerCells(player)) {
        const baseRadius = cellRadius(cell.mass);
        const magnetActive = Number(player.pellet_magnet_until) > now;
        const radius = baseRadius * (magnetActive ? 2.1 : 1);
        for (const index of pelletSpatialIndex.query(cell.x, cell.y, radius)) {
          const pellet = pellets[index];
          if (!pellet) continue;
          let distance = Math.hypot(cell.x - pellet.x, cell.y - pellet.y);
          if (magnetActive && distance > baseRadius + pellet.r && distance <= radius + pellet.r) {
            const pull = Math.min(1, deltaSeconds * 4.5);
            pellet.x += (cell.x - pellet.x) * pull;
            pellet.y += (cell.y - pellet.y) * pull;
            distance = Math.hypot(cell.x - pellet.x, cell.y - pellet.y);
            pelletsChanged = true;
          }
          if (distance <= baseRadius + pellet.r) {
            pelletSpatialIndex.consume(index);
            const storedPelletMass = Number(pellet.mass);
            const pelletMass = Number.isFinite(storedPelletMass) && storedPelletMass > 0
              ? storedPelletMass
              : 1;
            const energyMultiplier = arenaEvent?.type === "double_energy" && pellet.kind !== "ejected"
              ? Math.min(2, Math.max(1, Number(arenaEvent.multiplier) || 2))
              : 1;
            const boosterMultiplier = Number(player.double_mass_until) > now ? 2 : 1;
            const awardedMass = pelletMass * energyMultiplier * boosterMultiplier;
            cell.mass += awardedMass;
            massChanged = true;
            if (pellet.kind !== "ejected") gained++;
            pelletsChanged = true;
          }
        }
      }
      if (massChanged) syncPlayerTotals(player);
      if (gained) {
        player.round_pellets_collected = (Number(player.round_pellets_collected) || 0) + gained;
      }
      if (gained) this.queuePelletRewards(player, gained);
    }

    const profileUpdates = await this.flushQueuedPelletRewards(now);
    if (pelletSpatialIndex.compact() > 0) pelletsChanged = true;

    for (const player of activePlayers) {
      applyMassHunger(player, deltaSeconds);
      player.round_peak_mass = Math.max(Number(player.round_peak_mass) || 0, Number(player.mass) || 0);
      player.life_peak_mass = Math.max(Number(player.life_peak_mass) || 0, Number(player.mass) || 0);
      player.mass_before_absorption = Number(player.mass) || 0;
    }
    // Bots participate in the same authoritative absorption pass as human players.
    // Keep the bot objects shared with this.bots so their mass/cell changes persist.
    const botsForAbsorption = (await this.getBots(activePlayers.length))
      .filter(bot => bot.eliminated !== true);
    const absorptionParticipants = [...activePlayers, ...botsForAbsorption];
    const pvpEvents = resolvePlayerAbsorption(absorptionParticipants, { ...GAMEPLAY_CONFIG, now });
    for (const bot of botsForAbsorption) {
      if (bot.eliminated === true && !(Number(bot.respawn_at) > now)) bot.respawn_at = now + 2000;
    }
    const eliminatedVictims = new Set();
    const absorbPalette = { absorb_pulse: "#6fffe0", absorb_nova: "#ffc857" };
    for (const event of pvpEvents) {
      const eater = activePlayers.find(player => String(player.id) === String(event.eater_id));
      const victim = absorptionParticipants.find(player => String(player.id) === String(event.eaten_id));
      event.player_eliminated = victim?.eliminated === true;
      if (eater) {
        const victimId = String(event.eaten_id);
        if (event.player_eliminated && !eliminatedVictims.has(victimId)) {
          eater.round_players_eaten = (Number(eater.round_players_eaten) || 0) + 1;
          eliminatedVictims.add(victimId);
        }
        const effectId = String(eater.equipped_absorb_effect || "");
        if (Object.prototype.hasOwnProperty.call(absorbPalette, effectId)) {
          event.effect_id = effectId;
          event.effect_color = absorbPalette[effectId];
          event.x = Number(eater.x) || 0;
          event.y = Number(eater.y) || 0;
        }
      }
    }
    if (pvpEvents.length) this.queuePvpDailyStats(pvpEvents, now);
    await this.flushQueuedPvpDailyStats(now);

    for (const player of activePlayers) {
      const socket = socketsByPlayerId.get(player.id);
      player.round_peak_mass = Math.max(Number(player.round_peak_mass) || 0, Number(player.mass) || 0);
      player.life_peak_mass = Math.max(Number(player.life_peak_mass) || 0, Number(player.mass) || 0);
      if (player.eliminated === true) {
        player.mass = 0;
        player.eliminated_at = now;
        player.respawn_at = 0;
        player.input_dx = 0;
        player.input_dy = 0;
        player.input_boost = false;
        if (!player.death_notified) {
          const summaryStats = {
            pellets_collected: Number(player.round_pellets_collected) || 0,
            players_eaten: Number(player.round_players_eaten) || 0,
            events_survived: Number(player.round_events_survived) || 0,
            hunter_defeats: Number(player.round_hunter_defeats) || 0
          };
          player.death_summary = {
            round_time_ms: Math.max(0, now - (Number(player.round_joined_at) || now)),
            survival_ms: Math.max(0, now - (Number(player.life_started_at) || now)),
            final_mass: Math.max(0, Number(player.mass_before_absorption) || 0),
            peak_mass: Math.max(10, Number(player.life_peak_mass) || 10),
            round_peak_mass: Math.max(10, Number(player.round_peak_mass) || 10),
            ...summaryStats,
            xp_estimate: summaryStats.pellets_collected + calculateRoundReward({
              id: player.id,
              pellets_collected: summaryStats.pellets_collected,
              players_eaten: summaryStats.players_eaten,
              events_survived: summaryStats.events_survived
            }, false).xp
          };
          player.death_notified = true;
          try { socket.send(JSON.stringify({ type: "player_eliminated", summary: player.death_summary })); } catch {}
        }
      }
      await this.trackRoundParticipant(player, now);
      if (socket) {
        socket.serializeAttachment(player);
        const update = profileUpdates.find(item => item.playerId === player.id);
        if (update) {
          try { socket.send(JSON.stringify({ type: "profile", profile: update.profile })); } catch {}
        }
      }
    }

    const botPelletsChanged = await this.updateBots(now, arenaEvent);
    if (botPelletsChanged) pelletsChanged = true;
    if (pelletsChanged) {
      await this.ctx.storage.put("pellets", pellets);
      this.pelletsDirty = false;
    }
    if (virusesChanged) await this.ctx.storage.put("viruses", viruses);

    await this.persistConnectedPlayers(now);
    const bots = await this.getBots(this.getAlivePlayers().length);
    const statePlayers = this.getPlayers();
    // Include AI pilots and all mass gained during this tick; expand before broadcasting.
    const worldExpanded = await this.updateWorldBounds([...statePlayers, ...bots]);
    if (replenishViruses(viruses, this.world, Math.random, Math.max(0, getVirusTargetCount(this.world) - viruses.length)) > 0) {
      virusesChanged = true;
      await this.ctx.storage.put("viruses", viruses);
    }
    // Fill newly opened territory immediately in bounded batches; ordinary respawns
    // continue at the area-scaled rate so the arena never stays visibly empty.
    const expansionFoodAdded = worldExpanded
      ? replenishPellets(pellets, this.world, Math.random, Math.min(500, Math.max(0, getPelletTargetCount(this.world) - pellets.length)))
      : 0;
    if (expansionFoodAdded > 0) pelletsChanged = true;
    if (this.replenishPelletsOverTime(pellets, now) > 0) pelletsChanged = true;
    if (pelletsChanged) await this.ctx.storage.put("pellets", pellets);
    if (now - this.lastBroadcastAt >= SIMULATION_TICK_MS) {
      this.broadcast({
        type: "state",
        server_time: now,
        players: [...statePlayers, ...bots],
        ...(worldExpanded ? { world: this.world } : {}),
        ...(pelletsChanged ? this.createPelletSyncPayload(pellets) : {}),
        bot_count: bots.length,
        real_player_count: statePlayers.length,
        pvp_events: pvpEvents,
        viruses,
        virus_events: virusEvents,
        arena_boosters: arenaBoosters,
        arena_coins: arenaCoins,
        arena_clan_resources: arenaClanResources,
        arena_event: arenaEvent || null
      });
      this.lastBroadcastAt = now;
    }
  }

  async getViruses() {
    const stored = Array.isArray(this.viruses) && this.viruses.length
      ? this.viruses
      : await this.ctx.storage.get("viruses");
    const viruses = Array.isArray(stored) ? stored : [];
    const removed = normalizeVirusField(viruses, this.world);
    const added = replenishViruses(viruses, this.world, Math.random);
    if (removed > 0 || added > 0 || !Array.isArray(stored)) {
      await this.ctx.storage.put("viruses", viruses);
    }
    this.viruses = viruses;
    return this.viruses;
  }

  async updateWorldBounds(players = [], now = Date.now()) {
    const storedWorld = await this.ctx.storage.get("arena_world");
    let oldWidth = Math.max(WORLD.width, Number(this.world.width) || WORLD.width);
    let oldHeight = Math.max(WORLD.height, Number(this.world.height) || WORLD.height);
    if (storedWorld && Number.isFinite(Number(storedWorld.width)) && Number.isFinite(Number(storedWorld.height))) {
      oldWidth = Math.max(WORLD.width, Number(storedWorld.width));
      oldHeight = Math.max(WORLD.height, Number(storedWorld.height));
    } else {
      const storedPellets = Array.isArray(this.pellets) ? this.pellets : await this.ctx.storage.get("pellets");
      const storedViruses = Array.isArray(this.viruses) ? this.viruses : await this.ctx.storage.get("viruses");
      const storedBoosters = Array.isArray(this.arenaBoosters) ? this.arenaBoosters : await this.ctx.storage.get("arena_boosters");
      const storedBots = Array.isArray(this.bots) ? this.bots : await this.ctx.storage.get("ai_bots");
      if (!Array.isArray(this.bots) && Array.isArray(storedBots)) this.bots = storedBots;
      const candidates = [
        ...(Array.isArray(storedPellets) ? storedPellets : []),
        ...(Array.isArray(storedViruses) ? storedViruses : []),
        ...(Array.isArray(storedBoosters) ? storedBoosters : []),
        ...(Array.isArray(storedBots) ? storedBots : [])
      ];
      if (candidates.some(item => Number(item?.x) > WORLD.width || Number(item?.y) > WORLD.height ||
          (Array.isArray(item?.cells) && item.cells.some(cell => Number(cell?.x) > WORLD.width || Number(cell?.y) > WORLD.height)))) {
        oldWidth = 2600;
        oldHeight = 1800;
      }
      if (!Array.isArray(this.pellets) && Array.isArray(storedPellets)) this.pellets = storedPellets;
      if (!Array.isArray(this.viruses) && Array.isArray(storedViruses)) this.viruses = storedViruses;
      if (!Array.isArray(this.arenaBoosters) && Array.isArray(storedBoosters)) this.arenaBoosters = storedBoosters;
    }

    const activePlayers = players.filter(player => player && player.eliminated !== true && Number(player.mass) > 0);
    if (storedWorld && Number.isFinite(Number(storedWorld.width)) && Number.isFinite(Number(storedWorld.height))) {
      this.world = { width: oldWidth, height: oldHeight };
      this.worldMassTier = Number.isFinite(Number(storedWorld.mass_tier)) ? Number(storedWorld.mass_tier) : null;
    }
    const targetSize = getArenaTargetSize(activePlayers);
    const oldSize = Math.max(oldWidth, oldHeight);
    // Ignore tiny changes to prevent coordinate drift while a small pilot grows.
    if (oldSize <= WORLD.width + 0.5 && targetSize <= WORLD.width + 5) {
      this.lastWorldResizeAt = now;
      return false;
    }
    if (Math.abs(oldWidth - targetSize) <= 0.5 && Math.abs(oldHeight - targetSize) <= 0.5) {
      this.lastWorldResizeAt = now;
      return false;
    }

    // Persist at most every 250 ms and move the boundary at 12 world units/second.
    // This replaces abrupt 250-unit milestone jumps with smooth, bounded resizing.
    const elapsed = this.lastWorldResizeAt
      ? clamp((now - this.lastWorldResizeAt) / 1000, 0, 0.25)
      : 0.25;
    if (this.lastWorldResizeAt && elapsed < 0.25) return false;
    this.lastWorldResizeAt = now;
    // Grow quickly enough to be perceptible while remaining smooth for clients.
    const maxStep = Math.max(0.5, 240 * elapsed);
    const nextSize = oldSize < targetSize
      ? Math.min(targetSize, oldSize + maxStep)
      : Math.max(targetSize, oldSize - maxStep);
    if (Math.abs(oldSize - nextSize) < 0.5) return false;

    const scaleX = nextSize / Math.max(1, oldWidth);
    const scaleY = nextSize / Math.max(1, oldHeight);
    const scalePoint = item => {
      if (!item || typeof item !== "object") return;
      if (Number.isFinite(Number(item.x))) item.x = Math.max(0, Math.min(nextSize, Number(item.x) * scaleX));
      if (Number.isFinite(Number(item.y))) item.y = Math.max(0, Math.min(nextSize, Number(item.y) * scaleY));
      if (Number.isFinite(Number(item.vx))) item.vx = Number(item.vx) * scaleX;
      if (Number.isFinite(Number(item.vy))) item.vy = Number(item.vy) * scaleY;
    };
    const scaledPlayers = new Set(players);
    for (const player of players) {
      if (Array.isArray(player?.cells) && player.cells.length) {
        for (const cell of player.cells) scalePoint(cell);
        syncPlayerTotals(player);
      } else scalePoint(player);
    }
    for (const bot of Array.isArray(this.bots) ? this.bots : []) {
      if (!scaledPlayers.has(bot)) scalePoint(bot);
    }
    const playerById = new Map(players.filter(player => player && player.is_bot !== true).map(player => [String(player.id), player]));
    for (const socket of this.ctx.getWebSockets()) {
      try {
        const attached = socket.deserializeAttachment();
        const updated = playerById.get(String(attached?.id));
        if (updated) socket.serializeAttachment(updated);
      } catch {}
    }
    for (const item of Array.isArray(this.pellets) ? this.pellets : []) scalePoint(item);
    for (const item of Array.isArray(this.viruses) ? this.viruses : []) scalePoint(item);
    for (const item of Array.isArray(this.arenaBoosters) ? this.arenaBoosters : []) scalePoint(item);
    for (const item of Array.isArray(this.arenaCoins?.items) ? this.arenaCoins.items : []) scalePoint(item);
    for (const item of Array.isArray(this.arenaClanResources?.items) ? this.arenaClanResources.items : []) scalePoint(item);

    const massPressure = Math.max(
      activePlayers.reduce((largest, player) => Math.max(largest, Number(player.mass) || 0), 0),
      activePlayers.reduce((sum, player) => sum + Math.max(0, Number(player.mass) || 0), 0) * 0.5
    );
    const massTier = massPressure >= 10000 ? 3 : massPressure >= 5000 ? 2 : massPressure >= 1000 ? 1 : 0;
    const populationTier = Math.floor(Math.max(0, activePlayers.filter(player => player.is_bot !== true).length - 2) / 4);
    this.world = { width: nextSize, height: nextSize };
    this.worldMassTier = massTier;
    const writes = [
      this.ctx.storage.put("arena_world", {
        width: nextSize, height: nextSize, mass_tier: massTier,
        population_tier: populationTier, target_size: targetSize, version: 3
      })
    ];
    if (Array.isArray(this.pellets)) writes.push(this.ctx.storage.put("pellets", this.pellets));
    if (Array.isArray(this.viruses)) writes.push(this.ctx.storage.put("viruses", this.viruses));
    if (Array.isArray(this.arenaBoosters)) writes.push(this.ctx.storage.put("arena_boosters", this.arenaBoosters));
    if (Array.isArray(this.bots)) writes.push(this.ctx.storage.put("ai_bots", this.bots));
    if (this.arenaCoins?.items) writes.push(this.ctx.storage.put("arena_coins", this.arenaCoins));
    if (this.arenaClanResources?.items) writes.push(this.ctx.storage.put("arena_clan_resources", this.arenaClanResources));
    await Promise.all(writes);
    return true;
  }

  async getArenaBoosters(activePlayers = [], now = Date.now()) {
    if (!Array.isArray(this.arenaBoosters)) {
      const stored = await this.ctx.storage.get("arena_boosters");
      this.arenaBoosters = Array.isArray(stored) ? stored : [];
    }
    let changed = false;
    const areaScale = getArenaAreaScale(this.world);
    const targetBoosters = getArenaBoosterTargetCount(this.world);
    if (!this.arenaBoosters.length) {
      const initialTypes = Object.keys(ARENA_BOOSTER_DEFINITIONS).slice(0, targetBoosters);
      this.arenaBoosters = initialTypes.map((type, index) =>
        createArenaBooster("arena-" + type + "-" + now + "-" + index, type, Math.random, this.world));
      changed = true;
    }
    // Trim old oversized persisted fields after the balance update; retain the
    // first live pickups so an update never creates a sudden bonus flood.
    if (this.arenaBoosters.length > targetBoosters) {
      this.arenaBoosters = this.arenaBoosters.slice(0, targetBoosters);
      changed = true;
    }
    while (areaScale > 1.01 && this.arenaBoosters.length < targetBoosters) {
      const type = Object.keys(ARENA_BOOSTER_DEFINITIONS)[this.arenaBoosters.length % Object.keys(ARENA_BOOSTER_DEFINITIONS).length];
      this.arenaBoosters.push(createArenaBooster("arena-" + type + "-" + now + "-" + this.arenaBoosters.length, type, Math.random, this.world));
      changed = true;
    }
    for (let index = 0; index < this.arenaBoosters.length; index++) {
      let booster = this.arenaBoosters[index];
      if (!booster || !ARENA_BOOSTER_DEFINITIONS[booster.type] ||
          !Number.isFinite(Number(booster.x)) || !Number.isFinite(Number(booster.y))) {
        const fallbackType = Object.keys(ARENA_BOOSTER_DEFINITIONS)[index % Object.keys(ARENA_BOOSTER_DEFINITIONS).length];
        booster = createArenaBooster("arena-repaired-" + fallbackType + "-" + now + "-" + index, fallbackType, Math.random, this.world);
        this.arenaBoosters[index] = booster;
        changed = true;
      }
      if (Number(booster.collected_at) > 0) {
        if (now < Number(booster.respawn_at)) continue;
        booster = createArenaBooster("arena-" + booster.type + "-" + now + "-" + index, booster.type, Math.random, this.world);
        this.arenaBoosters[index] = booster;
        changed = true;
      }
      for (const player of activePlayers) {
        if (!player || player.eliminated === true) continue;
        const hit = ensurePlayerCells(player).some(cell =>
          Math.hypot(cell.x - booster.x, cell.y - booster.y) <= cellRadius(cell.mass) + booster.r);
        if (!hit) continue;
        applyArenaBooster(player, booster.type, now);
        booster.collected_at = now;
        booster.respawn_at = now + 90000;
        this.broadcast({
          type: "booster_pickup",
          player_id: String(player.id),
          booster_type: booster.type,
          label: ARENA_BOOSTER_DEFINITIONS[booster.type].label,
          duration_ms: ARENA_BOOSTER_DEFINITIONS[booster.type].durationMs,
          until: now + ARENA_BOOSTER_DEFINITIONS[booster.type].durationMs
        });
        changed = true;
        break;
      }
    }
    if (changed) await this.ctx.storage.put("arena_boosters", this.arenaBoosters);
    return this.arenaBoosters.filter(booster => !Number(booster.collected_at));
  }

  async getArenaCoins(activePlayers = [], now = Date.now()) {
    const roundId = Number.isFinite(this.roundStartedAt)
      ? this.roundStartedAt
      : await this.ctx.storage.get("round_started_at");
    if (!Number.isFinite(roundId)) return [];
    if (!this.arenaCoins || Number(this.arenaCoins.round_id) !== roundId) {
      const randomPoint = () => ({
        x: 100 + Math.random() * Math.max(1, this.world.width - 200),
        y: 100 + Math.random() * Math.max(1, this.world.height - 200)
      });
      const points = [randomPoint(), randomPoint(), randomPoint()];
      const amounts = [1, 2, 5];
      const delays = [60_000, 150_000, 240_000];
      this.arenaCoins = {
        round_id: roundId,
        items: points.map((point, index) => ({
          id: "coin-" + roundId + "-" + (index + 1),
          ...point,
          amount: amounts[index],
          r: index === 2 ? 17 : 15,
          spawn_at: roundId + delays[index] + Math.floor(Math.random() * 30_000),
          collected_at: 0
        }))
      };
      await this.ctx.storage.put("arena_coins", this.arenaCoins);
    }
    let changed = false;
    for (const coin of this.arenaCoins.items) {
      if (Number(coin.collected_at) > 0 || now < Number(coin.spawn_at)) continue;
      for (const player of activePlayers) {
        if (!player || player.eliminated === true) continue;
        const hit = ensurePlayerCells(player).some(cell =>
          Math.hypot(cell.x - coin.x, cell.y - coin.y) <= cellRadius(cell.mass) + coin.r);
        if (!hit) continue;
        const amount = Math.max(1, Math.min(5, Math.floor(Number(coin.amount) || 1)));
        const db = this.env?.Allcore_Baza_dannih;
        if (db) {
          const userId = String(player.id);
          const coinClaimId = String(this.ctx.id?.toString?.() || "arena") + ":" + String(coin.id);
          if (!this.arenaCoinTablesReady) {
            await db.prepare(`CREATE TABLE IF NOT EXISTS VoidArenaCoinClaims (
              coin_id TEXT PRIMARY KEY,
              user_id TEXT NOT NULL,
              amount INTEGER NOT NULL CHECK(amount BETWEEN 1 AND 5),
              claimed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            )`).run();
            this.arenaCoinTablesReady = true;
          }
          await ensureNewPlayerEconomy(db, userId, player.name);
          const claim = await db.batch([
            db.prepare("INSERT OR IGNORE INTO VoidArenaCoinClaims (coin_id, user_id, amount) VALUES (?, ?, ?)")
              .bind(coinClaimId, userId, amount),
            db.prepare("UPDATE VoidPlayerProfiles SET coins = coins + ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ? AND changes() = 1")
              .bind(amount, userId)
          ]);
          if (Number(claim?.[0]?.meta?.changes) !== 1 || Number(claim?.[1]?.meta?.changes) !== 1) continue;
        }
        coin.collected_at = now;
        coin.collected_by = String(player.id);
        player.round_coins_collected = Math.min(8, (Number(player.round_coins_collected) || 0) + amount);
        await this.trackRoundParticipant(player, now, true);
        this.broadcast({
          type: "coin_pickup",
          player_id: String(player.id),
          coin_id: coin.id,
          amount,
          round_total: player.round_coins_collected
        });
        changed = true;
        break;
      }
    }
    if (changed) await this.ctx.storage.put("arena_coins", this.arenaCoins);
    return this.arenaCoins.items.filter(coin =>
      !Number(coin.collected_at) && now >= Number(coin.spawn_at));
  }

  async getArenaClanResources(activePlayers = [], now = Date.now()) {
    const roundId = Number.isFinite(this.roundStartedAt)
      ? this.roundStartedAt
      : await this.ctx.storage.get("round_started_at");
    if (!Number.isFinite(roundId)) return [];
    if (!this.arenaClanResources || Number(this.arenaClanResources.round_id) !== roundId) {
      const ids = Object.keys(ARENA_CLAN_RESOURCE_DEFINITIONS);
      this.arenaClanResources = { round_id: roundId, items: [] };
      const targetCount = getArenaClanResourceTargetCount(this.world);
      for (let index = 0; index < targetCount; index++) {
        const resourceId = ids[index % ids.length];
        this.arenaClanResources.items.push(createArenaClanResource(
          "clan-resource-" + roundId + "-" + resourceId + "-" + index,
          resourceId, Math.random, this.world, now + (resourceId === "neutron_core" ? 90000 : 0)
        ));
      }
      await this.ctx.storage.put("arena_clan_resources", this.arenaClanResources);
    }
    let changed = false;
    const resourceIds = Object.keys(ARENA_CLAN_RESOURCE_DEFINITIONS);
    const areaScale = getArenaAreaScale(this.world);
    const targetResourceCount = getArenaClanResourceTargetCount(this.world);
    while (areaScale > 1.01 && this.arenaClanResources.items.length < targetResourceCount) {
      const index = this.arenaClanResources.items.length;
      const resourceId = resourceIds[index % resourceIds.length];
      this.arenaClanResources.items.push(createArenaClanResource(
        "clan-resource-" + roundId + "-" + resourceId + "-" + index,
        resourceId, Math.random, this.world, now + (resourceId === "neutron_core" ? 90000 : 0)
      ));
      changed = true;
    }
    if (this.arenaClanResources.items.length > targetResourceCount) {
      this.arenaClanResources.items = this.arenaClanResources.items.slice(0, targetResourceCount);
      changed = true;
    }
    if (changed) await this.ctx.storage.put("arena_clan_resources", this.arenaClanResources);
    const db = this.env?.Allcore_Baza_dannih;
    if (!db) return this.arenaClanResources.items.filter(item => !Number(item.collected_at) && now >= Number(item.spawn_at));
    for (const item of this.arenaClanResources.items) {
      if (!item || Number(item.collected_at) > 0 || now < Number(item.spawn_at)) continue;
      for (const player of activePlayers) {
        if (!player || player.is_bot === true || player.eliminated === true || !player.id) continue;
        const affiliation = this.botClanAssignments.get(String(player.id));
        const clanId = String(affiliation?.clan_id || player.clan_id || "");
        if (!clanId) continue;
        const hit = ensurePlayerCells(player).some(cell =>
          Math.hypot(cell.x - item.x, cell.y - item.y) <= cellRadius(cell.mass) + item.r);
        if (!hit) continue;
        try {
          if (!this.clanArenaResourceTablesReady) {
            await db.prepare(`CREATE TABLE IF NOT EXISTS VoidClanArenaResourceClaims (
              pickup_id TEXT PRIMARY KEY,
              clan_id TEXT NOT NULL,
              user_id TEXT NOT NULL,
              resource_id TEXT NOT NULL,
              quantity INTEGER NOT NULL DEFAULT 1 CHECK(quantity > 0),
              claimed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            )`).run();
            this.clanArenaResourceTablesReady = true;
          }
          const userId = String(player.id);
          const quantity = Math.max(1, Math.min(2, Number(item.quantity) || 1));
          const statements = [
            db.prepare(`INSERT OR IGNORE INTO VoidClanArenaResourceClaims
              (pickup_id, clan_id, user_id, resource_id, quantity)
              SELECT ?, m.clan_id, ?, ?, ? FROM VoidClanMembers m
              WHERE m.user_id = ? AND m.clan_id = ?`)
              .bind(String(item.id), userId, item.resource_id, quantity, userId, clanId),
            db.prepare(`INSERT INTO VoidClanResources (clan_id, resource_id, quantity)
              SELECT clan_id, resource_id, quantity FROM VoidClanArenaResourceClaims
              WHERE pickup_id = ? AND changes() = 1
              ON CONFLICT(clan_id, resource_id) DO UPDATE SET
                quantity = MIN(1000 + COALESCE((SELECT level FROM VoidClanFacilities WHERE clan_id = excluded.clan_id AND facility_id = 'vault'), 0) * 500
                  + COALESCE((SELECT level FROM VoidClanResearch WHERE clan_id = excluded.clan_id AND research_id = 'expanded_storage'), 0) * 500,
                  VoidClanResources.quantity + excluded.quantity),
                updated_at = CURRENT_TIMESTAMP`)
              .bind(String(item.id)),
            db.prepare(`INSERT INTO VoidClanResourceLedger
              (entry_id, clan_id, user_id, resource_id, delta, reason, period_key)
              SELECT lower(hex(randomblob(16))), clan_id, user_id, resource_id, quantity, 'arena_pickup', ?
              FROM VoidClanArenaResourceClaims WHERE pickup_id = ? AND changes() = 1`)
              .bind(getKyivDateKey(now), String(item.id))
          ];
          const results = await db.batch(statements);
          const claimChanges = Number(results?.[0]?.meta?.changes) || 0;
          const resourceChanges = Number(results?.[1]?.meta?.changes) || 0;
          const ledgerChanges = Number(results?.[2]?.meta?.changes) || 0;
          if (claimChanges !== 1 || resourceChanges !== 1 || ledgerChanges !== 1) continue;
          item.collected_at = now;
          item.collected_by = userId;
          item.collected_clan_id = clanId;
          item.respawn_at = now + ARENA_CLAN_RESOURCE_DEFINITIONS[item.resource_id].respawnMs;
          this.broadcast({
            type: "clan_resource_pickup",
            player_id: userId,
            clan_id: clanId,
            resource_id: item.resource_id,
            quantity,
            pickup_id: item.id
          });
          changed = true;
          break;
        } catch (error) {
          console.error("Clan arena resource pickup failed:", error);
        }
      }
    }
    for (let index = 0; index < this.arenaClanResources.items.length; index++) {
      const item = this.arenaClanResources.items[index];
      if (!item || !Number(item.collected_at) || now < Number(item.respawn_at)) continue;
      const definition = ARENA_CLAN_RESOURCE_DEFINITIONS[item.resource_id];
      if (!definition) continue;
      this.arenaClanResources.items[index] = createArenaClanResource(
        "clan-resource-" + roundId + "-" + item.resource_id + "-" + now + "-" + index,
        item.resource_id, Math.random, this.world, now
      );
      changed = true;
    }
    if (changed) await this.ctx.storage.put("arena_clan_resources", this.arenaClanResources);
    return this.arenaClanResources.items.filter(item =>
      item && !Number(item.collected_at) && now >= Number(item.spawn_at));
  }

  replenishPelletsOverTime(pellets, now = Date.now()) {
    if (!Array.isArray(pellets)) return 0;
    if (!this.lastPelletRefillAt) {
      this.lastPelletRefillAt = now;
      return 0;
    }
    const elapsed = clamp((now - this.lastPelletRefillAt) / 1000, 0, 1);
    this.lastPelletRefillAt = now;
    const areaScale = Math.sqrt(
      (Math.max(1, Number(this.world.width) || WORLD.width) * Math.max(1, Number(this.world.height) || WORLD.height)) /
      (WORLD.width * WORLD.height)
    );
    const target = getPelletTargetCount(this.world);
    if (pellets.length >= target) {
      this.pelletRefillCredit = 0;
      return 0;
    }
    const rate = getPelletRespawnRate(this.world);
    this.pelletRefillCredit = Math.min(MAX_PELLET_RESPAWN_PER_SECOND, this.pelletRefillCredit + elapsed * rate);
    const available = Math.floor(this.pelletRefillCredit);
    if (available <= 0) return 0;
    const added = replenishPellets(pellets, this.world, Math.random, available);
    this.pelletRefillCredit = Math.max(0, this.pelletRefillCredit - added);
    return added;
  }

  async getPellets() {
    if (this.pellets) return this.pellets;
    if (!this.pelletsPromise) {
      this.pelletsPromise = (async () => {
        this.pellets = await this.ctx.storage.get("pellets");
        if (!Array.isArray(this.pellets) || !this.pellets.length) {
          this.pellets = Array.from({ length: getPelletTargetCount(this.world) }, (_, i) => randomPellet(i + 1, Math.random, this.world));
          await this.ctx.storage.put("pellets", this.pellets);
        } else {
          let migrated = false;
          for (const pellet of this.pellets) {
            const mass = Number(pellet?.mass);
            const invalidMass = !Number.isFinite(mass) || mass <= 0;
            const standardFoodOutOfRange = pellet?.kind !== "ejected" && (mass < 1 || mass > 3);
            if (invalidMass || standardFoodOutOfRange) {
              pellet.mass = invalidMass ? (1 + Math.floor(Math.random() * 3)) :
                pellet.kind === "ejected" ? mass : clamp(mass, 1, 3);
              pellet.r = 2.5 + Math.sqrt(pellet.mass) * 1.1;
              migrated = true;
            }
          }
          if (migrated) await this.ctx.storage.put("pellets", this.pellets);
        }
        return this.pellets;
      })();
    }
    return await this.pelletsPromise;
  }

  getPlayers() {
    return this.ctx.getWebSockets().map(socket => {
      try {
        const player=socket.deserializeAttachment();
        if(!player||!player.id||player.removed===true||player.leaving===true)return null;
        const resonance=getMassResonanceProfile(player.mass,player.hero_id);
        player.mass_color=resonance.color;player.mass_resonance=resonance.name;player.mass_tier=resonance.tier;
        return player;
      } catch { return null; }
    }).filter(Boolean);
  }

  getAlivePlayers() {
    return this.getPlayers().filter(player => player.eliminated !== true && Number(player.mass) > 0);
  }

  async getBots(realPlayerCount = this.getAlivePlayers().length) {
    if (!Array.isArray(this.bots)) {
      const stored = await this.ctx.storage.get("ai_bots");
      this.bots = Array.isArray(stored) ? stored : [];
    }
    if (this.adminBotsOverride === undefined) {
      const override = await this.ctx.storage.get("admin_bots_override");
      this.adminBotsOverride = override === true ? true : override === false ? false : null;
    }
    let bots = this.bots;
    const shouldRun = this.adminBotsOverride !== false;
    if (!shouldRun) {
      if (bots.length) {
        this.bots = [];
        await this.ctx.storage.put("ai_bots", []);
      }
      return this.bots;
    }
    // Keep a small AI population for solo play and scale gently with real players.
    const previousBotCount = bots.length;
    const targetBotCount = getBotTargetCount(realPlayerCount);
    if (bots.length > targetBotCount) bots = bots.slice(0, targetBotCount);
    while (bots.length < targetBotCount) {
      const index = bots.length;
      const columns = Math.min(4, Math.ceil(Math.sqrt(targetBotCount * 1.5)));
      const rows = Math.ceil(targetBotCount / columns);
      const marginX = Math.min(120, this.world.width * 0.18);
      const marginY = Math.min(120, this.world.height * 0.18);
      const column = index % columns;
      const row = Math.floor(index / columns);
      const x = columns === 1 ? this.world.width / 2 :
        marginX + column * (this.world.width - marginX * 2) / (columns - 1);
      const y = rows === 1 ? this.world.height / 2 :
        marginY + row * (this.world.height - marginY * 2) / (rows - 1);
      bots.push({
        id: "ai-" + (index + 1),
        name: BOT_NAMES[index],
        x,
        y,
        mass: 8 + (index % 3),
        color: COLORS[(index + 1) % COLORS.length],
        is_bot: true,
        ai_style: ["cautious", "balanced", "aggressive"][index % 3],
        last_ai_update: 0
      });
    }
    this.bots = bots;
    const now = Date.now();
    if (now - this.lastBotClanSyncAt >= 5000) {
      this.lastBotClanSyncAt = now;
      const db = this.env?.Allcore_Baza_dannih;
      const humans = this.getAlivePlayers().filter(player => player.is_bot !== true);
      this.botClanAssignments = new Map();
      if (db && humans.length) {
        try {
          const ids = humans.map(player => String(player.id)).filter(id => /^[0-9]{1,24}$/.test(id));
          if (ids.length) {
            const placeholders = ids.map(() => "?").join(",");
            const sql = "SELECT m.user_id, m.clan_id, c.tag FROM VoidClanMembers m JOIN VoidClans c ON c.clan_id = m.clan_id WHERE m.user_id IN (" + placeholders + ")";
            const rows = await db.prepare(sql).bind(...ids).all();
            for (const row of rows.results || []) this.botClanAssignments.set(String(row.user_id), { clan_id: String(row.clan_id), clan_tag: String(row.tag || "") });
          }
        } catch (error) {
          console.error("AI clan affiliation refresh failed:", error);
        }
      }
      for (const socket of this.ctx.getWebSockets()) {
        try {
          const player = socket.deserializeAttachment();
          if (!player?.id || player.is_bot === true) continue;
          const affiliation = this.botClanAssignments.get(String(player.id));
          if (affiliation) {
            player.clan_id = affiliation.clan_id;
            player.clan_tag = affiliation.clan_tag;
          } else {
            delete player.clan_id;
            delete player.clan_tag;
          }
          socket.serializeAttachment(player);
        } catch (error) {
          console.error("AI clan identity attachment sync failed:", error);
        }
      }
      const clans = [...new Map([...this.botClanAssignments.values()].map(item => [item.clan_id, item])).values()];
      for (let index = 0; index < bots.length; index++) {
        const bot = bots[index];
        if (clans.length) {
          const clan = clans[index % clans.length];
          bot.clan_id = clan.clan_id;
          bot.clan_tag = clan.clan_tag || "";
          bot.ai_role = index % 3 === 0 ? "guardian" : index % 3 === 1 ? "scout" : "harvester";
        } else {
          delete bot.clan_id;
          delete bot.clan_tag;
          delete bot.ai_role;
        }
      }
      await this.ctx.storage.put("ai_bots", bots);
    }
    if (bots.length !== previousBotCount) await this.ctx.storage.put("ai_bots", bots);
    return this.bots;
  }

  async syncBots(realPlayerCount = this.getAlivePlayers().length) {
    const bots = await this.getBots(realPlayerCount);
    const players = this.getPlayers();
    this.broadcast({
      type: "state",
      server_time: Date.now(),
      players: [...players, ...bots],
      bot_count: bots.length,
      real_player_count: players.length,
      manual_bots_enabled: this.adminBotsOverride === true
    });
    return bots;
  }

  async getRoundTimes() {
    const now = Date.now();
    let startedAt = await this.ctx.storage.get("round_started_at");
    const roomEmptyAt = await this.ctx.storage.get("room_empty_at");
    if (Number.isFinite(startedAt) && startedAt + ROUND_DURATION_MS <= now) {
      await this.loadRoundParticipants(startedAt);
      await this.loadArenaEventState(startedAt);
      if (this.arenaEvent) await this.completeArenaEvent(this.arenaEvent, now);
      await this.finalizeRound(startedAt, now);
      this.broadcast({ type: "round_end", round_duration_ms: ROUND_DURATION_MS });
      for (const socket of this.ctx.getWebSockets()) {
        try { socket.close(1000, "Round complete"); } catch {}
      }
      startedAt = null;
      await this.ctx.storage.put("round_started_at", null);
    }
    if (Number.isFinite(roomEmptyAt) && now - roomEmptyAt > PLAYER_RECOVERY_TTL_MS) {
      startedAt = null;
      await this.ctx.storage.put("round_started_at", null);
      await this.ctx.storage.put("room_empty_at", null);
      await this.ctx.storage.put("ai_bots", []);
      this.bots = [];
    }
    if (!Number.isFinite(startedAt) || startedAt + ROUND_DURATION_MS <= now) {
      startedAt = now;
      await this.ctx.storage.put("round_started_at", startedAt);
      this.arenaEvent = null;
      this.arenaEventLoadedRound = null;
      this.nextArenaEventAt = getNextArenaEventAt(startedAt, true);
      this.arenaEventParticipants.clear();
      this.roundParticipants.clear();
      this.roundParticipantsLoadedRound = null;
      this.lastRoundParticipantsPersistAt = 0;
      await this.ctx.storage.put("round_participants", []);
      await this.ctx.storage.put("arena_event", null);
      await this.ctx.storage.put("arena_event_next_at", this.nextArenaEventAt);
      await this.ctx.storage.put("arena_event_participants", []);
    }
    await this.ctx.storage.put("room_empty_at", null);
    this.roundStartedAt = startedAt;
    this.roundEndsAt = startedAt + ROUND_DURATION_MS;
    return { round_started_at: startedAt, round_ends_at: this.roundEndsAt };
  }

  async persistPlayerState(player, now = Date.now()) {
    if (!player?.id || player.leaving === true) {
      if (player?.id) await this.ctx.storage.delete("player_state:" + player.id);
      return;
    }
    let roundStartedAt = this.roundStartedAt;
    if (!Number.isFinite(roundStartedAt)) {
      const persistedStart = await this.ctx.storage.get("round_started_at");
      if (Number.isFinite(persistedStart)) {
        roundStartedAt = persistedStart;
        this.roundStartedAt = persistedStart;
      }
    }
    if (!Number.isFinite(roundStartedAt)) return;
    await this.ctx.storage.put(
      "player_state:" + player.id,
      createRecoverablePlayerState(player, roundStartedAt, now)
    );
  }

  async persistConnectedPlayers(now = Date.now()) {
    if (now - this.lastPlayerPersistAt < 5000) return;
    this.lastPlayerPersistAt = now;
    for (const player of this.getPlayers()) {
      try { await this.persistPlayerState(player, now); }
      catch (error) { console.error("Player recovery snapshot failed:", error); }
    }
  }

  async finishRound() {
    if (this.roundEndsAt === null) return;
    this.stopSimulationLoop();
    const now = Date.now();
    const roundStartedAt = Number.isFinite(this.roundStartedAt)
      ? this.roundStartedAt
      : await this.ctx.storage.get("round_started_at");
    if (this.arenaEvent) await this.completeArenaEvent(this.arenaEvent, now);
    await this.flushQueuedPelletRewards(now, true);
    await this.flushQueuedPvpDailyStats(now, true);
    if (Number.isFinite(roundStartedAt)) await this.finalizeRound(roundStartedAt, now);
    this.arenaEvent = null;
    await this.ctx.storage.put("arena_event", null);
    await this.ctx.storage.put("arena_event_participants", []);
    await this.ctx.storage.put("round_participants", []);
    this.broadcast({ type: "round_end", round_duration_ms: ROUND_DURATION_MS });
    for (const socket of this.ctx.getWebSockets()) {
      try { socket.close(1000, "Round complete"); } catch {}
    }
    await this.ctx.storage.put("round_started_at", null);
    this.roundParticipants.clear();
    this.roundParticipantsLoadedRound = null;
    this.roundStartedAt = null;
    this.roundEndsAt = null;
  }

  async updateBots(now = Date.now(), arenaEvent = null) {
    if (now - this.lastBotUpdateAt < 150) return false;
    const botDeltaSeconds = this.lastBotUpdateAt
      ? clamp((now - this.lastBotUpdateAt) / 1000, 0, 0.25)
      : 0.15;
    this.lastBotUpdateAt = now;
    const realPlayers = this.getAlivePlayers();
    const bots = await this.getBots(realPlayers.length);
    const clanAwareRealPlayers = this.getAlivePlayers();
    if (!bots.length) return;
    const pellets = await this.getPellets();
    const pelletSpatialIndex = createPelletSpatialIndex(pellets);
    const opponents = [...clanAwareRealPlayers, ...bots];
    let pelletsChanged = false;
    for (const bot of bots) {
      // Keep an eliminated bot visible briefly, then respawn it as a small cell.
      if (bot.eliminated === true && Number(bot.respawn_at) > now) continue;
      if (bot.eliminated === true || !Number.isFinite(Number(bot.mass)) || Number(bot.mass) <= 0) {
        bot.mass = 10;
        bot.x = 120 + Math.random() * (this.world.width - 240);
        bot.y = 120 + Math.random() * (this.world.height - 240);
        bot.cells = undefined;
        bot.eliminated = false;
        bot.respawn_at = 0;
      }
      applyMassHunger(bot, botDeltaSeconds);
      if (!["cautious", "balanced", "aggressive"].includes(bot.ai_style)) {
        const botIndex = Math.max(0, Number(String(bot.id).replace(/\D/g, "")) - 1);
        bot.ai_style = ["cautious", "balanced", "aggressive"][botIndex % 3];
      }
      const botRadius = cellRadius(bot.mass);
      const roleForages = bot.ai_role === "scout" || bot.ai_role === "harvester";
      const huntingEnabled = !roleForages && (bot.ai_style === "aggressive" ||
        (bot.ai_style === "balanced" && Math.floor(now / 5000) % 2 === 0));
      const preyRange = bot.ai_style === "aggressive" ? 440 : 320;

      let nearestThreat = null;
      let threatDistanceSquared = Infinity;
      let nearestPrey = null;
      let preyDistanceSquared = Infinity;
      let nearestAlly = null;
      let allyDistanceSquared = Infinity;
      let nearestAllyThreat = null;
      let allyThreatDistanceSquared = Infinity;
      for (const player of opponents) {
        if (player.id === bot.id || player.eliminated === true) continue;
        const cells = Array.isArray(player.cells) && player.cells.length
          ? player.cells
          : [{ x: player.x, y: player.y, mass: player.mass }];
        const sameClan = !!bot.clan_id && String(player.clan_id || "") === String(bot.clan_id);
        for (const cell of cells) {
          const cellMass = Number(cell.mass) || 0;
          const offsetX = Number(cell.x) - bot.x;
          const offsetY = Number(cell.y) - bot.y;
          const distanceSquared = offsetX * offsetX + offsetY * offsetY;
          if (sameClan) {
            if (distanceSquared < allyDistanceSquared) {
              nearestAlly = cell;
              allyDistanceSquared = distanceSquared;
            }
            continue;
          }
          if (cellMass >= Number(bot.mass) * GAMEPLAY_CONFIG.eatMassRatio) {
            const dangerRange = botRadius + cellRadius(cellMass) + 80;
            if (distanceSquared < dangerRange * dangerRange && distanceSquared < threatDistanceSquared) {
              nearestThreat = cell;
              threatDistanceSquared = distanceSquared;
            }
          } else if (Number(bot.mass) >= cellMass * GAMEPLAY_CONFIG.eatMassRatio &&
                     huntingEnabled && distanceSquared < preyRange * preyRange &&
                     distanceSquared < preyDistanceSquared) {
            nearestPrey = cell;
            preyDistanceSquared = distanceSquared;
          }
        }
      }

      // Resolve guardian threats in a second pass: socket order must not decide
      // whether an opponent is examined before the nearest clanmate is known.
      if (bot.ai_role === "guardian" && nearestAlly) {
        for (const player of opponents) {
          if (player.id === bot.id || player.eliminated === true ||
              (bot.clan_id && String(player.clan_id || "") === String(bot.clan_id))) continue;
          const cells = Array.isArray(player.cells) && player.cells.length
            ? player.cells
            : [{ x: player.x, y: player.y, mass: player.mass }];
          for (const cell of cells) {
            const cellMass = Number(cell.mass) || 0;
            if (cellMass < Number(nearestAlly.mass || 0) * GAMEPLAY_CONFIG.eatMassRatio) continue;
            const dangerRange = cellRadius(cellMass) + cellRadius(Number(nearestAlly.mass) || 10) + 180;
            const allyDx = Number(cell.x) - Number(nearestAlly.x);
            const allyDy = Number(cell.y) - Number(nearestAlly.y);
            const distanceToAllySquared = allyDx * allyDx + allyDy * allyDy;
            if (distanceToAllySquared < dangerRange * dangerRange &&
                distanceToAllySquared < allyThreatDistanceSquared) {
              nearestAllyThreat = cell;
              allyThreatDistanceSquared = distanceToAllySquared;
            }
          }
        }
      }

      let dx = 0;
      let dy = 0;
      if (nearestThreat) {
        // Survival takes priority over hunting.
        dx = bot.x - Number(nearestThreat.x);
        dy = bot.y - Number(nearestThreat.y);
      } else if (bot.ai_role === "guardian" && nearestAllyThreat &&
                 Number(bot.mass) >= Number(nearestAllyThreat.mass) * GAMEPLAY_CONFIG.eatMassRatio) {
        // A guardian only engages a threat when it can win the same server-side mass check.
        dx = Number(nearestAllyThreat.x) - bot.x;
        dy = Number(nearestAllyThreat.y) - bot.y;
      } else if (bot.ai_role === "guardian" && nearestAlly && allyDistanceSquared > 22500) {
        // Stay close enough to a clanmate to provide cover instead of abandoning them to forage.
        dx = Number(nearestAlly.x) - bot.x;
        dy = Number(nearestAlly.y) - bot.y;
      } else if (nearestPrey) {
        dx = Number(nearestPrey.x) - bot.x;
        dy = Number(nearestPrey.y) - bot.y;
      } else {
        // Scouts spread beyond their clanmate's immediate food pocket; harvesters
        // stay focused on the closest available pellet instead of chasing prey.
        const searchPellets = reach => pelletSpatialIndex.query(bot.x, bot.y, reach)
          .map(index => ({ index, pellet: pellets[index] }))
          .filter(entry => entry.pellet);
        let candidates = searchPellets(520);
        if (bot.ai_role === "scout" && nearestAlly) {
          let spread = candidates.filter(entry =>
            Math.hypot(entry.pellet.x - nearestAlly.x, entry.pellet.y - nearestAlly.y) > 180);
          if (!spread.length) {
            const wider = searchPellets(1000);
            spread = wider.filter(entry =>
              Math.hypot(entry.pellet.x - nearestAlly.x, entry.pellet.y - nearestAlly.y) > 180);
          }
          if (spread.length) candidates = spread;
        }
        if (!candidates.length) candidates = searchPellets(1000);
        if (!candidates.length) candidates = searchPellets(Math.hypot(this.world.width, this.world.height));
        let nearest = null;
        let nearestDistance = Infinity;
        for (const entry of candidates) {
          const distance = (entry.pellet.x - bot.x) ** 2 + (entry.pellet.y - bot.y) ** 2;
          if (distance < nearestDistance) { nearestDistance = distance; nearest = entry.pellet; }
        }
        if (!nearest) continue;
        dx = nearest.x - bot.x;
        dy = nearest.y - bot.y;
      }

      const distance = Math.hypot(dx, dy) || 1;
      const boostAvailable = Number(bot.boost_energy ?? GAMEPLAY_CONFIG.boostEnergyMax) > 0;
      const wantsBoost = boostAvailable && (
        (!!nearestPrey && bot.ai_style === "aggressive" && preyDistanceSquared < 67600) ||
        (!!nearestPrey && bot.ai_style === "balanced" && preyDistanceSquared < 25600) ||
        (!!nearestThreat && threatDistanceSquared < 19600) ||
        (bot.ai_role === "guardian" && !!nearestAllyThreat &&
          Number(bot.mass) >= Number(nearestAllyThreat.mass) * GAMEPLAY_CONFIG.eatMassRatio &&
          allyThreatDistanceSquared < 40000)
      );
      const boostActive = updateBoostEnergy(bot, {
        dx: dx / distance,
        dy: dy / distance,
        boost: wantsBoost,
        updated_at: now
      }, botDeltaSeconds, now);
      const step = Math.min(distance, cellSpeed(bot.mass, boostActive) * getMassResonanceProfile(bot.mass,bot.hero_id).flowMultiplier * botDeltaSeconds);
      bot.x = clamp(bot.x + dx / distance * step, 0, this.world.width);
      bot.y = clamp(bot.y + dy / distance * step, 0, this.world.height);
      const botCells = ensurePlayerCells(bot);
      const primaryCell = botCells.reduce((largest, cell) =>
        !largest || Number(cell.mass) > Number(largest.mass) ? cell : largest, null);
      primaryCell.x = bot.x;
      primaryCell.y = bot.y;
      const radius = cellRadius(bot.mass);
      for (const pelletIndex of pelletSpatialIndex.query(bot.x, bot.y, radius + 8)) {
        const pellet = pellets[pelletIndex];
        if (!pellet || Math.hypot(bot.x - pellet.x, bot.y - pellet.y) > radius + pellet.r) continue;
        pelletSpatialIndex.consume(pelletIndex);
        pelletsChanged = true;
        const storedMass = Number(pellet.mass);
        const baseMass = Number.isFinite(storedMass) && storedMass > 0 ? storedMass : 1;
        const pelletMass = pellet.kind !== "ejected" && arenaEvent?.type === "double_energy"
          ? baseMass * Math.min(2, Math.max(1, Number(arenaEvent.multiplier) || 2))
          : baseMass;
        primaryCell.mass = Math.min(500, Number(primaryCell.mass) + pelletMass);
        syncPlayerTotals(bot);
      }
    }
    if (pelletsChanged) pelletSpatialIndex.compact();
    this.bots = bots;
    // Main simulation includes consumed pellets in its next authoritative broadcast.
    // Main simulation already broadcasts the authoritative state at 20 Hz.
    // Persist bot movement at 1 Hz instead of writing storage and sending a
    // duplicate full-world state every 180 ms.
    if (now - this.lastBotPersistAt >= 1000) {
      await Promise.all([
        this.ctx.storage.put("ai_bots", bots),
        this.ctx.storage.put("pellets", pellets)
      ]);
      this.lastBotPersistAt = now;
    }
    return pelletsChanged;
  }

  queuePelletRewards(player, count) {
    const pelletsCollected = Math.max(0, Math.floor(Number(count) || 0));
    if (!player?.id || pelletsCollected <= 0) return;
    const id = String(player.id);
    const previous = this.pendingPelletRewards.get(id) || {
      player: { id, name: String(player.name || "Pilot") }, count: 0
    };
    previous.player.name = String(player.name || previous.player.name || "Pilot");
    previous.count += pelletsCollected;
    this.pendingPelletRewards.set(id, previous);
  }

  async flushQueuedPelletRewards(now = Date.now(), force = false) {
    if (!this.pendingPelletRewards.size ||
        (!force && now - this.lastPelletRewardFlushAt < 1000)) return [];
    this.lastPelletRewardFlushAt = now;
    const queued = [...this.pendingPelletRewards.entries()];
    this.pendingPelletRewards.clear();
    const db = this.env.Allcore_Baza_dannih;
    if (!db?.batch) return [];
    const requeue = () => {
      for (const [id, entry] of queued) {
        const current = this.pendingPelletRewards.get(id);
        this.pendingPelletRewards.set(id, {
          player: entry.player,
          count: entry.count + (current?.count || 0)
        });
      }
    };
    try {
      const statements = [];
      for (const [id, entry] of queued) {
        const count = Math.max(0, Math.floor(Number(entry.count) || 0));
        if (count <= 0) continue;
        statements.push(db.prepare(`
          INSERT INTO VoidPlayerProfiles (user_id, display_name, xp, pellets_collected)
          VALUES (?, ?, ?, ?)
          ON CONFLICT(user_id) DO UPDATE SET
            display_name = excluded.display_name,
            xp = VoidPlayerProfiles.xp + excluded.xp,
            pellets_collected = VoidPlayerProfiles.pellets_collected + excluded.pellets_collected,
            updated_at = CURRENT_TIMESTAMP
        `).bind(String(id), String(entry.player?.name || "Pilot"), count, count));
      }
      if (statements.length) await db.batch(statements);
    } catch (error) {
      requeue();
      console.error("Batched pellet progress write failed:", error);
      return [];
    }
    try {
      const ids = queued.map(([id]) => String(id));
      const placeholders = ids.map(() => "?").join(", ");
      const profiles = ids.length ? await db.prepare(`
        SELECT user_id, display_name, xp, coins, pellets_collected
        FROM VoidPlayerProfiles WHERE user_id IN (${placeholders})
      `).bind(...ids).all() : { results: [] };
      const byId = new Map((profiles.results || []).map(profile => [String(profile.user_id), profile]));
      return queued.flatMap(([id]) => {
        const profile = byId.get(String(id));
        return profile ? [{ playerId: id, profile }] : [];
      });
    } catch (error) {
      console.error("Batched pellet profile refresh failed:", error);
      return [];
    }
  }

  async recordPelletRewards(player, count) {
    const db = this.env.Allcore_Baza_dannih;
    const pelletsCollected = Math.max(0, Math.floor(Number(count) || 0));
    if (!db || !player?.id || pelletsCollected <= 0) return null;
    if (!this.profileTableReady) {
      await db.prepare(`
        CREATE TABLE IF NOT EXISTS VoidPlayerProfiles (
          user_id TEXT PRIMARY KEY,
          display_name TEXT NOT NULL DEFAULT 'Pilot',
          xp INTEGER NOT NULL DEFAULT 0,
          coins INTEGER NOT NULL DEFAULT 0,
          pellets_collected INTEGER NOT NULL DEFAULT 0,
          updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
      `).run();
      this.profileTableReady = true;
      await ensureNewPlayerEconomy(db, player.id, player.name);
    }
    await db.prepare(`
      INSERT INTO VoidPlayerProfiles (user_id, display_name, xp, pellets_collected)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET
        display_name = excluded.display_name,
        xp = VoidPlayerProfiles.xp + excluded.xp,
        pellets_collected = VoidPlayerProfiles.pellets_collected + excluded.pellets_collected,
        updated_at = CURRENT_TIMESTAMP
    `).bind(String(player.id), String(player.name || "Pilot"), pelletsCollected, pelletsCollected).run();
    return await db.prepare(`
      SELECT display_name, xp, coins, pellets_collected
      FROM VoidPlayerProfiles WHERE user_id = ?
    `).bind(String(player.id)).first();
  }

  queuePvpDailyStats(events, now = Date.now()) {
    if (!Array.isArray(events) || !events.length) return;
    const statDate = getKyivDateKey(now);
    if (!this.pendingPvpDailyStats.size) this.lastPvpDailyStatsFlushAt = now;
    for (const event of events) {
      const userId = String(event?.eater_id || "");
      if (!userId || event.player_eliminated !== true) continue;
      const key = statDate + ":" + userId;
      const current = this.pendingPvpDailyStats.get(key) || { userId, statDate, playersEaten: 0 };
      current.playersEaten += 1;
      this.pendingPvpDailyStats.set(key, current);
    }
  }

  async flushQueuedPvpDailyStats(now = Date.now(), force = false) {
    if (!this.pendingPvpDailyStats.size ||
        (!force && now - this.lastPvpDailyStatsFlushAt < 1000)) return 0;
    const db = this.env.Allcore_Baza_dannih;
    if (!db) return 0;
    const queued = [...this.pendingPvpDailyStats.entries()];
    this.lastPvpDailyStatsFlushAt = now;
    try {
      if (!this.dailyStatsTableReady) {
        await db.prepare(`
          CREATE TABLE IF NOT EXISTS VoidDailyStats (
            user_id TEXT NOT NULL,
            stat_date TEXT NOT NULL,
            pellets_collected INTEGER NOT NULL DEFAULT 0,
            players_eaten INTEGER NOT NULL DEFAULT 0,
            PRIMARY KEY(user_id, stat_date)
          )
        `).run();
        this.dailyStatsTableReady = true;
      }
      await db.batch(queued.map(([, entry]) => db.prepare(`
        INSERT INTO VoidDailyStats (user_id, stat_date, players_eaten)
        VALUES (?, ?, ?)
        ON CONFLICT(user_id, stat_date) DO UPDATE SET
          players_eaten = VoidDailyStats.players_eaten + excluded.players_eaten
      `).bind(entry.userId, entry.statDate, entry.playersEaten)));
      for (const [key] of queued) this.pendingPvpDailyStats.delete(key);
      return queued.length;
    } catch (error) {
      console.error("Queued PvP daily stats flush failed:", error);
      return 0;
    }
  }

  fetch(request) {
    return this.runSerial(() => this.handleFetch(request));
  }

  async handleFetch(request) {
    const requestUrl = new URL(request.url);
    if (request.method === "GET" && requestUrl.pathname === "/online") {
      const expectedKey = this.env.CORE_ACCESS_KEY;
      if (!expectedKey || request.headers.get("X-Asterion-Internal-Key") !== expectedKey) {
        return new Response(JSON.stringify({ success: false, error: "Forbidden" }), {
          status: 403, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
        });
      }
      const room = requestUrl.searchParams.get("room") || "unknown";
      this.roomName = room;
      const players = this.getPlayers().map(player => ({
        player_id: String(player.id),
        name: safeName(player.name) || "Pilot",
        mass: Math.max(0, Math.round(Number(player.mass) || 0)),
        status: player.eliminated === true ? "Відродження" : "У грі",
        is_owner: player.is_owner === true
      }));
      return new Response(JSON.stringify({ success: true, room, online_count: players.length, players }), {
        status: 200, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
      });
    }

    if (request.headers.get("Upgrade") !== "websocket") {
      return new Response("WebSocket upgrade required", { status: 426 });
    }

    const url = new URL(request.url);
    const room = url.searchParams.get("room") || "";
    const identity = await verifyGameTicket(url.searchParams.get("ticket"), this.env.CORE_ACCESS_KEY);
    if (!isAllowedGameRoom(room)) {
      return new Response("Unknown game room", { status: 404 });
    }
    if (!identity || identity.room !== room) {
      return new Response("Invalid or expired game ticket", { status: 401 });
    }
    const ticketAccepted = await consumeGameTicket(
      this.ctx.storage,
      identity.ticket_id,
      identity.exp
    );
    if (!ticketAccepted) {
      return new Response("Game ticket was already used or is invalid", { status: 401 });
    }
    this.roomName = room;

    const userId = String(identity.user_id);
    let players = this.getPlayers();
    for (const existingSocket of this.ctx.getWebSockets()) {
      const existingPlayer = existingSocket.deserializeAttachment();
      if (existingPlayer?.id === userId && existingPlayer.removed !== true) {
        await this.remove(existingSocket);
        try { existingSocket.close(4001, "Session replaced by reconnect"); } catch {}
      }
    }
    players = this.getPlayers();
    if (players.length >= MAX_PLAYERS) return new Response("Room is full", { status: 409 });

    let initialMass = 20;
    let speedBoostUntil = 0;
    let pelletMagnetUntil = 0;
    let ejectEfficiencyUntil = 0;
    let doubleMassUntil = 0;
    let shieldUntil = 0;
    let absorbRadiusUntil = 0;
    let equippedSkinId = "";
    let equippedCosmetics = getEquippedCosmetics();
    const db = this.env.Allcore_Baza_dannih;
    if (db) {
      try {
        await db.prepare(`
          CREATE TABLE IF NOT EXISTS VoidPlayerProfiles (
            user_id TEXT PRIMARY KEY,
            display_name TEXT NOT NULL DEFAULT 'Pilot',
            xp INTEGER NOT NULL DEFAULT 0,
            coins INTEGER NOT NULL DEFAULT 0,
            pellets_collected INTEGER NOT NULL DEFAULT 0,
              updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
          )
        `).run();
        await db.prepare(`
          CREATE TABLE IF NOT EXISTS VoidDailyStats (
            user_id TEXT NOT NULL,
            stat_date TEXT NOT NULL,
            pellets_collected INTEGER NOT NULL DEFAULT 0,
              players_eaten INTEGER NOT NULL DEFAULT 0,
            PRIMARY KEY(user_id, stat_date)
          )
        `).run();
        this.dailyStatsTableReady = true;
        const playerDisplayName = safeName(identity.name) || "Pilot";
        await ensureNewPlayerEconomy(db, userId, playerDisplayName);
        this.profileTableReady = true;
        await db.prepare(`CREATE TABLE IF NOT EXISTS VoidPlayerBoosters (
          user_id TEXT PRIMARY KEY,
          speed_boost_until INTEGER NOT NULL DEFAULT 0,
          updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`).run();
        await db.prepare(`CREATE TABLE IF NOT EXISTS VoidPlayerBoosterEffects (
          user_id TEXT PRIMARY KEY,
          pellet_magnet_until INTEGER NOT NULL DEFAULT 0,
          eject_efficiency_until INTEGER NOT NULL DEFAULT 0,
          double_mass_until INTEGER NOT NULL DEFAULT 0,
          shield_until INTEGER NOT NULL DEFAULT 0,
          absorb_radius_until INTEGER NOT NULL DEFAULT 0,
          updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`).run();
        for (const [column, definition] of [
          ["double_mass_until", "INTEGER NOT NULL DEFAULT 0"],
          ["shield_until", "INTEGER NOT NULL DEFAULT 0"],
          ["absorb_radius_until", "INTEGER NOT NULL DEFAULT 0"]
        ]) {
          try {
            await db.prepare(`ALTER TABLE VoidPlayerBoosterEffects ADD COLUMN ${column} ${definition}`).run();
          } catch (error) {
            if (!/duplicate column/i.test(String(error?.message || error))) throw error;
          }
        }
        await db.prepare(`CREATE TABLE IF NOT EXISTS VoidInventory (
          user_id TEXT NOT NULL, item_id TEXT NOT NULL, item_type TEXT NOT NULL,
          quantity INTEGER NOT NULL DEFAULT 1, equipped INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY(user_id, item_id)
        )`).run();
        const [boosts, effects, equippedSkin, equippedItems] = await Promise.all([
          db.prepare(`SELECT speed_boost_until
            FROM VoidPlayerBoosters WHERE user_id = ?`).bind(userId).first(),
          db.prepare(`SELECT pellet_magnet_until, eject_efficiency_until, double_mass_until, shield_until, absorb_radius_until
            FROM VoidPlayerBoosterEffects WHERE user_id = ?`).bind(userId).first(),
          db.prepare(`SELECT item_id FROM VoidInventory
            WHERE user_id = ? AND item_type = 'skin' AND equipped = 1 LIMIT 1`).bind(userId).first(),
          db.prepare(`SELECT item_id, item_type FROM VoidInventory
            WHERE user_id = ? AND equipped = 1 AND item_type IN ('trail','absorb_effect','profile_frame')`).bind(userId).all()
        ]);
        equippedSkinId = String(equippedSkin?.item_id || "");
        equippedCosmetics = getEquippedCosmetics(equippedItems?.results || []);
        await db.prepare(`INSERT OR IGNORE INTO VoidPlayerBoosterEffects (user_id) VALUES (?)`).bind(userId).run();
        speedBoostUntil = Number(boosts?.speed_boost_until) || 0;
        pelletMagnetUntil = Number(effects?.pellet_magnet_until) || 0;
        ejectEfficiencyUntil = Number(effects?.eject_efficiency_until) || 0;
        doubleMassUntil = Number(effects?.double_mass_until) || 0;
        shieldUntil = Number(effects?.shield_until) || 0;
        absorbRadiusUntil = Number(effects?.absorb_radius_until) || 0;
      } catch (e) {
        console.error("Game room booster load failed:", e);
      }
    }

    const pellets = await this.getPellets();
    const viruses = await this.getViruses();
    const round = await this.getRoundTimes();
    const arenaEvent = await this.loadArenaEventState(round.round_started_at);
    const savedState = await this.ctx.storage.get("player_state:" + userId);
    const restored = isRecoverablePlayerState(savedState, round.round_started_at, Date.now(), userId);
    if (restored) {
      initialMass = Math.max(0, Number(savedState.mass) || 0);
      await this.ctx.storage.delete("player_state:" + userId);
    } else {
      if (savedState) await this.ctx.storage.delete("player_state:" + userId);
    }
    // Recovery snapshots can outlive an arena resize or an older map layout.
    // Keep the recovered mass/cosmetics, but never place a pilot outside the
    // current authoritative arena: choose a fresh safe spawn when coordinates
    // (including any split cells) no longer fit.
    const restoredCellsFit = !Array.isArray(savedState?.cells) || savedState.cells.every(cell =>
      isSpawnPointInsideWorld(cell, this.world, Math.max(8, cellRadius(Number(cell?.mass) || initialMass))));
    const canRestorePosition = restored &&
      isSpawnPointInsideWorld(savedState, this.world, Math.max(8, cellRadius(initialMass))) &&
      restoredCellsFit;
    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    const spawnHazards = restored ? [] : await this.getViruses();
    const spawnObstacles = [
      ...spawnHazards,
      ...players.filter(player => player && player.eliminated !== true).map(player => ({
        x: Number(player.x) || 0,
        y: Number(player.y) || 0,
        r: cellRadius(Number(player.mass) || 10) + 30
      }))
    ];
    const spawnPoint = canRestorePosition ? null : getSpawnPoint(this.world, Math.random, spawnObstacles);
    const defaultColor = ["#6be7ff", "#ff91bd", "#a78bfa", "#72efbd", "#ffc46b"][players.length % 5];
    const playerX = canRestorePosition ? Number(savedState.x) : spawnPoint.x;
    const playerY = canRestorePosition ? Number(savedState.y) : spawnPoint.y;
    const savedColor = restored && /^#[0-9a-f]{6}$/i.test(String(savedState.color || "")) ? savedState.color : defaultColor;
    const playerColor = getEquippedSkinColor(equippedSkinId, savedColor);
    const playerCells = canRestorePosition && Array.isArray(savedState.cells)
      ? savedState.cells.map(cell => ({ ...cell, color: playerColor, vx: 0, vy: 0 }))
      : [{
          id: userId + ":0",
          x: playerX,
          y: playerY,
          mass: initialMass,
          color: playerColor,
          vx: 0,
          vy: 0,
          merge_ready_at: 0
        }];
    const player = {
      id: userId,
      name: safeName(identity.name) || "Pilot",
      x: playerX,
      y: playerY,
      mass: initialMass,
      color: playerColor,
      equipped_skin: equippedSkinId,
      hero_id: Object.hasOwn(HEROES, identity.hero_id) ? identity.hero_id : HERO_DEFAULT,
      avatar_speed_multiplier: getAvatarStats(equippedSkinId).speedMultiplier,
      avatar_absorb_multiplier: getAvatarStats(equippedSkinId).absorbMultiplier,
      avatar_boost_regen_multiplier: getAvatarStats(equippedSkinId).boostRegenMultiplier,
      ...equippedCosmetics,
      is_owner: identity.is_owner === true,
      speed_boost_until: Math.max(speedBoostUntil, restored ? Number(savedState.speed_boost_until) || 0 : 0),
      pellet_magnet_until: Math.max(pelletMagnetUntil, restored ? Number(savedState.pellet_magnet_until) || 0 : 0),
      eject_efficiency_until: Math.max(ejectEfficiencyUntil, restored ? Number(savedState.eject_efficiency_until) || 0 : 0),
      double_mass_until: doubleMassUntil,
      shield_until: shieldUntil,
      absorb_radius_until: absorbRadiusUntil,
      ability_cooldowns: restored ? {
        dash: Number(savedState.ability_cooldowns?.dash) || 0,
        shield: Number(savedState.ability_cooldowns?.shield) || 0,
        impulse: Number(savedState.ability_cooldowns?.impulse) || 0,
        absorb: Number(savedState.ability_cooldowns?.absorb) || 0
      } : {},
      mass_action_cooldowns: restored && savedState.mass_action_cooldowns && typeof savedState.mass_action_cooldowns === "object" ? {
        teleport: Number(savedState.mass_action_cooldowns.teleport) || 0,
        recoil: Number(savedState.mass_action_cooldowns.recoil) || 0
      } : {},
      lastUpdate: Date.now(),
      last_input_at: Date.now(),
      input_dx: 0,
      input_dy: 0,
      input_boost: false,
      input_updated_at: Date.now(),
      boost_energy: restored && Number.isFinite(Number(savedState.boost_energy))
        ? clamp(Number(savedState.boost_energy), 0, GAMEPLAY_CONFIG.boostEnergyMax)
        : GAMEPLAY_CONFIG.boostEnergyMax,
      boost_active: false,
      cells: playerCells,
      eliminated: restored && savedState.eliminated === true,
      eliminated_at: restored ? Number(savedState.eliminated_at) || 0 : 0,
      respawn_at: restored ? Number(savedState.respawn_at) || 0 : 0,
      cell_sequence: restored ? Number(savedState.cell_sequence) || 0 : 0,
      reconnected: restored,
      arena_events_survived: restored ? Number(savedState.arena_events_survived) || 0 : 0,
      round_events_survived: restored ? Number(savedState.round_events_survived) || 0 : 0,
      round_completed_event_ids: restored && Array.isArray(savedState.round_completed_event_ids)
        ? savedState.round_completed_event_ids.map(String).slice(-16)
        : [],
      round_hunter_defeats: restored ? Number(savedState.round_hunter_defeats) || 0 : 0,
      round_pellets_collected: restored ? Number(savedState.round_pellets_collected) || 0 : 0,
      round_players_eaten: restored ? Number(savedState.round_players_eaten) || 0 : 0,
      round_coins_collected: restored ? Math.min(8, Number(savedState.round_coins_collected) || 0) : 0,
      round_peak_mass: restored ? Math.max(initialMass, Number(savedState.round_peak_mass) || 0) : initialMass,
      round_joined_at: restored ? Number(savedState.round_joined_at) || Date.now() : Date.now(),
      life_started_at: restored ? Number(savedState.life_started_at) || Date.now() : Date.now(),
      life_peak_mass: restored ? Math.max(initialMass, Number(savedState.life_peak_mass) || 0) : initialMass,
      death_summary: restored && savedState.death_summary && typeof savedState.death_summary === "object" ? savedState.death_summary : null,
      death_notified: restored && savedState.eliminated === true,
      arena_hunter_defeats: restored ? Number(savedState.arena_hunter_defeats) || 0 : 0
    };
    if (restored && player.cells.length && player.eliminated !== true) syncPlayerTotals(player);

    server.serializeAttachment(player);
    await this.trackRoundParticipant(player, Date.now(), true);
    this.ctx.acceptWebSocket(server);
    const alivePlayerCount = players.filter(player => player.eliminated !== true && Number(player.mass) > 0).length;
    const bots = await this.getBots(alivePlayerCount + (player.eliminated === true ? 0 : 1));
    await this.updateWorldBounds([...players, player, ...bots]);
    const arenaBoosters = await this.getArenaBoosters([], Date.now());
    const arenaCoins = await this.getArenaCoins([], Date.now());
    server.send(JSON.stringify({
      type: "welcome",
      self: toClientPlayerSnapshot(player),
      world: this.world,
      players: [...players, player, ...bots].map(toClientPlayerSnapshot),
      pellets,
      viruses,
      arena_boosters: arenaBoosters,
      arena_coins: arenaCoins,
      arena_clan_resources: await this.getArenaClanResources([player], Date.now()),
      arena_event: arenaEvent || null,
      ...round,
      bot_count: bots.length,
      real_player_count: players.length + 1,
      manual_bots_enabled: (await this.ctx.storage.get("admin_bots_override")) === true,
      reconnected: restored,
      ...(player.eliminated === true && player.death_summary ? { death_summary: player.death_summary } : {})
    }));
    this.broadcast({ type: "player_joined", player }, server);
    this.broadcast({ type: "state", server_time: Date.now(), players: [...players, player, ...bots], viruses, arena_coins: arenaCoins, bot_count: bots.length, real_player_count: players.length + 1 }, server);
    this.startSimulationLoop();
    return new Response(null, { status: 101, webSocket: client });
  }

  createPelletSyncPayload(pellets) {
    const next = new Map((Array.isArray(pellets) ? pellets : []).map(pellet =>
      [String(pellet.id), { ...pellet }]));
    const previous = this.lastBroadcastPellets;
    this.lastBroadcastPellets = next;
    if (!previous) return { pellets: [...next.values()] };
    const remove = [];
    for (const id of previous.keys()) if (!next.has(id)) remove.push(id);
    const upsert = [];
    for (const [id, pellet] of next) {
      const old = previous.get(id);
      if (!old || old.x !== pellet.x || old.y !== pellet.y ||
          old.mass !== pellet.mass || old.r !== pellet.r ||
          old.vx !== pellet.vx || old.vy !== pellet.vy ||
          old.kind !== pellet.kind || old.color !== pellet.color) upsert.push(pellet);
    }
    return { pellet_delta: { upsert, remove } };
  }

  broadcast(payload, except = null) {
    let outgoing = payload;
    if (payload?.type === "state" && Array.isArray(payload.players)) {
      outgoing = { ...payload, players: payload.players.map(toClientPlayerSnapshot) };
    } else if (payload?.type === "player_joined" && payload.player) {
      outgoing = { ...payload, player: toClientPlayerSnapshot(payload.player) };
    }
    const data = JSON.stringify(outgoing);
    for (const socket of this.ctx.getWebSockets()) {
      if (socket === except) continue;
      try {
        const player = socket.deserializeAttachment();
        if (!player || !player.id || player.removed === true || player.leaving === true) continue;
      } catch { continue; }
      try { socket.send(data); } catch {}
    }
  }

  webSocketMessage(socket, message) {
    return this.runSerial(() => this.processWebSocketMessage(socket, message));
  }

  async processWebSocketMessage(socket, message) {
    let player;
    try { player = socket.deserializeAttachment(); } catch { return; }
    if (!player || !player.id || player.removed === true || player.leaving === true) return;

    let data;
    try {
      const raw = typeof message === "string" ? message : new TextDecoder().decode(message);
      if (raw.length > 1024 || new TextEncoder().encode(raw).byteLength > 1024) return;
      data = JSON.parse(raw);
    } catch { return; }
    if (!data || !["move", "eject", "mass_recoil", "split", "ability", "combat_guard", "combat_attack", "respawn", "admin_bots", "owner_add_mass", "sync_boosters", "leave"].includes(data.type)) return;

    const now = Date.now();
    if (data.type === "leave") {
      player.leaving = true;
      socket.serializeAttachment(player);
      await this.remove(socket);
      try { socket.close(1000, "Player left"); } catch {}
      return;
    }
    if (!this.roundEndsAt) {
      const persistedStart = await this.ctx.storage.get("round_started_at");
      if (Number.isFinite(persistedStart)) {
        this.roundStartedAt = persistedStart;
        this.roundEndsAt = persistedStart + ROUND_DURATION_MS;
      }
    }
    if (this.roundEndsAt && now >= this.roundEndsAt) {
      await this.finishRound();
      return;
    }
    if (data.type === "admin_bots") {
      if (player.is_owner !== true) return;
      const enabled = data.enabled === true;
      this.adminBotsOverride = enabled;
      await this.ctx.storage.put("admin_bots_override", this.adminBotsOverride);
      await this.syncBots(this.getAlivePlayers().length);
      return;
    }
    if (data.type === "owner_add_mass") {
      if (player.is_owner !== true) return;
      const lastTestAt = Number(player.last_owner_mass_test_at) || 0;
      if (now - lastTestAt < 250) return;
      const cells = ensurePlayerCells(player);
      const primary = cells.reduce((largest, cell) => !largest || cell.mass > largest.mass ? cell : largest, null);
      if (!primary) return;
      primary.mass = Math.min(100000, Number(primary.mass) + 100);
      player.last_owner_mass_test_at = now;
      syncPlayerTotals(player);
      socket.serializeAttachment(player);
      this.broadcast({ type: "state", server_time: now, players: this.getPlayers(), test_mass_added: 100 });
      this.startSimulationLoop();
      return;
    }
    if (data.type === "respawn") {
      if (player.eliminated !== true) return;
      const spawn = {
        x: Math.random() * this.world.width,
        y: Math.random() * this.world.height
      };
      player.cells = [{
        id: String(player.id) + ":respawn:" + now,
        ...spawn,
        mass: 10,
        color: player.color,
        vx: 0,
        vy: 0,
        merge_ready_at: 0
      }];
      player.mass = 10;
      player.x = spawn.x;
      player.y = spawn.y;
      player.radius = cellRadius(10);
      player.eliminated = false;
      player.eliminated_at = 0;
      player.respawn_at = 0;
      player.life_started_at = now;
      player.life_peak_mass = 10;
      player.death_summary = null;
      player.death_notified = false;
      player.input_dx = 0;
      player.input_dy = 0;
      player.input_boost = false;
      player.boost_energy = GAMEPLAY_CONFIG.boostEnergyMax;
      player.boost_active = false;
      player.input_updated_at = now;
      socket.serializeAttachment(player);
      await this.syncBots(this.getAlivePlayers().length);
      try { socket.send(JSON.stringify({ type: "respawn", self: toClientPlayerSnapshot(player) })); } catch {}
      this.startSimulationLoop();
      return;
    }
    if (data.type === "sync_boosters") {
      const lastSyncAt = Number(player.last_booster_sync_at) || 0;
      if (now - lastSyncAt < BOOSTER_SYNC_MIN_INTERVAL_MS) return;
      player.last_booster_sync_at = now;
      socket.serializeAttachment(player);
      const db = this.env.Allcore_Baza_dannih;
      if (!db) return;
      try {
        const [boosts, effects] = await Promise.all([
          db.prepare(`SELECT speed_boost_until FROM VoidPlayerBoosters WHERE user_id = ?`).bind(String(player.id)).first(),
          db.prepare(`SELECT pellet_magnet_until, eject_efficiency_until, double_mass_until, shield_until, absorb_radius_until FROM VoidPlayerBoosterEffects WHERE user_id = ?`).bind(String(player.id)).first()
        ]);
        player.speed_boost_until = Number(boosts?.speed_boost_until) || 0;
        player.pellet_magnet_until = Number(effects?.pellet_magnet_until) || 0;
        player.eject_efficiency_until = Number(effects?.eject_efficiency_until) || 0;
        player.double_mass_until = Number(effects?.double_mass_until) || 0;
        player.shield_until = Number(effects?.shield_until) || 0;
        player.absorb_radius_until = Number(effects?.absorb_radius_until) || 0;
        socket.serializeAttachment(player);
        socket.send(JSON.stringify({
          type: "booster_state",
          active_boosters: {
            speed_boost_until: player.speed_boost_until,
            pellet_magnet_until: player.pellet_magnet_until,
            eject_efficiency_until: player.eject_efficiency_until,
            double_mass_until: player.double_mass_until,
            shield_until: player.shield_until,
            absorb_radius_until: player.absorb_radius_until
          }
        }));
      } catch (error) {
        console.error("Booster state sync failed:", error);
      }
      return;
    }
    // Dead pilots may only request a respawn or leave; split/eject/move must not
    // recreate cells while the elimination screen is awaiting the player's choice.
    if (player.eliminated === true) return;
    if (typeof data.dx !== "number" || !Number.isFinite(data.dx) ||
        typeof data.dy !== "number" || !Number.isFinite(data.dy)) return;
    const sinceLastInput = now - (Number(player.last_input_at ?? player.lastUpdate) || now);
    const minimumInterval = data.type === "move" ? 30 : 250;
    if (sinceLastInput < minimumInterval) return;
    if (data.type !== "move") {
      player.last_input_at = now;
      socket.serializeAttachment(player);
    }

    const dx = clamp(Number(data.dx), -1, 1);
    const dy = clamp(Number(data.dy), -1, 1);
    const magnitude = Math.hypot(dx, dy);

    if (data.type === "move") {
      player.input_dx = dx;
      player.input_dy = dy;
      player.input_boost = data.boost === true;
      player.input_updated_at = now;
      player.last_input_at = now;
      socket.serializeAttachment(player);
      this.startSimulationLoop();
      return;
    }

    if (data.type === "ability") {
      const ability = String(data.ability || "");
      const baseDefinition = HERO_ABILITY_CONFIG[ability];
      if (!baseDefinition) return;
      const heroId = Object.hasOwn(player, "hero_id") ? player.hero_id : HERO_DEFAULT;
      const hero = getHero(heroId);
      player.hero_id = hero.id;
      const profile=getHeroAbilityProfile(hero.id,ability);
      const definition = getHeroAbilityTuning(hero.id, ability, baseDefinition, player.mass);
      const resonance=getMassResonanceProfile(player.mass,hero.id);
      const cooldowns = player.ability_cooldowns && typeof player.ability_cooldowns === "object"
        ? { ...player.ability_cooldowns }
        : {};
      if (Number(cooldowns[ability]) > now) return;
      let directionX = magnitude > 0.001 ? dx / magnitude : Number(player.input_dx) || 0;
      let directionY = magnitude > 0.001 ? dy / magnitude : Number(player.input_dy) || 0;
      const directionLength = Math.hypot(directionX, directionY);
      if (directionLength > 0.001) {
        directionX /= directionLength;
        directionY /= directionLength;
      } else {
        directionX = 1;
        directionY = 0;
      }
      if (ability === "eject") {
        const cells=ensurePlayerCells(player),primary=cells.reduce((largest,cell)=>!largest||Number(cell.mass)>Number(largest.mass)?cell:largest,null);
        const resonance=getMassResonanceProfile(player.mass,hero.id),attributes=hero.attributes||{};
        const ejectCost=Math.max(5,Math.min(30,Math.round(Number(player.mass)*.018)));
        if(!primary||Number(primary.mass)<ejectCost+12)return;
        const pellets=await this.getPellets(),nextId=pellets.reduce((max,pellet)=>Math.max(max,Number(pellet.id)||0),0)+1;
        pellets.push({id:nextId,x:clamp(primary.x+directionX*(cellRadius(primary.mass)+14),3,this.world.width-3),y:clamp(primary.y+directionY*(cellRadius(primary.mass)+14),3,this.world.height-3),r:6,mass:ejectCost,color:player.mass_color||player.color,kind:"ejected",vx:directionX*GAMEPLAY_CONFIG.ejectedMassSpeed*1.15,vy:directionY*GAMEPLAY_CONFIG.ejectedMassSpeed*1.15});
        primary.mass-=ejectCost;
        const hitEvents=[],damageFraction=Math.max(.025,Math.min(.075,.028+resonance.tier*.006+((Number(attributes.core)||60)-60)*.00012));
        const hitTarget=target=>{
          if(!target||target.id===player.id||target.eliminated===true||target.leaving===true||Number(target.shield_until)>now)return false;
          const ox=Number(target.x)-Number(player.x),oy=Number(target.y)-Number(player.y),distance=Math.hypot(ox,oy);
          if(distance<1||distance>148||(ox/distance*directionX+oy/distance*directionY)<.28)return false;
          const targetCells=ensurePlayerCells(target),targetCell=targetCells.reduce((largest,cell)=>!largest||Number(cell.mass)>Number(largest.mass)?cell:largest,null);
          if(!targetCell)return false;
          const targetResonance=getMassResonanceProfile(target.mass,target.hero_id),guard=Number(target.mass_guard_until)>now ? .78 : 1;
          const loss=Math.min(Math.max(1,Number(targetCell.mass)*damageFraction*targetResonance.damageMultiplier*guard),Math.max(0,Number(targetCell.mass)-2));
          targetCell.mass-=loss;for(const cell of targetCells){cell.vx=(Number(cell.vx)||0)+directionX*(definition.impulseSpeed*.52);cell.vy=(Number(cell.vy)||0)+directionY*(definition.impulseSpeed*.52);}
          const statuses=target.combat_statuses&&typeof target.combat_statuses==="object"?{...target.combat_statuses}:{};
          if(hero.id==="devourer"&&!statuses.burn&&!statuses.poison)statuses.poison={until:now+2600,nextTick:now+COMBAT_CONFIG.poison.tickMs,damage:.003};
          if(hero.id==="catastrophe"&&!statuses.poison&&!statuses.burn)statuses.burn={until:now+2200,nextTick:now+COMBAT_CONFIG.fire.tickMs,damage:.004};
          if(hero.id==="chronomancer"&&!statuses.warp&&!statuses.chill)statuses.chill={until:now+1500,slow:.72};
          if(Object.keys(statuses).length)target.combat_statuses=statuses;
          syncPlayerTotals(target);hitEvents.push({type:"mass_eject",attacker_id:player.id,target_id:target.id,x:Number(target.x),y:Number(target.y),mass_lost:loss});return true;
        };
        for(const targetSocket of this.ctx.getWebSockets()){if(targetSocket===socket)continue;let target;try{target=targetSocket.deserializeAttachment();}catch{continue;}if(hitTarget(target))targetSocket.serializeAttachment(target);}
        const bots=await this.getBots(this.getAlivePlayers().length);let botsChanged=false;
        for(const target of bots)if(hitTarget(target))botsChanged=true;
        if(botsChanged)await this.ctx.storage.put("ai_bots",bots);
        syncPlayerTotals(player);await this.ctx.storage.put("pellets",pellets);this.lastBroadcastPellets=new Map(pellets.map(pellet=>[String(pellet.id),{...pellet}]));
        player.mass_action_cooldowns={...(player.mass_action_cooldowns||{}),eject:now+definition.cooldownMs};
        if(hero.id==="catastrophe"&&hitEvents.length)armCatastropheResonance(player,now);
        if(hitEvents.length)this.broadcast({type:"state",server_time:now,players:this.getPlayers(),combat_events:hitEvents});
      } else if (ability === "split") {
        const splitCount=splitPlayerCells(player,directionX,directionY,now,undefined,this.world);
        if(!splitCount)return;
        const attributes=hero.attributes||{},core=Number(attributes.core)||60,flow=Number(attributes.flow)||60;
        player.mass_guard_until=Math.max(Number(player.mass_guard_until)||0,now+Math.round(300+core*3));
        player.hero_dash_until=Math.max(Number(player.hero_dash_until)||0,now+Math.round(500+flow*6));
        player.speed_boost_until=Math.max(Number(player.speed_boost_until)||0,now+Math.round(500+flow*6));
        player.hero_dash_multiplier=Math.max(Number(player.hero_dash_multiplier)||1,1+Math.min(.16,flow*.0011));
      } else if (ability === "ultimate") {
        const attributes=hero.attributes||{},massNow=Math.max(0,Number(player.mass)||0),tier=resonance.tier;
        const massCost=Math.min(120,Math.max(4,Math.round(massNow*(.035+tier*.002))));
        const cells=ensurePlayerCells(player),primary=cells.reduce((largest,cell)=>!largest||Number(cell.mass)>Number(largest.mass)?cell:largest,null);
        if(!primary||Number(primary.mass)<massCost+12)return;
        primary.mass-=massCost;
        const catastropheResonance=hero.id==="catastrophe"&&Number(player.passive_resonance_until)>now;
        const power=(1+tier*.14+((Number(attributes.core)||60)-60)*.0015)*(catastropheResonance?1.18:1),range=160+tier*14+(Number(attributes.flow)||60)*.4,knockback=250+tier*45+(Number(attributes.flow)||60)*1.5;
        if(catastropheResonance)player.passive_resonance_until=0;
        const ultimateEvents=[];let stolen=0,targetsHit=0;const targetLimit=hero.id==="devourer"?2:8;
        const hitUltimateTarget=target=>{
          if(targetsHit>=targetLimit||!target||target.id===player.id||target.eliminated===true||target.leaving===true||Number(target.shield_until)>now)return false;
          const ox=Number(target.x)-Number(player.x),oy=Number(target.y)-Number(player.y),distance=Math.hypot(ox,oy);
          if(distance<1||distance>range)return false;
          if(hero.id==="lightning"&&(ox/distance*directionX+oy/distance*directionY)<-.12)return false;
          const targetCells=ensurePlayerCells(target),targetCell=targetCells.reduce((largest,cell)=>!largest||Number(cell.mass)>Number(largest.mass)?cell:largest,null);
          if(!targetCell)return false;
          const fraction=({colossus:.058,lightning:.062,devourer:.066,catastrophe:.052,chronomancer:.042})[hero.id]||.05;
          const guard=Number(target.mass_guard_until)>now?.78:1,targetResonance=getMassResonanceProfile(target.mass,target.hero_id);
          const loss=Math.min(Math.max(1,Number(targetCell.mass)*fraction*power*targetResonance.damageMultiplier*guard),Math.max(0,Number(targetCell.mass)-2));
          targetCell.mass-=loss;
          const nx=ox/distance,ny=oy/distance;
          if(hero.id!=="chronomancer")for(const cell of targetCells){cell.vx=(Number(cell.vx)||0)+nx*knockback;cell.vy=(Number(cell.vy)||0)+ny*knockback;}
          if(hero.id==="devourer")stolen+=loss*.62;
          if(hero.id==="catastrophe"){
            const statuses=target.combat_statuses&&typeof target.combat_statuses==="object"?{...target.combat_statuses}:{};
            if(!statuses.poison&&!statuses.burn)statuses.burn={until:now+Math.round(2200+tier*180),nextTick:now+COMBAT_CONFIG.fire.tickMs,damage:.008+tier*.001};
            target.combat_statuses=statuses;
          }
          if(hero.id==="chronomancer"){
            const statuses=target.combat_statuses&&typeof target.combat_statuses==="object"?{...target.combat_statuses}:{};
            if(!statuses.warp&&!statuses.chill)statuses.chill={until:now+Math.round(1800+tier*180),slow:.48};
            target.combat_statuses=statuses;
          }
          syncPlayerTotals(target);ultimateEvents.push({type:"hero_ultimate",hero_id:hero.id,attacker_id:player.id,target_id:target.id,x:Number(target.x),y:Number(target.y),mass_lost:loss});targetsHit++;return true;
        };
        for(const targetSocket of this.ctx.getWebSockets()){if(targetSocket===socket)continue;let target;try{target=targetSocket.deserializeAttachment();}catch{continue;}if(hitUltimateTarget(target))targetSocket.serializeAttachment(target);}
        const bots=await this.getBots(this.getAlivePlayers().length);let botsChanged=false;
        for(const target of bots){if(targetsHit>=targetLimit)break;if(hitUltimateTarget(target))botsChanged=true;}
        if(botsChanged)await this.ctx.storage.put("ai_bots",bots);
        if(hero.id==="colossus"){player.mass_guard_until=Math.max(Number(player.mass_guard_until)||0,now+4200);player.shield_until=Math.max(Number(player.shield_until)||0,now+2200);}
        if(hero.id==="lightning"){player.speed_boost_until=Math.max(Number(player.speed_boost_until)||0,now+2200);for(const cell of cells){cell.x=clamp(cell.x+directionX*115,0,this.world.width);cell.y=clamp(cell.y+directionY*115,0,this.world.height);cell.vx=(Number(cell.vx)||0)+directionX*240;cell.vy=(Number(cell.vy)||0)+directionY*240;}}
        if(hero.id==="devourer"){player.absorb_radius_until=Math.max(Number(player.absorb_radius_until)||0,now+3000);player.absorb_radius_multiplier=1.45;}
        if(hero.id==="catastrophe"){player.mass_guard_until=Math.max(Number(player.mass_guard_until)||0,now+1100);}
        if(hero.id==="chronomancer"){player.mass_guard_until=Math.max(Number(player.mass_guard_until)||0,now+1600);}
        if(stolen>0&&primary)primary.mass+=Math.min(stolen,massCost*.85);
        syncPlayerTotals(player);
        if(ultimateEvents.length)this.broadcast({type:"state",server_time:now,players:this.getPlayers(),combat_events:ultimateEvents});
        player.last_ultimate_hit_count=targetsHit;
      } else if (ability === "dash") {
        player.hero_dash_until = now + definition.durationMs;
        player.speed_boost_until = Math.max(Number(player.speed_boost_until)||0,now+definition.durationMs);
        player.hero_dash_multiplier = definition.speedMultiplier;
        if(definition.guardMs)player.mass_guard_until=Math.max(Number(player.mass_guard_until)||0,now+definition.guardMs);
      } else if (ability === "shield") {
        player.shield_until = Math.max(Number(player.shield_until) || 0, now + definition.durationMs);
        if(definition.guardMs)player.mass_guard_until=Math.max(Number(player.mass_guard_until)||0,now+definition.guardMs);
        
        if(hero.id==="devourer"){player.absorb_radius_until=Math.max(Number(player.absorb_radius_until)||0,now+definition.durationMs);player.absorb_radius_multiplier=1.12;}
      } else if (ability === "absorb") {
        const absorbRadiusBonus = Math.max(.8, Math.min(1.65, (Number(getHeroModifiers(hero.id).absorbRadius)||1)*definition.absorbRadiusMultiplier));
        player.absorb_radius_until = Math.max(Number(player.absorb_radius_until) || 0, now + definition.durationMs);
        player.absorb_radius_multiplier = absorbRadiusBonus;
        if(hero.id==="lightning")player.speed_boost_until=Math.max(Number(player.speed_boost_until)||0,now+900);
      } else if (ability === "impulse") {
        const impulseSpeed=getPassiveImpulseSpeed(player,ability,definition.impulseSpeed,now);
        for (const cell of ensurePlayerCells(player)) {
          cell.vx = (Number(cell.vx) || 0) + directionX * impulseSpeed;
          cell.vy = (Number(cell.vy) || 0) + directionY * impulseSpeed;
        }
        if(definition.pulse){
          for(const targetSocket of this.ctx.getWebSockets()){
            if(targetSocket===socket)continue;
            let target;try{target=targetSocket.deserializeAttachment();}catch{continue;}
            if(!target||target.eliminated===true||target.leaving===true||Number(target.shield_until)>now)continue;
            const ox=Number(target.x)-Number(player.x),oy=Number(target.y)-Number(player.y),distance=Math.hypot(ox,oy);
            if(distance<1||distance>176)continue;
            if(definition.pulse==="knockback"){
              for(const targetCell of ensurePlayerCells(target)){targetCell.vx=(Number(targetCell.vx)||0)+(ox/distance)*260;targetCell.vy=(Number(targetCell.vy)||0)+(oy/distance)*260;}
            }else{
              const statuses=target.combat_statuses&&typeof target.combat_statuses==="object"?{...target.combat_statuses}:{};
              if(definition.pulse==="poison"&&!statuses.burn&&!statuses.poison)statuses.poison={until:now+2600,nextTick:now+COMBAT_CONFIG.poison.tickMs,damage:.0035};
              if(definition.pulse==="burn"&&!statuses.poison&&!statuses.burn)statuses.burn={until:now+2200,nextTick:now+COMBAT_CONFIG.fire.tickMs,damage:.0045};
              if(definition.pulse==="chill"&&!statuses.warp&&!statuses.chill)statuses.chill={until:now+1800,slow:.72};
              target.combat_statuses=statuses;
            }
            targetSocket.serializeAttachment(target);
          }
        }
      }
      cooldowns[ability] = now + definition.cooldownMs;
      player.ability_cooldowns = cooldowns;
      applyChronomancerCycle(player,ability,now);
      player.last_input_at = now;
      socket.serializeAttachment(player);
      this.broadcast({
        type: "state",
        server_time: now,
        players: this.getPlayers(),
        ability_events: [{ player_id: player.id, ability }]
      });
      this.startSimulationLoop();
      return;
    }

    if (data.type === "combat_guard") {
      const cooldowns = player.combat_cooldowns && typeof player.combat_cooldowns === "object" ? { ...player.combat_cooldowns } : {};
      if (Number(cooldowns.guard) > now || Number(player.mass) < 8) return;
      let guardX = magnitude > 0.001 ? dx / magnitude : Number(player.input_dx) || 1;
      let guardY = magnitude > 0.001 ? dy / magnitude : Number(player.input_dy) || 0;
      const guardLength = Math.hypot(guardX, guardY) || 1;
      guardX /= guardLength; guardY /= guardLength;
      player.combat_guard_x = guardX;
      player.combat_guard_y = guardY;
      player.combat_guard_until = now + 1800;
      cooldowns.guard = now + 4200;
      player.combat_cooldowns = cooldowns;
      socket.serializeAttachment(player);
      this.broadcast({ type: "state", server_time: now, players: this.getPlayers(), combat_events: [{ type: "shield_guard", attacker_id: player.id, target_id: player.id, x: Number(player.x), y: Number(player.y) }] });
      this.startSimulationLoop();
      return;
    }

    if (data.type === "combat_attack") {
      const attack = String(data.attack || "");
      if (!COMBAT_CONFIG[attack]) return;
      const aimX = magnitude > 0.001 ? dx / magnitude : Number(player.input_dx) || 1;
      const aimY = magnitude > 0.001 ? dy / magnitude : Number(player.input_dy) || 0;
      const events = [];
      for (const targetSocket of this.ctx.getWebSockets()) {
        let target;
        try { target = targetSocket.deserializeAttachment(); } catch { continue; }
        if (!target || target.id === player.id || target.eliminated === true || target.leaving === true) continue;
        const event = applyCombatAttack(player, target, attack, now, { x: aimX, y: aimY });
        if (event) { events.push(event); targetSocket.serializeAttachment(target); }
      }
      if (!events.length) return;
      socket.serializeAttachment(player);
      this.broadcast({ type: "state", server_time: now, players: this.getPlayers(), combat_events: events });
      this.startSimulationLoop();
      return;
    }

    if (data.type === "mass_recoil") {
      const cooldowns = player.mass_action_cooldowns && typeof player.mass_action_cooldowns === "object"
        ? { ...player.mass_action_cooldowns }
        : {};
      const definition = MASS_ACTION_CONFIG.recoil;
      const heroModifiers = getHeroModifiers(player.hero_id || HERO_DEFAULT);
      const recoilRadius = definition.radius * Math.max(1, Math.min(1.2, Number(heroModifiers.recoilRadius) || 1));
      const recoilImpulseSpeed = definition.impulseSpeed * Math.max(1, Math.min(1.25, Number(heroModifiers.impulse) || 1));
      if (Number(cooldowns.recoil) > now) return;
      const cells = ensurePlayerCells(player);
      const primary = cells.reduce((largest, cell) => !largest || cell.mass > largest.mass ? cell : largest, null);
      if (!primary || primary.mass < definition.massCost + 10) return;
      let affected = 0;
      for (const targetSocket of this.ctx.getWebSockets()) {
        let target;
        try { target = targetSocket.deserializeAttachment(); } catch { continue; }
        if (!target || target.id === player.id || target.eliminated === true || target.leaving === true) continue;
        const offsetX = Number(target.x) - Number(player.x);
        const offsetY = Number(target.y) - Number(player.y);
        const distance = Math.hypot(offsetX, offsetY);
        if (distance < 1 || distance > recoilRadius) continue;
        const nx = offsetX / distance;
        const ny = offsetY / distance;
        for (const targetCell of ensurePlayerCells(target)) {
          targetCell.vx = (Number(targetCell.vx) || 0) + nx * recoilImpulseSpeed;
          targetCell.vy = (Number(targetCell.vy) || 0) + ny * recoilImpulseSpeed;
        }
        targetSocket.serializeAttachment(target);
        affected++;
      }
      const bots = await this.getBots(this.getAlivePlayers().length);
      for (const target of bots) {
        if (!target || target.eliminated === true) continue;
        const offsetX = Number(target.x) - Number(player.x);
        const offsetY = Number(target.y) - Number(player.y);
        const distance = Math.hypot(offsetX, offsetY);
        if (distance < 1 || distance > recoilRadius) continue;
        const nx = offsetX / distance;
        const ny = offsetY / distance;
        for (const targetCell of ensurePlayerCells(target)) {
          targetCell.vx = (Number(targetCell.vx) || 0) + nx * recoilImpulseSpeed;
          targetCell.vy = (Number(targetCell.vy) || 0) + ny * recoilImpulseSpeed;
        }
        affected++;
      }
      if (!affected) return;
      armCatastropheResonance(player,now);
      if (bots.length) await this.ctx.storage.put("ai_bots", bots);
      primary.mass -= definition.massCost;
      syncPlayerTotals(player);
      cooldowns.recoil = now + definition.cooldownMs;
      player.mass_action_cooldowns = cooldowns;
      socket.serializeAttachment(player);
      this.broadcast({
        type: "state",
        server_time: now,
        players: this.getPlayers(),
        mass_recoil_events: [{ player_id: player.id, affected_players: affected }]
      });
      this.startSimulationLoop();
      return;
    }

    if (data.type === "split") {
      const splitDx = magnitude > 0.001 ? dx : Number(player.input_dx) || 0;
      const splitDy = magnitude > 0.001 ? dy : Number(player.input_dy) || 0;
      const splitCount = splitPlayerCells(player, splitDx, splitDy, now, undefined, this.world);
      player.last_input_at = now;
      if (splitCount) {
        socket.serializeAttachment(player);
        this.broadcast({
          type: "state",
          server_time: now,
          players: this.getPlayers(),
          split_events: [{ player_id: player.id, cells_created: splitCount }]
        });
        this.startSimulationLoop();
      }
      return;
    }

    if (data.type === "eject") {
      const massCooldowns = player.mass_action_cooldowns && typeof player.mass_action_cooldowns === "object"
        ? { ...player.mass_action_cooldowns }
        : {};
      const teleport = MASS_ACTION_CONFIG.teleport;
      if (Number(massCooldowns.teleport) > now) return;
      const cells = ensurePlayerCells(player);
      const primary = cells.reduce((largest, cell) =>
        !largest || cell.mass > largest.mass ? cell : largest, null);
      const ejectCost = Number(player.eject_efficiency_until) > now ? 4 : teleport.massCost;
      if (!primary || primary.mass < ejectCost + 10 || magnitude < 0.001) return;
      const pellets = await this.getPellets();
      const nextId = pellets.reduce((max, pellet) => Math.max(max, pellet.id), 0) + 1;
      const nx = dx / magnitude;
      const ny = dy / magnitude;
      const radius = cellRadius(primary.mass);
      pellets.push({
        id: nextId,
        x: clamp(primary.x + nx * (radius + 12), 3, this.world.width - 3),
        y: clamp(primary.y + ny * (radius + 12), 3, this.world.height - 3),
        r: 6,
        mass: ejectCost,
        color: player.color,
        kind: "ejected",
        vx: nx * GAMEPLAY_CONFIG.ejectedMassSpeed,
        vy: ny * GAMEPLAY_CONFIG.ejectedMassSpeed
      });
      primary.mass -= ejectCost;
      for (const cell of cells) {
        cell.x = clamp(cell.x + nx * teleport.distance, 0, this.world.width);
        cell.y = clamp(cell.y + ny * teleport.distance, 0, this.world.height);
      }
      massCooldowns.teleport = now + teleport.cooldownMs;
      player.mass_action_cooldowns = massCooldowns;
      syncPlayerTotals(player);
      player.last_input_at = now;
      socket.serializeAttachment(player);
      await this.ctx.storage.put("pellets", pellets);
      this.lastBroadcastPellets = new Map(pellets.map(pellet => [String(pellet.id), { ...pellet }]));
      this.broadcast({
        type: "state",
        server_time: now,
        players: this.getPlayers(),
        pellets,
        mass_teleport_events: [{ player_id: player.id, distance: teleport.distance }]
      });
      this.startSimulationLoop();
    }
  }

  webSocketClose(socket) {
    return this.runSerial(() => this.remove(socket));
  }

  webSocketError(socket) {
    return this.runSerial(() => this.remove(socket));
  }

  async remove(socket) {
    let player;
    try { player = socket.deserializeAttachment(); } catch { return; }
    if (!player || !player.id || player.removed === true) return;
    const now = Date.now();
    if (player.leaving === true) {
      await this.ctx.storage.delete("player_state:" + player.id);
    } else {
      try {
        await this.trackRoundParticipant(player, now, true);
        await this.persistPlayerState(player, now);
      } catch (error) {
        console.error("Disconnect state save failed:", error);
      }
    }
    player.removed = true;
    socket.serializeAttachment(player);
    this.broadcast({ type: "player_left", user_id: player.id }, socket);
    const remaining = this.getPlayers().filter(item => item.id !== player.id);
    const aliveRemaining = remaining.filter(item => item.eliminated !== true && Number(item.mass) > 0).length;
    const bots = await this.getBots(aliveRemaining);
    if (!remaining.length) {
      this.stopSimulationLoop();
      if (player.leaving === true) {
        await this.ctx.storage.put("round_started_at", null);
        await this.ctx.storage.put("room_empty_at", null);
        await this.ctx.storage.put("admin_bots_override", null);
        await this.ctx.storage.put("ai_bots", []);
        this.bots = [];
        this.adminBotsOverride = null;
      } else {
        await this.ctx.storage.put("room_empty_at", now);
      }
    }
    this.broadcast({
      type: "state",
      server_time: now,
      players: [...remaining, ...bots],
      bot_count: bots.length,
      real_player_count: remaining.length,
      manual_bots_enabled: (await this.ctx.storage.get("admin_bots_override")) === true
    });
  }
}

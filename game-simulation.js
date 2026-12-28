export const GAMEPLAY_CONFIG = Object.freeze({
  minSplitMass: 30,
  maxCellsPerPlayer: 16,
  splitImpulse: 420,
  mergeDelayMs: 12_000,
  baseSpeed: 110,
  boostMultiplier: 1.25,
  speedBoostMultiplier: 1.08,
  boostEnergyMax: 100,
  boostEnergyDrainPerSecond: 35,
  boostEnergyRegenPerSecond: 22,
  staleInputMs: 250,
  eatMassRatio: 1.12,
  eatDistanceFactor: 0.18,
  virusTriggerMass: 180,
  virusFragments: 4,
  virusRadius: 34,
  virusFeedCount: 7,
  maxViruses: 4,
  ejectedMassSpeed: 280,
  hungerAnchorMass: 500,
  hungerAnchorRate: 1,
  hungerMidMass: 1000,
  hungerMidRate: 4,
  hungerHighMass: 10000,
  hungerHighRate: 50,
  hungerMaxRate: 150,
  minimumMass: 10
});

export function cellRadius(mass) {
  return 8 + Math.sqrt(Math.max(1, Number(mass) || 1)) * 3.2;
}

export function cellSpeed(mass, boost = false, config = GAMEPLAY_CONFIG) {
  const multiplier = boost ? config.boostMultiplier : 1;
  const safeMass = Math.max(1, Number(mass) || 1);
  // A soft power curve keeps small pilots responsive without making large pilots crawl.
  return config.baseSpeed * multiplier * Math.pow(10 / safeMass, 0.18);
}

export function ensurePlayerCells(player) {
  if (!Array.isArray(player.cells) || !player.cells.length) {
    player.cells = [{
      id: String(player.id) + ":0",
      x: Number(player.x) || 0,
      y: Number(player.y) || 0,
      mass: Math.max(1, Number(player.mass) || 10),
      color: player.color,
      vx: 0,
      vy: 0,
      merge_ready_at: 0
    }];
  }
  return player.cells;
}

export function syncPlayerTotals(player) {
  const cells = ensurePlayerCells(player);
  player.mass = cells.reduce((sum, cell) => sum + Math.max(0, Number(cell.mass) || 0), 0);
  const primary = cells.reduce((largest, cell) =>
    !largest || cell.mass > largest.mass ? cell : largest, null);
  if (primary) {
    player.x = primary.x;
    player.y = primary.y;
    player.primary_cell_id = primary.id;
    player.radius = cellRadius(primary.mass);
  }
  return player;
}

export function calculateMassHungerPerSecond(mass, config = GAMEPLAY_CONFIG) {
  const safeMass = Math.max(config.minimumMass, Number(mass) || config.minimumMass);
  const anchorMass = config.hungerAnchorMass;
  const anchorRate = config.hungerAnchorRate;
  const midMass = config.hungerMidMass;
  const midRate = config.hungerMidRate;
  const highMass = config.hungerHighMass;
  const highRate = config.hungerHighRate;
  if (safeMass <= anchorMass) return anchorRate * Math.pow(safeMass / anchorMass, 1.15);
  const midExponent = Math.log(midRate / anchorRate) / Math.log(midMass / anchorMass);
  if (safeMass <= midMass) return anchorRate * Math.pow(safeMass / anchorMass, midExponent);
  const highExponent = Math.log(highRate / midRate) / Math.log(highMass / midMass);
  return Math.min(config.hungerMaxRate, midRate * Math.pow(safeMass / midMass, highExponent));
}

export function applyMassHunger(player, deltaSeconds, config = GAMEPLAY_CONFIG) {
  if (!player || typeof player !== "object") return 0;
  const cells = ensurePlayerCells(player);
  const totalMass = cells.reduce((sum, cell) => sum + Math.max(0, Number(cell.mass) || 0), 0);
  const minimumMass = config.minimumMass;
  if (totalMass <= minimumMass) {
    syncPlayerTotals(player);
    return 0;
  }
  const dt = Math.max(0, Math.min(1, Number(deltaSeconds) || 0));
  const loss = Math.min(totalMass - minimumMass, calculateMassHungerPerSecond(totalMass, config) * dt);
  if (loss <= 0) return 0;
  for (const cell of cells) {
    const cellMass = Math.max(0, Number(cell.mass) || 0);
    cell.mass = Math.max(0, cellMass - loss * (cellMass / totalMass));
  }
  syncPlayerTotals(player);
  return loss;
}

export function splitPlayerCells(player, dx, dy, now = Date.now(), config = GAMEPLAY_CONFIG, world = { width: 2600, height: 1800 }) {
  const cells = ensurePlayerCells(player);
  const magnitude = Math.hypot(dx, dy);
  if (!Number.isFinite(magnitude) || magnitude < 0.001) return 0;
  const nx = dx / magnitude;
  const ny = dy / magnitude;
  let splitCount = 0;
  const originalCellCount = cells.length;

  for (let index = 0; index < originalCellCount && cells.length < config.maxCellsPerPlayer; index++) {
    const cell = cells[index];
    if (cell.mass < config.minSplitMass) continue;
    const halfMass = cell.mass / 2;
    const radius = cellRadius(halfMass);
    const offset = radius * 0.85;
    const mergeReadyAt = now + config.mergeDelayMs;
    cell.mass = halfMass;
    cell.merge_ready_at = mergeReadyAt;
    player.cell_sequence = (Number(player.cell_sequence) || 0) + 1;
    const sequence = player.cell_sequence;
    cells.push({
      id: String(player.id) + ":" + now + ":" + sequence,
      x: Math.max(0, Math.min(world.width, cell.x + nx * offset)),
      y: Math.max(0, Math.min(world.height, cell.y + ny * offset)),
      mass: halfMass,
      color: cell.color || player.color,
      vx: nx * config.splitImpulse,
      vy: ny * config.splitImpulse,
      merge_ready_at: mergeReadyAt
    });
    splitCount++;
  }

  syncPlayerTotals(player);
  return splitCount;
}

export function updateBoostEnergy(player, input, deltaSeconds, now = Date.now(), config = GAMEPLAY_CONFIG) {
  const dt = Math.max(0, Math.min(0.1, Number(deltaSeconds) || 0));
  const current = Math.max(0, Math.min(config.boostEnergyMax,
    Number.isFinite(Number(player.boost_energy)) ? Number(player.boost_energy) : config.boostEnergyMax));
  const fresh = input && now - (Number(input.updated_at) || 0) <= config.staleInputMs;
  const direction = Math.hypot(Number(input?.dx) || 0, Number(input?.dy) || 0);
  const requested = fresh && input.boost === true && direction > 0.001;
  const active = requested && current > 0;
  player.boost_energy = Math.max(0, Math.min(config.boostEnergyMax,
    current + (active ? -config.boostEnergyDrainPerSecond : requested ? 0 : config.boostEnergyRegenPerSecond) * dt));
  player.boost_active = active;
  return active;
}

export function movePlayerCells(player, input, deltaSeconds, now = Date.now(), world = { width: 2600, height: 1800 }, config = GAMEPLAY_CONFIG) {
  const cells = ensurePlayerCells(player);
  const dt = Math.max(0, Math.min(0.1, Number(deltaSeconds) || 0));
  const inputIsFresh = input && now - (Number(input.updated_at) || 0) <= config.staleInputMs;
  let dx = inputIsFresh ? Math.max(-1, Math.min(1, Number(input.dx) || 0)) : 0;
  let dy = inputIsFresh ? Math.max(-1, Math.min(1, Number(input.dy) || 0)) : 0;
  const magnitude = Math.hypot(dx, dy);
  if (magnitude > 1) { dx /= magnitude; dy /= magnitude; }
  const boost = inputIsFresh && input.boost === true;
  const speedBoost = inputIsFresh && input.speed_boost === true;

  for (const cell of cells) {
    const speed = cellSpeed(cell.mass, boost, config) *
      (speedBoost ? config.speedBoostMultiplier : 1);
    cell.x = Math.max(0, Math.min(world.width, cell.x + dx * speed * dt + (Number(cell.vx) || 0) * dt));
    cell.y = Math.max(0, Math.min(world.height, cell.y + dy * speed * dt + (Number(cell.vy) || 0) * dt));
    const drag = Math.exp(-5 * dt);
    cell.vx = (Number(cell.vx) || 0) * drag;
    cell.vy = (Number(cell.vy) || 0) * drag;
  }
  syncPlayerTotals(player);
  return player;
}

export function mergePlayerCells(player, now = Date.now()) {
  const cells = ensurePlayerCells(player);
  let merged = 0;
  for (let i = 0; i < cells.length; i++) {
    const a = cells[i];
    if (now < (Number(a.merge_ready_at) || 0)) continue;
    for (let j = cells.length - 1; j > i; j--) {
      const b = cells[j];
      if (now < (Number(b.merge_ready_at) || 0)) continue;
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      const mergeDistance = (cellRadius(a.mass) + cellRadius(b.mass)) * 0.42;
      if (distance > mergeDistance) continue;
      const massA = a.mass;
      const massB = b.mass;
      const totalMass = massA + massB;
      a.x = (a.x * massA + b.x * massB) / totalMass;
      a.y = (a.y * massA + b.y * massB) / totalMass;
      a.vx = ((a.vx || 0) * massA + (b.vx || 0) * massB) / totalMass;
      a.vy = ((a.vy || 0) * massA + (b.vy || 0) * massB) / totalMass;
      a.mass = totalMass;
      cells.splice(j, 1);
      merged++;
    }
  }
  syncPlayerTotals(player);
  return merged;
}

export function resolvePlayerAbsorption(players, config = GAMEPLAY_CONFIG) {
  const events = [];
  const consumed = new Set();
  const cells = [];

  for (const player of players) {
    for (const cell of ensurePlayerCells(player)) {
      cells.push({ player, cell });
    }
  }

  // Broad-phase spatial buckets avoid comparing every cell pair in a full room.
  // The largest possible absorption reach is bounded by the radius of total room mass.
  const maxCellMass = cells.reduce((max, entry) => Math.max(max, Math.max(0, Number(entry.cell.mass) || 0)), 0);
  // Use the largest individual eater radius, not total room mass: total mass
  // creates oversized buckets and turns crowded rooms back into near O(n²) scans.
  const bucketSize = Math.max(128, Math.ceil(cellRadius(maxCellMass) * 1.35));
  const now = Number.isFinite(Number(config.now)) ? Number(config.now) : Date.now();
  const buckets = new Map();
  const bucketKey = (x, y) => Math.floor(x / bucketSize) + ":" + Math.floor(y / bucketSize);
  for (let index = 0; index < cells.length; index++) {
    const key = bucketKey(cells[index].cell.x, cells[index].cell.y);
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(index);
  }

  for (let i = 0; i < cells.length; i++) {
    const a = cells[i];
    if (consumed.has(a.cell)) continue;
    const bucketX = Math.floor(a.cell.x / bucketSize);
    const bucketY = Math.floor(a.cell.y / bucketSize);
    let candidates = [];
    const seenCandidates = new Set();
    let candidateRange = 0;
    let processedThrough = i;
    const appendReachableCandidates = () => {
      const reach = cellRadius(a.cell.mass) *
        (Number(a.player.absorb_radius_until) > now ? 1.35 : 1);
      const range = Math.max(1, Math.ceil(reach / bucketSize));
      if (range <= candidateRange) return false;
      for (let ox = -range; ox <= range; ox++) {
        for (let oy = -range; oy <= range; oy++) {
          const nearby = buckets.get((bucketX + ox) + ":" + (bucketY + oy));
          if (!nearby) continue;
          for (const index of nearby) {
            if (index > processedThrough && !seenCandidates.has(index)) {
              seenCandidates.add(index);
              candidates.push(index);
            }
          }
        }
      }
      candidateRange = range;
      candidates.sort((left, right) => left - right);
      return true;
    };
    appendReachableCandidates();
    let cursor = 0;
    while (cursor < candidates.length) {
      const j = candidates[cursor++];
      processedThrough = j;
      const b = cells[j];
      if (consumed.has(b.cell) || a.player.id === b.player.id) continue;
      const distance = Math.hypot(a.cell.x - b.cell.x, a.cell.y - b.cell.y);
      const aShielded = Number(a.player.shield_until) > now;
      const bShielded = Number(b.player.shield_until) > now;
      const aReach = cellRadius(a.cell.mass) *
        (Number(a.player.absorb_radius_until) > now ? 1.35 : 1);
      const bReach = cellRadius(b.cell.mass) *
        (Number(b.player.absorb_radius_until) > now ? 1.35 : 1);
      const aCanEat = !bShielded && a.cell.mass >= b.cell.mass * config.eatMassRatio &&
        distance <= aReach - cellRadius(b.cell.mass) * config.eatDistanceFactor;
      const bCanEat = !aShielded && b.cell.mass >= a.cell.mass * config.eatMassRatio &&
        distance <= bReach - cellRadius(a.cell.mass) * config.eatDistanceFactor;
      if (aCanEat && !bCanEat) {
        a.cell.mass += b.cell.mass;
        consumed.add(b.cell);
        events.push({ eater_id: a.player.id, eaten_id: b.player.id, mass_gained: b.cell.mass });
        const previousLength = candidates.length;
        if (appendReachableCandidates() && candidates.length > previousLength) {
          const processed = candidates.slice(0, cursor);
          const future = candidates.slice(cursor).sort((left, right) => left - right);
          candidates = processed.concat(future);
        }
      } else if (bCanEat && !aCanEat) {
        b.cell.mass += a.cell.mass;
        consumed.add(a.cell);
        events.push({ eater_id: b.player.id, eaten_id: a.player.id, mass_gained: a.cell.mass });
        break;
      }
    }
  }

  if (consumed.size) {
    for (const player of players) {
      player.cells = ensurePlayerCells(player).filter(cell => !consumed.has(cell));
      if (player.cells.length) syncPlayerTotals(player);
      else player.eliminated = true;
    }
  }
  return events;
}


export function splitCellByVirus(player, cellId, virus, now = Date.now(), config = GAMEPLAY_CONFIG, world = { width: 2600, height: 1800 }) {
  const cells = ensurePlayerCells(player);
  const index = cells.findIndex(cell => cell.id === cellId);
  if (index < 0) return 0;
  const original = cells[index];
  if (original.mass < config.virusTriggerMass) return 0;
  const distance = Math.hypot(original.x - virus.x, original.y - virus.y);
  if (distance > cellRadius(original.mass) + (Number(virus.r) || config.virusRadius)) return 0;

  const available = config.maxCellsPerPlayer - (cells.length - 1);
  const fragmentCount = Math.min(config.virusFragments, available);
  if (fragmentCount < 2) return 0;

  cells.splice(index, 1);
  const fragmentMass = original.mass / fragmentCount;
  const mergeReadyAt = now + config.mergeDelayMs;
  const offset = cellRadius(fragmentMass) + (Number(virus.r) || config.virusRadius) * 0.55;
  for (let i = 0; i < fragmentCount; i++) {
    const angle = (Math.PI * 2 * i) / fragmentCount;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    player.cell_sequence = (Number(player.cell_sequence) || 0) + 1;
    cells.push({
      id: String(player.id) + ":virus:" + now + ":" + player.cell_sequence,
      x: Math.max(0, Math.min(world.width, original.x + dx * offset)),
      y: Math.max(0, Math.min(world.height, original.y + dy * offset)),
      mass: fragmentMass,
      color: original.color || player.color,
      vx: dx * config.splitImpulse * 0.85,
      vy: dy * config.splitImpulse * 0.85,
      merge_ready_at: mergeReadyAt
    });
  }
  syncPlayerTotals(player);
  return fragmentCount;
}

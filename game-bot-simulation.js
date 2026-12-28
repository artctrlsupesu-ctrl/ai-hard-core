import {
  GAMEPLAY_CONFIG,
  cellRadius,
  cellSpeed,
  calculateMassHungerPerSecond
} from "./game-simulation.js";

export const BOT_STRATEGIES = Object.freeze([
  "newcomer", "collector", "aggressive", "cautious",
  "tactician", "veteran", "team", "competitive"
]);

const DEFAULTS = Object.freeze({
  durationSeconds: 120,
  tickSeconds: 0.25,
  worldSize: 1800,
  botCount: 8,
  pelletCount: 96,
  pelletMassMin: 1,
  pelletMassMax: 3,
  startingMass: 20,
  seed: 1
});

function randomGenerator(seed) {
  let state = (Number(seed) >>> 0) || 1;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 4294967296;
  };
}

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function makeAgent(id, strategy, random, worldSize, startingMass) {
  return {
    id, strategy,
    x: 80 + random() * (worldSize - 160),
    y: 80 + random() * (worldSize - 160),
    mass: startingMass,
    alive: true,
    survivalSeconds: 0,
    peakMass: startingMass,
    pelletsEaten: 0,
    kills: 0,
    deaths: 0,
    boostActiveTicks: 0,
    boostActivations: 0,
    boostWasActive: false,
    boostEnergy: GAMEPLAY_CONFIG.boostEnergyMax,
    target: null
  };
}

function chooseTarget(agent, agents, pellets, random, worldSize) {
  const alive = agents.filter(other => other.alive && other.id !== agent.id);
  const threats = alive.filter(other => other.mass > agent.mass / 1.12 && distance(agent, other) < 430);
  const prey = alive.filter(other => agent.mass >= other.mass * 1.12 && distance(agent, other) < 520);
  const food = () => {
    let best = null;
    let bestScore = Infinity;
    for (let i = 0; i < 12; i++) {
      const pellet = pellets[Math.floor(random() * pellets.length)];
      const d = distance(agent, pellet);
      if (d < bestScore) { best = pellet; bestScore = d; }
    }
    return best || { x: worldSize / 2, y: worldSize / 2 };
  };

  const nearest = candidates => candidates.reduce((best, other) =>
    !best || distance(agent, other) < distance(agent, best) ? other : best, null);
  const aggressiveTargets = prey.filter(other => agent.mass >= other.mass * 1.45 && distance(agent, other) < 320);
  const cautiousTargets = prey.filter(other => agent.mass >= other.mass * 1.12 && distance(agent, other) < 500);
  const tacticalTargets = prey.filter(other => agent.mass >= other.mass * 1.28 && distance(agent, other) < 360);
  const veteranTargets = prey.filter(other => agent.mass >= other.mass * 1.35 && distance(agent, other) < 420);
  if (agent.strategy === "aggressive" && aggressiveTargets.length && random() < 0.55) {
    return nearest(aggressiveTargets);
  }
  if (agent.strategy === "cautious" && cautiousTargets.length && random() < 0.65) {
    return nearest(cautiousTargets);
  }
  if (agent.strategy === "cautious" && threats.length) {
    const threat = nearest(threats);
    return { x: agent.x + (agent.x - threat.x), y: agent.y + (agent.y - threat.y) };
  }
  if (agent.strategy === "tactician" && tacticalTargets.length && random() < 0.32) {
    return nearest(tacticalTargets);
  }
  if (agent.strategy === "veteran" && veteranTargets.length && agent.mass > 65) {
    return nearest(veteranTargets);
  }
  if (agent.strategy === "team") {
    const ally = alive.filter(other => other.strategy === "team");
    if (ally.length && random() < 0.3) return ally.reduce((best, other) =>
      !best || distance(agent, other) < distance(agent, best) ? other : best, null);
  }
  if (agent.strategy === "competitive" && agent.mass > 45 && tacticalTargets.length && random() < 0.38) {
    return nearest(tacticalTargets);
  }
  if (agent.strategy === "newcomer" && random() < 0.16) {
    return { x: random() * worldSize, y: random() * worldSize };
  }
  return food();
}

/**
 * Deterministic, model-level balance simulation.
 * It reuses production movement, radius and hunger curves, but is not a live
 * Durable Object room and must not be presented as a production-server replay.
 */
export function simulateMatch(options = {}) {
  const config = { ...DEFAULTS, ...options };
  const random = randomGenerator(config.seed);
  const agents = Array.from({ length: config.botCount }, (_, index) =>
    makeAgent(index + 1, BOT_STRATEGIES[index % BOT_STRATEGIES.length], random, config.worldSize, config.startingMass));
  const pellets = Array.from({ length: config.pelletCount }, (_, id) => ({
    id, x: random() * config.worldSize, y: random() * config.worldSize,
    mass: config.pelletMassMin + Math.floor(random() * (config.pelletMassMax - config.pelletMassMin + 1))
  }));
  const ticks = Math.ceil(config.durationSeconds / config.tickSeconds);
  const dt = config.tickSeconds;

  for (let tick = 0; tick < ticks; tick++) {
    for (const agent of agents) {
      if (!agent.alive) continue;
      agent.survivalSeconds += dt;
      agent.mass = Math.max(GAMEPLAY_CONFIG.minimumMass,
        agent.mass - calculateMassHungerPerSecond(agent.mass) * dt);
      if (!agent.target || tick % 4 === 0 || distance(agent, agent.target) < 30) {
        agent.target = chooseTarget(agent, agents, pellets, random, config.worldSize);
      }
      const dx = agent.target.x - agent.x;
      const dy = agent.target.y - agent.y;
      const length = Math.hypot(dx, dy) || 1;
      const playerTarget = agents.some(other => other === agent.target);
      const wantsBoost = playerTarget &&
        ["aggressive", "tactician", "veteran", "competitive"].includes(agent.strategy) &&
        agent.boostEnergy > 0;
      if (wantsBoost) {
        agent.boostEnergy = Math.max(0, agent.boostEnergy - GAMEPLAY_CONFIG.boostEnergyDrainPerSecond * dt);
        agent.boostActiveTicks++;
        if (!agent.boostWasActive) agent.boostActivations++;
      } else {
        agent.boostEnergy = Math.min(GAMEPLAY_CONFIG.boostEnergyMax,
          agent.boostEnergy + GAMEPLAY_CONFIG.boostEnergyRegenPerSecond * dt);
      }
      // Count a boost activation only on the rising edge, not on every active tick.
      agent.boostWasActive = wantsBoost;
      const speed = cellSpeed(agent.mass, wantsBoost);
      agent.x = clamp(agent.x + dx / length * speed * dt, 0, config.worldSize);
      agent.y = clamp(agent.y + dy / length * speed * dt, 0, config.worldSize);

      for (let p = 0; p < pellets.length; p++) {
        const pellet = pellets[p];
        if (Math.hypot(agent.x - pellet.x, agent.y - pellet.y) > cellRadius(agent.mass) + 5) continue;
        agent.mass += pellet.mass;
        agent.pelletsEaten++;
        agent.peakMass = Math.max(agent.peakMass, agent.mass);
        pellet.x = random() * config.worldSize;
        pellet.y = random() * config.worldSize;
        pellet.mass = config.pelletMassMin + Math.floor(random() * (config.pelletMassMax - config.pelletMassMin + 1));
      }
    }

    const alive = agents.filter(agent => agent.alive);
    for (let i = 0; i < alive.length; i++) {
      const a = alive[i];
      if (!a.alive) continue;
      for (let j = i + 1; j < alive.length; j++) {
        const b = alive[j];
        if (!b.alive || distance(a, b) > cellRadius(a.mass) + cellRadius(b.mass)) continue;
        const winner = a.mass >= b.mass * 1.12 ? a : b.mass >= a.mass * 1.12 ? b : null;
        if (!winner) continue;
        const loser = winner === a ? b : a;
        winner.mass += loser.mass * 0.7;
        winner.kills++;
        winner.peakMass = Math.max(winner.peakMass, winner.mass);
        loser.alive = false;
        loser.deaths++;
      }
    }
  }

  const survivors = agents.filter(agent => agent.alive);
  const winner = [...(survivors.length ? survivors : agents)].sort((a, b) => b.mass - a.mass)[0] || null;
  return {
    durationSeconds: config.durationSeconds,
    botCount: config.botCount,
    survivors: survivors.length,
    winnerStrategy: winner?.strategy ?? null,
    winnerAgentId: winner?.id ?? null,
    winnerMass: winner ? Number(winner.mass.toFixed(2)) : 0,
    agents: agents.map(agent => ({
      id: agent.id,
      strategy: agent.strategy,
      alive: agent.alive,
      survivalSeconds: Number(agent.survivalSeconds.toFixed(2)),
      finalMass: Number(agent.mass.toFixed(2)),
      peakMass: Number(agent.peakMass.toFixed(2)),
      pelletsEaten: agent.pelletsEaten,
      kills: agent.kills,
      deaths: agent.deaths,
      boostActiveTicks: agent.boostActiveTicks,
      boostActivations: agent.boostActivations
    }))
  };
}

export function runSimulationBatch({ matches = 1000, seed = 1, ...options } = {}) {
  const count = Math.max(0, Math.floor(Number(matches) || 0));
  const strategyStats = Object.fromEntries(BOT_STRATEGIES.map(strategy => [strategy, {
    matches: 0, wins: 0, survivalSeconds: 0, peakMass: 0, pelletsEaten: 0, kills: 0, deaths: 0, boostActiveTicks: 0, boostActivations: 0
  }]));
  let totalSurvivors = 0;
  for (let index = 0; index < count; index++) {
    const result = simulateMatch({ ...options, seed: (seed + index) >>> 0 });
    totalSurvivors += result.survivors;
    for (const agent of result.agents) {
      const stats = strategyStats[agent.strategy];
      stats.matches++;
      stats.wins += result.winnerAgentId === agent.id ? 1 : 0;
      stats.survivalSeconds += agent.survivalSeconds;
      stats.peakMass += agent.peakMass;
      stats.pelletsEaten += agent.pelletsEaten;
      stats.kills += agent.kills;
      stats.deaths += agent.deaths;
      stats.boostActiveTicks += agent.boostActiveTicks;
      stats.boostActivations += agent.boostActivations;
    }
  }
  for (const stats of Object.values(strategyStats)) {
    if (!stats.matches) continue;
    stats.winRate = Number((stats.wins / stats.matches).toFixed(4));
    stats.averageSurvivalSeconds = Number((stats.survivalSeconds / stats.matches).toFixed(2));
    stats.averagePeakMass = Number((stats.peakMass / stats.matches).toFixed(2));
    stats.averagePelletsEaten = Number((stats.pelletsEaten / stats.matches).toFixed(2));
    stats.averageKills = Number((stats.kills / stats.matches).toFixed(3));
    stats.deathRate = Number((stats.deaths / stats.matches).toFixed(4));
    stats.averageBoostActivations = Number((stats.boostActivations / stats.matches).toFixed(2));
    stats.averageBoostActiveTicks = Number((stats.boostActiveTicks / stats.matches).toFixed(2));
  }
  return {
    matches: count,
    seed,
    averageSurvivors: count ? Number((totalSurvivors / count).toFixed(3)) : 0,
    strategies: strategyStats,
    model: "deterministic-balance-sandbox-v1",
    productionReplay: false,
    winnerAccounting: "unique-agent-id-v1"
  };
}

/**
 * Runs a balanced scenario matrix instead of repeatedly testing one arena setup.
 * The default matrix executes 1,000 matches across five distinct configurations.
 */
export function runSimulationMatrix({ matchesPerScenario = 200, seed = 1, durationSeconds = 30, tickSeconds = 0.5 } = {}) {
  // Production currently targets 50 pellets on every map size. Keep that
  // exact field in baseline/crowded/expanded scenarios; sparse and dense runs
  // are deliberate sensitivity tests around the production value.
  const scenarios = [
    { id: "baseline", worldSize: 500, botCount: 8, pelletCount: 50 },
    { id: "sparse-food", worldSize: 500, botCount: 8, pelletCount: 25 },
    { id: "dense-food", worldSize: 500, botCount: 8, pelletCount: 75 },
    { id: "crowded-arena", worldSize: 500, botCount: 16, pelletCount: 50 },
    { id: "expanded-fixed-food", worldSize: 1200, botCount: 8, pelletCount: 50 }
  ];
  const matches = Math.max(0, Math.floor(Number(matchesPerScenario) || 0));
  const results = scenarios.map((scenario, index) => ({
    ...scenario,
    report: runSimulationBatch({
      matches,
      seed: (Number(seed) + index * 1000003) >>> 0,
      durationSeconds,
      tickSeconds,
      worldSize: scenario.worldSize,
      botCount: scenario.botCount,
      pelletCount: scenario.pelletCount
    })
  }));
  return {
    totalMatches: results.reduce((sum, scenario) => sum + scenario.report.matches, 0),
    matchesPerScenario: matches,
    seed,
    scenarios: results,
    model: "deterministic-balance-sandbox-v1",
    productionReplay: false
  };
}

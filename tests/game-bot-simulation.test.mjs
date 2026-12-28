import test from "node:test";
import assert from "node:assert/strict";
import { BOT_STRATEGIES, simulateMatch, runSimulationBatch, runSimulationMatrix } from "../game-bot-simulation.js";

test("balance sandbox is deterministic for a fixed seed and exposes match telemetry", () => {
  const options = { seed: 741, durationSeconds: 20, tickSeconds: 0.5, pelletCount: 24, botCount: 8 };
  const first = simulateMatch(options);
  const second = simulateMatch(options);
  assert.deepEqual(first, second);
  assert.equal(first.agents.length, 8);
  assert.ok(first.agents.some(agent => agent.id === first.winnerAgentId));
  assert.ok(first.agents.every(agent => agent.survivalSeconds >= 0));
  assert.ok(first.agents.every(agent => agent.peakMass >= 20));
  assert.ok(first.agents.every(agent => Number.isFinite(agent.finalMass)));
});

test("balance sandbox includes all eight distinct behavioral profiles", () => {
  const result = simulateMatch({ seed: 9, durationSeconds: 10, tickSeconds: 0.5, pelletCount: 12, botCount: 8 });
  assert.deepEqual(result.agents.map(agent => agent.strategy), BOT_STRATEGIES);
  assert.equal(result.productionReplay, undefined);
});

test("1000 repeatable bot matches produce per-strategy balance statistics", () => {
  const report = runSimulationBatch({
    matches: 1000,
    seed: 20261226,
    durationSeconds: 30,
    tickSeconds: 0.5,
    worldSize: 1200,
    botCount: 8,
    pelletCount: 24
  });
  console.log("ASTERION_BALANCE_SIMULATION_REPORT=" + JSON.stringify(report));
  assert.equal(report.matches, 1000);
  assert.equal(report.model, "deterministic-balance-sandbox-v1");
  assert.equal(report.productionReplay, false);
  assert.ok(report.averageSurvivors >= 0 && report.averageSurvivors <= 8);
  let observedContinuousBoost = false;
  for (const strategy of BOT_STRATEGIES) {
    const stats = report.strategies[strategy];
    assert.equal(stats.matches, 1000);
    assert.ok(stats.winRate >= 0 && stats.winRate <= 1);
    assert.ok(stats.averageSurvivalSeconds >= 0);
    assert.ok(stats.averagePeakMass >= 20);
    assert.ok(stats.averagePelletsEaten >= 0);
    assert.ok(stats.averageKills >= 0);
    assert.ok(stats.deathRate >= 0 && stats.deathRate <= 1);
    assert.ok(stats.averageBoostActivations >= 0);
    assert.ok(stats.averageBoostActiveTicks >= stats.averageBoostActivations);
    assert.ok(stats.averageBoostActivations <= stats.averageBoostActiveTicks);
    if (stats.averageBoostActiveTicks > stats.averageBoostActivations) observedContinuousBoost = true;
  }
  assert.equal(observedContinuousBoost, true, "a sustained boost must count one activation across multiple active ticks");
});


test("larger matches count exactly one winning agent even when strategies repeat", () => {
  const report = runSimulationBatch({
    matches: 40,
    seed: 20261227,
    durationSeconds: 12,
    tickSeconds: 0.5,
    worldSize: 1200,
    botCount: 16,
    pelletCount: 24
  });
  const totalWins = Object.values(report.strategies).reduce((sum, stats) => sum + stats.wins, 0);
  assert.equal(totalWins, 40);
  assert.equal(report.winnerAccounting, "unique-agent-id-v1");
});


test("1000-match balance matrix covers five distinct arena configurations", () => {
  const matrix = runSimulationMatrix({ seed: 20261228 });
  console.log("ASTERION_BALANCE_MATRIX_REPORT=" + JSON.stringify(matrix));
  assert.equal(matrix.totalMatches, 1000);
  assert.equal(matrix.scenarios.length, 5);
  assert.deepEqual(matrix.scenarios.map(scenario => scenario.id), [
    "baseline", "sparse-food", "dense-food", "crowded-arena", "expanded-fixed-food"
  ]);
  assert.deepEqual(matrix.scenarios.map(({ id, worldSize, botCount, pelletCount }) =>
    ({ id, worldSize, botCount, pelletCount })), [
    { id: "baseline", worldSize: 500, botCount: 8, pelletCount: 50 },
    { id: "sparse-food", worldSize: 500, botCount: 8, pelletCount: 25 },
    { id: "dense-food", worldSize: 500, botCount: 8, pelletCount: 75 },
    { id: "crowded-arena", worldSize: 500, botCount: 16, pelletCount: 50 },
    { id: "expanded-fixed-food", worldSize: 1200, botCount: 8, pelletCount: 50 }
  ]);
  for (const scenario of matrix.scenarios) {
    assert.equal(scenario.report.matches, 200);
    assert.equal(scenario.report.productionReplay, false);
    const wins = Object.values(scenario.report.strategies).reduce((sum, stats) => sum + stats.wins, 0);
    assert.equal(wins, 200);
  }
});

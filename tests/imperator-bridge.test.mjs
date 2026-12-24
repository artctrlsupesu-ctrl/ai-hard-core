import test from "node:test";
import assert from "node:assert/strict";
import { decodeContent, encodeContent, makeReport } from "../imperator-bridge.js";

test("Imperator bridge preserves Ukrainian UTF-8 content through GitHub base64", () => {
  const source = "Завдання для Імператора: перевір ASTERION 🚀";
  assert.equal(decodeContent(encodeContent(source)), source);
});

test("Imperator bridge report includes source identity and execution evidence", () => {
  const report = makeReport("imperator/inbox/check.md", "abcdef1234567890", {
    answer: "Перевірку завершено.",
    tool_calls_made: 3,
    agent_runs_made: 2,
    tool_execution_status: "tools_executed",
    external_actions_performed: true
  });
  assert.match(report, /imperator\/inbox\/check\.md/);
  assert.match(report, /abcdef1234567890/);
  assert.match(report, /Інструментальні виклики: 3/);
  assert.match(report, /Запуски агентів: 2/);
  assert.match(report, /Зовнішні дії: true/);
  assert.match(report, /Перевірку завершено\./);
});

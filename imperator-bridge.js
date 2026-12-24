const REPOSITORY = "artctrlsupesu-ctrl/ai-hard-core";
const BRANCH = "feat/asterion-live-arena";
const WORKER_URL = "https://ai-hard-core.artctrlsupesu.workers.dev";
const OWNER_LOGIN = "artctrlsupesu-ctrl";
const API = "https://api.github.com";

function githubHeaders(env, jsonBody = false) {
  return {
    Accept: "application/vnd.github+json",
    Authorization: "Bearer " + env.GITHUB_TOKEN,
    "User-Agent": "AI-HARD-CORE-Imperator-Cron-Bridge",
    "X-GitHub-Api-Version": "2022-11-28",
    ...(jsonBody ? { "Content-Type": "application/json" } : {})
  };
}

async function githubRequest(env, path, method = "GET", body = null) {
  const response = await fetch(API + path, {
    method,
    headers: githubHeaders(env, body !== null),
    ...(body !== null ? { body: JSON.stringify(body) } : {})
  });
  let data = null;
  try { data = await response.json(); } catch {}
  if (!response.ok) {
    const message = typeof data?.message === "string"
      ? data.message.slice(0, 240)
      : "GitHub API request failed.";
    throw new Error("GitHub HTTP " + response.status + ": " + message);
  }
  return data;
}

export function decodeContent(encoded) {
  const binary = atob(String(encoded || "").replace(/\\s/g, ""));
  const bytes = Uint8Array.from(binary, character => character.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export function encodeContent(value) {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (let index = 0; index < bytes.length; index++) {
    binary += String.fromCharCode(bytes[index]);
  }
  return btoa(binary);
}

async function listInbox(env) {
  const path = "/repos/" + REPOSITORY + "/contents/imperator/inbox?ref=" + encodeURIComponent(BRANCH);
  const files = await githubRequest(env, path);
  return Array.isArray(files)
    ? files.filter(file => file.type === "file" && file.name.endsWith(".md"))
    : [];
}

async function getFile(env, path) {
  const encodedPath = path.split("/").map(encodeURIComponent).join("/");
  return githubRequest(env, "/repos/" + REPOSITORY + "/contents/" + encodedPath +
    "?ref=" + encodeURIComponent(BRANCH));
}

async function isOwnerAuthored(env, path) {
  const query = new URLSearchParams({ path, sha: BRANCH, per_page: "1" });
  const commits = await githubRequest(env,
    "/repos/" + REPOSITORY + "/commits?" + query.toString());
  if (!Array.isArray(commits) || commits.length === 0) return false;
  const latest = commits[0];
  return latest.author?.login === OWNER_LOGIN ||
    latest.committer?.login === OWNER_LOGIN;
}

async function ensureBridgeState(db) {
  await db.prepare(`CREATE TABLE IF NOT EXISTS ImperatorBridgeInbox (
    path TEXT PRIMARY KEY,
    blob_sha TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    attempts INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    last_error TEXT
  )`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS ImperatorBridgeMeta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS ImperatorBridgeControl (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    lease_until INTEGER NOT NULL DEFAULT 0
  )`).run();
  await db.prepare("INSERT OR IGNORE INTO ImperatorBridgeControl (id, lease_until) VALUES (1, 0)").run();
}

async function claimLease(db) {
  const now = Math.floor(Date.now() / 1000);
  const result = await db.prepare(
    "UPDATE ImperatorBridgeControl SET lease_until = ? WHERE id = 1 AND lease_until < ?"
  ).bind(now + 55, now).run();
  return Number(result?.meta?.changes || 0) === 1;
}

async function writeOutbox(env, path, content) {
  const encodedPath = path.split("/").map(encodeURIComponent).join("/");
  const url = "/repos/" + REPOSITORY + "/contents/" + encodedPath;
  let existing = null;
  try {
    existing = await githubRequest(env, url + "?ref=" + encodeURIComponent(BRANCH));
  } catch (error) {
    if (!String(error.message).includes("GitHub HTTP 404")) throw error;
  }
  return githubRequest(env, url, "PUT", {
    message: "imperator: return " + path.split("/").pop().replace(/\\.md$/i, ""),
    content: encodeContent(content),
    branch: BRANCH,
    ...(existing?.sha ? { sha: existing.sha } : {})
  });
}

export function makeReport(taskPath, sourceSha, result) {
  const answer = typeof result?.answer === "string" && result.answer.trim()
    ? result.answer.trim()
    : "Імператор не повернув текстової відповіді.";
  return [
    "# Звіт Імператора",
    "",
    "- Завдання: `" + taskPath + "`",
    "- SHA завдання: `" + sourceSha + "`",
    "- Інструментальні виклики: " + Number(result?.tool_calls_made || 0),
    "- Запуски агентів: " + Number(result?.agent_runs_made || 0),
    "- Статус інструментів: `" + String(result?.tool_execution_status || "unknown") + "`",
    "- Зовнішні дії: " + String(result?.external_actions_performed === true),
    "- Оброблено: " + new Date().toISOString(),
    "",
    "## Відповідь",
    "",
    answer,
    ""
  ].join("\n");
}

async function markTask(db, path, status, error = null) {
  await db.prepare(`UPDATE ImperatorBridgeInbox
    SET status = ?, last_error = ?, updated_at = CURRENT_TIMESTAMP
    WHERE path = ?`).bind(status, error ? String(error).slice(0, 500) : null, path).run();
}

async function initializeBaseline(db, files) {
  const baseline = await db.prepare(
    "SELECT value FROM ImperatorBridgeMeta WHERE key = 'baseline_initialized'"
  ).first();
  if (baseline) return false;
  const statements = files.map(file => db.prepare(`
    INSERT OR IGNORE INTO ImperatorBridgeInbox (path, blob_sha, status)
    VALUES (?, ?, 'seen_before_bridge')
  `).bind(file.path, file.sha));
  if (statements.length) await db.batch(statements);
  await db.prepare(`
    INSERT INTO ImperatorBridgeMeta (key, value) VALUES ('baseline_initialized', ?)
  `).bind(new Date().toISOString()).run();
  console.log("Imperator bridge baseline initialized; existing inbox files were left untouched:", files.length);
  return true;
}

async function queueNewFiles(db, files) {
  for (const file of files) {
    await db.prepare(`
      INSERT INTO ImperatorBridgeInbox (path, blob_sha, status, attempts)
      VALUES (?, ?, 'pending', 0)
      ON CONFLICT(path) DO UPDATE SET
        blob_sha = excluded.blob_sha,
        status = 'pending',
        attempts = 0,
        last_error = NULL,
        updated_at = CURRENT_TIMESTAMP
      WHERE ImperatorBridgeInbox.blob_sha <> excluded.blob_sha
    `).bind(file.path, file.sha).run();
  }
}

async function processOneTask(env, db, task) {
  if (!await isOwnerAuthored(env, task.path)) {
    await markTask(db, task.path, "ignored_not_owner");
    return;
  }

  const source = await getFile(env, task.path);
  if (source.sha !== task.blob_sha) throw new Error("Inbox file changed while the task was being read.");
  const markdown = decodeContent(source.content);
  if (!markdown.trim() || markdown.length > 3800) {
    throw new Error("Task is empty or exceeds the 3900-character bridge limit.");
  }

  const response = await fetch(WORKER_URL + "/chat", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + env.CORE_ACCESS_KEY,
      "X-Imperator-GitHub-Token": env.GITHUB_TOKEN,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      message: "Завдання з репозиторію. Файл: " + task.path +
        ". Commit SHA файлу: " + task.blob_sha + "\n\n" + markdown
    })
  });

  let result = null;
  try { result = await response.json(); } catch {}
  if (!response.ok || result?.success !== true) {
    throw new Error("Imperator Worker HTTP " + response.status + ": " +
      String(result?.error || "No successful response").slice(0, 300));
  }

  const shortName = task.path.split("/").pop().replace(/\\.md$/i, "");
  const reportPath = "imperator/outbox/" + shortName + "-" + task.blob_sha.slice(0, 8) + ".md";
  const report = makeReport(task.path, task.blob_sha, result);
  await writeOutbox(env, reportPath, report);
  await markTask(db, task.path, "completed");
  console.log("Imperator bridge completed:", task.path, reportPath);
}

export async function processImperatorInbox(env) {
  const db = env.Allcore_Baza_dannih;
  if (!db || !env.GITHUB_TOKEN || !env.CORE_ACCESS_KEY) {
    console.error("Imperator bridge is not configured: D1, GITHUB_TOKEN and CORE_ACCESS_KEY are required.");
    return;
  }

  await ensureBridgeState(db);
  if (!await claimLease(db)) {
    console.log("Imperator bridge skipped: another scheduled run holds the lease.");
    return;
  }

  try {
    const files = await listInbox(env);
    if (await initializeBaseline(db, files)) return;
    await db.prepare("UPDATE ImperatorBridgeInbox SET status = 'failed', last_error = 'Recovered stale processing lease' WHERE status = 'processing' AND updated_at < datetime('now', '-3 minutes')").run();
    await queueNewFiles(db, files);

    const task = await db.prepare(`
      SELECT path, blob_sha, attempts
      FROM ImperatorBridgeInbox
      WHERE status IN ('pending', 'failed') AND attempts < 3
      ORDER BY updated_at ASC, path ASC
      LIMIT 1
    `).first();

    if (!task) return;
    const attempt = Number(task.attempts || 0) + 1;
    await db.prepare(`
      UPDATE ImperatorBridgeInbox
      SET status = 'processing', attempts = ?, updated_at = CURRENT_TIMESTAMP
      WHERE path = ?
    `).bind(attempt, task.path).run();

    try {
      await processOneTask(env, db, task);
    } catch (error) {
      await markTask(db, task.path, "failed", error?.message || error);
      console.error("Imperator bridge task failed:", task.path, error?.message || error);
    }
  } finally {
    await db.prepare("UPDATE ImperatorBridgeControl SET lease_until = 0 WHERE id = 1").run();
  }
}

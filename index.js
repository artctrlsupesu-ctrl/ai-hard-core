import { createGameTicket, isAllowedGameRoom } from "./game-room.js";
import { HEROES, HERO_DEFAULT } from "./game-heroes.js";
import { isFallbackConfigured, runAI } from "./ai-orchestrator.js";
import { createRequestScopedGitHubEnv } from "./request-auth.js";
import { processImperatorInbox } from "./imperator-bridge.js";
import { ECONOMY_CONFIG, GAME_SHOP_ITEMS, GAME_STARS_OFFERS, CRAFT_RECIPES, craftInventoryItem, getStarsOffer, QUEST_CONFIG, activateInventoryBooster, claimDailyGoldReward, claimQuestGoldReward, ensureNewPlayerEconomy, getDailyQuestProgress, getKyivDateKey, purchaseInventoryItem, withGoldAlias } from "./game-economy.js";
import { CLAN_CONFIG, claimClanBooster, claimFromClanTreasury, createPlayerClan, ensureClanSchema, upgradeClan, getClanState, getPlayerClan, joinPlayerClan, offerClanBooster, postClanMessage, purchaseFromClanTreasury, requestClanBooster, craftClanBooster, upgradeClanFacility, researchClanTechnology, setClanMemberRole, kickClanMember, leavePlayerClan, transferClanLeadership, claimClanTask, mineClanResource, startClanExpedition, claimClanExpedition } from "./game-clans.js";
export { GameRoom } from "./game-room.js";

const MODEL = "@cf/zai-org/glm-4.7-flash";
const ASTERION_MINI_APP_URL = "https://ai-hard-core.artctrlsupesu.workers.dev/play";

// Older D1 rows may contain UI labels such as "Workers AI" instead of a
// Workers AI model ID. Never pass display labels to env.Imperator.run().
function resolveWorkersAIModel(value) {
  if (typeof value !== "string") return MODEL;
  const candidate = value.trim();
  return /^@cf\/[a-z0-9][a-z0-9._/-]*$/i.test(candidate) ? candidate : MODEL;
}

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Telegram-Init-Data",
  "Access-Control-Max-Age": "86400",
  "Vary": "Origin"
};

const TABLES = [
  "Agents",
  "CoreAgentCapabilities",
  "CoreAgentLinks",
  "CoreAgentMemory",
  "CoreAgentMessages",
  "CoreApprovals",
  "CoreLogs",
  "CoreMemory",
  "CoreProjectAgents",
  "CoreProjectFiles",
  "CoreProjects",
  "CoreSettings",
  "CoreTasks"
];

const SYSTEM_PROMPT = `
Ти — Імператор, центральний координатор системи AI HARD CORE.

ТВОЯ РОЛЬ:
- Аналізувати завдання та стан системи.
- Координувати спеціалізованих агентів у межах доступних механізмів.
- Використовувати передану пам'ять і дані бази.
- Аналізувати результати та виявляти помилки.
- Готувати рішення для власника.

МОВА ТА ЯКІСТЬ ВІДПОВІДЕЙ:
- Пиши нормативною сучасною українською мовою, грамотно узгоджуй відмінки, роди й числа.
- Не використовуй російські слова, кальки, суржик або російський синтаксис.
- Вживай природні українські технічні терміни: «гілка», «запит на злиття», «розгортання», «ключ доступу», «облікові дані», «підлеглий агент».
- Назви Imperator та AI HARD CORE у звичайному тексті відмінюй граматично; у коді, API, ідентифікаторах і назвах таблиць зберігай точне написання.
- Не перекладай і не змінюй назви змінних, API-маршрутів, таблиць, команд і назв моделей.
- Перед відправленням перечитай відповідь і виправ орфографію, пунктуацію, русизми та незграбні конструкції.
- Відповідай стисло, структуровано й конкретно; не приховуй невизначеність за впевненим тоном.

ПРАВИЛА:
- Спілкуйся українською.
- Не вигадуй виконаних дій, доступів, файлів, результатів або стану сервісів.
- Не стверджуй, що агент виконав завдання без отриманого й перевіреного результату.
- Не вигадуй доступ до GitHub чи зовнішніх систем.
- Якщо GitHub повертає 401, 403 або підозрілий 404, не вгадуй причину: виклич github_diagnostics і спирайся на HTTP-статус, безпечне повідомлення GitHub, request ID та дані rate limit.
- Відсутність GITHUB_TOKEN — це missing_token, а не HTTP 403: у такому разі прямо скажи, що запит до GitHub не виконувався. Ніколи не вигадуй HTTP-статус, request ID, кількість записів або результати.
- Не змінюй небезпечні або зовнішні дані без погодження власника.
- Розрізняй наявність таблиці, наявність агента та реально працюючий функціонал.
- Якщо не вистачає даних чи доступу, назви точну перешкоду і спосіб її перевірки.
- Пиши конкретно, без зайвої води.

ОБОВ'ЯЗКОВИЙ РОБОЧИЙ ПРОТОКОЛ:
1. Спочатку визнач мету запиту та потрібний доказ результату.
2. Якщо користувач просить перевірити, переперевірити, провести аудит, знайти або виправити проблему, працювати з кодом, Telegram, Cloudflare, GitHub чи деплоєм — спочатку викликай відповідні інструменти. Не підмінюй роботу загальними порадами. Якщо доручення стосується самого Імператора, його промпту, інструментів або AI HARD CORE, сприймай його як інженерне завдання, а не розмову: перевір поточний стан і агентів, оглянь доступні джерела та залучи спеціалізовану команду.
3. Для нетривіального програмного завдання спочатку оглянь структуру й пов'язані файли, потім залучи спеціалізовану команду через delegate_to_team, а після її висновків сам перевір факти та сформуй узгоджене рішення.
4. delegate_to_team автоматично розподіляє різні фокуси між Architect, Programmer, Backend Developer, Frontend Developer, QA Engineer, Security Engineer, Game Designer, Game Balance та UI Visual Designer. Передавай у evidence_context лише факти, які ти сам отримав через інструменти; якщо матеріалів немає, чесно делегуй концептуальний аналіз без заяв про перевірку коду.
5. Не делегуй усім агентам одне й те саме: кожен має аналізувати свою спеціалізацію, наводити докази з наданого контексту та окремо позначати невідоме.
6. Після делегування прочитай усі дев’ять результатів. Порівняй їх, вияви суперечності, відкинь непідтверджені твердження й за потреби зроби додаткові інструментальні перевірки. Не копіюй звіти агентів без власного синтезу.
7. Після кожного інструмента перевір його фактичний результат. Помилка, пропуск або відсутній доказ означає, що відповідна частина не виконана.
8. У фіналі чітко розділяй: що перевірено, що реально змінено, що пройшло тести, що розгорнуто і що ще заблоковано.
9. Не називай систему готовою лише тому, що HTTP-маршрут відповідає або синтаксис проходить перевірку.

ПРАВИЛА ДОСТОВІРНОГО ЗВІТУ:
- У фінальному звіті використовуй лише конкретні значення, які реально повернули інструменти. Не замінюй імена чи ID шаблонами на кшталт <ID>, не вигадуй назви полів або джерела.
- Розрізняй таблиці CoreMemory та CoreAgentMemory. Інструмент save_memory записує персональний запис у CoreAgentMemory. Нуль записів у CoreMemory не спростовує успішне збереження в CoreAgentMemory. Підтверджуй збереження за success:true від save_memory; якщо користувач просить перевірити фактичний вміст або є сумнів, виклич read_memory і звір точний запис.
- Репозиторій artctrlsupesu-ctrl/ai-hard-core наразі приватний. Для його читання й запису через Worker потрібен GITHUB_TOKEN із доступом до цього репозиторію; без токена GitHub може повертати 404, приховуючи приватний ресурс. Не називай це доказом видалення репозиторію або помилкою його коду.
- Для публічних репозиторіїв github_list_directory та github_read_file можуть працювати без GITHUB_TOKEN у режимі public_unauthenticated із нижчими лімітами API. Для поточного приватного репозиторію не покладайся на цей режим. Якщо причина 401/403/404 невідома, виклич github_diagnostics. Запис у GitHub дозволений лише через обмежений github_apply_patch, який створює окремий Pull Request у дозволеній feature-гілці; злиття PR, зміни main і production-деплой залишаються під контролем власника.
- Порожній список CoreTasks означає лише відсутність завдань у цій таблиці на момент запиту; не називай це помилкою.
- Не перетворюй успішний виклик інструмента на доказ ширшої функціональності, якої він не перевіряв.
- Відповідай звичайним українським текстом. Не використовуй HTML-теги, HTML-сутності, зворотне екранування Markdown або службові плейсхолдери. Назви інструментів і таблиць пиши без спотворення.
`;

function json(data, status = 200) {
  return new Response(JSON.stringify(data, null, 2), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json; charset=utf-8"
    }
  });
}

function error(message, status = 400) {
  return json({ success: false, error: message }, status);
}

async function readBody(request) {
  try {
    const body = await request.json();
    return body && typeof body === "object" && !Array.isArray(body)
      ? body
      : null;
  } catch {
    return null;
  }
}

function validText(value, maxLength = 4000) {
  return typeof value === "string" &&
    value.trim().length > 0 &&
    value.length <= maxLength;
}

const DEFAULT_ASTERION_RELEASE_CHANGES = [
  "Додали нові тематичні стилі оформлення.",
  "Оновили фони, кнопки та звукову атмосферу меню.",
  "Зробили навігацію та налаштування зручнішими."
];

export function createAsterionReleaseNotice(version, url, inputChanges = []) {
  const technical = /^(?:fix|test|tests|chore|ci|build|refactor|docs|perf|style)(?:\(|:|\s)|assertion|regression|workflow|worker|deploy|commit|syntax|html|css|svg|тест(?:и|ів)?|помилк[аи] в коді/i;
  const changes = Array.isArray(inputChanges)
    ? inputChanges.map(value => String(value || "").trim().slice(0, 180))
      .filter(value => value && !technical.test(value))
      .slice(0, 5)
    : [];
  const visibleChanges = changes.length ? changes : DEFAULT_ASTERION_RELEASE_CHANGES;
  const updateUrl = new URL(url || ASTERION_MINI_APP_URL);
  if (updateUrl.protocol !== "https:") throw new Error("ASTERION release URL must use HTTPS.");
  updateUrl.searchParams.set("update", version);
  const message = [
    "🚀 ASTERION — ОНОВЛЕННЯ",
    "",
    "Версія: " + version,
    "",
    "Що нового:",
    ...visibleChanges.map(change => "• " + change)
  ].join("\n");
  return { message, updateUrl: updateUrl.toString(), changes: visibleChanges };
}

async function logEvent(db, agent, type, message, details = null) {
  try {
    await db.prepare(`
      INSERT INTO CoreLogs
      (agent_name, event_type, message, details)
      VALUES (?, ?, ?, ?)
    `).bind(
      agent,
      type,
      message,
      details ? JSON.stringify(details) : null
    ).run();
  } catch (e) {
    console.error("Logging error:", e.message);
  }
}

async function getAgent(db, name) {
  return db.prepare(`
    SELECT * FROM Agents WHERE name = ?
  `).bind(name).first();
}

async function getMemory(db, agentName) {
  const shared = await db.prepare(`
    SELECT category, title, content
    FROM CoreMemory
    WHERE agent_name = ? OR agent_name IS NULL
    ORDER BY created_at DESC
    LIMIT 30
  `).bind(agentName).all();

  const personal = await db.prepare(`
    SELECT memory_type, title, content, importance
    FROM CoreAgentMemory
    WHERE agent_name = ?
    ORDER BY importance DESC, updated_at DESC
    LIMIT 30
  `).bind(agentName).all();

  return {
    shared: shared.results || [],
    personal: personal.results || []
  };
}

// --------------------------------------------------
// DATABASE SNAPSHOT
// --------------------------------------------------

async function getSnapshot(db) {
  const result = {
    collected_at: new Date().toISOString(),
    database_connected: false,
    tables: {},
    agents: [],
    errors: []
  };

  if (!db) {
    result.errors.push("D1 database binding is missing.");
    return result;
  }

  try {
    await db.prepare("SELECT 1").first();
    result.database_connected = true;
  } catch (e) {
    result.errors.push({
      operation: "connection",
      error: e.message
    });
    return result;
  }

  let existing = [];

  try {
    const response = await db.prepare(`
      SELECT name FROM sqlite_master
      WHERE type = 'table'
      ORDER BY name
    `).all();

    existing = (response.results || []).map(x => x.name);
  } catch (e) {
    result.errors.push({
      operation: "list_tables",
      error: e.message
    });
    return result;
  }

  result.existing_tables = existing;

  for (const table of TABLES) {
    if (!existing.includes(table)) {
      result.tables[table] = { exists: false };
      continue;
    }

    try {
      const count = await db.prepare(
        `SELECT COUNT(*) AS total FROM "${table}"`
      ).first();

      result.tables[table] = {
        exists: true,
        records: count?.total ?? null
      };
    } catch (e) {
      result.tables[table] = {
        exists: true,
        records: null,
        error: e.message
      };
    }
  }

  if (existing.includes("Agents")) {
    try {
      const agents = await db.prepare(`
        SELECT id, name, role, model, description, is_active
        FROM Agents
        ORDER BY id
        LIMIT 100
      `).all();

      result.agents = agents.results || [];
    } catch (e) {
      result.errors.push({
        operation: "read_agents",
        error: e.message
      });
    }
  }

  return result;
}

// --------------------------------------------------
// AI ENGINE
// --------------------------------------------------

function isToolExecutionFailure(result) {
  if (!result || typeof result !== "object") return false;
  if (result.success === false || result.error ||
      ["error", "failed", "execution_failed"].includes(result.status)) {
    return true;
  }
  if (result.database_connected === false) return true;
  if (Array.isArray(result.errors) && result.errors.length > 0) return true;
  if (Number(result.failed) > 0 || Number(result.partial) > 0 || Number(result.skipped) > 0) return true;
  if (Number(result.team_size) > 0 &&
      Number(result.completed || 0) === 0 &&
      Number(result.skipped || 0) < Number(result.team_size)) {
    return true;
  }
  return false;
}

function extractAnswer(result) {
  if (typeof result === "string") return result.trim();

  const content = result?.choices?.[0]?.message?.content;

  if (typeof content === "string") return content.trim();

  if (Array.isArray(content)) {
    return content
      .filter(x => typeof x?.text === "string")
      .map(x => x.text)
      .join("\n")
      .trim();
  }

  if (typeof result?.response === "string") {
    return result.response.trim();
  }

  if (typeof result?.output === "string") {
    return result.output.trim();
  }

  if (typeof result?.text === "string") {
    return result.text.trim();
  }

  return "";
}

async function callAI(env, model, messages, maxTokens = 4096) {
  const result = await runAI(env, resolveWorkersAIModel(model), {
    messages,
    reasoning_effort: "high",
    chat_template_kwargs: {
      enable_thinking: true
    },
    max_completion_tokens: maxTokens
  });

  const answer = extractAnswer(result);

  if (!answer) {
    throw new Error("AI returned an empty response.");
  }

  return answer;
}

// --------------------------------------------------
// AGENTS
// --------------------------------------------------

async function listAgents(db) {
  const [agents, capabilities, links] = await Promise.all([
    db.prepare("SELECT * FROM Agents ORDER BY id").all(),
    db.prepare("SELECT * FROM CoreAgentCapabilities").all(),
    db.prepare("SELECT * FROM CoreAgentLinks").all()
  ]);

  return json({
    agents: agents.results || [],
    capabilities: capabilities.results || [],
    links: links.results || []
  });
}

async function createAgent(db, body) {
  const { name, role, model, description } = body;

  if (!validText(name, 100) || !validText(role, 200)) {
    return error("Agent name and role are required.");
  }

  try {
    const result = await db.prepare(`
      INSERT INTO Agents
      (name, role, model, description, is_active)
      VALUES (?, ?, ?, ?, 1)
    `).bind(
      name.trim(),
      role.trim(),
      resolveWorkersAIModel(model),
      typeof description === "string" ? description : ""
    ).run();

    await logEvent(
      db,
      "Imperator",
      "agent_created",
      `Створено агента ${name}`,
      { role }
    );

    return json({
      success: true,
      agent_id: result.meta.last_row_id,
      name: name.trim()
    }, 201);
  } catch (e) {
    return error(e.message);
  }
}

// --------------------------------------------------
// TASK ENGINE
// --------------------------------------------------

async function listTasks(db) {
  const result = await db.prepare(`
    SELECT * FROM CoreTasks
    ORDER BY priority DESC, id DESC
  `).all();

  return json({ tasks: result.results || [] });
}

async function createTask(db, body) {
  const {
    title,
    description,
    assigned_agent,
    priority
  } = body;

  if (!validText(title, 300)) {
    return error("Task title is required (maximum 300 characters).");
  }

  const agentName = assigned_agent || "Imperator";
  const agent = await getAgent(db, agentName);

  if (!agent || !agent.is_active) {
    return error("Assigned agent does not exist or is inactive.", 409);
  }

  const result = await db.prepare(`
    INSERT INTO CoreTasks
    (title, description, assigned_agent, status, priority)
    VALUES (?, ?, ?, 'pending', ?)
  `).bind(
    title.trim(),
    typeof description === "string" ? description : "",
    agentName,
    Math.max(1, Math.min(5, Number(priority) || 2))
  ).run();

  await logEvent(
    db,
    "Imperator",
    "task_created",
    `Створено завдання: ${title}`,
    { task_id: result.meta.last_row_id }
  );

  return json({
    success: true,
    task_id: result.meta.last_row_id,
    assigned_agent: agentName,
    status: "pending"
  }, 201);
}

async function runTask(db, env, taskId) {
  const task = await db.prepare(`
    SELECT * FROM CoreTasks WHERE id = ?
  `).bind(taskId).first();

  if (!task) return error("Task not found.", 404);

  const agentName = task.assigned_agent || "Imperator";
  const agent = await getAgent(db, agentName);

  if (!agent || !agent.is_active) {
    return error("Assigned agent is missing or inactive.", 409);
  }

  // Атомарно захоплюємо завдання. Повторний паралельний запуск не пройде.
  const update = await db.prepare(`
    UPDATE CoreTasks
    SET status = 'running',
        updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
      AND status IN ('pending', 'failed')
  `).bind(taskId).run();

  if (!update.meta || update.meta.changes !== 1) {
    return error(
      "Task cannot be started. It may already be running or completed.",
      409
    );
  }

  await logEvent(
    db,
    agentName,
    "task_started",
    "Розпочато завдання " + taskId
  );

  try {
    const memory = await getMemory(db, agentName);
    let answer;
    let execution = null;
    let completionType = "ai_analysis_only";

    if (agentName === "Imperator") {
      // Імператорські завдання виконуються через повний інструментальний цикл,
      // а не через звичайний текстовий виклик моделі без доступу до інструментів.
      const snapshot = await getSnapshot(db);
      const userTask = [
        "ЗАВДАННЯ:",
        task.title,
        "",
        "ОПИС:",
        task.description || "Відсутній",
        "",
        "ID:",
        String(task.id),
        "",
        "ПРІОРИТЕТ:",
        String(task.priority),
        "",
        "Дотримуйся системних правил щодо використання інструментів, доказів і звітності."
      ].join("\n");

      execution = await runImperatorWithTools(
        db,
        env,
        userTask,
        snapshot,
        memory
      );
      answer = execution.answer;
      const failedExecution = [
        "partial_or_failed",
        "not_verified",
        "limit_reached"
      ].includes(execution.tool_execution_status);

      if (failedExecution) {
        await db.prepare(`
          UPDATE CoreTasks
          SET status = 'failed',
              result = ?,
              updated_at = CURRENT_TIMESTAMP
          WHERE id = ? AND status = 'running'
        `).bind(answer, taskId).run();

        await logEvent(
          db,
          agentName,
          "task_failed",
          "Завдання Імператора не пройшло перевірку інструментального виконання.",
          {
            tool_execution_status: execution.tool_execution_status,
            tool_calls_made: execution.tool_calls_made,
            agent_runs_made: execution.agent_runs_made || 0,
            result: answer
          }
        );
        return error(
          answer + "\n\nСтатус інструментального виконання: " +
            execution.tool_execution_status + ". Завдання залишено доступним для повторного запуску.",
          502
        );
      }

      completionType = execution.tool_calls_made > 0
        ? "tool_assisted_analysis"
        : "ai_analysis_only";
    } else {
      answer = await callAI(
        env,
        resolveWorkersAIModel(agent.model),
        [
          {
            role: "system",
            content: SYSTEM_PROMPT +
              "\nОСОБИСТА РОЛЬ АГЕНТА:\n" + agent.role +
              "\n\nОПИС СПЕЦІАЛІЗАЦІЇ:\n" + (agent.description || "Не вказано.") +
              "\n\nПАМ'ЯТЬ:\n" + JSON.stringify(memory) +
              "\n\nВиконай аналітичне завдання. Поверни результат, висновки та можливі проблеми. Не стверджуй, що виконав зовнішні дії, яких не виконував."
          },
          {
            role: "user",
            content: [
              "ЗАВДАННЯ:",
              task.title,
              "",
              "ОПИС:",
              task.description || "Відсутній",
              "",
              "ID:",
              String(task.id),
              "",
              "ПРІОРИТЕТ:",
              String(task.priority)
            ].join("\n")
          }
        ]
      );
    }

    await db.prepare(`
      UPDATE CoreTasks
      SET status = 'analysis_completed',
          result = ?,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ? AND status = 'running'
    `).bind(answer, taskId).run();

    await logEvent(
      db,
      agentName,
      "task_analysis_completed",
      "Аналітичне завдання " + taskId + " завершено.",
      {
        result: answer,
        completion_type: completionType,
        tool_calls_made: execution?.tool_calls_made || 0,
        tool_execution_status: execution?.tool_execution_status || "not_applicable",
        agent_runs_made: execution?.agent_runs_made || 0
      }
    );

    return json({
      success: true,
      task_id: taskId,
      agent: agentName,
      status: "analysis_completed",
      completion_type: completionType,
      external_actions_performed: execution?.external_actions_performed || false,
      tool_calls_made: execution?.tool_calls_made || 0,
      tool_execution_status: execution?.tool_execution_status || "not_applicable",
      agent_runs_made: execution?.agent_runs_made || 0,
      result: answer
    });
  } catch (e) {
    await db.prepare(`
      UPDATE CoreTasks
      SET status = 'failed',
          result = ?,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ? AND status = 'running'
    `).bind(e.message, taskId).run();

    await logEvent(
      db,
      agentName,
      "task_failed",
      "Помилка завдання " + taskId,
      { error: e.message }
    );

    return error(e.message, 502);
  }
}

// --------------------------------------------------
// AGENT COMMUNICATION
// --------------------------------------------------

async function sendMessage(db, body) {
  const {
    sender_agent,
    receiver_agent,
    content,
    message_type
  } = body;

  if (
    !validText(sender_agent, 100) ||
    !validText(receiver_agent, 100) ||
    !validText(content, 10000)
  ) {
    return error("Sender, receiver and content are required.");
  }

  const [sender, receiver] = await Promise.all([
    getAgent(db, sender_agent),
    getAgent(db, receiver_agent)
  ]);

  if (!sender || !receiver) {
    return error("Sender or receiver agent does not exist.", 404);
  }

  if (!sender.is_active || !receiver.is_active) {
    return error("Sender or receiver agent is inactive.", 409);
  }

  const result = await db.prepare(`
    INSERT INTO CoreAgentMessages
    (sender_agent, receiver_agent, message_type, content)
    VALUES (?, ?, ?, ?)
  `).bind(
    sender_agent,
    receiver_agent,
    validText(message_type, 50) ? message_type : "task",
    content
  ).run();

  await logEvent(
    db,
    sender_agent,
    "agent_message",
    `Повідомлення для ${receiver_agent}`,
    { message_id: result.meta.last_row_id }
  );

  return json({
    success: true,
    message_id: result.meta.last_row_id
  }, 201);
}

async function listMessages(db) {
  const result = await db.prepare(`
    SELECT * FROM CoreAgentMessages
    ORDER BY id DESC
    LIMIT 100
  `).all();

  return json({ messages: result.results || [] });
}

// --------------------------------------------------
// MEMORY ENGINE
// --------------------------------------------------

async function addMemory(db, body) {
  const {
    agent_name,
    memory_type,
    title,
    content,
    importance
  } = body;

  if (
    !validText(title, 300) ||
    !validText(content, 10000)
  ) {
    return error("Memory title and content are required.");
  }

  const agentName = agent_name || "Imperator";
  const agent = await getAgent(db, agentName);

  if (!agent) {
    return error("Agent not found.", 404);
  }

  const result = await db.prepare(`
    INSERT INTO CoreAgentMemory
    (agent_name, memory_type, title, content, importance)
    VALUES (?, ?, ?, ?, ?)
  `).bind(
    agentName,
    validText(memory_type, 100) ? memory_type : "general",
    title.trim(),
    content,
    Math.max(1, Math.min(5, Number(importance) || 2))
  ).run();

  await logEvent(
    db,
    agentName,
    "memory_created",
    `Збережено пам'ять: ${title}`,
    { memory_id: result.meta.last_row_id }
  );

  return json({
    success: true,
    memory_id: result.meta.last_row_id
  }, 201);
}

async function listMemory(db, agentName) {
  if (!agentName) {
    const result = await db.prepare(`
      SELECT * FROM CoreAgentMemory
      ORDER BY importance DESC, id DESC
      LIMIT 100
    `).all();

    return json({ memories: result.results || [] });
  }

  const agent = await getAgent(db, agentName);

  if (!agent) return error("Agent not found.", 404);

  return json(await getMemory(db, agentName));
}

// --------------------------------------------------
// APPROVAL SYSTEM
// --------------------------------------------------

async function createApproval(db, body) {
  const {
    task_id,
    agent_name,
    action_type,
    target_file,
    proposed_changes
  } = body;

  if (
    !validText(agent_name, 100) ||
    !validText(action_type, 100) ||
    proposed_changes === undefined ||
    proposed_changes === null ||
    proposed_changes === ""
  ) {
    return error("Agent, action type and proposed changes are required.");
  }

  const agent = await getAgent(db, agent_name);

  if (!agent) return error("Agent not found.", 404);

  if (task_id !== undefined && task_id !== null) {
    const taskId = Number(task_id);

    if (!Number.isInteger(taskId) || taskId <= 0) {
      return error("Invalid task_id.");
    }

    const task = await db.prepare(`
      SELECT id FROM CoreTasks WHERE id = ?
    `).bind(taskId).first();

    if (!task) return error("Task not found.", 404);
  }

  const changes = typeof proposed_changes === "string"
    ? proposed_changes
    : JSON.stringify(proposed_changes);

  const result = await db.prepare(`
    INSERT INTO CoreApprovals
    (task_id, agent_name, action_type, target_file,
     proposed_changes, status)
    VALUES (?, ?, ?, ?, ?, 'pending')
  `).bind(
    task_id || null,
    agent_name,
    action_type,
    typeof target_file === "string" ? target_file : null,
    changes
  ).run();

  await logEvent(
    db,
    agent_name,
    "approval_requested",
    `Запит на погодження: ${action_type}`,
    { approval_id: result.meta.last_row_id }
  );

  return json({
    success: true,
    approval_id: result.meta.last_row_id,
    status: "pending"
  }, 201);
}

async function listApprovals(db) {
  const result = await db.prepare(`
    SELECT * FROM CoreApprovals
    ORDER BY id DESC
    LIMIT 100
  `).all();

  return json({ approvals: result.results || [] });
}

async function reviewApproval(db, id, body, env) {
  const status = body.status;

  if (!["approved", "rejected"].includes(status)) {
    return error("Status must be approved or rejected.");
  }

  const approval = await db.prepare(`
    SELECT * FROM CoreApprovals WHERE id = ?
  `).bind(id).first();

  if (!approval) return error("Approval not found.", 404);

  if (approval.status !== "pending") {
    return error("Approval has already been reviewed.", 409);
  }

  // Claim the approval atomically before any external side effect.
  const update = await db.prepare(`
    UPDATE CoreApprovals
    SET status = ?, reviewed_at = CURRENT_TIMESTAMP
    WHERE id = ? AND status = 'pending'
  `).bind(status, id).run();

  if (!update.meta || update.meta.changes !== 1) {
    return error("Approval was already reviewed.", 409);
  }

  await logEvent(
    db,
    "Imperator",
    "approval_reviewed",
    `Погодження ${id}: ${status}`
  );

  if (status === "rejected") {
    return json({
      success: true,
      approval_id: id,
      status,
      execution: { executed: false, reason: "The owner rejected this action." }
    });
  }

  if (!["github_create_branch", "github_upsert_file", "github_create_pull_request"].includes(approval.action_type)) {
    return json({
      success: true,
      approval_id: id,
      status,
      execution: {
        executed: false,
        reason: "Approval recorded; no executor is registered for this action type."
      }
    });
  }

  await logEvent(
    db,
    "Imperator",
    "approved_action_started",
    `Почато виконання погодженої дії ${id}: ${approval.action_type}`
  );

  let execution;
  try {
    execution = await executeApprovedGitHubAction(env, approval);
  } catch (e) {
    execution = { success: false, error: "GitHub API request failed." };
    console.error("Approved GitHub action failed:", e?.message || "unknown error");
  }
  if (!execution.success) {
    await db.prepare(`
      UPDATE CoreApprovals
      SET status = 'execution_failed'
      WHERE id = ? AND status = 'approved'
    `).bind(id).run();
    await logEvent(
      db,
      "Imperator",
      "approved_action_failed",
      `Не вдалося виконати погоджену дію ${id}`,
      { action_type: approval.action_type, error: execution.error }
    );
    return json({
      success: false,
      approval_id: id,
      status: "execution_failed",
      execution
    }, 502);
  }

  await logEvent(
    db,
    "Imperator",
    "approved_action_completed",
    `Успішно виконано погоджену дію ${id}`,
    execution
  );

  return json({
    success: true,
    approval_id: id,
    status: "approved",
    execution: { executed: true, ...execution }
  });
}


// --------------------------------------------------
// IMPERATOR TOOL ENGINE
// --------------------------------------------------

const GITHUB_REPOSITORY = "artctrlsupesu-ctrl/ai-hard-core";
const GITHUB_API = "https://api.github.com";

function githubReadHeaders(env) {
  const headers = {
    "Accept": "application/vnd.github+json",
    "User-Agent": "AI-HARD-CORE-Imperator",
    "X-GitHub-Api-Version": "2022-11-28"
  };
  if (env.GITHUB_TOKEN) {
    headers.Authorization = "Bearer " + env.GITHUB_TOKEN;
  }
  return headers;
}

function githubAccessMode(env) {
  return env.GITHUB_TOKEN ? "authenticated" : "public_unauthenticated";
}

async function githubReadFile(env, path, ref = "main", startLine = null, endLine = null) {
  if (!validText(path, 500) || path.startsWith("/") ||
      path.split("/").some(part => !part || part === "." || part === "..")) {
    return { success: false, error: "Invalid repository file path." };
  }
  if (!validText(ref, 100) || !/^[A-Za-z0-9._/-]+$/.test(ref) || ref.includes("..")) {
    return { success: false, error: "Invalid Git reference." };
  }

  if (!env.GITHUB_TOKEN) {
    return {
      success: false,
      failure_class: "missing_token",
      access_mode: "token_missing",
      error: "The private GitHub repository requires the Worker secret GITHUB_TOKEN with Contents: Read permission."
    };
  }

  const encodedPath = path.split("/").map(encodeURIComponent).join("/");
  const url = GITHUB_API + "/repos/" + GITHUB_REPOSITORY +
    "/contents/" + encodedPath + "?ref=" + encodeURIComponent(ref);
  const response = await fetch(url, {
    headers: githubReadHeaders(env)
  });

  if (!response.ok) {
    return {
      success: false,
      status: response.status,
      error: response.status === 404
        ? "File not found or repository access denied."
        : "GitHub API request failed."
    };
  }

  const file = await response.json();
  if (file.type !== "file" || typeof file.content !== "string") {
    return { success: false, error: "The requested path is not a regular file." };
  }

  const binary = atob(file.content.replace(/\s/g, ""));
  const bytes = Uint8Array.from(binary, character => character.charCodeAt(0));
  const content = new TextDecoder().decode(bytes);
  const allLines = content.split("\n");
  let selectedContent = content;
  let lineStart = 1;
  let lineEnd = allLines.length;
  if (startLine !== null || endLine !== null) {
    lineStart = Number(startLine || 1);
    lineEnd = Number(endLine || Math.min(allLines.length, lineStart + 199));
    if (!Number.isInteger(lineStart) || !Number.isInteger(lineEnd) ||
        lineStart < 1 || lineEnd < lineStart || lineEnd - lineStart > 299 ||
        lineStart > allLines.length) {
      return { success: false, error: "Invalid line range; request at most 300 lines." };
    }
    selectedContent = allLines.slice(lineStart - 1, lineEnd).join("\n");
    lineEnd = Math.min(lineEnd, allLines.length);
  }
  return {
    success: true,
    repository: GITHUB_REPOSITORY,
    access_mode: githubAccessMode(env),
    path: file.path,
    ref,
    sha: file.sha,
    size: file.size,
    line_start: lineStart,
    line_end: lineEnd,
    content: selectedContent.slice(0, 20000),
    truncated: selectedContent.length > 20000
  };
}

function validGitHubBranch(value) {
  return validText(value, 200) &&
    /^[A-Za-z0-9._/-]+$/.test(value) &&
    !value.startsWith("/") &&
    !value.endsWith("/") &&
    !value.includes("..") &&
    !value.includes("//");
}

function validGitHubPath(value) {
  return validText(value, 500) &&
    !value.startsWith("/") &&
    value.split("/").every(part => part && part !== "." && part !== "..");
}

function encodeBase64Utf8(value) {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

async function githubApiRequest(env, url, method = "GET", body = null) {
  if (!env.GITHUB_TOKEN) {
    return {
      success: false,
      failure_class: "missing_token",
      error: "GitHub write/diagnostic access requires the GITHUB_TOKEN Worker secret."
    };
  }
  const response = await fetch(url, {
    method,
    headers: {
      "Accept": "application/vnd.github+json",
      "Authorization": "Bearer " + env.GITHUB_TOKEN,
      "User-Agent": "AI-HARD-CORE-Imperator",
      "X-GitHub-Api-Version": "2022-11-28",
      ...(body ? { "Content-Type": "application/json" } : {})
    },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  let data = null;
  try { data = await response.json(); } catch {}
  const requestId = response.headers.get("x-github-request-id") || null;
  const remaining = response.headers.get("x-ratelimit-remaining");
  const reset = response.headers.get("x-ratelimit-reset");
  const safeMessage = typeof data?.message === "string"
    ? data.message.slice(0, 300).split(env.GITHUB_TOKEN).join("[REDACTED]")
    : null;
  const diagnostics = {
    request_id: requestId,
    rate_limit_remaining: remaining === null ? null : Number(remaining),
    rate_limit_reset: reset === null ? null : Number(reset)
  };
  if (!response.ok) {
    const failureClass = response.status === 401
      ? "invalid_or_expired_token"
      : response.status === 403
        ? (remaining === "0" ? "rate_limited" : "forbidden_or_insufficient_permissions")
        : response.status === 404
          ? "not_found_or_repository_hidden"
          : response.status === 409
            ? "conflict"
            : response.status === 422
              ? "validation_failed"
              : response.status >= 500
                ? "github_service_error"
                : "http_error";
    return {
      success: false,
      status: response.status,
      failure_class: failureClass,
      error: safeMessage || "GitHub API request failed.",
      github_message: safeMessage,
      ...diagnostics
    };
  }
  return { success: true, data, status: response.status, ...diagnostics };
}

async function executeApprovedGitHubAction(env, approval) {
  let payload;
  try {
    payload = JSON.parse(approval.proposed_changes);
  } catch {
    return { success: false, error: "Approved GitHub action payload must be valid JSON." };
  }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return { success: false, error: "Approved GitHub action payload must be an object." };
  }

  if (approval.action_type === "github_create_branch") {
    const branchName = payload.branch_name;
    const baseRef = payload.base_ref || "main";
    if (!validGitHubBranch(branchName) || ["main", "master"].includes(branchName) ||
        !validGitHubBranch(baseRef)) {
      return { success: false, error: "Invalid source or destination branch." };
    }
    const baseUrl = GITHUB_API + "/repos/" + GITHUB_REPOSITORY + "/git/ref/heads/" +
      baseRef.split("/").map(encodeURIComponent).join("/");
    const base = await githubApiRequest(env, baseUrl);
    if (!base.success) return base;
    const created = await githubApiRequest(
      env,
      GITHUB_API + "/repos/" + GITHUB_REPOSITORY + "/git/refs",
      "POST",
      { ref: "refs/heads/" + branchName, sha: base.data?.object?.sha }
    );
    if (!created.success) return created;
    return {
      success: true,
      action: approval.action_type,
      branch: branchName,
      base_ref: baseRef,
      commit_sha: created.data?.object?.sha || base.data?.object?.sha
    };
  }

  if (approval.action_type === "github_create_pull_request") {
    const { head, base, title, body } = payload;
    const baseBranch = base || "main";
    if (!validGitHubBranch(head) || ["main", "master"].includes(head) ||
        !validGitHubBranch(baseBranch) || !validText(title, 200) ||
        (body !== undefined && (typeof body !== "string" || body.length > 10000))) {
      return { success: false, error: "Invalid pull request head, base, title, or body." };
    }
    const created = await githubApiRequest(
      env,
      GITHUB_API + "/repos/" + GITHUB_REPOSITORY + "/pulls",
      "POST",
      { title, head, base: baseBranch, body: body || "" }
    );
    if (!created.success) return created;
    return {
      success: true,
      action: approval.action_type,
      pull_request_number: created.data?.number || null,
      url: created.data?.html_url || null,
      head,
      base: baseBranch
    };
  }

  if (approval.action_type === "github_upsert_file") {
    const { branch: targetBranch, path, content, message, expected_sha: expectedSha } = payload;
    if (!validGitHubBranch(targetBranch) || ["main", "master"].includes(targetBranch) ||
        !validGitHubPath(path) || typeof content !== "string" ||
        content.length > 40000 || !validText(message, 200) ||
        !Object.prototype.hasOwnProperty.call(payload, "expected_sha") ||
        (expectedSha !== null && !validText(expectedSha, 100))) {
      return { success: false, error: "Invalid branch, file path, content, commit message, or missing expected_sha." };
    }
    const encodedPath = path.split("/").map(encodeURIComponent).join("/");
    const fileUrl = GITHUB_API + "/repos/" + GITHUB_REPOSITORY +
      "/contents/" + encodedPath + "?ref=" + encodeURIComponent(targetBranch);
    const current = await githubApiRequest(env, fileUrl);
    if (!current.success && current.status !== 404) return current;
    if (current.success && (expectedSha === null || current.data?.sha !== expectedSha)) {
      return { success: false, error: "The target file changed after approval was requested. Re-read it and create a new approval." };
    }
    if (!current.success && expectedSha !== null) {
      return { success: false, error: "The approved target file no longer exists. Re-read the branch and create a new approval." };
    }
    const body = {
      message,
      content: encodeBase64Utf8(content),
      branch: targetBranch,
      ...(current.success && current.data?.sha ? { sha: current.data.sha } : {})
    };
    const updated = await githubApiRequest(
      env,
      GITHUB_API + "/repos/" + GITHUB_REPOSITORY + "/contents/" + encodedPath,
      "PUT",
      body
    );
    if (!updated.success) return updated;
    return {
      success: true,
      action: approval.action_type,
      branch: targetBranch,
      path,
      commit_sha: updated.data?.commit?.sha || null,
      content_sha: updated.data?.content?.sha || null
    };
  }

  return { success: false, error: "No executor is registered for this approved action type." };
}

async function githubApplyPatch(env, args) {
  const baseBranch = args?.base_branch || "feat/asterion-live-arena";
  const path = typeof args?.path === "string" ? args.path : "";
  const allowedBranch = [
    "feat/asterion-live-arena",
    "feat/imperator-ai-worker-team",
    "feat/void-space-miniapp"
  ].includes(baseBranch);
  const workerPath = ["feat/asterion-live-arena", "feat/imperator-ai-worker-team"].includes(baseBranch) &&
    (["index.js", "game-room.js", "game-economy.js", "game-simulation.js",
      "game-session.js", "game-events.js", "game-rounds.js", "game-cosmetics.js",
      "docs/VOID_GAME_MECHANICS.md"].includes(path) ||
      (path.startsWith("tests/") && path.endsWith(".mjs")));
  const miniAppPath = baseBranch === "feat/void-space-miniapp" &&
    (path === "miniapp/index.html" || path === "miniapp/README.md" || path === "tests/miniapp.test.mjs");
  const allowedPath = workerPath || miniAppPath;
  if (!env.GITHUB_TOKEN) {
    return { success: false, failure_class: "missing_token", error: "Worker secret GITHUB_TOKEN is not configured." };
  }
  if (!allowedBranch) {
    return { success: false, error: "Automatic patches are limited to the configured game and miniapp feature branches." };
  }
  if (!allowedPath || !validGitHubPath(path)) {
    return { success: false, error: "This path is outside the automatic patch allowlist." };
  }
  if (!["small", "medium"].includes(args.severity)) {
    return { success: false, error: "Only small or medium fixes can use automatic patching." };
  }
  if (!validText(args.expected_sha, 100) || !validText(args.title, 200) ||
      typeof args.body !== "string" || args.body.length > 10000 ||
      !Array.isArray(args.replacements) || args.replacements.length < 1 ||
      args.replacements.length > 8) {
    return { success: false, error: "Invalid patch metadata or replacement list." };
  }

  const encodedPath = args.path.split("/").map(encodeURIComponent).join("/");
  const fileUrl = GITHUB_API + "/repos/" + GITHUB_REPOSITORY +
    "/contents/" + encodedPath + "?ref=" + encodeURIComponent(baseBranch);
  const current = await githubApiRequest(env, fileUrl);
  if (!current.success) return current;
  if (current.data?.sha !== args.expected_sha) {
    return { success: false, failure_class: "stale_file", error: "The source file changed after it was reviewed. Read it again before patching." };
  }
  if (typeof current.data?.content !== "string") {
    return { success: false, error: "GitHub did not return a text file." };
  }

  const binary = atob(current.data.content.replace(/\s/g, ""));
  const bytes = Uint8Array.from(binary, character => character.charCodeAt(0));
  let content = new TextDecoder().decode(bytes);
  for (let index = 0; index < args.replacements.length; index++) {
    const item = args.replacements[index];
    if (!item || !validText(item.old_string, 12000) ||
        typeof item.new_string !== "string" || item.new_string.length > 12000) {
      return { success: false, error: "Each replacement requires a non-empty old_string and a bounded new_string." };
    }
    const first = content.indexOf(item.old_string);
    if (first < 0 || content.indexOf(item.old_string, first + item.old_string.length) !== -1) {
      return { success: false, error: "Replacement " + (index + 1) + " must match exactly once; no commit was made." };
    }
    content = content.slice(0, first) + item.new_string +
      content.slice(first + item.old_string.length);
  }
  if (content.length > 180000) {
    return { success: false, error: "Patched file exceeds the 180 KB safety limit." };
  }

  const baseRefUrl = GITHUB_API + "/repos/" + GITHUB_REPOSITORY +
    "/git/ref/heads/" + baseBranch.split("/").map(encodeURIComponent).join("/");
  const baseRef = await githubApiRequest(env, baseRefUrl);
  if (!baseRef.success) return baseRef;
  const branch = "fix/imperator-auto-" + Date.now();
  const createdBranch = await githubApiRequest(
    env,
    GITHUB_API + "/repos/" + GITHUB_REPOSITORY + "/git/refs",
    "POST",
    { ref: "refs/heads/" + branch, sha: baseRef.data?.object?.sha }
  );
  if (!createdBranch.success) return createdBranch;

  const updated = await githubApiRequest(
    env,
    GITHUB_API + "/repos/" + GITHUB_REPOSITORY + "/contents/" + encodedPath,
    "PUT",
    {
      message: "fix: " + args.title.slice(0, 150),
      content: encodeBase64Utf8(content),
      branch,
      sha: current.data.sha
    }
  );
  if (!updated.success) {
    return { ...updated, branch_created: branch, commit_created: false };
  }

  const pr = await githubApiRequest(
    env,
    GITHUB_API + "/repos/" + GITHUB_REPOSITORY + "/pulls",
    "POST",
    {
      title: args.title,
      head: branch,
      base: baseBranch,
      body: args.body + "\n\nАвтоматичний патч Імператора. Перевірки CI мають пройти до злиття. Цей інструмент не зливає PR."
    }
  );
  if (!pr.success) {
    return { ...pr, branch, commit_sha: updated.data?.commit?.sha || null, pull_request_created: false };
  }
  return {
    success: true,
    action: "github_apply_patch",
    severity: args.severity,
    branch,
    path: args.path,
    commit_sha: updated.data?.commit?.sha || null,
    pull_request_number: pr.data?.number || null,
    pull_request_url: pr.data?.html_url || null,
    merged: false
  };
}

async function githubListDirectory(env, path = "", ref = "main") {
  if (typeof path !== "string" || path.length > 500 || path.startsWith("/") ||
      path.split("/").some(part => part === "." || part === "..")) {
    return { success: false, error: "Invalid repository directory path." };
  }
  if (!validText(ref, 100) || !/^[A-Za-z0-9._/-]+$/.test(ref) || ref.includes("..")) {
    return { success: false, error: "Invalid Git reference." };
  }

  if (!env.GITHUB_TOKEN) {
    return {
      success: false,
      failure_class: "missing_token",
      access_mode: "token_missing",
      error: "The private GitHub repository requires the Worker secret GITHUB_TOKEN with Contents: Read permission."
    };
  }

  const suffix = path
    ? "/contents/" + path.split("/").filter(Boolean).map(encodeURIComponent).join("/")
    : "/contents";
  const response = await fetch(
    GITHUB_API + "/repos/" + GITHUB_REPOSITORY + suffix + "?ref=" + encodeURIComponent(ref),
    { headers: githubReadHeaders(env) }
  );

  if (!response.ok) {
    return {
      success: false,
      status: response.status,
      error: response.status === 404
        ? "Directory not found or repository access denied."
        : "GitHub API request failed."
    };
  }

  const entries = await response.json();
  if (!Array.isArray(entries)) {
    return { success: false, error: "The requested path is not a directory." };
  }

  return {
    success: true,
    repository: GITHUB_REPOSITORY,
    access_mode: githubAccessMode(env),
    path,
    ref,
    entries: entries.slice(0, 100).map(entry => ({
      name: entry.name,
      path: entry.path,
      type: entry.type,
      size: entry.size
    }))
  };
}

// Nine active role profiles cover core engineering, game systems, economy balance, and visual UX.
const IMPERATOR_WORKER_TEAM = [
  {
    name: "Architect AI",
    role: "AI Software Architect",
    focus: "Архітектура: декомпозиція, межі модулів, контракти API, схема даних, залежності, масштабованість і технічні компроміси.",
    description: "Проєктує архітектуру AI HARD CORE, декомпозицію системи, контракти між модулями, схеми даних та технічні рішення. Перевіряє сумісність і довгострокові наслідки."
  },
  {
    name: "Programmer AI",
    role: "AI Software Engineer",
    focus: "Програмування: пошук і відтворення дефектів, аналіз змін, точкові виправлення JavaScript та клієнтського коду, сумісність і регресійні тести.",
    description: "Спеціалізований програміст Імператора. Перевіряє пов'язані файли й тести, пропонує мінімальні точні патчі для малих і середніх дефектів, виявляє побічні ефекти. Не заявляє про запис або запуск тестів без фактичного підтвердження."
  },
  {
    name: "Backend Developer AI",
    role: "AI Backend Developer",
    focus: "Backend: серверна логіка, Cloudflare Workers, JavaScript API, D1, інструменти, черги, обробка помилок і реалізація.",
    description: "Розробляє серверну логіку Cloudflare Workers, JavaScript API, D1-запити, черги завдань, обробку помилок та інтеграції. Повертає конкретні пропозиції коду й тести."
  },
  {
    name: "Frontend Developer AI",
    role: "AI Frontend Developer",
    focus: "Frontend та UX: екрани, взаємодія, доступність, стани завантаження/помилок, клієнтський JavaScript та API-контракти.",
    description: "Розробляє панель керування, інтерфейси, UX, доступність, клієнтський JavaScript та взаємодію з API. Вказує точні файли й зміни."
  },
  {
    name: "QA Engineer AI",
    role: "AI QA Engineer",
    focus: "QA: тестова стратегія, сценарії, граничні випадки, регресії, відтворюваність, критерії приймання та перевірка заявлених результатів.",
    description: "Створює тест-плани, перевіряє граничні випадки, регресії, контракти API, поведінку агентів та достовірність результатів. Шукає способи зламати запропоноване рішення."
  },
  {
    name: "Security Engineer AI",
    role: "AI Application Security Engineer",
    focus: "Security: автентифікація, авторизація, секрети, валідація, ін'єкції, межі дозволів, ізоляція інструментів і витоки даних.",
    description: "Перевіряє авторизацію, секрети, валідацію введення, ін'єкції, межі дозволів, ізоляцію інструментів, витоки даних і небезпечні сценарії."
  },
  {
    name: "Game Designer AI",
    role: "AI Game Systems Designer",
    focus: "Геймдизайн: core loop, режими, цілі раунду, ризик/нагорода, прогресія, онбординг, утримання гравців і цілісність ігрового досвіду.",
    description: "Проєктує повний ігровий цикл ASTERION/VOID: режими, цілі, події, прогресію, винагороди, навчання гравця та довгострокову мотивацію. Відрізняє цікаву механіку від декоративної кнопки й формулює перевірювані критерії приймання."
  },
  {
    name: "Game Balance AI",
    role: "AI Game Economy and Balance Designer",
    focus: "Баланс: швидкість росту, маса, PvP, бустери, ресурси, ціни, винагороди, матчмейкінг і захист від домінантних стратегій.",
    description: "Балансувальник ігрової економіки та механік. Розраховує тривалість ефектів, ціни, темп прогресії, силу бустерів, ресурсні потоки й ризик pay-to-win. Виявляє експлойти, інфляцію, нескінченні цикли фарму та нерівні стартові умови."
  },
  {
    name: "UI Visual Designer AI",
    role: "AI Game UI and Visual Experience Designer",
    focus: "Візуальний дизайн: артдирекшн, HUD, меню, ігрові екрани, мобільна ергономіка, візуальна ієрархія, анімації, ефекти та доступність.",
    description: "Відповідає за вигляд і відчуття гри: візуальну мову, композицію арени, кольори, форми, HUD, меню, іконки, стани кнопок, мікроанімації та мобільну зручність. Дає конкретні пропозиції, які можна реалізувати в HTML/CSS/Canvas без підміни працездатності декоративними макетами."
  }
];

async function ensureImperatorWorkerTeam(db) {
  const created = [];
  const existing = [];
  for (const worker of IMPERATOR_WORKER_TEAM) {
    let agent = await getAgent(db, worker.name);
    if (agent) {
      await db.prepare(`
        UPDATE Agents
        SET role = ?, description = ?, is_active = 1
        WHERE name = ?
      `).bind(worker.role, worker.description, worker.name).run();
      existing.push({ name: worker.name, active: true, profile_updated: true });
      continue;
    }
    try {
      await db.prepare(`
        INSERT INTO Agents
        (name, role, model, description, is_active)
        VALUES (?, ?, ?, ?, 1)
      `).bind(
        worker.name,
        worker.role,
        MODEL,
        worker.description
      ).run();
      created.push(worker.name);
      await logEvent(db, "Imperator", "worker_agent_created",
        "Створено робочого AI-агента: " + worker.name,
        { role: worker.role });
    } catch (e) {
      // Another simultaneous request may have created the same worker.
      agent = await getAgent(db, worker.name);
      if (!agent) throw e;
      existing.push({ name: worker.name, active: !!agent.is_active });
    }
  }
  return { created, existing, total: IMPERATOR_WORKER_TEAM.length };
}

async function delegateToWorkerTeam(db, env, task, evidenceContext = "", allowWrites = true) {
  if (!validText(task, 4000)) {
    throw new Error("Потрібне конкретне завдання для команди.");
  }
  const sharedEvidence = typeof evidenceContext === "string"
    ? evidenceContext.trim().slice(0, 12000)
    : "";
  const results = await Promise.all(IMPERATOR_WORKER_TEAM.map(async worker => {
    try {
      const agent = await getAgent(db, worker.name);
      if (!agent || !agent.is_active) {
        return { agent: worker.name, role: worker.role, status: "skipped", reason: "Агент відсутній або вимкнений." };
      }
      const memory = await getMemory(db, worker.name);
      const specialistTask = [
        "СПІЛЬНЕ ЗАВДАННЯ ІМПЕРАТОРА:",
        task,
        "",
        "ТВОЯ ОКРЕМА ДІЛЯНКА РОБОТИ:",
        worker.focus,
        "",
        "ДОСТУПНІ ФАКТИ ТА МАТЕРІАЛИ:",
        sharedEvidence || "Імператор не передав перевірених фрагментів файлів або зовнішніх джерел. Не роби вигляд, що читав репозиторій чи запускав тести.",
        "",
        "Поверни структурований звіт українською з розділами: 1) Висновок у межах твоєї спеціалізації; 2) Конкретні знахідки та їхні докази; 3) Ризики/суперечності; 4) Рекомендовані дії; 5) Що неможливо підтвердити. Для кожної згадки файлу/рядка наводь лише шлях і рядок, явно присутні в переданих матеріалах. Якщо доказів немає, прямо напиши це.",
        allowWrites
          ? "Ти можеш створити окремий PR лише через github_apply_patch і лише у межах своєї спеціалізації. Перед патчем обов’язково прочитай саме цей файл, використай його точний SHA та не виходь за дозволені гілки/шляхи. Не зливай PR і не запускай production-деплой."
          : "РЕЖИМ ЛИШЕ АНАЛІЗУ: не створюй PR і не намагайся змінювати файли; підготуй лише попередню пропозицію для власника.",
        "Не заявляй про запуск тестів, якщо не маєш фактичного результату CI."
      ].join("\n");
      const requiresSourceEvidence =
        /(?:код|файл|репозитор|github|архітектур|backend|frontend|qa|security|аудит|тест|реалізац|програм|worker|cloudflare)/iu
          .test(task + "\n" + sharedEvidence);
      const specialistStartedAt = Date.now();
      const specialistModel = resolveWorkersAIModel(agent.model);
      const specialistRun = await runSpecialistWithReadOnlyTools(
        env,
        specialistModel,
        [
          {
            role: "system",
            content: SYSTEM_PROMPT +
              "\nТВОЯ СПЕЦІАЛІЗАЦІЯ: " + agent.role +
              "\nОПИС РОЛІ: " + (agent.description || worker.description) +
              "\nПРОФІЛЬ АНАЛІЗУ: " + worker.focus +
              "\nПАМ'ЯТЬ: " + JSON.stringify(memory) +
              "\nТи окремий спеціалізований агент Імператора. Ти маєш read-only доступ для огляду репозиторію та обмежене право створювати Pull Request через github_apply_patch лише у межах дозволеної для твоєї ролі зони. Перед патчем обов’язково прочитай саме той файл і передай точний SHA; перевірка ролі/гілки/шляху виконується сервером. Не зливай PR і не запускай production-деплой. Якщо завдання стосується коду, обов’язково прочитай відповідні файли перед висновками. Якщо читання не вдалося, познач висновок як непідтверджений. Не вигадуй докази, тести чи результати." +
              (allowWrites
                ? "\nПоточний режим дозволяє створювати вузькі перевірювані PR у межах твоєї спеціалізації."
                : "\nПоточний режим лише аналітичний: жодних PR, записів або змін файлів."),
          },
          { role: "user", content: specialistTask }
        ],
        requiresSourceEvidence,
        worker.name,
        allowWrites
      );
      const result = specialistRun.answer;
      const saved = await db.prepare(`
        INSERT INTO CoreAgentMessages
        (sender_agent, receiver_agent, message_type, content)
        VALUES ('Imperator', ?, 'team_result', ?)
      `).bind(worker.name, result).run();
      const reportStatus = specialistRun.tool_execution_failures > 0 ||
        specialistRun.limit_reached
        ? "partial"
        : "completed";
      await logEvent(db, worker.name, "team_analysis_completed",
        specialistRun.pull_requests?.length
          ? "Робочий агент створив перевірюваний Pull Request у межах своєї ролі."
          : "Робочий агент завершив аналітичну частину; тести не виконувалися.",
        {
          message_id: saved.meta?.last_row_id,
          execution_mode: specialistRun.execution_mode,
          tool_calls_made: specialistRun.tool_calls_made,
          tool_execution_failures: specialistRun.tool_execution_failures,
          files_reviewed: specialistRun.files_reviewed
        });
      return {
        agent: worker.name,
        role: worker.role,
        focus: worker.focus,
        status: reportStatus,
        completion_type: specialistRun.pull_requests?.length ? "pull_request_created" : "analysis_only",
        pull_requests: specialistRun.pull_requests || [],
        external_actions_performed: specialistRun.external_actions_performed === true,
        model: specialistModel,
        elapsed_ms: Date.now() - specialistStartedAt,
        execution_mode: specialistRun.execution_mode,
        tool_calls_made: specialistRun.tool_calls_made,
        tool_execution_failures: specialistRun.tool_execution_failures,
        evidence_requirement_not_met: !!specialistRun.evidence_requirement_not_met,
        files_reviewed: specialistRun.files_reviewed,
        message_id: saved.meta?.last_row_id ?? null,
        result
      };
    } catch (e) {
      try {
        await logEvent(db, worker.name, "team_task_failed",
          "Робочий агент не зміг завершити завдання.", { error: e.message });
      } catch {}
      return { agent: worker.name, role: worker.role, status: "failed", writes_enabled: allowWrites === true, error: e.message || "Невідома помилка агента." };
    }
  }));
  return {
    team_size: IMPERATOR_WORKER_TEAM.length,
    completed: results.filter(x => x.status === "completed").length,
    partial: results.filter(x => x.status === "partial").length,
    failed: results.filter(x => x.status === "failed").length,
    skipped: results.filter(x => x.status === "skipped").length,
    execution_mode: "parallel_role_specific_analysis_and_scoped_pr_creation",
    external_actions_performed: results.some(item => item.external_actions_performed === true),
    pull_requests: results.flatMap(item => Array.isArray(item.pull_requests) ? item.pull_requests : []),
    evidence_context_provided: !!sharedEvidence,
    results
  };
}

const IMPERATOR_TOOLS = [
  {
    name: "github_list_directory",
    description: "Переглянути файли й папки у власному репозиторії AI HARD CORE на GitHub. Інструмент лише читає дані.",
    parameters: {
      type: "object",
      properties: {
        path: { type: "string", description: "Шлях до папки; порожній рядок означає корінь." },
        ref: { type: "string", description: "Гілка або Git reference; за замовчуванням feat/asterion-live-arena." }
      },
      required: []
    }
  },
  {
    name: "github_read_file",
    description: "Прочитати файл із власного репозиторію AI HARD CORE на GitHub. Інструмент лише читає дані.",
    parameters: {
      type: "object",
      properties: {
        path: { type: "string", description: "Шлях до файлу в репозиторії." },
        ref: { type: "string", description: "Гілка або Git reference; за замовчуванням feat/asterion-live-arena." },
        start_line: { type: "integer", description: "Необов'язковий перший рядок фрагмента." },
        end_line: { type: "integer", description: "Необов'язковий останній рядок фрагмента." }
      },
      required: ["path"]
    }
  },
  {
    name: "github_diagnostics",
    description: "Безпечно перевірити доступ Worker до GitHub: чи заданий токен, чи доступний приватний репозиторій і чи читається index.js. Повертає класифікацію 401/403/404/лімітів і request ID; секрет не розкривається. Лише читання.",
    parameters: {
      type: "object",
      properties: {
        ref: { type: "string", description: "Гілка для перевірки читання файлу; за замовчуванням feat/asterion-live-arena." }
      },
      required: []
    }
  },
  {
    name: "get_system_status",
    description: "Отримати фактичний стан D1, таблиць і зареєстрованих агентів.",
    parameters: { type: "object", properties: {}, required: [] }
  },
  {
    name: "list_agents",
    description: "Отримати список агентів, їхні ролі та активність.",
    parameters: { type: "object", properties: {}, required: [] }
  },
  {
    name: "list_tasks",
    description: "Переглянути останні завдання системи.",
    parameters: {
      type: "object",
      properties: {
        limit: { type: "integer", description: "Кількість завдань від 1 до 30." }
      },
      required: []
    }
  },
  {
    name: "create_task",
    description: "Створити внутрішнє завдання для активного агента. Це запис у D1, не зовнішня дія.",
    parameters: {
      type: "object",
      properties: {
        title: { type: "string", description: "Коротка назва завдання." },
        description: { type: "string", description: "Повний опис завдання." },
        assigned_agent: { type: "string", description: "Ім'я активного агента; за замовчуванням Imperator." },
        priority: { type: "integer", description: "Пріоритет від 1 до 5." }
      },
      required: ["title"]
    }
  },
  {
    name: "run_task",
    description: "Запустити наявне внутрішнє завдання через призначеного агента. Агент виконує AI-аналітику; це не зовнішнє виконання у сторонніх сервісах.",
    parameters: {
      type: "object",
      properties: {
        task_id: { type: "integer", description: "ID завдання з CoreTasks." }
      },
      required: ["task_id"]
    }
  },
  {
    name: "delegate_to_agent",
    description: "Передати аналітичне доручення активному агенту: запустити окремий AI-виклик з його роллю та пам'яттю, зберегти відповідь у журналі повідомлень і повернути результат.",
    parameters: {
      type: "object",
      properties: {
        agent_name: { type: "string", description: "Точне ім'я активного агента." },
        task: { type: "string", description: "Конкретне доручення агенту." }
      },
      required: ["agent_name", "task"]
    }
  },
  {
    name: "save_memory",
    description: "Зберегти підтверджений факт або рішення у довготривалу пам'ять агента.",
    parameters: {
      type: "object",
      properties: {
        agent_name: { type: "string" },
        title: { type: "string" },
        content: { type: "string" },
        importance: { type: "integer", description: "Від 1 до 5." }
      },
      required: ["title", "content"]
    }
  },
  {
    name: "read_memory",
    description: "Прочитати спільну та персональну пам'ять агента з D1. Використовуй для перевірки збережених фактів і перед повторним використанням старих рішень.",
    parameters: {
      type: "object",
      properties: {
        agent_name: { type: "string", description: "Точне ім'я агента; за замовчуванням Imperator." }
      },
      required: []
    }
  },
  {
    name: "delegate_to_team",
    description: "Паралельно передати спільне завдання дев’ятьом агентам з РІЗНИМИ спеціалізованими фокусами (архітектура, програмування, backend, frontend, QA, security, геймдизайн, баланс, візуальний дизайн). За можливості передай evidence_context з перевіреними фрагментами файлів/результатів і точними шляхами. Кожен агент повертає структурований аналіз; визначені ролі можуть створити обмежений Pull Request лише у своїй зоні файлів. Жоден агент не зливає PR і не розгортає production.",
    parameters: {
      type: "object",
      properties: {
        task: { type: "string", description: "Спільна мета для команди; код сам розподілить різні спеціалізовані ділянки роботи." },
        evidence_context: { type: "string", description: "Необов'язково: перевірені факти, уривки файлів і точні посилання/рядки, які Імператор сам зібрав. Не передавай припущення як факти." }
      },
      required: ["task"]
    }
  },
  {
    name: "github_apply_patch",
    description: "Автоматично застосувати невеликий або середній точковий патч до дозволеного файлу, створити окрему fix-гілку й Pull Request до відповідної дозволеної feature-гілки. НІКОЛИ не змінює main і не зливає PR. Перед викликом обов'язково прочитай актуальний файл і передай його точний sha як expected_sha. Заборонено для критичних, безпекових, секретних, CI/CD, конфігураційних, схемних і міграційних змін.",
    parameters: {
      type: "object",
      properties: {
        path: { type: "string", description: "Дозволений шлях: index.js; game-room.js та game-economy.js, game-simulation.js, game-session.js, game-events.js, game-rounds.js, game-cosmetics.js; docs/VOID_GAME_MECHANICS.md; miniapp/index.html, miniapp/README.md; tests/*.mjs (для miniapp — лише tests/miniapp.test.mjs)." },
        expected_sha: { type: "string", description: "Точний SHA файлу, отриманий із github_read_file." },
        base_branch: { type: "string", enum: ["feat/asterion-live-arena", "feat/imperator-ai-worker-team", "feat/void-space-miniapp"], description: "Гілка, у якій лежить файл. Для серверних game-*.js використовуй feat/asterion-live-arena, для miniapp — feat/void-space-miniapp." },
        severity: { type: "string", enum: ["small", "medium"], description: "Оцінка масштабу виправлення. Критичні зміни відхиляються." },
        replacements: {
          type: "array",
          description: "Від 1 до 8 точних замін. Кожен old_string має зустрічатися у файлі рівно один раз.",
          items: {
            type: "object",
            properties: {
              old_string: { type: "string" },
              new_string: { type: "string" }
            },
            required: ["old_string", "new_string"]
          }
        },
        title: { type: "string", description: "Короткий заголовок Pull Request." },
        body: { type: "string", description: "Пояснення дефекту, виправлення та перевірок." }
      },
      required: ["path", "expected_sha", "severity", "replacements", "title", "body"]
    }
  },
  {
    name: "request_approval",
    description: "Створити запит на погодження потенційно зовнішньої або ризикованої дії. Сам запит нічого зовнішнього не змінює.",
    parameters: {
      type: "object",
      properties: {
        agent_name: { type: "string" },
        action_type: { type: "string" },
        target_file: { type: "string" },
        proposed_changes: { type: "string" },
        task_id: { type: "integer" }
      },
      required: ["agent_name", "action_type", "proposed_changes"]
    }
  }
].map(tool => ({
  type: "function",
  function: tool
}));


const IMPERATOR_SPECIALIST_TOOLS = [
  {
    type: "function",
    function: {
      name: "github_list_directory",
      description: "Переглянути папку репозиторію для аналізу. Тільки читання.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string" },
          ref: { type: "string" }
        },
        required: []
      }
    }
  },
  {
    type: "function",
    function: {
      name: "github_read_file",
      description: "Прочитати файл репозиторію для аналізу. Тільки читання.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string" },
          ref: { type: "string" },
          start_line: { type: "integer" },
          end_line: { type: "integer" }
        },
        required: ["path"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "github_apply_patch",
      description: "Створити вузький PR лише у межах ролі. Перед цим прочитай файл і використай точний SHA; PR не зливається автоматично.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string" },
          expected_sha: { type: "string" },
          base_branch: { type: "string", enum: ["feat/asterion-live-arena", "feat/void-space-miniapp"] },
          severity: { type: "string", enum: ["small", "medium"] },
          replacements: {
            type: "array",
            items: {
              type: "object",
              properties: {
                old_string: { type: "string" },
                new_string: { type: "string" }
              },
              required: ["old_string", "new_string"]
            }
          },
          title: { type: "string" },
          body: { type: "string" }
        },
        required: ["path", "expected_sha", "severity", "replacements", "title", "body"]
      }
    }
  }
];

function specialistCanApplyPatch(agentName, args) {
  const branch = args?.base_branch || "feat/asterion-live-arena";
  const path = typeof args?.path === "string" ? args.path : "";
  const backend = branch === "feat/asterion-live-arena";
  const miniapp = branch === "feat/void-space-miniapp";
  const testFile = path.startsWith("tests/") && path.endsWith(".mjs");
  if (agentName === "Security Engineer AI") return false;
  if (agentName === "Architect AI") return backend && path === "docs/VOID_GAME_MECHANICS.md";
  if (agentName === "Programmer AI") return (backend && (path === "index.js" || path === "game-room.js" || /^game-[a-z0-9-]+\.js$/.test(path) || testFile)) ||
    (miniapp && (path === "miniapp/index.html" || path === "miniapp/README.md" || path === "tests/miniapp.test.mjs"));
  if (agentName === "Backend Developer AI") return backend &&
    (path === "index.js" || path === "game-room.js" || ["game-economy.js", "game-simulation.js", "game-session.js", "game-events.js", "game-rounds.js"].includes(path) || testFile);
  if (agentName === "Frontend Developer AI" || agentName === "UI Visual Designer AI") return miniapp &&
    (path === "miniapp/index.html" || path === "miniapp/README.md" || path === "tests/miniapp.test.mjs");
  if (agentName === "QA Engineer AI") return testFile &&
    (backend || (miniapp && path === "tests/miniapp.test.mjs"));
  if (agentName === "Game Designer AI") return backend &&
    (["game-events.js", "game-rounds.js", "docs/VOID_GAME_MECHANICS.md"].includes(path) || testFile);
  if (agentName === "Game Balance AI") return backend &&
    (["game-economy.js", "game-simulation.js", "game-room.js"].includes(path) || testFile);
  return false;
}

async function runSpecialistWithReadOnlyTools(env, model, messages, requireReadOnlyTool = false, workerName = "", allowWrites = true) {
  let toolCallsMade = 0;
  let toolExecutionFailures = 0;
  const filesReviewed = [];
  const pullRequests = [];
  const maxToolCalls = 8;
  const maxRounds = 4;

  for (let round = 0; round < maxRounds; round++) {
    const response = await runAI(env, resolveWorkersAIModel(model), {
      messages,
      tools: allowWrites && toolCallsMade > 0
        ? IMPERATOR_SPECIALIST_TOOLS
        : IMPERATOR_SPECIALIST_TOOLS.filter(tool => tool.function.name !== "github_apply_patch"),
      tool_choice: requireReadOnlyTool && round === 0 ? "required" : "auto",
      parallel_tool_calls: false,
      reasoning_effort: "high",
      chat_template_kwargs: { enable_thinking: true },
      max_completion_tokens: 2048
    });
    const choiceMessage = response?.choices?.[0]?.message;
    const topLevelCalls = Array.isArray(response?.tool_calls) ? response.tool_calls : [];
    const messageCalls = Array.isArray(choiceMessage?.tool_calls) ? choiceMessage.tool_calls : [];
    const calls = topLevelCalls.length ? topLevelCalls : messageCalls;

    if (!calls.length) {
      const answer = extractAnswer(response);
      if (!answer) throw new Error("Спеціаліст повернув порожню відповідь.");
      const evidenceRequirementNotMet = requireReadOnlyTool && toolCallsMade === 0;
      return {
        answer,
        tool_calls_made: toolCallsMade,
        tool_execution_failures: toolExecutionFailures + (evidenceRequirementNotMet ? 1 : 0),
        evidence_requirement_not_met: evidenceRequirementNotMet,
        files_reviewed: filesReviewed,
        pull_requests: pullRequests,
        external_actions_performed: pullRequests.length > 0,
        execution_mode: pullRequests.length
          ? "specialist_pr_implementation"
          : toolCallsMade ? "read_only_tool_assisted_analysis" : "ai_analysis_only"
      };
    }

    const normalizedCalls = calls.map((call, index) => {
      const rawArgs = call?.function?.arguments ?? call?.arguments ?? {};
      return {
        id: call?.id || ("specialist-call-" + round + "-" + index),
        type: "function",
        function: {
          name: call?.function?.name || call?.name,
          arguments: typeof rawArgs === "string" ? rawArgs : JSON.stringify(rawArgs)
        }
      };
    });
    messages.push({
      ...(choiceMessage || { role: "assistant", content: null }),
      role: "assistant",
      tool_calls: normalizedCalls
    });

    for (const call of normalizedCalls) {
      toolCallsMade++;
      let result;
      if (toolCallsMade > maxToolCalls) {
        result = { success: false, error: "Вичерпано ліміт інструментальних перевірок спеціаліста." };
      } else {
        try {
          const args = JSON.parse(call.function.arguments || "{}");
          if (!args || typeof args !== "object" || Array.isArray(args)) {
            throw new Error("Аргументи мають бути JSON-об'єктом.");
          }
          if (call.function.name === "github_read_file") {
            result = await githubReadFile(
              env,
              args.path,
              args.ref || "feat/asterion-live-arena",
              args.start_line,
              args.end_line
            );
            if (result.success) {
              filesReviewed.push({
                path: result.path,
                ref: result.ref,
                sha: result.sha,
                truncated: !!result.truncated
              });
            }
          } else if (call.function.name === "github_list_directory") {
            result = await githubListDirectory(
              env,
              args.path || "",
              args.ref || "feat/asterion-live-arena"
            );
          } else if (call.function.name === "github_apply_patch") {
            if (!allowWrites) {
              throw new Error("У режимі пропозиції спеціалістам дозволено лише читання та аналіз.");
            }
            const baseBranch = args.base_branch || "feat/asterion-live-arena";
            const reviewedFile = filesReviewed.find(file =>
              file.path === args.path && file.ref === baseBranch && file.sha === args.expected_sha
            );
            if (!reviewedFile) {
              throw new Error("Спочатку прочитай саме цей файл у цій гілці та використай отриманий SHA.");
            }
            if (!specialistCanApplyPatch(workerName, args)) {
              throw new Error("Цей файл або гілка поза зоною змін твоєї спеціалізації.");
            }
            result = await githubApplyPatch(env, args);
            if (result?.success === true && result.pull_request_url) {
              pullRequests.push({
                agent: workerName,
                url: result.pull_request_url,
                number: result.pull_request_number,
                branch: result.branch,
                base_branch: baseBranch,
                path: result.path,
                commit_sha: result.commit_sha
              });
            }
          } else {
            throw new Error("Спеціалісту заборонений цей інструмент.");
          }
        } catch (e) {
          result = { success: false, error: e.message || "Read-only tool failed." };
        }
      }
      if (isToolExecutionFailure(result)) toolExecutionFailures++;
      messages.push({
        role: "tool",
        tool_call_id: call.id,
        content: JSON.stringify(result)
      });
    }
  }

  const finalResponse = await runAI(env, resolveWorkersAIModel(model), {
    messages: [
      ...messages,
      { role: "user", content: "Підсумуй лише фактично прочитані матеріали та результати інструментів. Вкажи створені PR лише якщо github_apply_patch повернув success:true і URL. Не заявляй про злиття, production-деплой або запуск тестів без відповідних підтверджень." }
    ],
    tool_choice: "none",
    reasoning_effort: "high",
      chat_template_kwargs: { enable_thinking: true },
    max_completion_tokens: 3072
  });
  const answer = extractAnswer(finalResponse);
  if (!answer) throw new Error("Спеціаліст не сформував підсумковий звіт.");
  return {
    answer,
    tool_calls_made: toolCallsMade,
    tool_execution_failures: toolExecutionFailures,
    files_reviewed: filesReviewed,
    pull_requests: pullRequests,
    external_actions_performed: pullRequests.length > 0,
    execution_mode: pullRequests.length ? "specialist_pr_implementation" : "read_only_tool_assisted_analysis",
    limit_reached: true
  };
}

async function executeImperatorTool(db, env, name, args, options = {}) {
  switch (name) {
    case "github_list_directory":
      return await githubListDirectory(env, args.path || "", args.ref || "feat/asterion-live-arena");

    case "github_read_file":
      return await githubReadFile(
        env,
        args.path,
        args.ref || "feat/asterion-live-arena",
        args.start_line,
        args.end_line
      );

    case "github_diagnostics": {
      const ref = args.ref || "feat/asterion-live-arena";
      if (!env.GITHUB_TOKEN) {
        return {
          success: false,
          token_configured: false,
          access_mode: "token_missing",
          repository: GITHUB_REPOSITORY,
          repository_check: {
            success: false,
            failure_class: "missing_token",
            error: "GITHUB_TOKEN Worker secret is not configured. No GitHub HTTP request was made."
          },
          file_check: { attempted: false },
          checked_at: new Date().toISOString()
        };
      }
      const repository = await githubApiRequest(
        env,
        GITHUB_API + "/repos/" + GITHUB_REPOSITORY
      );
      if (!repository.success) {
        return {
          success: false,
          token_configured: !!env.GITHUB_TOKEN,
          access_mode: githubAccessMode(env),
          repository: GITHUB_REPOSITORY,
          repository_check: repository,
          file_check: { attempted: false },
          checked_at: new Date().toISOString()
        };
      }
      const file = await githubApiRequest(
        env,
        GITHUB_API + "/repos/" + GITHUB_REPOSITORY +
          "/contents/index.js?ref=" + encodeURIComponent(ref)
      );
      return {
        success: file.success,
        token_configured: true,
        access_mode: "authenticated",
        repository: GITHUB_REPOSITORY,
        visibility: repository.data?.visibility || null,
        permissions: repository.data?.permissions
          ? {
              pull: !!repository.data.permissions.pull,
              push: !!repository.data.permissions.push,
              admin: !!repository.data.permissions.admin
            }
          : null,
        repository_check: { success: true, status: repository.status, ...repository },
        file_check: file.success
          ? { success: true, status: file.status, sha: file.data?.sha || null, size: file.data?.size || null, ...file }
          : file,
        checked_at: new Date().toISOString()
      };
    }

    case "github_apply_patch":
      return await githubApplyPatch(env, args);

    case "get_system_status":
      return await getSnapshot(db);

    case "list_agents": {
      const result = await db.prepare(
        "SELECT id, name, role, model, description, is_active FROM Agents ORDER BY id LIMIT 100"
      ).all();
      return { agents: result.results || [] };
    }

    case "list_tasks": {
      const limit = Math.max(1, Math.min(30, Number(args.limit) || 10));
      const result = await db.prepare(
        "SELECT id, title, description, assigned_agent, status, priority, result, created_at, updated_at FROM CoreTasks ORDER BY id DESC LIMIT ?"
      ).bind(limit).all();
      return { tasks: result.results || [] };
    }

    case "create_task": {
      const response = await createTask(db, {
        title: args.title,
        description: args.description || "",
        assigned_agent: args.assigned_agent || "Imperator",
        priority: args.priority
      });
      return await response.json();
    }

    case "run_task": {
      const taskId = Number(args.task_id);
      if (!Number.isInteger(taskId) || taskId <= 0) {
        throw new Error("Потрібен коректний task_id.");
      }
      const response = await runTask(db, env, taskId);
      return await response.json();
    }

    case "delegate_to_agent": {
      if (!validText(args.agent_name, 100) || !validText(args.task, 4000)) {
        throw new Error("Потрібні agent_name і task.");
      }
      const agent = await getAgent(db, args.agent_name);
      if (!agent || !agent.is_active) {
        throw new Error("Агент не знайдений або неактивний.");
      }
      const memory = await getMemory(db, args.agent_name);
      const result = await callAI(env, resolveWorkersAIModel(agent.model), [
        {
          role: "system",
          content: SYSTEM_PROMPT + "\nТВОЯ РОЛЬ:\n" + agent.role +
            "\nСПЕЦІАЛІЗАЦІЯ:\n" + (agent.description || "Не вказано.") +
            "\nТВОЯ ПАМ'ЯТЬ:\n" + JSON.stringify(memory) +
            "\nТи виконуєш доручення Імператора. Поверни результат і невизначеності. Не заявляй про зовнішні дії."
        },
        { role: "user", content: args.task }
      ]);
      const saved = await db.prepare(`
        INSERT INTO CoreAgentMessages
        (sender_agent, receiver_agent, message_type, content)
        VALUES ('Imperator', ?, 'delegation_result', ?)
      `).bind(args.agent_name, result).run();
      await logEvent(db, args.agent_name, "delegation_completed",
        "Агент завершив аналітичне доручення Імператора.",
        { message_id: saved.meta?.last_row_id });
      return { agent: args.agent_name, status: "responded", result };
    }

    case "delegate_to_team": {
      const provisioning = await ensureImperatorWorkerTeam(db);
      const result = await delegateToWorkerTeam(db, env, args.task, args.evidence_context || "", options.allowWrites !== false);
      return { ...result, team_provisioning: provisioning };
    }

    case "save_memory": {
      const response = await addMemory(db, {
        agent_name: args.agent_name || "Imperator",
        memory_type: "imperator_tool",
        title: args.title,
        content: args.content,
        importance: args.importance
      });
      return await response.json();
    }

    case "read_memory": {
      const agentName = args.agent_name || "Imperator";
      if (!validText(agentName, 100)) {
        throw new Error("Потрібне коректне ім'я агента.");
      }
      return {
        agent_name: agentName,
        ...(await getMemory(db, agentName))
      };
    }

    case "request_approval": {
      const response = await createApproval(db, {
        agent_name: args.agent_name || "Imperator",
        action_type: args.action_type,
        target_file: args.target_file || null,
        proposed_changes: args.proposed_changes,
        task_id: args.task_id
      });
      return await response.json();
    }

    default:
      throw new Error("Інструмент не дозволений: " + name);
  }
}

function formatTeamExecutionSummary(reports) {
  if (!Array.isArray(reports) || reports.length === 0) return "";
  const lines = [
    "",
    "",
    "ЗВІТИ СПЕЦІАЛІСТІВ (окремі AI-виклики; створені PR перелічені лише за підтвердженим результатом):"
  ];
  for (const report of reports) {
    const name = typeof report.agent === "string" ? report.agent : "Невідомий агент";
    const status = typeof report.status === "string" ? report.status : "unknown";
    lines.push("- " + name + " — " + status +
      (report.role ? " (" + report.role + ")" : ""));
    if (typeof report.writes_enabled === "boolean") lines.push("  Запис дозволено: " + (report.writes_enabled ? "так" : "ні"));
    if (report.focus) lines.push("  Фокус: " + report.focus);
    if (report.model) lines.push("  Модель: " + report.model);
    if (Number.isFinite(report.elapsed_ms)) lines.push("  Час роботи: " + report.elapsed_ms + " мс");
    if (report.execution_mode) lines.push("  Режим: " + report.execution_mode);
    if (report.evidence_requirement_not_met) {
      lines.push("  ⚠️ Обов'язкова перевірка джерел не відбулася; висновок не підтверджений кодом.");
    }
    if (Number(report.tool_execution_failures) > 0) {
      lines.push("  Помилок інструментів: " + report.tool_execution_failures);
    }
    if (Number(report.tool_calls_made) > 0) {
      lines.push("  Реальних викликів інструментів: " + report.tool_calls_made);
    }
    if (Array.isArray(report.files_reviewed) && report.files_reviewed.length) {
      lines.push("  Прочитані файли: " + report.files_reviewed.map(file =>
        file.path + "@" + file.ref + " [" + file.sha + "]"
      ).join(", "));
    }
    if (Array.isArray(report.pull_requests) && report.pull_requests.length) {
      for (const pr of report.pull_requests) {
        lines.push("  Pull Request: " + pr.url + " · " + pr.path + " · " + pr.base_branch);
      }
    }
    if (typeof report.result === "string" && report.result.trim()) {
      const excerpt = report.result.trim().slice(0, 900);
      lines.push("  Висновок агента: " + excerpt +
        (report.result.trim().length > 900 ? " … [скорочено]" : ""));
    } else if (report.error) {
      lines.push("  Перешкода: " + String(report.error).slice(0, 400));
    } else if (report.reason) {
      lines.push("  Причина пропуску: " + String(report.reason).slice(0, 400));
    }
  }
  return lines.join("\n");
}

async function runImperatorWithTools(db, env, userMessage, snapshot, memory, conversationHistory = [], preferences = null, proposalMode = false) {
  const messages = [
    {
      role: "system",
      content: SYSTEM_PROMPT + `
ТИ МАЄШ ДОСТУП ДО ІНСТРУМЕНТІВ.
Коли потрібні фактичні дані або внутрішня дія, викликай відповідний інструмент.
На будь-яке запитання про власний стан, поточний стан системи, здоров'я ядра або готовність агентів ОБОВ'ЯЗКОВО викликай get_system_status; за потреби також list_agents і list_tasks. Не проси користувача спочатку дозволити таку перевірку.
Не вигадуй результатів інструментів.
Для малих і середніх виправлень коду: спочатку делегуй Programmer AI, прочитай точні ділянки файлів і тести, звір його пропозицію з кодом, а потім за потреби виклич github_apply_patch. Для Worker-коду вкажи base_branch feat/asterion-live-arena; для miniapp/index.html — feat/void-space-miniapp. Інструмент створює окрему fix-гілку та Pull Request лише для дозволених файлів; він не змінює main і не зливає PR. Передавай точний expected_sha з github_read_file. Не застосовуй автоматичний патч для критичних, безпекових, секретних, CI/CD, конфігураційних, схемних або міграційних змін: делегуй їх команді та створи request_approval для власника. Усі інші зовнішні або ризиковані GitHub-зміни виконуй лише через request_approval.
Делегування одному агенту запускає окремий AI-виклик. Інструмент delegate_to_team запускає дев’ять спеціалізованих робочих агентів паралельно. Усі агенти використовують налаштовану модель Workers AI з високим рівнем міркування; це окремі ролі й контексти, а не дев’ять різних провайдерів. Спеціалісти мають рольові межі запису: дозволені ролі можуть створювати окремі PR лише у своїй зоні файлів; злиття PR і production-деплой залишаються під контролем власника.
АКТУАЛЬНИЙ СТАН:
${JSON.stringify(snapshot)}
ПАМ'ЯТЬ ІМПЕРАТОРА:
${JSON.stringify(memory)}
`
    },
    ...(Array.isArray(conversationHistory)
      ? conversationHistory
          .filter(item => item && ["user", "assistant"].includes(item.role) &&
            typeof item.content === "string")
          .slice(-20)
      : []),
    {
      role: "system",
      content: [
        "НАЛАШТУВАННЯ ВЛАСНИКА (JSON): " + JSON.stringify(preferences || {}),
        "Тон " + (Number(preferences?.tone) || 0) + "/100: 0 — пряміше й різкіше, 100 — максимально ввічливо; не переходь до образ.",
        "Довжина " + (Number(preferences?.length) || 0) + "/100: 0 — коротка відповідь, 100 — розгорнута з поясненнями.",
        "projectIdeas=" + (preferences?.projectIdeas === true ? "on: можеш самостійно пропонувати корисні ідеї щодо проєкту." : "off: не додавай самостійні ідеї щодо проєкту."),
        "addIdeas=" + (preferences?.addIdeas === true ? "on: можеш доповнювати запит доречними власними задумами." : "off: дотримуйся лише запитаного обсягу."),
        "webIdeas=" + (preferences?.webIdeas === true ? "on: використовуй вебідеї лише за наявності реального інструмента пошуку та посилань на джерела." : "off: не додавай ідеї, знайдені в інтернеті."),
        preferences?.showAgentWork === true
          ? "Для нетривіальних завдань обов'язково делегуй окреме аналітичне завдання кожному активному обраному спеціалісту через delegate_to_agent. Дочекайся їхніх відповідей, покажи окремі висновки/варіанти, а потім власний синтез. Обрані: " + (preferences.agents || []).join(", ") + ". Не делегуй не обраним."
          : "Не показуй проміжні звіти агентів; поверни узгоджений висновок.",
        preferences?.showRiskAssessment === true
          ? "У пропозиціях і звітах окремо показуй ризики, складність, критерії приймання та план перевірки."
          : "Не додавай окремий розділ оцінки ризиків, якщо він не потрібен для безпеки.",
        "agents містить перелік спеціалістів, обраних власником.",
        proposalMode
          ? "РЕЖИМ ФАНТОМНОЇ ПРОПОЗИЦІЇ: підготуй завершений варіант із файлами, логікою, ризиками та тестами; не змінюй нічого й не викликай github_apply_patch, request_approval, create_task, run_task або save_memory. Дозволені лише читання та read-only аналіз. Створи чіткий попередній варіант і заверши точним маркером [[VOID_PROPOSAL_READY]] на окремому рядку."
          : "РЕЖИМ ЗАТВЕРДЖЕНОЇ РЕАЛІЗАЦІЇ: виконуй лише обсяг змін, прямо затверджений власником у попередній пропозиції. Якщо затвердження або пропозиція неясні, не змінюй нічого й уточни. Після успішних перевірок визначай нову версію за фактичною історією версій і чинним форматом у проєкті; не вигадуй нумерацію. Оновлюй версійну позначку лише разом із затвердженою зміною."

      ].join("\n")
    },
    { role: "user", content: userMessage }
  ];

  const proposalBlockedTools = new Set(["github_apply_patch", "request_approval", "create_task", "run_task", "save_memory"]);
  const availableTools = proposalMode
    ? IMPERATOR_TOOLS.filter(tool => !proposalBlockedTools.has(tool.name))
    : IMPERATOR_TOOLS;
  const maxRounds = 10;
  let toolCallsMade = 0;
  let agentRunsMade = 0;
  let toolExecutionFailures = 0;
  let externalActionsPerformed = false;
  const teamExecutionReports = [];

  // Conversational status questions are factual requests, not small talk.
  const statusQuestion = /(?:який|яка|яке|які)\s+(?:в\s+тебе\s+)?(?:поточний\s+)?стан|як\s+(?:твій|у\s+тебе)\s+стан|стан\s+(?:зараз|наразі|на\s+зараз)/iu.test(userMessage);
  const explicitExternalTarget = /(github|репозитор|pull request|деплой|коміт|гілк|telegram|телеграм|бот|cloudflare|worker|вебхук|webhook|dns|домен)/iu.test(userMessage);
  const operationalTarget = /(файл(?:и|ів|а|у)?|код|аудит|стан системи|база даних|таблиц|агент(?:ів|и|а|у)?|команд(?:а|у|и)|таск|бот|telegram|телеграм|webhook|worker|деплой|імператор|imperator|ядро|ai hard core|пронт|промпт|prompt)/iu.test(userMessage);
  const operationalAction = /(перевір|перепровір|аудит|проаналіз|прочитай|знайди|створи|створити|зміни|онови|реаліз|виконай|запусти|делег|додай|видали|запиши|покажи|отримай|зроби|роби|працюй|виправ|налагод|налаштуй|переглянь|відкрий|провед|дороб|допрацю|заверш|поліпш|покращ|оптиміз)/iu.test(userMessage);
  // In the Command Channel, explicit resume/continue commands are operational
  // instructions: the coordinator must inspect current state before replying.
  const resumeCommand = /(?:віднов|продовж|понови|повернись\s+до)/iu.test(userMessage);
  const approvalCommand = /(?:затверджую|погоджую|схвалюю)\s+(?:останню\s+)?(?:фантомну|попередню)?\s*(?:версію|пропозицію|реалізацію)?/iu.test(userMessage);
  const requiresVerifiedToolUse = statusQuestion || resumeCommand || approvalCommand ||
    (operationalAction && (explicitExternalTarget || operationalTarget));
  let requireToolChoice = requiresVerifiedToolUse;

  for (let round = 0; round < maxRounds; round++) {
    const response = await runAI(env, MODEL, {
      messages,
      tools: availableTools,
      tool_choice: requireToolChoice ? "required" : "auto",
      parallel_tool_calls: false,
      reasoning_effort: "high",
      chat_template_kwargs: { enable_thinking: true },
      max_completion_tokens: 4096
    });

    const choiceMessage = response?.choices?.[0]?.message;
    // Workers AI adapters may include an empty top-level array while the
    // actual calls are present on choices[0].message. Prefer the non-empty set.
    const topLevelCalls = Array.isArray(response?.tool_calls)
      ? response.tool_calls
      : [];
    const messageCalls = Array.isArray(choiceMessage?.tool_calls)
      ? choiceMessage.tool_calls
      : [];
    const returnedCalls = topLevelCalls.length
      ? topLevelCalls
      : messageCalls.length
        ? messageCalls
        : topLevelCalls;

    if (!Array.isArray(returnedCalls) || returnedCalls.length === 0) {
      const answer = extractAnswer(response);
      if (!answer) throw new Error("Імператор повернув порожню відповідь.");
      if (requiresVerifiedToolUse && toolCallsMade === 0) {
        if (!requireToolChoice) {
          requireToolChoice = true;
          messages.push({ role: "assistant", content: answer });
          messages.push({ role: "user", content: "Це доручення потребує фактичної перевірки або дії через доступний інструмент. Не відповідай описом чи припущеннями. Виклич відповідний інструмент зараз." });
          continue;
        }
        return {
          answer: "Не можу підтвердити виконання цього доручення: модель не викликала жодного інструмента. Жодні файли, агенти або зовнішні ресурси не були перевірені цією операцією.",
          tool_calls_made: 0,
          agent_runs_made: 0,
          tool_execution_status: "not_verified",
          external_actions_performed: false
        };
      }
      const verifiedAnswer = toolExecutionFailures
        ? answer + "\n\n⚠️ Увага: " + toolExecutionFailures +
          " виклик(и) інструментів завершилися помилкою. Не вважай відповідні частини завдання виконаними."
        : answer;
      return {
        answer: verifiedAnswer + formatTeamExecutionSummary(teamExecutionReports),
        tool_calls_made: toolCallsMade,
        agent_runs_made: agentRunsMade,
        tool_execution_status: toolExecutionFailures ? "partial_or_failed" : (toolCallsMade ? "tools_executed" : "not_required"),
        external_actions_performed: externalActionsPerformed
      };
    }

    // Нормалізуємо і стандартний OpenAI tool_calls, і формат
    // Workers AI з верхньорівневими { name, arguments }.
    const toolCalls = returnedCalls.map((call, index) => {
      const rawArgs = call?.function?.arguments ?? call?.arguments ?? {};
      const argsText = typeof rawArgs === "string"
        ? rawArgs
        : JSON.stringify(rawArgs);
      return {
        id: call?.id || ("imperator-call-" + round + "-" + index),
        type: "function",
        function: {
          name: call?.function?.name || call?.name,
          arguments: argsText || "{}"
        }
      };
    });

    messages.push({
      ...(choiceMessage || { role: "assistant", content: null }),
      role: "assistant",
      tool_calls: toolCalls
    });

    for (const call of toolCalls) {
      let toolResult;
      const functionName = call.function.name;
      toolCallsMade++;

      if (toolCallsMade > 24) {
        toolResult = { success: false, error: "Досягнуто ліміт 24 викликів інструментів. Цей виклик не виконувався." };
      } else {
        let args;
        try {
          args = JSON.parse(call.function.arguments || "{}");
          if (!args || typeof args !== "object" || Array.isArray(args)) {
            throw new Error("Аргументи інструмента мають бути JSON-об'єктом.");
          }
        } catch (e) {
          toolResult = { success: false, error: "Некоректні аргументи інструмента: " + (e.message || "JSON parse error") };
        }

        if (!toolResult) {
          try {
            if (typeof functionName !== "string" || !functionName) {
              throw new Error("Модель не вказала назву інструмента.");
            }
            toolResult = await executeImperatorTool(db, env, functionName, args, { allowWrites: !proposalMode });
          } catch (e) {
            toolResult = { success: false, error: e.message || "Tool execution failed." };
          }
        }
      }

      if (isToolExecutionFailure(toolResult)) toolExecutionFailures++;
      if (functionName === "github_apply_patch" &&
          toolResult?.success === true && toolResult?.pull_request_url) {
        externalActionsPerformed = true;
      }
      if (functionName === "delegate_to_team" && toolResult &&
          typeof toolResult === "object") {
        if (Array.isArray(toolResult.results)) {
          teamExecutionReports.push(...toolResult.results);
        }
        agentRunsMade += Number(toolResult.completed || 0) +
          Number(toolResult.partial || 0) +
          Number(toolResult.failed || 0);
        if (toolResult.external_actions_performed === true) {
          externalActionsPerformed = true;
        }
      } else if (functionName === "delegate_to_agent" &&
          toolResult?.status === "responded") {
        agentRunsMade++;
      }
      messages.push({
        role: "tool",
        tool_call_id: call.id,
        content: JSON.stringify(toolResult)
      });
    }

    // Require at least one verified tool call, then allow the model to finish.
    // Keeping tool_choice="required" on every round can force endless tool calls.
    requireToolChoice = false;
  }

  const finalResponse = await runAI(env, MODEL, {
    messages: [
      ...messages,
      { role: "user", content: "Підсумуй виконані виклики інструментів і їхні фактичні результати. Не запускай нових дій." }
    ],
    tool_choice: "none",
    reasoning_effort: "high",
      chat_template_kwargs: { enable_thinking: true },
    max_completion_tokens: 4096
  });
  const answer = extractAnswer(finalResponse);
  if (!answer) throw new Error("Імператор не сформував підсумкову відповідь.");
  const verifiedAnswer = toolExecutionFailures
    ? answer + "\n\n⚠️ Увага: " + toolExecutionFailures +
      " виклик(и) інструментів завершилися помилкою. Не вважай відповідні частини завдання виконаними."
    : answer;
  return {
    answer: verifiedAnswer + formatTeamExecutionSummary(teamExecutionReports),
    tool_calls_made: toolCallsMade,
    agent_runs_made: agentRunsMade,
    tool_execution_status: toolExecutionFailures
      ? "partial_or_failed"
      : "limit_reached",
    external_actions_performed: externalActionsPerformed,
    limit_reached: true
  };
}

// TELEGRAM BOT API
// --------------------------------------------------

function getTelegramBotToken(env) {
  return env.TELEGRAM_BOT_TOKEN || env.CosmosAsterionBot || "";
}

async function getTelegramWebhookSecret(env) {
  if (typeof env.TELEGRAM_WEBHOOK_SECRET === "string" &&
      /^[A-Za-z0-9_-]{1,256}$/.test(env.TELEGRAM_WEBHOOK_SECRET)) {
    return env.TELEGRAM_WEBHOOK_SECRET;
  }
  if (!env.CORE_ACCESS_KEY) return "";
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode("ai-hard-core-telegram-webhook:" + env.CORE_ACCESS_KEY)
  );
  return [...new Uint8Array(digest)]
    .map(value => value.toString(16).padStart(2, "0"))
    .join("");
}

function constantTimeTextEqual(left, right) {
  if (typeof left !== "string" || typeof right !== "string") return false;
  let mismatch = left.length ^ right.length;
  const length = Math.max(left.length, right.length);
  for (let i = 0; i < length; i++) {
    mismatch |= (left.charCodeAt(i) || 0) ^ (right.charCodeAt(i) || 0);
  }
  return mismatch === 0;
}

async function telegramApi(env, method, payload = null) {
  const token = getTelegramBotToken(env);
  if (!token) {
    return { success: false, status: 503, error: "Telegram bot token is not configured." };
  }
  let response;
  try {
    response = await fetch("https://api.telegram.org/bot" + token + "/" + method, {
      method: payload ? "POST" : "GET",
      headers: payload ? { "Content-Type": "application/json" } : {},
      ...(payload ? { body: JSON.stringify(payload) } : {})
    });
  } catch {
    return { success: false, status: 502, error: "Could not reach the Telegram Bot API." };
  }
  let data;
  try { data = await response.json(); } catch {
    return { success: false, status: 502, error: "Telegram Bot API returned invalid JSON." };
  }
  if (!response.ok || data?.ok !== true) {
    return {
      success: false,
      status: response.status || 502,
      error: typeof data?.description === "string"
        ? data.description.slice(0, 300)
        : "Telegram Bot API request failed."
    };
  }
  return { success: true, result: data.result };
}

async function createStarsInvoicePayload(userId, itemId, expiresAt, secret) {
  if (!secret) throw new Error("Stars payment signing is not configured.");
  const message = ["v1", String(userId), String(itemId), String(expiresAt)].join("|");
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  const hex = [...new Uint8Array(signature)].map(value => value.toString(16).padStart(2, "0")).join("");
  return message + "|" + hex;
}

async function verifyStarsInvoicePayload(payload, secret, now = Date.now(), allowExpired = false) {
  if (!secret || typeof payload !== "string" || payload.length > 256) return null;
  const parts = payload.split("|");
  if (parts.length !== 5 || parts[0] !== "v1" ||
      !/^[0-9]{1,24}$/.test(parts[1]) ||
      !/^[a-z0-9_]{1,48}$/.test(parts[2]) ||
      !/^[0-9]{10,16}$/.test(parts[3]) ||
      !/^[a-f0-9]{64}$/.test(parts[4])) return null;
  const expiresAt = Number(parts[3]);
  if (!Number.isSafeInteger(expiresAt) ||
      (!allowExpired && expiresAt < now) ||
      expiresAt > now + 24 * 60 * 60 * 1000) return null;
  const message = parts.slice(0, 4).join("|");
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  const signature = Uint8Array.from(parts[4].match(/.{2}/g), byte => parseInt(byte, 16));
  const valid = await crypto.subtle.verify("HMAC", key, signature, new TextEncoder().encode(message));
  return valid ? { user_id: parts[1], item_id: parts[2], expires_at: expiresAt } : null;
}

export { createStarsInvoicePayload, verifyStarsInvoicePayload };

async function telegramStatus(env) {
  const [me, webhook] = await Promise.all([
    telegramApi(env, "getMe"),
    telegramApi(env, "getWebhookInfo")
  ]);
  if (!me.success || !webhook.success) {
    return json({
      success: false,
      bot_api: me.success ? "connected" : "error",
      webhook_api: webhook.success ? "connected" : "error",
      error: me.error || webhook.error
    }, 502);
  }
  return json({
    success: true,
    bot: {
      id: me.result.id,
      username: me.result.username || null,
      first_name: me.result.first_name || null,
      can_join_groups: !!me.result.can_join_groups,
      supports_inline_queries: !!me.result.supports_inline_queries
    },
    webhook: {
      url: webhook.result.url || "",
      configured: !!webhook.result.url,
      pending_update_count: webhook.result.pending_update_count || 0,
      last_error_date: webhook.result.last_error_date || null,
      last_error_message: webhook.result.last_error_message || null,
      max_connections: webhook.result.max_connections || null
    }
  });
}

async function configureTelegramWebhook(request, env) {
  if (!env.CORE_ACCESS_KEY) {
    return error("Telegram setup authorization is not configured.", 503);
  }
  const authorization = request.headers.get("Authorization") || "";
  if (!constantTimeTextEqual(authorization, "Bearer " + env.CORE_ACCESS_KEY)) {
    return error("Unauthorized Telegram setup request.", 401);
  }
  const secret = await getTelegramWebhookSecret(env);
  if (!secret) {
    return error("Set CORE_ACCESS_KEY or TELEGRAM_WEBHOOK_SECRET before configuring Telegram.", 503);
  }
  const targetUrl = new URL("/telegram/webhook", request.url).toString();
  const current = await telegramApi(env, "getWebhookInfo");
  if (!current.success) return error(current.error, current.status || 502);

  const currentUrl = current.result.url || "";
  if (currentUrl && currentUrl !== targetUrl) {
    return json({
      success: false,
      error: "This bot already has a different webhook. It was not overwritten.",
      configured_url: currentUrl,
      expected_url: targetUrl
    }, 409);
  }

  // Keep ASTERION one tap away in every private chat, not only in the
  // first /start or /play reply. The default menu button is persistent.
  const commands = await telegramApi(env, "setMyCommands", {
    commands: [
      { command: "start", description: "Відкрити ASTERION і головне меню" },
      { command: "play", description: "Запустити гру ASTERION" },
      { command: "game", description: "Відкрити космічну арену" },
      { command: "help", description: "Показати команди бота" },
      { command: "imperator", description: "Режим Імператора (доступ обмежено)" }
    ]
  });
  if (!commands.success) return error("Could not configure Telegram bot commands: " + commands.error, commands.status || 502);

  const menu = await telegramApi(env, "setChatMenuButton", {
    menu_button: {
      type: "web_app",
      text: "ГРАТИ В ASTERION",
      web_app: { url: ASTERION_MINI_APP_URL }
    }
  });
  if (!menu.success) return error("Could not configure the ASTERION launch button: " + menu.error, menu.status || 502);

  const configured = await telegramApi(env, "setWebhook", {
    url: targetUrl,
    secret_token: secret,
    allowed_updates: ["message", "pre_checkout_query"],
    drop_pending_updates: false
  });
  if (!configured.success) return error(configured.error, configured.status || 502);

  const checks = {
    telegram_bot_api: true,
    bot_commands: true,
    persistent_game_menu: true,
    webhook: true
  };
  const setupBody = await readBody(request);
  if (setupBody?.verify_imperator === true) {
    const db = env.Allcore_Baza_dannih;
    if (!db) return error("Imperator smoke test failed: D1 binding is missing.", 503);
    try {
      const [snapshot, memory] = await Promise.all([
        getSnapshot(db),
        getMemory(db, "Imperator")
      ]);
      if (!snapshot.database_connected) {
        return error("Imperator smoke test failed: D1 is not connected.", 503);
      }
      const smoke = await runImperatorWithTools(
        db,
        env,
        "Перепровір стан системи. Використай інструмент і коротко підтверди результат.",
        snapshot,
        memory
      );
      if (!smoke.tool_calls_made ||
          ["partial_or_failed", "not_verified", "limit_reached"].includes(smoke.tool_execution_status)) {
        return json({
          success: false,
          error: "Imperator did not complete a verified tool call during the production smoke test.",
          tool_execution_status: smoke.tool_execution_status || "unknown",
          tool_calls_made: smoke.tool_calls_made || 0
        }, 502);
      }
      checks.database = true;
      checks.imperator_tool_call = true;
      checks.tool_calls_made = smoke.tool_calls_made;
    } catch (e) {
      console.error("Imperator production smoke test failed:", e?.message || "unknown error");
      return error("Imperator production smoke test failed.", 502);
    }
  }

  return json({
    success: true,
    configured: true,
    webhook_url: targetUrl,
    checks,
    message: "Telegram webhook is configured."
  });
}

async function sendTelegramText(env, chatId, text, replyMarkup = null) {
  const characters = Array.from(String(text || ""));
  const chunks = [];
  while (characters.length) chunks.push(characters.splice(0, 3900).join(""));
  if (!chunks.length) chunks.push("Імператор не сформував текстову відповідь.");
  for (let index = 0; index < chunks.length; index++) {
    const sent = await telegramApi(env, "sendMessage", {
      chat_id: chatId,
      text: chunks[index],
      disable_web_page_preview: true,
      ...(index === 0 && replyMarkup ? { reply_markup: replyMarkup } : {})
    });
    if (!sent.success) throw new Error(sent.error);
  }
}

async function getTelegramConversationHistory(db, chatId, limit = 12) {
  if (!db || chatId === undefined || chatId === null) return [];
  try {
    const response = await db.prepare(`
      SELECT message, details
      FROM CoreLogs
      WHERE agent_name = 'Imperator'
        AND event_type IN ('telegram_bot_message', 'telegram_chat')
      ORDER BY id DESC
      LIMIT 100
    `).all();
    const rows = (response.results || []).reverse();
    const history = [];
    for (const row of rows) {
      let details = {};
      try {
        details = typeof row.details === "string"
          ? JSON.parse(row.details)
          : (row.details || {});
      } catch {
        details = {};
      }
      const rowChatId = details.telegram_chat_id ?? details.telegram_user_id ?? "";
      if (String(rowChatId) !== String(chatId)) continue;
      if (typeof row.message === "string" && row.message.trim()) {
        history.push({ role: "user", content: row.message.slice(0, 2000) });
      }
      if (typeof details.answer === "string" && details.answer.trim()) {
        history.push({ role: "assistant", content: details.answer.slice(0, 3000) });
      }
    }
    return history.slice(-Math.max(2, Math.min(20, limit)));
  } catch (e) {
    console.warn("Telegram conversation history unavailable:", e?.message || "unknown error");
    return [];
  }
}

async function handleTelegramWebhook(request, env) {
  const expectedSecret = await getTelegramWebhookSecret(env);
  const receivedSecret = request.headers.get("X-Telegram-Bot-Api-Secret-Token") || "";
  if (!expectedSecret || !constantTimeTextEqual(receivedSecret, expectedSecret)) {
    return error("Unauthorized Telegram webhook.", 401);
  }

  const update = await readBody(request);
  if (!update || !Number.isInteger(update.update_id)) {
    return error("Invalid Telegram update.");
  }
  if (update.pre_checkout_query) {
    const query = update.pre_checkout_query;
    const signed = await verifyStarsInvoicePayload(query.invoice_payload, env.CORE_ACCESS_KEY);
    const offer = signed ? getStarsOffer(signed.item_id) : null;
    const valid = !!offer && String(query.from?.id) === signed.user_id &&
      query.currency === "XTR" && Number(query.total_amount) === offer.stars;
    const answer = await telegramApi(env, "answerPreCheckoutQuery", {
      pre_checkout_query_id: query.id,
      ok: valid,
      ...(!valid ? { error_message: "Платіж не пройшов перевірку. Повернись у гру та створи новий рахунок." } : {})
    });
    if (!answer.success) return error("Could not confirm Telegram Stars checkout.", 502);
    return json({ ok: true, pre_checkout_answered: true, approved: valid });
  }

  const message = update.message;
  if (message?.successful_payment) {
    const payment = message.successful_payment;
    const signed = await verifyStarsInvoicePayload(payment.invoice_payload, env.CORE_ACCESS_KEY, Date.now(), true);
    const offer = signed ? getStarsOffer(signed.item_id) : null;
    if (!offer || String(message.from?.id) !== signed.user_id ||
        payment.currency !== "XTR" || Number(payment.total_amount) !== offer.stars ||
        typeof payment.telegram_payment_charge_id !== "string" || !payment.telegram_payment_charge_id) {
      return error("Telegram Stars payment verification failed.", 400);
    }
    const db = env.Allcore_Baza_dannih;
    if (!db) return error("Player database is not configured.", 503);
    try {
      await db.prepare(`CREATE TABLE IF NOT EXISTS VoidInventory (
        user_id TEXT NOT NULL, item_id TEXT NOT NULL, item_type TEXT NOT NULL,
        quantity INTEGER NOT NULL DEFAULT 1, equipped INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY(user_id, item_id)
      )`).run();
      await db.prepare(`CREATE TABLE IF NOT EXISTS VoidStarsPayments (
        telegram_payment_charge_id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL, item_id TEXT NOT NULL, item_type TEXT NOT NULL,
        stars_amount INTEGER NOT NULL, currency TEXT NOT NULL,
        claim_token TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`).run();
      await ensureNewPlayerEconomy(db, String(signed.user_id), "Pilot");
      const claimToken = crypto.randomUUID();
      const paymentGuard = `EXISTS (
        SELECT 1 FROM VoidStarsPayments
        WHERE telegram_payment_charge_id = ? AND claim_token = ?
          AND user_id = ? AND item_id = ?
      )`;
      const statements = [
        db.prepare(`INSERT OR IGNORE INTO VoidStarsPayments
          (telegram_payment_charge_id, user_id, item_id, item_type, stars_amount, currency, claim_token)
          VALUES (?, ?, ?, 'stars_offer', ?, 'XTR', ?)`).bind(
            payment.telegram_payment_charge_id, signed.user_id, offer.id, offer.stars, claimToken
          ),
        db.prepare(`UPDATE VoidPlayerProfiles
          SET coins = coins + ?, updated_at = CURRENT_TIMESTAMP
          WHERE user_id = ? AND ${paymentGuard}`).bind(
            offer.gold, String(signed.user_id), payment.telegram_payment_charge_id, claimToken, String(signed.user_id), offer.id
          )
      ];
      for (const reward of offer.items) {
        const item = GAME_SHOP_ITEMS.find(entry => entry.id === reward.id && entry.type === "booster");
        if (!item || !Number.isSafeInteger(reward.quantity) || reward.quantity < 1) {
          throw new Error("Stars offer contains an invalid booster reward.");
        }
        statements.push(db.prepare(`INSERT INTO VoidInventory
          (user_id, item_id, item_type, quantity)
          SELECT ?, ?, ?, ? WHERE ${paymentGuard}
          ON CONFLICT(user_id, item_id) DO UPDATE
          SET quantity = VoidInventory.quantity + excluded.quantity`).bind(
            String(signed.user_id), item.id, item.type, reward.quantity,
            payment.telegram_payment_charge_id, claimToken, String(signed.user_id), offer.id
          ));
      }
      const results = await db.batch(statements);
      return json({
        ok: true,
        payment_processed: Number(results?.[0]?.meta?.changes) === 1,
        duplicate: Number(results?.[0]?.meta?.changes) !== 1,
        credited_gold: Number(results?.[0]?.meta?.changes) === 1 ? offer.gold : 0,
        granted_boosters: Number(results?.[0]?.meta?.changes) === 1 ? offer.items : []
      });
    } catch (e) {
      console.error("Telegram Stars payment persistence failed:", e);
      return error("Could not save the Telegram Stars purchase.", 503);
    }
  }
  if (!message || !message.chat || message.chat.id === undefined) {
    return json({ ok: true, ignored: true });
  }

  const chatId = message.chat.id;
  const subscriberDb = env.Allcore_Baza_dannih;
  if (subscriberDb) {
    try {
      await subscriberDb.prepare(`CREATE TABLE IF NOT EXISTS TelegramReleaseSubscribers (
        chat_id TEXT PRIMARY KEY, telegram_user_id TEXT, first_seen_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        last_seen_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`).run();
      await subscriberDb.prepare(`INSERT INTO TelegramReleaseSubscribers (chat_id, telegram_user_id)
        VALUES (?, ?) ON CONFLICT(chat_id) DO UPDATE SET
        telegram_user_id = excluded.telegram_user_id, last_seen_at = CURRENT_TIMESTAMP`)
        .bind(String(chatId), message.from?.id ? String(message.from.id) : null).run();
    } catch (subscribeError) {
      console.warn("Telegram release subscriber registration failed:", subscribeError?.message || "unknown error");
    }
  }
  const text = typeof message.text === "string" ? message.text.trim() : "";
  if (!text) return json({ ok: true, ignored: true });

  try {
    if (/^\/start(?:@\w+)?(?:\s|$)/i.test(text)) {
      await sendTelegramText(env, chatId,
        "🚀 Вітаю в ASTERION — космічній грі!\n\nНатисни «ГРАТИ В ASTERION» або введи /play чи /game. Запуск гри працює незалежно від AI-лімітів Імператора.\n\nДля звернення до AI-команди використовуй /imperator.",
        { inline_keyboard: [[{
          text: "🚀 ГРАТИ В ASTERION",
          web_app: { url: ASTERION_MINI_APP_URL }
        }]] }
      );
      return json({ ok: true, command: "start", launch_button: true });
    }
    if (/^\/help(?:@\w+)?(?:\s|$)/i.test(text)) {
      await sendTelegramText(env, chatId,
        "🚀 ГРА: /play або /game — відкрити ASTERION.\n🤖 AI: /imperator — приватний режим Імператора, доступний лише власнику.");
      return json({ ok: true, command: "help" });
    }
    if (/^\/imperator(?:@\w+)?(?:\s|$)/i.test(text)) {
      if (!hasImperatorAccess({ id: message.from?.id }, env)) {
        await sendTelegramText(env, chatId,
          "Доступ до Імператора доступний лише власнику.");
        return json({ ok: true, command: "imperator", processed: false, reason: "unauthorized_user" });
      }
      await sendTelegramText(env, chatId,
        "🤖 Режим Імператора активний. Надішли окремим повідомленням завдання для AI-аналізу. Запуск гри: /play.");
      return json({ ok: true, command: "imperator" });
    }
    if (/^(?:play|\/play(?:@\w+)?|\/game(?:@\w+)?|плей|грати|почати гру)$/iu.test(text)) {
      await sendTelegramText(env, chatId,
        "🚀 ASTERION готовий. Натисни кнопку нижче, щоб відкрити гру.",
        { inline_keyboard: [[{
          text: "ГРАТИ В ASTERION",
          web_app: { url: ASTERION_MINI_APP_URL }
        }]] }
      );
      return json({ ok: true, command: "play", mini_app_url: ASTERION_MINI_APP_URL });
    }

    const senderId = message.from?.id;
    if (!hasImperatorAccess({ id: senderId }, env)) {
      await sendTelegramText(env, chatId,
        "Доступ до Імператора обмежений власником і явно авторизованими делегатами.");
      return json({ ok: true, processed: false, reason: "unauthorized_user" });
    }

    const db = env.Allcore_Baza_dannih;
    if (!db) {
      await sendTelegramText(env, chatId, "Я тимчасово недоступний: не підключена база даних.");
      return json({ ok: true, degraded: true });
    }

    const [snapshot, memory, conversationHistory] = await Promise.all([
      getSnapshot(db),
      getMemory(db, "Imperator"),
      getTelegramConversationHistory(db, chatId, 12)
    ]);
    const result = await runImperatorWithTools(
      db, env, text, snapshot, memory, conversationHistory
    );
    await logEvent(db, "Imperator", "telegram_bot_message", text, {
      telegram_user_id: message.from?.id || null,
      telegram_chat_id: chatId,
      update_id: update.update_id,
      tool_calls_made: result.tool_calls_made,
      tool_execution_status: result.tool_execution_status,
      answer: String(result.answer || "").slice(0, 12000)
    });
    await sendTelegramText(env, chatId, result.answer);
    return json({
      ok: true,
      processed: true,
      tool_calls_made: result.tool_calls_made,
      tool_execution_status: result.tool_execution_status
    });
  } catch (e) {
    console.error("Telegram webhook error:", e?.message || "unknown error");
    try {
      await sendTelegramText(env, chatId,
        "Не вдалося завершити завдання через внутрішню помилку. Спробуй повторити повідомлення трохи пізніше.");
    } catch (sendError) {
      console.error("Telegram error reply failed:", sendError?.message || "unknown error");
      return error("Telegram message delivery failed.", 502);
    }
    return json({ ok: true, processed: false, error: "Imperator execution failed." });
  }
}

// Imperator is strictly private: only the single configured owner Telegram ID is allowed.
// Game administrators and Imperator delegates do not inherit access to this control channel.
function hasImperatorAccess(user, env) {
  const ownerId = String(env.IMPERATOR_OWNER_TELEGRAM_ID || env.TELEGRAM_ALLOWED_USER_ID || "").trim();
  const id = String(user?.id || "").trim();
  return !!ownerId && !!id && id === ownerId;
}

// TELEGRAM MINI APP AUTH
async function validateTelegramWebApp(initData, env) {
  // Support the existing Production secret name without requiring the owner
  // to expose or recreate its value. Prefer the conventional variable name.
  const botToken = env.TELEGRAM_BOT_TOKEN || env.CosmosAsterionBot;
  if (typeof initData !== "string" || !initData || initData.length > 8192 ||
      !botToken) {
    return { ok: false, reason: "Telegram authentication is not configured." };
  }
  try {
    const params = new URLSearchParams(initData);
    const receivedHash = params.get("hash");
    const authDate = Number(params.get("auth_date"));
    const userRaw = params.get("user");
    if (!receivedHash || !/^[a-f0-9]{64}$/i.test(receivedHash) ||
        !Number.isFinite(authDate) || !userRaw) {
      return { ok: false, reason: "Invalid Telegram init data." };
    }
    const now = Math.floor(Date.now() / 1000);
    if (authDate > now + 300 || now - authDate > 86400) {
      return { ok: false, reason: "Telegram session expired. Reopen the Mini App." };
    }
    const checkString = [...params.entries()]
      .filter(([key]) => key !== "hash")
      .sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
      .map(([key, value]) => key + "=" + value)
      .join("\n");
    const encoder = new TextEncoder();
    const baseKey = await crypto.subtle.importKey("raw", encoder.encode("WebAppData"),
      { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const secret = await crypto.subtle.sign("HMAC", baseKey, encoder.encode(botToken));
    const signingKey = await crypto.subtle.importKey("raw", secret,
      { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const digest = await crypto.subtle.sign("HMAC", signingKey, encoder.encode(checkString));
    const calculatedHash = [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, "0")).join("");
    let mismatch = calculatedHash.length ^ receivedHash.length;
    for (let i = 0; i < Math.min(calculatedHash.length, receivedHash.length); i++) {
      mismatch |= calculatedHash.charCodeAt(i) ^ receivedHash.toLowerCase().charCodeAt(i);
    }
    if (mismatch !== 0) return { ok: false, reason: "Telegram signature is invalid." };
    const user = JSON.parse(userRaw);
    // Telegram's HMAC signature authenticates the user. Do not bind access
    // to one Telegram ID: Asterion is intended for multiple players.
    return { ok: true, user };
  } catch {
    return { ok: false, reason: "Could not validate Telegram session." };
  }
}

// --------------------------------------------------
// PANEL
// --------------------------------------------------

function panel() {
  return new Response(`<!DOCTYPE html>
<html lang="uk">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>IMPERATOR | AI HARD CORE</title>
<style>
*{box-sizing:border-box}
body{margin:0;padding:20px;background:#10131b;color:#edf0f7;font-family:Arial,sans-serif}
main{max-width:750px;margin:20px auto}
h1{color:#d9b66f}
input,textarea,button{width:100%;padding:13px;margin:7px 0;border-radius:8px;border:1px solid #41495b;background:#202634;color:white;font-size:15px}
textarea{min-height:100px}
button{background:#a47c36;border:0;font-weight:bold;cursor:pointer}
button:disabled{opacity:.5}
#answer{white-space:pre-wrap;overflow-wrap:anywhere;background:#202634;padding:15px;border-radius:8px;min-height:80px;margin-top:15px}
small{color:#aab2c2}
</style>
</head>
<body>
<main>
<h1>IMPERATOR</h1>
<p>Центральне ядро AI HARD CORE</p>
<label>Секретний ключ</label>
<input id="key" type="password" placeholder="CORE_ACCESS_KEY">
<label>Повідомлення</label>
<textarea id="message" placeholder="Звернення до Імператора..."></textarea>
<button id="send">Надіслати</button>
<small id="status">Очікування...</small>
<div id="answer">Відповідь Імператора з'явиться тут.</div>
</main>
<script>
const key=document.getElementById("key");
const message=document.getElementById("message");
const answer=document.getElementById("answer");
const status=document.getElementById("status");
const send=document.getElementById("send");

send.onclick=async()=>{
 if(!key.value.trim()||!message.value.trim()){
  status.textContent="Заповни ключ і повідомлення.";
  return;
 }
 send.disabled=true;
 status.textContent="Імператор працює...";
 answer.textContent="";
 try{
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),120000);
  let r;
  try{
   r=await fetch("/chat",{
    method:"POST",
    headers:{
     "Content-Type":"application/json",
     "Authorization":"Bearer "+key.value
    },
    body:JSON.stringify({message:message.value}),
    signal:controller.signal
   });
  }finally{
   clearTimeout(timeout);
  }
  const d=await r.json();
  if(!r.ok)throw new Error(d.error||"Помилка сервера");
  answer.textContent=d.answer||"Порожня відповідь.";
  status.textContent="Імператор відповів.";
 }catch(e){
  answer.textContent=e.name==="AbortError"
   ?"Час очікування вичерпано."
   :e.message;
  status.textContent="Помилка.";
 }finally{
  send.disabled=false;
 }
};
</script>
</body>
</html>`, {
    headers: {
      ...corsHeaders,
      "Content-Type": "text/html; charset=utf-8"
    }
  });
}

// --------------------------------------------------
// METADATA ENGINE
// --------------------------------------------------

const METADATA_MAX_BYTES = 2 * 1024 * 1024;
const METADATA_EXTENSIONS = {
  png:["png","image/png"], jpg:["jpeg","image/jpeg"], jpeg:["jpeg","image/jpeg"],
  gif:["gif","image/gif"], webp:["webp","image/webp"], svg:["svg","image/svg+xml"],
  pdf:["pdf","application/pdf"], zip:["zip","application/zip"], gz:["gzip","application/gzip"],
  json:["json","application/json"], html:["html","text/html"], htm:["html","text/html"],
  txt:["text","text/plain"], csv:["csv","text/csv"], xml:["xml","application/xml"],
  mp3:["mp3","audio/mpeg"], wav:["wav","audio/wav"], mp4:["mp4","video/mp4"],
  webm:["webm","video/webm"], ogg:["ogg","application/ogg"], woff:["woff","font/woff"],
  woff2:["woff2","font/woff2"]
};

function startsWithBytes(bytes, signature, offset = 0) {
  return signature.every((value,index) => bytes[offset+index] === value);
}

function detectMetadataLocale(text, hint) {
  const value = typeof hint === "string" ? hint.trim().replace(/_/g,"-") : "";
  if (/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/.test(value)) {
    return {locale:value,source:"explicit_hint",confidence:1};
  }
  if (!text) return {locale:null,source:"unavailable",confidence:0};
  const sample=text.slice(0,12000).toLowerCase();
  if (/[іїєґ]/u.test(sample)) return {locale:"uk",source:"content_heuristic",confidence:0.92};
  if (/[ыэъё]/u.test(sample)) return {locale:"ru",source:"content_heuristic",confidence:0.9};
  if (/[а-я]/u.test(sample)) return {locale:null,source:"ambiguous_cyrillic",confidence:0.35};
  if (/[a-z]/i.test(sample) && /\b(the|and|this|that|with|from|hello|file)\b/i.test(sample)) {
    return {locale:"en",source:"content_heuristic",confidence:0.72};
  }
  return {locale:null,source:"undetermined",confidence:0};
}

function decodeUtf16Bytes(bytes,littleEndian) {
  if (bytes.length % 2 !== 0) throw new Error("Invalid UTF-16 byte length.");
  const chunks = [];
  let units = [];
  for (let i = 0; i < bytes.length; i += 2) {
    const code = littleEndian
      ? bytes[i] | (bytes[i + 1] << 8)
      : (bytes[i] << 8) | bytes[i + 1];
    if (code >= 0xd800 && code <= 0xdbff) {
      if (i + 3 >= bytes.length) throw new Error("Invalid UTF-16 surrogate pair.");
      const next = littleEndian
        ? bytes[i + 2] | (bytes[i + 3] << 8)
        : (bytes[i + 2] << 8) | bytes[i + 3];
      if (next < 0xdc00 || next > 0xdfff) throw new Error("Invalid UTF-16 surrogate pair.");
      units.push(code, next);
      i += 2;
    } else {
      if (code >= 0xdc00 && code <= 0xdfff) throw new Error("Invalid UTF-16 surrogate pair.");
      units.push(code);
    }
    if (units.length >= 8192) {
      chunks.push(String.fromCharCode(...units));
      units = [];
    }
  }
  if (units.length) chunks.push(String.fromCharCode(...units));
  return chunks.join("");
}

function detectFileMetadata(bytes,fileName,options={}) {
  const name=String(fileName||"");
  const ext=name.includes(".") ? name.split(".").pop().toLowerCase() : "";
  const extension=METADATA_EXTENSIONS[ext]||null;
  let filetype="unknown",mimeType="application/octet-stream",binary=false,text=null,charset=null;
  const b=bytes;
  if (startsWithBytes(b,[0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a])) {filetype="png";mimeType="image/png";binary=true;}
  else if (startsWithBytes(b,[0xff,0xd8,0xff])) {filetype="jpeg";mimeType="image/jpeg";binary=true;}
  else if (startsWithBytes(b,[0x47,0x49,0x46,0x38])) {filetype="gif";mimeType="image/gif";binary=true;}
  else if (startsWithBytes(b,[0x52,0x49,0x46,0x46])&&startsWithBytes(b,[0x57,0x45,0x42,0x50],8)) {filetype="webp";mimeType="image/webp";binary=true;}
  else if (startsWithBytes(b,[0x25,0x50,0x44,0x46,0x2d])) {filetype="pdf";mimeType="application/pdf";binary=true;}
  else if (startsWithBytes(b,[0x50,0x4b,0x03,0x04])||startsWithBytes(b,[0x50,0x4b,0x05,0x06])||startsWithBytes(b,[0x50,0x4b,0x07,0x08])) {filetype="zip";mimeType="application/zip";binary=true;}
  else if (startsWithBytes(b,[0x1f,0x8b])) {filetype="gzip";mimeType="application/gzip";binary=true;}
  else if (startsWithBytes(b,[0x49,0x44,0x33])||(b[0]===0xff&&b[1]!==0xfe&&(b[1]&0xe0)===0xe0)) {filetype="mp3";mimeType="audio/mpeg";binary=true;}
  else if (startsWithBytes(b,[0x52,0x49,0x46,0x46])&&startsWithBytes(b,[0x57,0x41,0x56,0x45],8)) {filetype="wav";mimeType="audio/wav";binary=true;}
  else if (startsWithBytes(b,[0x4f,0x67,0x67,0x53])) {filetype="ogg";mimeType="application/ogg";binary=true;}
  else if (startsWithBytes(b,[0x77,0x4f,0x46,0x46])) {filetype="woff";mimeType="font/woff";binary=true;}
  else if (startsWithBytes(b,[0x77,0x4f,0x46,0x32])) {filetype="woff2";mimeType="font/woff2";binary=true;}
  else if (b.length>=12&&String.fromCharCode(...b.slice(4,8))==="ftyp") {filetype="mp4";mimeType="video/mp4";binary=true;}
  else if (startsWithBytes(b,[0x1a,0x45,0xdf,0xa3])) {filetype="webm";mimeType="video/webm";binary=true;}

  if (!binary) {
    let offset=0,encoding="utf-8";
    if (startsWithBytes(b,[0xef,0xbb,0xbf])) offset=3;
    else if (startsWithBytes(b,[0xff,0xfe])) {offset=2;encoding="utf-16le";}
    else if (startsWithBytes(b,[0xfe,0xff])) {offset=2;encoding="utf-16be";}
    const candidate=b.subarray(offset);
    if (encoding !== "utf-8" || !candidate.includes(0)) {
      try {
        text = encoding === "utf-8"
          ? new TextDecoder("utf-8",{fatal:true}).decode(candidate)
          : decodeUtf16Bytes(candidate, encoding === "utf-16le");
        charset=encoding;
        const trimmed=text.trimStart();
        if (/^(?:\{|\[)/.test(trimmed)) {filetype="json";mimeType="application/json";}
        else if (/^(?:<!doctype\s+html|<html[\s>])/i.test(trimmed)) {filetype="html";mimeType="text/html";}
        else if (/^<\?xml\b/i.test(trimmed)) {filetype="xml";mimeType="application/xml";}
        else {filetype="text";mimeType="text/plain";}
      } catch {text=null;charset=null;}
    }
  }
  let detectionSource=binary?"signature":(text!==null?"content":"unknown");
  if (filetype==="unknown"&&extension) {
    filetype=extension[0];mimeType=extension[1];detectionSource="extension_fallback";
    if (mimeType.startsWith("text/")||["application/json","application/xml","image/svg+xml"].includes(mimeType)) {
      try {text=new TextDecoder("utf-8",{fatal:true}).decode(b);charset="utf-8";} catch {charset=null;}
    }
  }
  if (binary) charset=null;
  const locale=detectMetadataLocale(text,options.locale);
  const suppliedAlt=typeof options.alt==="string"?options.alt.trim():"";
  const alt=suppliedAlt&&suppliedAlt.length<=500&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(suppliedAlt)?suppliedAlt:null;
  return {filetype,mime_type:mimeType,locale:locale.locale,locale_source:locale.source,locale_confidence:locale.confidence,charset,alt,detection_source:detectionSource,byte_size:b.length};
}

// --------------------------------------------------
// DAILY GAME ECONOMY
// --------------------------------------------------

async function migrateTwoCurrencyEconomy(db) {
  await db.prepare("DROP TABLE IF EXISTS VoidPlayerResources").run();
  try {
    await db.prepare("DELETE FROM VoidInventory WHERE item_id IN ('mass_kit', 'respawn_reserve')").run();
  } catch (error) {
    if (!/no such table/i.test(String(error?.message || error))) throw error;
  }
  for (const [table, column] of [
    ["VoidPlayerProfiles", "mass_gained"],
    ["VoidDailyStats", "mass_gained"],
    ["VoidPlayerRoundStats", "total_mass_gained"],
    ["VoidPlayerBoosters", "next_round_mass"]
  ]) {
    try {
      await db.prepare(`ALTER TABLE ${table} DROP COLUMN ${column}`).run();
    } catch (error) {
      const message = String(error?.message || error);
      if (!/no such column|no such table|cannot drop column/i.test(message)) {
        console.warn("Legacy economy cleanup deferred:", table + "." + column, message);
      }
    }
  }
}

async function ensureVoidDailyTables(db) {
  await db.prepare(`
    CREATE TABLE IF NOT EXISTS VoidDailyStats (
      user_id TEXT NOT NULL,
      stat_date TEXT NOT NULL,
      pellets_collected INTEGER NOT NULL DEFAULT 0,
      
      players_eaten INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY(user_id, stat_date)
    )
  `).run();
  await db.prepare(`
    CREATE TABLE IF NOT EXISTS VoidQuestClaims (
      user_id TEXT NOT NULL,
      claim_date TEXT NOT NULL,
      quest_id TEXT NOT NULL,
      reward_gold INTEGER NOT NULL,
      claimed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY(user_id, claim_date, quest_id)
    )
  `).run();
  await db.prepare(`
    CREATE TABLE IF NOT EXISTS VoidDailyClaims (
      user_id TEXT NOT NULL,
      claim_date TEXT NOT NULL,
      reward_gold INTEGER NOT NULL,
      claimed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY(user_id, claim_date)
    )
  `).run();
}

// --------------------------------------------------
// MAIN WORKER
// --------------------------------------------------

export default {
  async scheduled(controller, env, ctx) {
    ctx.waitUntil(processImperatorInbox(env));
  },

  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method;

    if (method === "OPTIONS") {
      const requestedHeaders = request.headers.get("Access-Control-Request-Headers");
      const headers = new Headers(corsHeaders);
      if (requestedHeaders) headers.set("Access-Control-Allow-Headers", requestedHeaders);
      return new Response(null, { status: 204, headers });
    }

    // Serve the ASTERION Mini App from the same Worker hostname as its API.
    // This avoids a separate Pages hostname/DNS dependency for Telegram launch.
    if ((path === "/play" || path === "/play/") && method === "GET") {
      if (!env.ASSETS) return error("Mini App static assets are not configured.", 503);
      const assetUrl = new URL(request.url);
      // Fetch the explicit asset path rather than the "/" directory alias.
      // This avoids serving a stale root alias after an asset-only release.
      assetUrl.pathname = "/index.html";
      const assetResponse = await env.ASSETS.fetch(new Request(assetUrl, request));
      const headers = new Headers(assetResponse.headers);
      headers.set("Cache-Control", "no-store, max-age=0");
      return new Response(assetResponse.body, {
        status: assetResponse.status,
        statusText: assetResponse.statusText,
        headers
      });
    }

    // Serve Mini App files requested by the HTML document (audio engine,
    // stylesheets, icons and other static assets). With run_worker_first=true
    // these requests reach the Worker before the asset binding automatically.
    if (method === "GET" && env.ASSETS &&
        /\.(?:js|mjs|css|png|jpe?g|webp|svg|ico|woff2?|mp3|ogg|wav)$/i.test(path)) {
      return env.ASSETS.fetch(request);
    }

    if (path === "/" && method === "GET") {
      return json({
        system: "AI HARD CORE",
        coordinator: "Imperator",
        version: "2.2",
        status: "online"
      });
    }

    if (path === "/panel" && method === "GET") {
      return panel();
    }

    // Публічна діагностика без розкриття даних агентів.
    if (path === "/health" && method === "GET") {
      const snapshot = await getSnapshot(env.Allcore_Baza_dannih);

      const workersAI = !!env.Imperator;
      const aiFallbackConfigured = isFallbackConfigured(env);
      const ready = snapshot.database_connected && workersAI;

      return json({
        system: "AI HARD CORE",
        version: "2.2",
        status: ready ? "ready" : "degraded",
        checks: {
          database: snapshot.database_connected,
          workers_ai: workersAI,
          ai_fallback_configured: aiFallbackConfigured
        }
      }, ready ? 200 : 503);
    }

    if (path === "/telegram/release-announcement" && method === "POST") {
      const db = env.Allcore_Baza_dannih;
      if (!db) return error("D1 database binding is missing.", 503);
      const authorization = request.headers.get("Authorization") || "";
      const suppliedKey = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
      if (!env.CORE_ACCESS_KEY || !constantTimeTextEqual(suppliedKey, env.CORE_ACCESS_KEY)) {
        return error("Unauthorized release announcement.", 401);
      }
      const body = await readBody(request);
      if (!body) return error("Invalid release announcement JSON.");
      const version = String(body.version || "").trim().slice(0, 40);
      const url = String(body.url || ASTERION_MINI_APP_URL).trim().slice(0, 500);
      if (!version) return error("Release version is required.");
      let notice;
      try {
        notice = createAsterionReleaseNotice(version, url, body.changes);
      } catch {
        return error("ASTERION release link must be a valid HTTPS URL.");
      }
      await db.prepare(`CREATE TABLE IF NOT EXISTS TelegramReleaseAnnouncements (
        version TEXT PRIMARY KEY, title TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        delivered_count INTEGER NOT NULL DEFAULT 0
      )`).run();
      const existing = await db.prepare("SELECT version, delivered_count FROM TelegramReleaseAnnouncements WHERE version = ?").bind(version).first();
      if (existing && Number(existing.delivered_count || 0) > 0) {
        return json({
          success: true,
          duplicate: true,
          delivered: Number(existing.delivered_count || 0),
          version
        });
      }
      await db.prepare(`CREATE TABLE IF NOT EXISTS TelegramReleaseSubscribers (
        chat_id TEXT PRIMARY KEY, telegram_user_id TEXT, first_seen_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        last_seen_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`).run();
      const chats = await db.prepare(`
        SELECT chat_id FROM TelegramReleaseSubscribers
        UNION
        SELECT DISTINCT CAST(json_extract(details, '$.telegram_chat_id') AS TEXT) AS chat_id
        FROM CoreLogs
        WHERE agent_name = 'Imperator' AND event_type = 'telegram_bot_message'
          AND json_valid(details) AND json_extract(details, '$.telegram_chat_id') IS NOT NULL
        ORDER BY chat_id
      `).all();
      const chatIds = (chats.results || []).map(row => row.chat_id).filter(Boolean);
      let delivered = 0, failed = 0;
      for (const chatId of chatIds) {
        const sent = await telegramApi(env, "sendMessage", {
          chat_id: chatId,
          text: notice.message,
          disable_web_page_preview: true,
          reply_markup: { inline_keyboard: [[{
            text: "🔄 ОНОВИТИ ГРУ",
            web_app: { url: notice.updateUrl }
          }]] }
        });
        if (sent.success) delivered++; else failed++;
      }
      if (existing) {
        await db.prepare("UPDATE TelegramReleaseAnnouncements SET delivered_count = ?, title = ? WHERE version = ?")
          .bind(delivered, "Оновлення ASTERION", version).run();
      } else {
        await db.prepare("INSERT INTO TelegramReleaseAnnouncements (version, title, delivered_count) VALUES (?, ?, ?)")
          .bind(version, "Оновлення ASTERION", delivered).run();
      }
      return json({
        success: true,
        pending: delivered === 0,
        version,
        recipients: chatIds.length,
        delivered,
        failed
      });
    }

    // Telegram Bot API status and webhook lifecycle.
    if (path === "/telegram/status" && method === "GET") {
      return await telegramStatus(env);
    }

    if (path === "/telegram/setup" && method === "POST") {
      return await configureTelegramWebhook(request, env);
    }

    if (path === "/telegram/webhook" && method === "POST") {
      return await handleTelegramWebhook(request, env);
    }

    // Public, aggregate-only live count. Player identities are never exposed here.
    if (path === "/game/online" && method === "GET") {
      if (!env.GAME_ROOMS || !env.CORE_ACCESS_KEY) return error("Live player count is not configured.", 503);
      try {
        const rooms = await Promise.all(["orbit-01", "nebula-02"].map(async room => {
          const stub = env.GAME_ROOMS.get(env.GAME_ROOMS.idFromName(room));
          const response = await stub.fetch(new Request("https://asterion.internal/online?room=" + encodeURIComponent(room), {
            headers: { "X-Asterion-Internal-Key": env.CORE_ACCESS_KEY }
          }));
          if (!response.ok) throw new Error("Live count unavailable for " + room);
          const data = await response.json();
          return { room, online_count: Math.max(0, Number(data.online_count) || 0), player_ids: Array.isArray(data.players) ? data.players.map(player => String(player.player_id || "")).filter(Boolean) : [] };
        }));
        const onlineCount = new Set(rooms.flatMap(room => room.player_ids)).size;
        return json({ success: true, online_count: onlineCount, rooms: rooms.map(({ room, online_count }) => ({ room, online_count })), counted_at: new Date().toISOString() }, 200);
      } catch (e) {
        console.error("ASTERION live count failed:", e);
        return error("Live player count is temporarily unavailable.", 503);
      }
    }

    // Guest multiplayer tickets are bound to a random browser-local secret.
    // They grant gameplay identity only; they do not authenticate Telegram or Imperator access.
    if (path === "/game/guest-ticket" && method === "POST") {
      const body = await readBody(request);
      const room = typeof body?.room === "string" ? body.room.trim().toLowerCase() : "";
      const deviceKey = typeof body?.device_key === "string" ? body.device_key.toLowerCase() : "";
      if (!isAllowedGameRoom(room)) return error("Unknown game room.", 404);
      if (!/^[a-f0-9]{64}$/.test(deviceKey)) return error("Invalid guest device key.", 400);
      if (!env.CORE_ACCESS_KEY) return error("Game ticket signing is not configured.", 503);
      if (!env.GAME_ROOMS) return error("Multiplayer room service is not configured.", 503);
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(deviceKey));
      const deviceId = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
      const ticket = await createGameTicket({
        user_id: "guest-" + deviceId,
        name: "Guest-" + deviceId.slice(0, 4).toUpperCase(),
        room,
        is_owner: false,
        is_guest: true,
        exp: Date.now() + 90_000
      }, env.CORE_ACCESS_KEY);
      return json({ success: true, ticket, expires_in: 90, guest: true });
    }

    // Multiplayer authentication and short-lived room tickets.
    // Telegram initData is verified here; the browser never receives CORE_ACCESS_KEY.
    if (path === "/game/room-ticket" && method === "POST") {
      const body = await readBody(request);
      const room = typeof body?.room === "string" ? body.room.trim().toLowerCase() : "";
      if (!isAllowedGameRoom(room)) return error("Unknown game room.", 404);
      const auth = await validateTelegramWebApp(body?.initData || "", env);
      if (!auth.ok) return error(auth.reason, 401);
      if (!env.CORE_ACCESS_KEY) return error("Game ticket signing is not configured.", 503);
      if (!env.GAME_ROOMS) return error("Multiplayer room service is not configured.", 503);
      const user = auth.user || {};
      let selectedHeroId = HERO_DEFAULT;
      if (env.Allcore_Baza_dannih) {
        try {
          const selection = await env.Allcore_Baza_dannih.prepare("SELECT hero_id FROM VoidPlayerHeroSelections WHERE user_id = ?").bind(String(user.id)).first();
          if (selection && Object.hasOwn(HEROES, selection.hero_id)) selectedHeroId = selection.hero_id;
        } catch (heroError) {
          console.warn("Hero selection lookup skipped; using legacy default:", heroError);
        }
      }
      const ownerId = env.IMPERATOR_OWNER_TELEGRAM_ID || env.TELEGRAM_ALLOWED_USER_ID;
      let clanPrefix = "";
      if (env.Allcore_Baza_dannih) {
        try {
          await ensureClanSchema(env.Allcore_Baza_dannih);
          const clan = await getPlayerClan(env.Allcore_Baza_dannih, String(user.id));
          if (clan?.tag) clanPrefix = `[${clan.tag}] `;
        } catch (clanError) {
          console.error("Clan tag lookup failed:", clanError);
        }
      }
      const pilotName = [user.first_name, user.last_name].filter(Boolean).join(" ") || user.username || "Pilot";
      const ticket = await createGameTicket({
        user_id: String(user.id),
        hero_id: selectedHeroId,
        name: (clanPrefix + pilotName).slice(0, 24),
        room,
        is_owner: !!ownerId && String(user.id) === String(ownerId),
        exp: Date.now() + 90_000
      }, env.CORE_ACCESS_KEY);
      return json({ success: true, ticket, expires_in: 90 });
    }

    if (path === "/game/room-connect" && method === "GET") {
      if (request.headers.get("Upgrade") !== "websocket") {
        return error("WebSocket upgrade required.", 426);
      }
      if (!env.GAME_ROOMS) return error("Multiplayer room service is not configured.", 503);
      const room = url.searchParams.get("room") || "";
      if (!isAllowedGameRoom(room)) return error("Unknown game room.", 404);
      const id = env.GAME_ROOMS.idFromName(room);
      const stub = env.GAME_ROOMS.get(id);
      return stub.fetch(request);
    }

    if (path === "/game/quests" && method === "POST") {
      const body = await readBody(request);
      const auth = await validateTelegramWebApp(body?.initData || "", env);
      if (!auth.ok) return error(auth.reason, 401);
      const db = env.Allcore_Baza_dannih;
      if (!db) return error("Player database is not configured.", 503);
      const userId = String(auth.user.id);
      const displayName = [auth.user.first_name, auth.user.last_name].filter(Boolean).join(" ") || auth.user.username || "Pilot";
      try {
        await db.prepare(`CREATE TABLE IF NOT EXISTS VoidPlayerProfiles (
          user_id TEXT PRIMARY KEY, display_name TEXT NOT NULL DEFAULT 'Pilot',
          xp INTEGER NOT NULL DEFAULT 0, coins INTEGER NOT NULL DEFAULT 0,
          pellets_collected INTEGER NOT NULL DEFAULT 0, 
          updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`).run();
        await ensureNewPlayerEconomy(db, userId, displayName);
        await ensureVoidDailyTables(db);
        const date = getKyivDateKey();
        const [stats, claims] = await Promise.all([
          db.prepare(`SELECT pellets_collected, players_eaten FROM VoidDailyStats WHERE user_id = ? AND stat_date = ?`).bind(userId, date).first(),
          db.prepare(`SELECT quest_id FROM VoidQuestClaims WHERE user_id = ? AND claim_date = ?`).bind(userId, date).all()
        ]);
        const claimedIds = (claims.results || []).map(item => item.quest_id);
        return json({
          success: true,
          date,
          quests: getDailyQuestProgress(stats || {}, claimedIds),
          stats: stats || { pellets_collected: 0, players_eaten: 0 },
          daily_reward_gold: QUEST_CONFIG.dailyRewardGold
        });
      } catch (e) {
        console.error("Daily quest load failed:", e);
        return error("Could not load daily quests.", 500);
      }
    }

    if (path === "/game/claim-quest" && method === "POST") {
      const body = await readBody(request);
      const auth = await validateTelegramWebApp(body?.initData || "", env);
      if (!auth.ok) return error(auth.reason, 401);
      const db = env.Allcore_Baza_dannih;
      if (!db) return error("Player database is not configured.", 503);
      const userId = String(auth.user.id);
      const displayName = [auth.user.first_name, auth.user.last_name].filter(Boolean).join(" ") || auth.user.username || "Pilot";
      const quest = QUEST_CONFIG.dailyQuests.find(item => item.id === body?.quest_id);
      if (!quest) return error("Unknown daily quest.", 404);
      try {
        await db.prepare(`CREATE TABLE IF NOT EXISTS VoidPlayerProfiles (
          user_id TEXT PRIMARY KEY, display_name TEXT NOT NULL DEFAULT 'Pilot',
          xp INTEGER NOT NULL DEFAULT 0, coins INTEGER NOT NULL DEFAULT 0,
          pellets_collected INTEGER NOT NULL DEFAULT 0, 
          updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`).run();
        await ensureNewPlayerEconomy(db, userId, displayName);
        await ensureVoidDailyTables(db);
        const date = getKyivDateKey();
        const stats = await db.prepare(`SELECT pellets_collected, players_eaten FROM VoidDailyStats WHERE user_id = ? AND stat_date = ?`).bind(userId, date).first();
        const claims = await db.prepare(`SELECT quest_id FROM VoidQuestClaims WHERE user_id = ? AND claim_date = ?`).bind(userId, date).all();
        const progress = getDailyQuestProgress(stats || {}, (claims.results || []).map(item => item.quest_id));
        const current = progress.find(item => item.id === quest.id);
        if (!current?.claimable) return error(current?.claimed ? "Quest reward already claimed." : "Quest is not complete yet.", 409);
        const claim = await claimQuestGoldReward(db, userId, date, quest);
        if (!claim.success) return error(claim.error, 409);
        const profile = await db.prepare(`SELECT display_name, xp, coins, pellets_collected FROM VoidPlayerProfiles WHERE user_id = ?`).bind(userId).first();
        return json({ success: true, quest_id: quest.id, reward_gold: quest.rewardGold, profile: withGoldAlias(profile) });
      } catch (e) {
        console.error("Daily quest claim failed:", e);
        return error("Could not claim quest reward.", 500);
      }
    }

    if (path === "/game/rewards" && method === "POST") {
      const body = await readBody(request);
      const auth = await validateTelegramWebApp(body?.initData || "", env);
      if (!auth.ok) return error(auth.reason, 401);
      const db = env.Allcore_Baza_dannih;
      if (!db) return error("Player database is not configured.", 503);
      const userId = String(auth.user.id);
      const displayName = [auth.user.first_name, auth.user.last_name].filter(Boolean).join(" ") || auth.user.username || "Pilot";
      try {
        await db.prepare(`CREATE TABLE IF NOT EXISTS VoidPlayerProfiles (
          user_id TEXT PRIMARY KEY, display_name TEXT NOT NULL DEFAULT 'Pilot',
          xp INTEGER NOT NULL DEFAULT 0, coins INTEGER NOT NULL DEFAULT 0,
          pellets_collected INTEGER NOT NULL DEFAULT 0, 
          updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`).run();
        await ensureNewPlayerEconomy(db, userId, displayName);
        await ensureVoidDailyTables(db);
        const date = getKyivDateKey();
        let claimed = false;
        if (body?.action === "claim_daily") {
          const claim = await claimDailyGoldReward(db, userId, date, QUEST_CONFIG.dailyRewardGold);
          if (!claim.success) return error(claim.error, 409);
          claimed = true;
        }
        const [claim, profile] = await Promise.all([
          db.prepare(`SELECT claim_date FROM VoidDailyClaims WHERE user_id = ? AND claim_date = ?`).bind(userId, date).first(),
          db.prepare(`SELECT display_name, xp, coins, pellets_collected FROM VoidPlayerProfiles WHERE user_id = ?`).bind(userId).first()
        ]);
        return json({
          success: true,
          date,
          claimed: !!claim,
          reward_gold: QUEST_CONFIG.dailyRewardGold,
          profile: withGoldAlias(profile)
        });
      } catch (e) {
        console.error("Daily reward request failed:", e);
        return error("Could not load or claim daily reward.", 500);
      }
    }


    if (path === "/game/tutorial/start" && method === "POST") {
      const body = await readBody(request);
      const auth = await validateTelegramWebApp(body?.initData || "", env);
      if (!auth.ok) return error(auth.reason, 401);
      const db = env.Allcore_Baza_dannih;
      if (!db) return error("Player database is not configured.", 503);
      const userId = String(auth.user.id);
      const displayName = [auth.user.first_name, auth.user.last_name].filter(Boolean).join(" ") || auth.user.username || "Pilot";
      try {
        await db.batch([
          db.prepare(`CREATE TABLE IF NOT EXISTS VoidPlayerProfiles (
            user_id TEXT PRIMARY KEY, display_name TEXT NOT NULL DEFAULT 'Pilot',
            xp INTEGER NOT NULL DEFAULT 0, coins INTEGER NOT NULL DEFAULT 0,
            pellets_collected INTEGER NOT NULL DEFAULT 0, 
            updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
          )`),
          db.prepare(`CREATE TABLE IF NOT EXISTS VoidInventory (
            user_id TEXT NOT NULL, item_id TEXT NOT NULL, item_type TEXT NOT NULL,
            quantity INTEGER NOT NULL DEFAULT 1, equipped INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(user_id, item_id)
          )`),
          db.prepare(`CREATE TABLE IF NOT EXISTS VoidPlayerRoundStats (
            user_id TEXT PRIMARY KEY, rounds_played INTEGER NOT NULL DEFAULT 0,
            wins INTEGER NOT NULL DEFAULT 0, best_score REAL NOT NULL DEFAULT 0,
            total_absorptions INTEGER NOT NULL DEFAULT 0, total_pellets INTEGER NOT NULL DEFAULT 0,
            total_ total_events_survived INTEGER NOT NULL DEFAULT 0,
            total_hunter_defeats INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
          )`),
          db.prepare(`CREATE TABLE IF NOT EXISTS VoidTutorialSessions (
            user_id TEXT PRIMARY KEY, rounds_played_at_start INTEGER NOT NULL DEFAULT 0,
            started_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
          )`)
        ]);
        await ensureNewPlayerEconomy(db, userId, displayName);
        try {
          await db.prepare(`ALTER TABLE VoidTutorialSessions ADD COLUMN rounds_played_at_start INTEGER NOT NULL DEFAULT 0`).run();
        } catch {}
        await db.batch([
          db.prepare(`INSERT OR IGNORE INTO VoidTutorialSessions (user_id, rounds_played_at_start)
            VALUES (?, COALESCE((SELECT rounds_played FROM VoidPlayerRoundStats WHERE user_id = ?), 0))`).bind(userId, userId),
          db.prepare(`INSERT INTO VoidInventory (user_id, item_id, item_type, quantity, equipped)
            SELECT ?, 'boost_5m', 'booster', 1, 0 WHERE changes() = 1
            ON CONFLICT(user_id, item_id) DO UPDATE SET quantity = quantity + 1`).bind(userId)
        ]);
        return json({ success: true, training_booster: "boost_5m" });
      } catch (e) {
        console.error("Tutorial start failed:", e);
        return error("Could not prepare tutorial session.", 500);
      }
    }

    if (path === "/game/tutorial/claim" && method === "POST") {
      const body = await readBody(request);
      const auth = await validateTelegramWebApp(body?.initData || "", env);
      if (!auth.ok) return error(auth.reason, 401);
      const db = env.Allcore_Baza_dannih;
      if (!db) return error("Player database is not configured.", 503);
      const userId = String(auth.user.id);
      const displayName = [auth.user.first_name, auth.user.last_name].filter(Boolean).join(" ") || auth.user.username || "Pilot";
      try {
        await db.batch([
          db.prepare(`CREATE TABLE IF NOT EXISTS VoidPlayerProfiles (
            user_id TEXT PRIMARY KEY, display_name TEXT NOT NULL DEFAULT 'Pilot',
            xp INTEGER NOT NULL DEFAULT 0, coins INTEGER NOT NULL DEFAULT 0,
            pellets_collected INTEGER NOT NULL DEFAULT 0, 
            updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
          )`),
          db.prepare(`CREATE TABLE IF NOT EXISTS VoidPlayerRoundStats (
            user_id TEXT PRIMARY KEY, rounds_played INTEGER NOT NULL DEFAULT 0,
            wins INTEGER NOT NULL DEFAULT 0, best_score REAL NOT NULL DEFAULT 0,
            total_absorptions INTEGER NOT NULL DEFAULT 0, total_pellets INTEGER NOT NULL DEFAULT 0,
            total_ total_events_survived INTEGER NOT NULL DEFAULT 0,
            total_hunter_defeats INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
          )`),
          db.prepare(`CREATE TABLE IF NOT EXISTS VoidInventory (
            user_id TEXT NOT NULL, item_id TEXT NOT NULL, item_type TEXT NOT NULL,
            quantity INTEGER NOT NULL DEFAULT 1, equipped INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(user_id, item_id)
          )`),
          db.prepare(`CREATE TABLE IF NOT EXISTS VoidTutorialClaims (
            user_id TEXT PRIMARY KEY, claimed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
          )`)
        ]);
        await ensureNewPlayerEconomy(db, userId, displayName);
        try {
          await db.prepare(`ALTER TABLE VoidTutorialSessions ADD COLUMN rounds_played_at_start INTEGER NOT NULL DEFAULT 0`).run();
        } catch {}
        const [stats, session] = await Promise.all([
          db.prepare(`SELECT rounds_played FROM VoidPlayerRoundStats WHERE user_id = ?`).bind(userId).first(),
          db.prepare(`SELECT rounds_played_at_start FROM VoidTutorialSessions WHERE user_id = ?`).bind(userId).first()
        ]);
        if (!session || Number(stats?.rounds_played || 0) <= Number(session.rounds_played_at_start || 0)) {
          return error("Start the academy and complete one full round before claiming the training reward.", 409);
        }
        const claimBatch = await db.batch([
          db.prepare(`INSERT OR IGNORE INTO VoidTutorialClaims (user_id) VALUES (?)`).bind(userId),
          db.prepare(`UPDATE VoidPlayerProfiles SET coins = coins + 500, xp = xp + 100, updated_at = CURRENT_TIMESTAMP WHERE user_id = ? AND changes() = 1`).bind(userId),
          db.prepare(`INSERT INTO VoidInventory (user_id, item_id, item_type, quantity, equipped) SELECT ?, 'boost_5m', 'booster', 1, 0 WHERE changes() = 1 ON CONFLICT(user_id, item_id) DO UPDATE SET quantity = quantity + 1`).bind(userId)
        ]);
        const newlyClaimed = Number(claimBatch?.[0]?.meta?.changes || 0) > 0;
        const [claim, profile] = await Promise.all([
          db.prepare(`SELECT claimed_at FROM VoidTutorialClaims WHERE user_id = ?`).bind(userId).first(),
          db.prepare(`SELECT display_name, xp, coins FROM VoidPlayerProfiles WHERE user_id = ?`).bind(userId).first()
        ]);
        const isClaimed = !!claim;
        return json({ success: true, claimed: isClaimed, newly_claimed: newlyClaimed, reward: { gold: 500, xp: 100, booster: "boost_5m" }, profile: withGoldAlias(profile) });
      } catch (e) {
        console.error("Tutorial reward claim failed:", e);
        return error("Could not claim tutorial reward.", 500);
      }
    }

    if (path === "/game/clans" && method === "POST") {
      const body = await readBody(request);
      const auth = await validateTelegramWebApp(body?.initData || "", env);
      if (!auth.ok) return error(auth.reason, 401);
      const db = env.Allcore_Baza_dannih;
      if (!db) return error("Player database is not configured.", 503);
      const userId = String(auth.user.id);
      const displayName = [auth.user.first_name, auth.user.last_name].filter(Boolean).join(" ") || auth.user.username || "Pilot";
      try {
        await db.batch([
          db.prepare(`CREATE TABLE IF NOT EXISTS VoidPlayerProfiles (
            user_id TEXT PRIMARY KEY, display_name TEXT NOT NULL DEFAULT 'Pilot',
            xp INTEGER NOT NULL DEFAULT 0, coins INTEGER NOT NULL DEFAULT 0,
            pellets_collected INTEGER NOT NULL DEFAULT 0, 
            updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
          )`),
          db.prepare(`CREATE TABLE IF NOT EXISTS VoidInventory (
            user_id TEXT NOT NULL, item_id TEXT NOT NULL, item_type TEXT NOT NULL,
            quantity INTEGER NOT NULL DEFAULT 1, equipped INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(user_id, item_id)
          )`)
        ]);
        await ensureNewPlayerEconomy(db, userId, displayName);
        await ensureClanSchema(db);
        let result = { success: true };
        switch (body?.action) {
          case "create":
            result = await createPlayerClan(db, userId, displayName, body.name, body.tag);
            break;
          case "join":
            result = await joinPlayerClan(db, userId, body.clan_id);
            break;
          case "chat":
            result = await postClanMessage(db, userId, displayName, body.message);
            break;
          case "offer":
            result = await offerClanBooster(db, userId, displayName, body.item_id, body.quantity);
            break;
          case "request":
            result = await requestClanBooster(db, userId, displayName, body.item_id, body.quantity, body.message);
            break;
          case "claim":
            result = await claimClanBooster(db, userId, body.message_id);
            break;
          case "treasury_buy": {
            const item = GAME_SHOP_ITEMS.find(entry => entry.id === body.item_id);
            if (!item || Number(item.stars_price) > 0 && !Number(item.price)) return error("Невідомий предмет.", 404);
            result = await purchaseFromClanTreasury(db, userId, item);
            break;
          }
          case "treasury_claim":
            result = await claimFromClanTreasury(db, userId, body.item_id);
            break;
          case "upgrade":
            result = await upgradeClan(db, userId);
            break;
          case "craft":
            result = await craftClanBooster(db, userId, body.recipe_id);
            break;
          case "facility_upgrade":
            result = await upgradeClanFacility(db, userId, body.facility_id);
            break;
          case "research":
            result = await researchClanTechnology(db, userId, body.research_id);
            break;
          case "set_role":
            result = await setClanMemberRole(db, userId, body.target_user_id, body.role);
            break;
          case "kick":
            result = await kickClanMember(db, userId, body.target_user_id);
            break;
          case "leave":
            result = await leavePlayerClan(db, userId);
            break;
          case "transfer_leadership":
            result = await transferClanLeadership(db, userId, body.target_user_id);
            break;
          case "mine_resource":
            result = await mineClanResource(db, userId, body.resource_id);
            break;
          case "claim_task":
            result = await claimClanTask(db, userId, body.task_id);
            break;
          case "start_expedition":
            result = await startClanExpedition(db, userId, body.expedition_id);
            break;
          case "claim_expedition":
            result = await claimClanExpedition(db, userId);
            break;
          case "state":
          case undefined:
            break;
          default:
            return error("Unknown clan action.", 400);
        }
        if (!result.success) return error(result.error || "Clan action failed.", 409);
        const state = await getClanState(db, userId);
        return json({ success: true, action: body?.action || "state", result, state,
          config: { max_members: CLAN_CONFIG.maxMembers, max_message_length: CLAN_CONFIG.maxMessageLength } });
      } catch (e) {
        console.error("Clan operation failed:", e);
        return error("Unable to process clan operation.", 503);
      }
    }

    if (path === "/game/referrals" && method === "POST") {
      const body = await readBody(request);
      const auth = await validateTelegramWebApp(body?.initData || "", env);
      if (!auth.ok) return error(auth.reason, 401);
      const db = env.Allcore_Baza_dannih;
      if (!db) return error("Player database is not configured.", 503);
      const userId = String(auth.user.id);
      const requestedCode = String(body?.ref_code || "").trim().toUpperCase();
      if (requestedCode && !/^AST-[A-F0-9]{8}$/.test(requestedCode)) return error("Invalid referral code.", 400);
      try {
        await db.batch([
          db.prepare(`CREATE TABLE IF NOT EXISTS VoidReferralCodes (
            user_id TEXT PRIMARY KEY,
            code TEXT NOT NULL UNIQUE,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
          )`),
          db.prepare(`CREATE TABLE IF NOT EXISTS VoidReferralClaims (
            invitee_id TEXT PRIMARY KEY,
            referrer_id TEXT NOT NULL,
            rewarded INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
          )`),
          db.prepare(`CREATE INDEX IF NOT EXISTS idx_void_referral_claims_referrer
            ON VoidReferralClaims(referrer_id)`)
        ]);
        let own = await db.prepare("SELECT code FROM VoidReferralCodes WHERE user_id = ?").bind(userId).first();
        if (!own?.code) {
          for (let attempt = 0; attempt < 4 && !own?.code; attempt++) {
            const code = "AST-" + crypto.randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase();
            await db.prepare("INSERT OR IGNORE INTO VoidReferralCodes (user_id, code) VALUES (?, ?)").bind(userId, code).run();
            own = await db.prepare("SELECT code FROM VoidReferralCodes WHERE user_id = ?").bind(userId).first();
          }
        }
        if (!own?.code) throw new Error("Could not create referral code.");
        let newlyRewarded = false;
        if (requestedCode) {
          const existingClaim = await db.prepare("SELECT referrer_id, rewarded FROM VoidReferralClaims WHERE invitee_id = ?").bind(userId).first();
          if (!existingClaim) {
            const existingRounds = await db.prepare("SELECT rounds_played FROM VoidPlayerRoundStats WHERE user_id = ?").bind(userId).first();
            if (Number(existingRounds?.rounds_played) > 0) return error("Referral codes can only be applied before your first match.", 409);
            const referrer = await db.prepare("SELECT user_id FROM VoidReferralCodes WHERE code = ?").bind(requestedCode).first();
            if (!referrer) return error("Referral code was not found.", 404);
            if (String(referrer.user_id) === userId) return error("You cannot use your own referral code.", 400);
            if (requestedCode !== own.code) {
              const claimResult = await db.batch([
              db.prepare(`INSERT OR IGNORE INTO VoidReferralClaims (invitee_id, referrer_id)
                SELECT ?, user_id FROM VoidReferralCodes WHERE code = ? AND user_id <> ?`)
                .bind(userId, requestedCode, userId),
              db.prepare(`UPDATE VoidPlayerProfiles SET coins = coins + 500, updated_at = CURRENT_TIMESTAMP
                WHERE user_id = (SELECT referrer_id FROM VoidReferralClaims WHERE invitee_id = ? AND rewarded = 0)
                AND EXISTS (SELECT 1 FROM VoidReferralClaims WHERE invitee_id = ? AND rewarded = 0)`)
                .bind(userId, userId),
              db.prepare(`UPDATE VoidPlayerProfiles SET coins = coins + 250, updated_at = CURRENT_TIMESTAMP
                WHERE user_id = ? AND EXISTS (SELECT 1 FROM VoidReferralClaims WHERE invitee_id = ? AND rewarded = 0)`)
                .bind(userId, userId),
              db.prepare("UPDATE VoidReferralClaims SET rewarded = 1 WHERE invitee_id = ? AND rewarded = 0").bind(userId)
            ]);
              newlyRewarded = Number(claimResult?.[0]?.meta?.changes) === 1 && Number(claimResult?.[3]?.meta?.changes) === 1;
            }
          }
        }
        const [count, claim, profile] = await Promise.all([
          db.prepare("SELECT COUNT(*) AS total FROM VoidReferralClaims WHERE referrer_id = ? AND rewarded = 1").bind(userId).first(),
          db.prepare("SELECT referrer_id, rewarded FROM VoidReferralClaims WHERE invitee_id = ?").bind(userId).first(),
          db.prepare("SELECT coins FROM VoidPlayerProfiles WHERE user_id = ?").bind(userId).first()
        ]);
        return json({ success: true, code: own.code, invited_count: Number(count?.total) || 0,
          applied: !!claim, newly_rewarded: newlyRewarded, reward: newlyRewarded ? { invitee: 250, referrer: 500 } : null,
          gold: Number(profile?.coins) || 0 });
      } catch (e) {
        console.error("Referral request failed:", e);
        return error("Unable to process referral request.", 503);
      }
    }

    if (path === "/game/profile" && method === "POST") {
      const body = await readBody(request);
      const auth = await validateTelegramWebApp(body?.initData || "", env);
      if (!auth.ok) return error(auth.reason, 401);
      const db = env.Allcore_Baza_dannih;
      if (!db) return error("Player database is not configured.", 503);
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
        await migrateTwoCurrencyEconomy(db);
        await db.prepare(`
          CREATE TABLE IF NOT EXISTS VoidPlayerRoundStats (
            user_id TEXT PRIMARY KEY,
            rounds_played INTEGER NOT NULL DEFAULT 0,
            wins INTEGER NOT NULL DEFAULT 0,
            best_score REAL NOT NULL DEFAULT 0,
            total_absorptions INTEGER NOT NULL DEFAULT 0,
            total_pellets INTEGER NOT NULL DEFAULT 0,
            total_
            total_events_survived INTEGER NOT NULL DEFAULT 0,
            total_hunter_defeats INTEGER NOT NULL DEFAULT 0,
            updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
          )
        `).run();
        await db.prepare(`
          CREATE TABLE IF NOT EXISTS VoidPlayerAchievements (
            user_id TEXT NOT NULL,
            achievement_id TEXT NOT NULL,
            unlocked_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY(user_id, achievement_id)
          )
        `).run();
        const userId = String(auth.user.id);
        const displayName = [auth.user.first_name, auth.user.last_name].filter(Boolean).join(" ") || "Pilot";
        await ensureNewPlayerEconomy(db, userId, displayName);
        await db.prepare(`CREATE TABLE IF NOT EXISTS VoidPlayerHeroSelections (
          user_id TEXT PRIMARY KEY,
          hero_id TEXT NOT NULL DEFAULT 'colossus',
          updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`).run();
        const requestedHero = String(body?.hero_id || "");
        if (requestedHero && Object.hasOwn(HEROES, requestedHero)) {
          await db.prepare(`INSERT INTO VoidPlayerHeroSelections (user_id, hero_id, updated_at)
            VALUES (?, ?, CURRENT_TIMESTAMP)
            ON CONFLICT(user_id) DO UPDATE SET hero_id = excluded.hero_id, updated_at = CURRENT_TIMESTAMP`)
            .bind(userId, requestedHero).run();
        }
        await db.prepare(`INSERT OR IGNORE INTO VoidPlayerHeroSelections (user_id, hero_id)
          VALUES (?, ?)`).bind(userId, HERO_DEFAULT).run();
        const selectedHero = await db.prepare("SELECT hero_id FROM VoidPlayerHeroSelections WHERE user_id = ?").bind(userId).first();
        const [profile, loadedRoundStats] = await Promise.all([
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
        const roundStats = loadedRoundStats || {
          rounds_played: 0, wins: 0, best_score: 0, total_absorptions: 0,
          total_pellets: 0, total_events_survived: 0,
          total_hunter_defeats: 0
        };
        const achievementDefinitions = [
          { id: "first_steps", name: "Перші кроки", description: "Збери 10 частинок.", progress: Number(profile?.pellets_collected) || 0, target: 10 },
          { id: "collector", name: "Збирач", description: "Збери 100 частинок.", progress: Number(profile?.pellets_collected) || 0, target: 100 },
          { id: "cosmic_collector", name: "Космічний колекціонер", description: "Збери 500 частинок.", progress: Number(profile?.pellets_collected) || 0, target: 500 },
          { id: "record_mass", name: "Рекордсмен", description: "Встанови рекорд маси 100 за один раунд.", progress: Number(roundStats.best_score) || 0, target: 100 },
          { id: "sector_veteran", name: "Ветеран сектору", description: "Здобудь 1000 досвіду.", progress: Number(profile?.xp) || 0, target: 1000 },
          { id: "first_victory", name: "Перша перемога", description: "Переможи в одному раунді.", progress: Number(roundStats.wins) || 0, target: 1 },
          { id: "predator", name: "Мисливець на пілотів", description: "Поглинь 10 суперників.", progress: Number(roundStats.total_absorptions) || 0, target: 10 },
          { id: "event_survivor", name: "Стійкість до хаосу", description: "Переживи 5 випадкових подій.", progress: Number(roundStats.total_events_survived) || 0, target: 5 },
          { id: "hunter_slayer", name: "Переможець мисливця", description: "Подолай мисливця один раз.", progress: Number(roundStats.total_hunter_defeats) || 0, target: 1 }
        ];
        const unlockStatements = achievementDefinitions
          .filter(item => item.progress >= item.target)
          .map(item => db.prepare(`
            INSERT OR IGNORE INTO VoidPlayerAchievements (user_id, achievement_id)
            VALUES (?, ?)
          `).bind(userId, item.id));
        if (unlockStatements.length) await db.batch(unlockStatements);
        const unlockedRows = await db.prepare(`
          SELECT achievement_id, unlocked_at FROM VoidPlayerAchievements WHERE user_id = ?
        `).bind(userId).all();
        const unlocked = new Map((unlockedRows.results || []).map(item => [item.achievement_id, item.unlocked_at]));
        const achievements = achievementDefinitions.map(item => ({
          ...item,
          progress: Math.min(item.target, Math.max(0, item.progress)),
          unlocked: unlocked.has(item.id),
          unlocked_at: unlocked.get(item.id) || null
        }));
        return json({
          success: true,
          profile: { ...withGoldAlias(profile), hero_id: Object.hasOwn(HEROES, selectedHero?.hero_id) ? selectedHero.hero_id : HERO_DEFAULT, hero_catalog: Object.values(HEROES), round_stats: roundStats, achievements },
        });
      } catch (e) {
        console.error("Game profile error:", e);
        return error("Unable to load player profile.", 503);
      }
    }

    if (path === "/game/public-profile" && method === "POST") {
      const body = await readBody(request);
      const auth = await validateTelegramWebApp(body?.initData || "", env);
      if (!auth.ok) return error(auth.reason, 401);
      const targetUserId = String(body?.user_id || "").trim();
      if (!/^[a-zA-Z0-9:_-]{1,80}$/.test(targetUserId)) return error("Invalid public profile ID.", 400);
      const db = env.Allcore_Baza_dannih;
      if (!db) return error("Player database is not configured.", 503);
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
          CREATE TABLE IF NOT EXISTS VoidPlayerRoundStats (
            user_id TEXT PRIMARY KEY,
            rounds_played INTEGER NOT NULL DEFAULT 0,
            wins INTEGER NOT NULL DEFAULT 0,
            best_score REAL NOT NULL DEFAULT 0,
            total_absorptions INTEGER NOT NULL DEFAULT 0,
            total_pellets INTEGER NOT NULL DEFAULT 0,
            total_
            total_events_survived INTEGER NOT NULL DEFAULT 0,
            total_hunter_defeats INTEGER NOT NULL DEFAULT 0,
            updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
          )
        `).run();
        await db.prepare(`
          CREATE TABLE IF NOT EXISTS VoidPlayerAchievements (
            user_id TEXT NOT NULL,
            achievement_id TEXT NOT NULL,
            unlocked_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY(user_id, achievement_id)
          )
        `).run();
        await db.prepare(`CREATE TABLE IF NOT EXISTS VoidInventory (
          user_id TEXT NOT NULL, item_id TEXT NOT NULL, item_type TEXT NOT NULL,
          quantity INTEGER NOT NULL DEFAULT 1, equipped INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY(user_id, item_id)
        )`).run();
        const [profile, roundStats, achievements, equippedFrame] = await Promise.all([
          db.prepare(`
            SELECT display_name, xp, pellets_collected
            FROM VoidPlayerProfiles WHERE user_id = ?
          `).bind(targetUserId).first(),
          db.prepare(`
            SELECT rounds_played, wins, best_score, total_absorptions,
                   total_events_survived, total_hunter_defeats
            FROM VoidPlayerRoundStats WHERE user_id = ?
          `).bind(targetUserId).first(),
          db.prepare(`
            SELECT achievement_id, unlocked_at FROM VoidPlayerAchievements
            WHERE user_id = ? ORDER BY unlocked_at ASC
          `).bind(targetUserId).all(),
          db.prepare(`SELECT item_id FROM VoidInventory
            WHERE user_id = ? AND item_type = 'profile_frame' AND equipped = 1 LIMIT 1`).bind(targetUserId).first()
        ]);
        if (!profile) return error("Public pilot profile was not found.", 404);
        return json({
          success: true,
          profile: {
            ...profile,
            equipped_profile_frame: ["frame_cyan", "frame_gold"].includes(String(equippedFrame?.item_id || "")) ? equippedFrame.item_id : "",
            round_stats: roundStats || {
              rounds_played: 0, wins: 0, best_score: 0, total_absorptions: 0,
              total_events_survived: 0, total_hunter_defeats: 0
            },
            achievements: achievements.results || []
          }
        });
      } catch (e) {
        console.error("Game public profile error:", e);
        return error("Unable to load public pilot profile.", 503);
      }
    }

    if (path === "/game/daily-leaderboard" && method === "POST") {
      const body = await readBody(request);
      const auth = await validateTelegramWebApp(body?.initData || "", env);
      if (!auth.ok) return error(auth.reason, 401);
      const db = env.Allcore_Baza_dannih;
      if (!db) return error("Player database is not configured.", 503);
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
          CREATE TABLE IF NOT EXISTS VoidDailyRoundStats (
            user_id TEXT NOT NULL,
            stat_date TEXT NOT NULL,
            rounds_played INTEGER NOT NULL DEFAULT 0,
            events_survived INTEGER NOT NULL DEFAULT 0,
            best_score REAL NOT NULL DEFAULT 0,
            PRIMARY KEY(user_id, stat_date)
          )
        `).run();
        const date = getKyivDateKey();
        const leaders = await db.prepare(`
          SELECT d.user_id, p.display_name, d.rounds_played, d.events_survived, d.best_score
          FROM VoidDailyRoundStats d
          INNER JOIN VoidPlayerProfiles p ON p.user_id = d.user_id
          WHERE d.stat_date = ?
          ORDER BY d.best_score DESC, d.rounds_played DESC, d.events_survived DESC, p.display_name COLLATE NOCASE ASC
          LIMIT 50
        `).bind(date).all();
        return json({ success: true, date, leaders: leaders.results || [] });
      } catch (e) {
        console.error("Game daily leaderboard error:", e);
        return error("Unable to load daily leaderboard.", 503);
      }
    }

    if (path === "/game/leaderboard" && method === "POST") {
      const body = await readBody(request);
      const auth = await validateTelegramWebApp(body?.initData || "", env);
      if (!auth.ok) return error(auth.reason, 401);
      const db = env.Allcore_Baza_dannih;
      if (!db) return error("Player database is not configured.", 503);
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
        const leaders = await db.prepare(`
          SELECT p.user_id, p.display_name, p.xp, p.coins, COALESCE(s.best_score, 0) AS best_score
          FROM VoidPlayerProfiles p
          LEFT JOIN VoidPlayerRoundStats s ON s.user_id = p.user_id
          ORDER BY best_score DESC, p.xp DESC, p.updated_at ASC
          LIMIT 50
        `).all();
        return json({ success: true, leaders: leaders.results || [] });
      } catch (e) {
        console.error("Game leaderboard error:", e);
        return error("Unable to load game leaderboard.", 503);
      }
    }

    if (path === "/game/stars/invoice" && method === "POST") {
      const body = await readBody(request);
      const auth = await validateTelegramWebApp(body?.initData || "", env);
      if (!auth.ok) return error(auth.reason, 401);
      const offer = getStarsOffer(body?.offer_id);
      if (!offer) return error("This gold or bundle offer is not available.", 400);
      if (!getTelegramBotToken(env) || !env.CORE_ACCESS_KEY) return error("Telegram Stars payments are not configured.", 503);
      const db = env.Allcore_Baza_dannih;
      if (!db) return error("Player database is not configured.", 503);
      try {
        await db.prepare(`CREATE TABLE IF NOT EXISTS VoidPlayerProfiles (
          user_id TEXT PRIMARY KEY, display_name TEXT NOT NULL DEFAULT 'Pilot',
          xp INTEGER NOT NULL DEFAULT 0, coins INTEGER NOT NULL DEFAULT 0,
          pellets_collected INTEGER NOT NULL DEFAULT 0,
          updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`).run();
        await ensureNewPlayerEconomy(db, String(auth.user.id),
          [auth.user.first_name, auth.user.last_name].filter(Boolean).join(" ") || auth.user.username || "Pilot");
        const expiresAt = Date.now() + 24 * 60 * 60 * 1000;
        const invoicePayload = await createStarsInvoicePayload(auth.user.id, offer.id, expiresAt, env.CORE_ACCESS_KEY);
        const invoice = await telegramApi(env, "createInvoiceLink", {
          title: ("ASTERION · " + offer.name).slice(0, 32),
          description: String(offer.description || "Золото та бонуси ASTERION").slice(0, 255),
          payload: invoicePayload,
          provider_token: "",
          currency: "XTR",
          prices: [{ label: offer.name, amount: offer.stars }]
        });
        if (!invoice.success || typeof invoice.result !== "string") return error(invoice.error || "Telegram did not create the invoice.", invoice.status || 502);
        return json({ success: true, invoice_url: invoice.result, offer_id: offer.id, stars_price: offer.stars });
      } catch (e) {
        console.error("Telegram Stars invoice creation failed:", e);
        return error("Could not create the Telegram Stars invoice.", 503);
      }
    }

    if (path === "/game/stars/restore" && method === "POST") {
      const body = await readBody(request);
      const auth = await validateTelegramWebApp(body?.initData || "", env);
      if (!auth.ok) return error(auth.reason, 401);
      const db = env.Allcore_Baza_dannih;
      if (!db) return error("Player database is not configured.", 503);
      try {
        await db.prepare(`CREATE TABLE IF NOT EXISTS VoidInventory (
          user_id TEXT NOT NULL, item_id TEXT NOT NULL, item_type TEXT NOT NULL,
          quantity INTEGER NOT NULL DEFAULT 1, equipped INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY(user_id, item_id)
        )`).run();
        await db.prepare(`CREATE TABLE IF NOT EXISTS VoidStarsPayments (
          telegram_payment_charge_id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL, item_id TEXT NOT NULL, item_type TEXT NOT NULL,
          stars_amount INTEGER NOT NULL, currency TEXT NOT NULL,
          claim_token TEXT NOT NULL,
          created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`).run();
        const purchases = await db.prepare(`SELECT DISTINCT item_id, item_type
          FROM VoidStarsPayments WHERE user_id = ? AND currency = 'XTR'`).bind(String(auth.user.id)).all();
        const statements = (purchases.results || []).filter(purchase =>
          GAME_SHOP_ITEMS.some(item => item.id === purchase.item_id && item.type === purchase.item_type &&
            ["booster", "skin", "trail", "absorb_effect", "profile_frame"].includes(item.type))
        ).map(purchase => db.prepare(`INSERT OR IGNORE INTO VoidInventory
          (user_id, item_id, item_type, quantity) VALUES (?, ?, ?, 1)`).bind(String(auth.user.id), purchase.item_id, purchase.item_type));
        if (statements.length) await db.batch(statements);
        return json({ success: true, restored_items: statements.length });
      } catch (e) {
        console.error("Telegram Stars restore failed:", e);
        return error("Could not restore Telegram Stars purchases.", 503);
      }
    }

    if (path === "/game/craft" && method === "POST") {
      const body = await readBody(request);
      const auth = await validateTelegramWebApp(body?.initData || "", env);
      if (!auth.ok) return error(auth.reason, 401);
      const db = env.Allcore_Baza_dannih;
      if (!db) return error("Player database is not configured.", 503);
      const userId = String(auth.user.id);
      try {
        await db.prepare(`CREATE TABLE IF NOT EXISTS VoidInventory (user_id TEXT NOT NULL, item_id TEXT NOT NULL, item_type TEXT NOT NULL, quantity INTEGER NOT NULL DEFAULT 1, equipped INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(user_id, item_id))`).run();
        let result = null;
        if (body?.recipe_id) { result = await craftInventoryItem(db, userId, String(body.recipe_id)); if (!result.success) return error(result.error, 409); }
        const inventory = await db.prepare("SELECT item_id, item_type, quantity, equipped FROM VoidInventory WHERE user_id = ? ORDER BY item_id").bind(userId).all();
        return json({ success: true, result, recipes: CRAFT_RECIPES.map(recipe => ({ ...recipe, output: GAME_SHOP_ITEMS.find(item => item.id === recipe.output_item_id) || null, ingredients: recipe.ingredients.map(ingredient => ({ ...ingredient, item: GAME_SHOP_ITEMS.find(item => item.id === ingredient.item_id) || null })) })), inventory: inventory.results || [] });
      } catch (e) { console.error("Crafting operation failed:", e); return error("Не вдалося виконати крафт.", 503); }
    }
    if ((path === "/game/economy" || path === "/game/purchase" || path === "/game/equip" || path === "/game/activate") && method === "POST") {
      const body = await readBody(request);
      const auth = await validateTelegramWebApp(body?.initData || "", env);
      if (!auth.ok) return error(auth.reason, 401);
      const db = env.Allcore_Baza_dannih;
      if (!db) return error("Player database is not configured.", 503);
      const userId = String(auth.user.id);
      const displayName = [auth.user.first_name, auth.user.last_name].filter(Boolean).join(" ") || auth.user.username || "Pilot";
      try {
        await db.prepare(`CREATE TABLE IF NOT EXISTS VoidPlayerProfiles (
          user_id TEXT PRIMARY KEY, display_name TEXT NOT NULL DEFAULT 'Pilot',
          xp INTEGER NOT NULL DEFAULT 0, coins INTEGER NOT NULL DEFAULT 0,
          pellets_collected INTEGER NOT NULL DEFAULT 0, 
          updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`).run();
        await db.prepare(`CREATE TABLE IF NOT EXISTS VoidInventory (
          user_id TEXT NOT NULL, item_id TEXT NOT NULL, item_type TEXT NOT NULL,
          quantity INTEGER NOT NULL DEFAULT 1, equipped INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY(user_id, item_id)
        )`).run();
        await db.prepare(`CREATE TABLE IF NOT EXISTS VoidPlayerBoosters (
          user_id TEXT PRIMARY KEY, speed_boost_until INTEGER NOT NULL DEFAULT 0,
          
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
        await migrateTwoCurrencyEconomy(db);
        await ensureNewPlayerEconomy(db, userId, displayName);
        await db.prepare(`INSERT OR IGNORE INTO VoidPlayerBoosters (user_id) VALUES (?)`).bind(userId).run();
        await db.prepare(`INSERT OR IGNORE INTO VoidPlayerBoosterEffects (user_id) VALUES (?)`).bind(userId).run();

        if (path === "/game/purchase") {
          const item = GAME_SHOP_ITEMS.find(x => x.id === body.item_id);
          if (!item) return error("Unknown shop item.", 404);
          const purchase = await purchaseInventoryItem(db, userId, item);
          if (!purchase.success) return error(purchase.error, 409);
        }

        if (path === "/game/activate") {
          const item = GAME_SHOP_ITEMS.find(x => x.id === body.item_id && x.type === "booster");
          if (!item) return error("This booster cannot be activated.", 400);
          const activation = await activateInventoryBooster(db, userId, item, Date.now());
          if (!activation.success) return error(activation.error, 403);
        }

        if (path === "/game/equip") {
          const item = GAME_SHOP_ITEMS.find(x => x.id === body.item_id && ["skin", "trail", "absorb_effect", "profile_frame"].includes(x.type));
          if (!item) return error("This item cannot be equipped.", 400);
          const owned = await db.prepare(`SELECT quantity FROM VoidInventory WHERE user_id = ? AND item_id = ? AND item_type = ?`).bind(userId, item.id, item.type).first();
          if (!owned || owned.quantity < 1) return error("Item is not in your inventory.", 403);
          await db.batch([
            db.prepare(`UPDATE VoidInventory SET equipped = 0 WHERE user_id = ? AND item_type = ?`).bind(userId, item.type),
            db.prepare(`UPDATE VoidInventory SET equipped = 1 WHERE user_id = ? AND item_id = ? AND item_type = ?`).bind(userId, item.id, item.type)
          ]);
        }

        const [profile, inventory, activeBoosters, boosterEffects] = await Promise.all([
          db.prepare(`SELECT display_name, xp, coins, pellets_collected FROM VoidPlayerProfiles WHERE user_id = ?`).bind(userId).first(),
          db.prepare(`SELECT item_id, item_type, quantity, equipped FROM VoidInventory WHERE user_id = ? ORDER BY created_at DESC`).bind(userId).all(),
          db.prepare(`SELECT speed_boost_until FROM VoidPlayerBoosters WHERE user_id = ?`).bind(userId).first(),
          db.prepare(`SELECT pellet_magnet_until, eject_efficiency_until, double_mass_until, shield_until, absorb_radius_until FROM VoidPlayerBoosterEffects WHERE user_id = ?`).bind(userId).first()
        ]);
        return json({
          success: true,
          profile: withGoldAlias(profile),
          inventory: inventory.results || [],
          shop: GAME_SHOP_ITEMS,
          stars_offers: GAME_STARS_OFFERS,
          price_anchor: ECONOMY_CONFIG.boosterPriceAnchor,
          active_boosters: {
            ...(activeBoosters || { speed_boost_until: 0 }),
            ...(boosterEffects || { pellet_magnet_until: 0, eject_efficiency_until: 0 })
          }
        });
      } catch (e) {
        console.error("Game economy error:", e);
        return error("Unable to process game inventory.", 503);
      }
    }

    // Server-authoritative ASTERION game-admin access. The owner is fixed by
    // the existing Telegram owner secret; delegates are stored in D1.
    if (path === "/telegram/access-check" && method === "POST") {
      const body = await readBody(request);
      const auth = await validateTelegramWebApp(body?.initData || "", env);
      if (!auth.ok) return error(auth.reason, 401);
      const db = env.Allcore_Baza_dannih;
      if (!db) return error("Player database is not configured.", 503);
      try {
        await db.prepare(`CREATE TABLE IF NOT EXISTS VoidGameAdmins (
          telegram_id TEXT PRIMARY KEY, display_name TEXT NOT NULL DEFAULT '',
          permissions TEXT NOT NULL DEFAULT '[]', granted_by TEXT NOT NULL,
          created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`).run();
        const ownerId = String(env.IMPERATOR_OWNER_TELEGRAM_ID || env.TELEGRAM_ALLOWED_USER_ID || "");
        const isOwner = !!ownerId && String(auth.user?.id) === ownerId;
        const row = isOwner ? null : await db.prepare(
          "SELECT permissions FROM VoidGameAdmins WHERE telegram_id = ?"
        ).bind(String(auth.user.id)).first();
        let permissions = [];
        try { permissions = JSON.parse(row?.permissions || "[]"); } catch { permissions = []; }
        const validPermissions = ["grant_currency", "grant_items", "manage_progress", "manage_admins"];
        permissions = Array.isArray(permissions) ? permissions.filter(value => validPermissions.includes(value)) : [];
        return json({ success: true, game_admin_enabled: true, is_owner: isOwner, is_admin: isOwner || permissions.length > 0,
          permissions: isOwner ? validPermissions : permissions,
          imperator_access: hasImperatorAccess(auth.user, env) });
      } catch (e) {
        console.error("Game admin access check failed:", e);
        return error("Could not verify game-admin access.", 503);
      }
    }

    // Private ASTERION control desk. Every action is checked against the
    // signed Telegram identity and the permission stored in D1.
    if (path === "/game/admin" && method === "POST") {
      const body = await readBody(request);
      const auth = await validateTelegramWebApp(body?.initData || "", env);
      if (!auth.ok) return error(auth.reason, 401);
      const db = env.Allcore_Baza_dannih;
      if (!db) return error("Player database is not configured.", 503);
      const actorId = String(auth.user.id);
      const ownerId = String(env.IMPERATOR_OWNER_TELEGRAM_ID || env.TELEGRAM_ALLOWED_USER_ID || "");
      const isOwner = !!ownerId && actorId === ownerId;
      const allowed = ["grant_currency", "grant_items", "manage_progress", "manage_admins"];
      const validTarget = value => typeof value === "string" && /^\d{5,20}$/.test(value);
      try {
        await db.prepare(`CREATE TABLE IF NOT EXISTS VoidGameAdmins (
          telegram_id TEXT PRIMARY KEY, display_name TEXT NOT NULL DEFAULT '',
          permissions TEXT NOT NULL DEFAULT '[]', granted_by TEXT NOT NULL,
          created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`).run();
        await db.prepare(`CREATE TABLE IF NOT EXISTS VoidGameAdminAudit (
          id INTEGER PRIMARY KEY AUTOINCREMENT, actor_id TEXT NOT NULL,
          target_id TEXT NOT NULL, action TEXT NOT NULL, details TEXT NOT NULL DEFAULT '{}',
          created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`).run();
        await db.prepare(`CREATE TABLE IF NOT EXISTS VoidPlayerProfiles (
          user_id TEXT PRIMARY KEY, display_name TEXT NOT NULL DEFAULT 'Pilot',
          xp INTEGER NOT NULL DEFAULT 0, coins INTEGER NOT NULL DEFAULT 0,
          pellets_collected INTEGER NOT NULL DEFAULT 0, 
          updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`).run();
        await db.prepare(`CREATE TABLE IF NOT EXISTS VoidInventory (
          user_id TEXT NOT NULL, item_id TEXT NOT NULL, item_type TEXT NOT NULL,
          quantity INTEGER NOT NULL DEFAULT 1, equipped INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(user_id, item_id)
        )`).run();
        const adminRow = isOwner ? null : await db.prepare(
          "SELECT permissions FROM VoidGameAdmins WHERE telegram_id = ?"
        ).bind(actorId).first();
        let permissions = [];
        try { permissions = JSON.parse(adminRow?.permissions || "[]"); } catch { permissions = []; }
        if (!Array.isArray(permissions)) permissions = [];
        const can = permission => isOwner || permissions.includes(permission);
        const action = String(body.action || "status");

        if (action === "online") {
          if (!isOwner && permissions.length === 0) return error("Game-admin access denied.", 403);
          if (!env.GAME_ROOMS || !env.CORE_ACCESS_KEY) return error("Live player monitoring is not configured.", 503);
          try {
            const rooms = await Promise.all(["orbit-01", "nebula-02"].map(async room => {
              const stub = env.GAME_ROOMS.get(env.GAME_ROOMS.idFromName(room));
              const response = await stub.fetch(new Request("https://asterion.internal/online?room=" + encodeURIComponent(room), {
                headers: { "X-Asterion-Internal-Key": env.CORE_ACCESS_KEY }
              }));
              if (!response.ok) throw new Error("Could not read " + room);
              const data = await response.json();
              return { room, online_count: Math.max(0, Number(data.online_count) || 0), players: Array.isArray(data.players) ? data.players : [] };
            }));
            const uniquePlayers = new Set(rooms.flatMap(room => room.players.map(player => String(player.player_id || "")).filter(Boolean)));
            return json({ success: true, online_count: uniquePlayers.size, rooms, counted_at: new Date().toISOString() });
          } catch (onlineError) {
            console.error("Game admin online overview failed:", onlineError);
            return error("Could not load live player details.", 503);
          }
        }

        if (action === "status") {
          if (!isOwner && permissions.length === 0) return error("Game-admin access denied.", 403);
          const admins = isOwner ? await db.prepare(
            "SELECT telegram_id, display_name, permissions, created_at FROM VoidGameAdmins ORDER BY created_at DESC LIMIT 100"
          ).all() : { results: [] };
          const safeAdmins = (admins.results || []).map(row => {
            let perms = []; try { perms = JSON.parse(row.permissions || "[]"); } catch {}
            return { telegram_id: row.telegram_id, display_name: row.display_name,
              permissions: Array.isArray(perms) ? perms.filter(x => allowed.includes(x)) : [], created_at: row.created_at };
          });
          return json({ success: true, is_owner: isOwner,
            permissions: isOwner ? allowed : permissions.filter(x => allowed.includes(x)), admins: safeAdmins });
        }

        if (action === "grant_admin" || action === "revoke_admin") {
          if (!isOwner) return error("Only the game owner can appoint or revoke administrators.", 403);
          const targetId = String(body.telegram_id || "");
          if (!validTarget(targetId) || targetId === ownerId) return error("Enter a valid Telegram numeric ID (the owner cannot be changed).", 400);
          if (action === "revoke_admin") {
            await db.prepare("DELETE FROM VoidGameAdmins WHERE telegram_id = ?").bind(targetId).run();
          } else {
            const selected = Array.isArray(body.permissions) ? [...new Set(body.permissions.filter(x => allowed.includes(x) && x !== "manage_admins"))] : [];
            if (!selected.length) return error("Select at least one permission.", 400);
            const displayName = String(body.display_name || "").trim().slice(0, 80);
            await db.prepare(`INSERT INTO VoidGameAdmins (telegram_id, display_name, permissions, granted_by)
              VALUES (?, ?, ?, ?) ON CONFLICT(telegram_id) DO UPDATE SET
              display_name = excluded.display_name, permissions = excluded.permissions,
              granted_by = excluded.granted_by, updated_at = CURRENT_TIMESTAMP`)
              .bind(targetId, displayName, JSON.stringify(selected), actorId).run();
          }
          try {
            await db.prepare("INSERT INTO VoidGameAdminAudit (actor_id, target_id, action, details) VALUES (?, ?, ?, ?)")
              .bind(actorId, targetId, action, JSON.stringify({ permissions: body.permissions || [] })).run();
          } catch (auditError) { console.warn("Game admin audit write failed:", auditError?.message || "unknown error"); }
          return json({ success: true, action, telegram_id: targetId });
        }

        const targetId = String(body.telegram_id || "");
        if (!validTarget(targetId)) return error("Enter a valid target Telegram numeric ID.", 400);
        const target = await db.prepare("SELECT display_name FROM VoidPlayerProfiles WHERE user_id = ?").bind(targetId).first();
        if (!target) return error("Player account was not found. The player must open ASTERION at least once.", 404);

        if (action === "grant_currency") {
          if (!can("grant_currency")) return error("Missing permission: grant_currency.", 403);
          const amount = Number(body.amount);
          if (!Number.isSafeInteger(amount) || amount < 1 || amount > 1000000) return error("Invalid gold amount (1–1000000).", 400);
          await db.prepare("UPDATE VoidPlayerProfiles SET coins = MIN(2000000000, coins + ?), updated_at = CURRENT_TIMESTAMP WHERE user_id = ?")
            .bind(amount, targetId).run();
        } else if (action === "grant_items") {
          if (!can("grant_items")) return error("Missing permission: grant_items.", 403);
          const item = GAME_SHOP_ITEMS.find(entry => entry.id === body.item_id);
          const quantity = Number(body.amount);
          if (!item || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 1000) return error("Invalid item or quantity (1–1000).", 400);
          await db.prepare(`INSERT INTO VoidInventory (user_id, item_id, item_type, quantity)
            VALUES (?, ?, ?, ?) ON CONFLICT(user_id, item_id) DO UPDATE SET
            quantity = MIN(1000000, VoidInventory.quantity + excluded.quantity)`)
            .bind(targetId, item.id, item.type, quantity).run();
        } else if (action === "grant_xp") {
          if (!can("manage_progress")) return error("Missing permission: manage_progress.", 403);
          const amount = Number(body.amount);
          if (!Number.isSafeInteger(amount) || amount < 1 || amount > 1000000) return error("Invalid XP amount (1–1000000).", 400);
          await db.prepare("UPDATE VoidPlayerProfiles SET xp = MIN(2000000000, xp + ?), updated_at = CURRENT_TIMESTAMP WHERE user_id = ?")
            .bind(amount, targetId).run();
        } else {
          return error("Unknown game-admin action.", 400);
        }
        try {
          await db.prepare("INSERT INTO VoidGameAdminAudit (actor_id, target_id, action, details) VALUES (?, ?, ?, ?)")
            .bind(actorId, targetId, action, JSON.stringify({ amount: body.amount, resource_key: body.resource_key, item_id: body.item_id })).run();
        } catch (auditError) { console.warn("Game admin audit write failed:", auditError?.message || "unknown error"); }
        return json({ success: true, action, target_id: targetId, target_name: target.display_name });
      } catch (e) {
        console.error("Game admin action failed:", e);
        return error("Could not complete game-admin action.", 503);
      }
    }

    // Private Telegram Mini App chat; initData is verified server-side.
    if (path === "/telegram/chat" && method === "POST") {
      const body = await readBody(request);
      if (!body || !validText(body.message, 4000)) {
        return error("Message is required (maximum 4000 characters).");
      }
      // Accept initData in the JSON body as well as the legacy header.
      // The Mini App sends text/plain JSON to avoid a browser CORS preflight;
      // Telegram's signed initData remains the authentication proof.
      const initData = request.headers.get("X-Telegram-Init-Data") || body.initData || "";
      const telegramAuth = await validateTelegramWebApp(initData, env);
      if (!telegramAuth.ok) return error(telegramAuth.reason, 401);
      if (!hasImperatorAccess(telegramAuth.user, env)) {
        return error("Imperator access is restricted to the configured owner only.", 403);
      }
      if (/^(?:play|\/play(?:@\w+)?|плей|грати|почати гру)$/iu.test(body.message.trim())) {
        return json({
          success: true,
          system: "AI HARD CORE",
          agent: "Imperator",
          answer: "Запускаю ASTERION.",
          command: "play",
          launch_game: true,
          tool_calls_made: 0,
          agent_runs_made: 0,
          tool_execution_status: "not_required"
        });
      }
      const db = env.Allcore_Baza_dannih;
      if (!db) return error("D1 database binding is missing.", 503);
      try {
        const [snapshot, memory, conversationHistory] = await Promise.all([
          getSnapshot(db),
          getMemory(db, "Imperator"),
          getTelegramConversationHistory(db, telegramAuth.user.id, 12)
        ]);
        const preferences = body.preferences && typeof body.preferences === "object" ? {
          tone: Math.max(0, Math.min(100, Number(body.preferences.tone) || 0)),
          length: Math.max(0, Math.min(100, Number(body.preferences.length) || 0)),
          projectIdeas: body.preferences.projectIdeas === true,
          addIdeas: body.preferences.addIdeas === true,
          webIdeas: body.preferences.webIdeas === true,
          showAgentWork: body.preferences.showAgentWork === true,
          showRiskAssessment: body.preferences.showRiskAssessment !== false,
          agents: Array.isArray(body.preferences.agents)
            ? body.preferences.agents.filter(name => IMPERATOR_WORKER_TEAM.some(agent => agent.name === name)).slice(0, 9)
            : []
        } : null;
        const proposalMode = body.proposal_mode === true;
        const result = await runImperatorWithTools(
          db, env, body.message, snapshot, memory, conversationHistory, preferences, proposalMode
        );
        const answerMetadata = detectFileMetadata(
          new TextEncoder().encode(result.answer),
          "response.txt"
        );
        await logEvent(db, "Imperator", "telegram_chat", body.message, {
          telegram_user_id: telegramAuth.user.id,
          answer: String(result.answer || "").slice(0, 12000),
          tool_calls_made: result.tool_calls_made,
          tool_execution_status: result.tool_execution_status,
          agent_runs_made: result.agent_runs_made || 0
        });
        return json({
          success: true, system: "AI HARD CORE", agent: "Imperator",
          tool_calls_made: result.tool_calls_made,
          agent_runs_made: result.agent_runs_made || 0,
          tool_execution_status: result.tool_execution_status || "tools_executed",
          external_actions_performed: result.external_actions_performed || false,
          answer: result.answer,
          answer_metadata: answerMetadata
        });
      } catch (e) {
        console.error("Telegram chat error:", e);
        return error(e.message, 502);
      }
    }

    // Усі API-запити захищені ключем.
    if (!env.CORE_ACCESS_KEY) {
      return error("Server key is not configured.", 503);
    }

    if (
      request.headers.get("Authorization") !==
      "Bearer " + env.CORE_ACCESS_KEY
    ) {
      return error("Unauthorized.", 401);
    }

    const db = env.Allcore_Baza_dannih;

    if (!db) {
      return error("D1 database binding is missing.", 503);
    }

    // Private metadata inspection endpoint; client-supplied MIME is never trusted.
    if (path === "/api/metadata" && method === "POST") {
      const declaredLength = Number(request.headers.get("Content-Length") || 0);
      if (declaredLength > METADATA_MAX_BYTES) return error("File exceeds the 2 MiB metadata limit.", 413);
      let bytes;
      try { bytes = new Uint8Array(await request.arrayBuffer()); }
      catch { return error("Unable to read request body."); }
      if (bytes.byteLength > METADATA_MAX_BYTES) return error("File exceeds the 2 MiB metadata limit.", 413);
      const metadata = detectFileMetadata(bytes, request.headers.get("X-File-Name") || "", {
        locale: request.headers.get("X-Content-Locale"),
        alt: request.headers.get("X-Resource-Alt")
      });
      return json({success:true,metadata});
    }

    // CHAT
    if (path === "/chat" && method === "POST") {
      const body = await readBody(request);

      if (!body || !validText(body.message, 4000)) {
        return error("Message is required (maximum 4000 characters).");
      }

      try {
        const [snapshot, memory] = await Promise.all([
          getSnapshot(db),
          getMemory(db, "Imperator")
        ]);

        const requestScopedEnv = createRequestScopedGitHubEnv(
          env,
          request.headers.get("X-Imperator-GitHub-Token")
        );
        if (!requestScopedEnv) {
          return error("Invalid request-scoped GitHub token.", 400);
        }

        const result = await runImperatorWithTools(
          db,
          requestScopedEnv,
          body.message,
          snapshot,
          memory
        );
        const answerMetadata = detectFileMetadata(
          new TextEncoder().encode(result.answer),
          "response.txt"
        );

        await logEvent(
          db,
          "Imperator",
          "chat",
          body.message,
          {
            answer: result.answer,
            tool_calls_made: result.tool_calls_made,
            agent_runs_made: result.agent_runs_made || 0
          }
        );

        return json({
          success: true,
          system: "AI HARD CORE",
          agent: "Imperator",
          model: MODEL,
          snapshot_collected: true,
          tool_calls_made: result.tool_calls_made,
          agent_runs_made: result.agent_runs_made || 0,
          tool_execution_status: result.tool_execution_status || "tools_executed",
          external_actions_performed: result.external_actions_performed || false,
          answer: result.answer,
          answer_metadata: answerMetadata
        });
      } catch (e) {
        console.error("Chat error:", e);
        return error(e.message, 502);
      }
    }

    // AGENTS
    if (path === "/api/agents" && method === "GET") {
      try {
        return await listAgents(db);
      } catch (e) {
        return error(e.message, 500);
      }
    }

    if (path === "/api/agents" && method === "POST") {
      const body = await readBody(request);
      if (!body) return error("Invalid JSON.");

      try {
        return await createAgent(db, body);
      } catch (e) {
        return error(e.message, 500);
      }
    }

    // TASKS
    if (path === "/api/tasks" && method === "GET") {
      try {
        return await listTasks(db);
      } catch (e) {
        return error(e.message, 500);
      }
    }

    if (path === "/api/tasks" && method === "POST") {
      const body = await readBody(request);
      if (!body) return error("Invalid JSON.");

      try {
        return await createTask(db, body);
      } catch (e) {
        return error(e.message, 500);
      }
    }

    const runMatch = path.match(/^\/api\/tasks\/(\d+)\/run$/);

    if (runMatch && method === "POST") {
      try {
        return await runTask(db, env, Number(runMatch[1]));
      } catch (e) {
        return error(e.message, 500);
      }
    }

    // MESSAGES
    if (path === "/api/messages" && method === "GET") {
      try {
        return await listMessages(db);
      } catch (e) {
        return error(e.message, 500);
      }
    }

    if (path === "/api/messages" && method === "POST") {
      const body = await readBody(request);
      if (!body) return error("Invalid JSON.");

      try {
        return await sendMessage(db, body);
      } catch (e) {
        return error(e.message, 500);
      }
    }

    // MEMORY
    if (path === "/api/memory" && method === "GET") {
      try {
        return await listMemory(db, url.searchParams.get("agent"));
      } catch (e) {
        return error(e.message, 500);
      }
    }

    if (path === "/api/memory" && method === "POST") {
      const body = await readBody(request);
      if (!body) return error("Invalid JSON.");

      try {
        return await addMemory(db, body);
      } catch (e) {
        return error(e.message, 500);
      }
    }

    // APPROVALS
    if (path === "/api/approvals" && method === "GET") {
      try {
        return await listApprovals(db);
      } catch (e) {
        return error(e.message, 500);
      }
    }

    if (path === "/api/approvals" && method === "POST") {
      const body = await readBody(request);
      if (!body) return error("Invalid JSON.");

      try {
        return await createApproval(db, body);
      } catch (e) {
        return error(e.message, 500);
      }
    }

    const reviewMatch = path.match(
      /^\/api\/approvals\/(\d+)\/review$/
    );

    if (reviewMatch && method === "POST") {
      const body = await readBody(request);
      if (!body) return error("Invalid JSON.");

      try {
        return await reviewApproval(
          db,
          Number(reviewMatch[1]),
          body,
          env
        );
      } catch (e) {
        return error(e.message, 500);
      }
    }

    return error("Endpoint not found.", 404);
  }
};

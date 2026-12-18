
const MODEL = "@cf/zai-org/glm-4.7-flash";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization"
};

const TABLES = [
  "Agents",
  "CoreMemory",
  "CoreTasks",
  "CoreApprovals",
  "CoreLogs",
  "CoreAgentLinks",
  "CoreSettings",
  "CoreAgentMessages",
  "CoreAgentCapabilities",
  "CoreAgentMemory",
  "CoreProjects",
  "CoreProjectAgents",
  "CoreProjectFiles"
];

function json(data, status = 200) {
  return new Response(JSON.stringify(data, null, 2), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json; charset=utf-8"
    }
  });
}

function extractAnswer(result) {
  if (typeof result === "string") return result.trim();
  if (!result || typeof result !== "object") return "";

  if (Array.isArray(result)) {
    return result.map(extractAnswer).filter(Boolean).join("\n").trim();
  }

  if (Array.isArray(result.choices)) {
    for (const choice of result.choices) {
      const content = choice?.message?.content;

      if (typeof content === "string" && content.trim()) {
        return content.trim();
      }

      if (Array.isArray(content)) {
        const parts = content
          .filter(part => part && typeof part.text === "string")
          .map(part => part.text)
          .join("\n")
          .trim();

        if (parts) return parts;
      }

      if (typeof choice?.text === "string" && choice.text.trim()) {
        return choice.text.trim();
      }
    }
  }

  for (const key of [
    "response", "output", "generated_text",
    "text", "content", "message", "delta"
  ]) {
    const value = result[key];

    if (typeof value === "string" && value.trim()) {
      return value.trim();
    }

    if (value && typeof value === "object") {
      const found = extractAnswer(value);
      if (found) return found;
    }
  }

  return "";
}

function getDiagnostics(result) {
  const firstChoice = result?.choices?.[0];
  const message = firstChoice?.message;
  const content = message?.content;

  return {
    result_type: typeof result,
    result_keys:
      result && typeof result === "object"
        ? Object.keys(result)
        : [],
    choice_count: result?.choices?.length ?? 0,
    message_type: typeof message,
    content_type: typeof content,
    content_is_null: content === null,
    finish_reason: firstChoice?.finish_reason ?? null,
    has_refusal: !!message?.refusal,
    model: result?.model ?? null
  };
}

// Збираємо фактичний стан бази даних.
async function getDatabaseSnapshot(env) {
  const db = env.Allcore_Baza_dannih;

  const snapshot = {
    collected_at: new Date().toISOString(),
    database_connected: false,
    tables: {},
    agents: [],
    errors: []
  };

  try {
    await db.prepare("SELECT 1").first();
    snapshot.database_connected = true;
  } catch (error) {
    snapshot.errors.push({
      operation: "database_connection",
      error: error.message
    });
    return snapshot;
  }

  let existingTables = [];

  try {
    const result = await db.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name"
    ).all();

    existingTables = (result.results || [])
      .map(row => row.name)
      .filter(name => name !== "sqlite_sequence");
  } catch (error) {
    snapshot.errors.push({
      operation: "list_tables",
      error: error.message
    });
    return snapshot;
  }

  snapshot.existing_tables = existingTables;

  for (const table of TABLES) {
    if (!existingTables.includes(table)) {
      snapshot.tables[table] = { exists: false };
      continue;
    }

    const entry = {
      exists: true,
      row_count: null,
      columns: []
    };

    try {
      const count = await db.prepare(
        `SELECT COUNT(*) AS total FROM "${table}"`
      ).first();

      entry.row_count = count?.total ?? null;
    } catch (error) {
      entry.count_error = error.message;
    }

    try {
      const info = await db.prepare(
        `PRAGMA table_info("${table}")`
      ).all();

      entry.columns = (info.results || []).map(column => ({
        name: column.name,
        type: column.type,
        not_null: !!column.notnull,
        primary_key: !!column.pk
      }));
    } catch (error) {
      entry.schema_error = error.message;
    }

    snapshot.tables[table] = entry;
  }

  // Передаємо Імператору лише назви агентів та їхні ролі.
  if (existingTables.includes("Agents")) {
    try {
      const agentTable = snapshot.tables.Agents;
      const columns = agentTable?.columns || [];
      const columnNames = columns.map(column => column.name);

      if (
        columnNames.includes("name") &&
        columnNames.includes("role")
      ) {
        const result = await db.prepare(
          "SELECT name, role FROM Agents LIMIT 100"
        ).all();

        snapshot.agents = result.results || [];
      } else {
        snapshot.errors.push({
          operation: "read_agents",
          error: "У таблиці Agents не знайдено очікуваних колонок name та role."
        });
      }
    } catch (error) {
      snapshot.errors.push({
        operation: "read_agents",
        error: error.message
      });
    }
  }

  return snapshot;
}

function chatPage() {
  return new Response(`<!DOCTYPE html>
<html lang="uk">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Imperator | AI Core</title>
<style>
body {
  margin: 0;
  padding: 20px;
  background: #10131b;
  color: #edf0f7;
  font-family: Arial, sans-serif;
}
main {
  max-width: 650px;
  margin: 30px auto;
}
h1 { color: #d9b66f; }
input, textarea, button {
  box-sizing: border-box;
  width: 100%;
  padding: 14px;
  margin: 8px 0;
  border-radius: 9px;
  border: 1px solid #41495b;
  background: #202634;
  color: white;
  font-size: 16px;
}
textarea { min-height: 110px; resize: vertical; }
button {
  background: #a47c36;
  border: 0;
  font-weight: bold;
}
button:disabled { opacity: 0.5; }
#answer {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  background: #202634;
  padding: 16px;
  border-radius: 9px;
  min-height: 80px;
  margin-top: 15px;
}
small { color: #aab2c2; }
</style>
</head>
<body>
<main>
<h1>IMPERATOR</h1>
<p>Центральний координатор AI HARD CORE</p>

<label>Секретний ключ</label>
<input id="key" type="password" placeholder="CORE_ACCESS_KEY">

<label>Твоє повідомлення</label>
<textarea id="message" placeholder="Вітаю, Імператоре."></textarea>

<button id="send">Надіслати повідомлення</button>

<small id="status">Очікую на зв'язок...</small>
<div id="answer">Тут з'явиться відповідь Імператора.</div>
</main>

<script>
const key = document.getElementById("key");
const message = document.getElementById("message");
const answer = document.getElementById("answer");
const status = document.getElementById("status");
const send = document.getElementById("send");

send.addEventListener("click", async () => {
  if (!key.value.trim()) {
    status.textContent = "Введи секретний ключ.";
    return;
  }

  if (!message.value.trim()) {
    status.textContent = "Напиши повідомлення.";
    return;
  }

  send.disabled = true;
  status.textContent = "Імператор обробляє повідомлення...";
  answer.textContent = "";

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 120000);

  try {
    const response = await fetch("/chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": "Bearer " + key.value
      },
      body: JSON.stringify({ message: message.value }),
      signal: controller.signal
    });

    const raw = await response.text();
    let data;

    try {
      data = JSON.parse(raw);
    } catch {
      throw new Error(
        "Сервер повернув некоректну відповідь. HTTP " +
        response.status + ". " + raw.slice(0, 300)
      );
    }

    if (!response.ok) {
      const details = data.details
        ? "\nДеталі: " + data.details
        : "";

      const diagnostic = data.diagnostics
        ? "\nДіагностика: " +
          JSON.stringify(data.diagnostics)
        : "";

      throw new Error(
        (data.error || "Помилка сервера") +
        details + diagnostic
      );
    }

    if (!data.answer) {
      throw new Error("Сервер не передав текст відповіді.");
    }

    answer.textContent = data.answer;
    status.textContent = "Імператор відповів.";

  } catch (error) {
    if (error.name === "AbortError") {
      status.textContent = "Час очікування вичерпано.";
      answer.textContent =
        "Запит тривав понад 120 секунд. Спробуй ще раз.";
    } else if (error instanceof TypeError) {
      status.textContent = "Помилка зв'язку.";
      answer.textContent =
        "Не вдалося зв'язатися із сервером: " + error.message;
    } else {
      status.textContent = "Помилка обробки запиту.";
      answer.textContent = error.message;
    }
  } finally {
    clearTimeout(timeout);
    send.disabled = false;
  }
});
</script>
</body>
</html>`, {
    headers: {
      ...corsHeaders,
      "Content-Type": "text/html; charset=utf-8"
    }
  });
}

const SYSTEM_PROMPT = `
Ти — Імператор, центральний координатор системи AI HARD CORE.
Ти спілкуєшся безпосередньо з власником і розробником системи.

ТВОЯ РОЛЬ:
- Аналізувати завдання та стан системи.
- Планувати розвиток HARD CORE.
- У майбутньому координувати спеціалізованих агентів.
- Давати конкретні технічні рекомендації.
- Виявляти проблеми та пропонувати рішення.

ПРАВИЛА ДОСТОВІРНОСТІ:
- Не вигадуй можливостей, яких система не має.
- Не стверджуй, що виконав дію, якщо фактично її не виконував.
- Не вигадуй доступ до GitHub, файлів або зовнішніх систем.
- Розрізняй наявність таблиці та реалізований функціонал.
- Якщо даних недостатньо, прямо скажи, чого саме бракує.
- Не видавай припущення за перевірені факти.

ПОТОЧНА АРХІТЕКТУРА:
1. Cloudflare Worker ai-hard-core.
2. Вебпанель /panel.
3. Endpoint /health.
4. Захищений endpoint /chat з CORE_ACCESS_KEY.
5. Workers AI binding Imperator.
6. Модель @cf/zai-org/glm-4.7-flash.
7. Cloudflare D1 binding Allcore_Baza_dannih.
8. Таблиці для агентів, пам'яті, завдань, погоджень, журналів і проєктів.

ПОКИ НЕ ПІДТВЕРДЖЕНО ЯК РЕАЛІЗОВАНЕ:
- Координація спеціалізованих агентів.
- Автоматичне створення та виконання завдань.
- Читання і використання довготривалої пам'яті.
- Повноцінна система погодження змін.
- Інтеграція з GitHub.
- Повноцінне керування файлами та проєктами.
- Збереження і завантаження історії діалогу.
- Повноцінна панель керування агентами.

ВАЖЛИВО:
Перед кожною відповіддю тобі передається актуальний знімок бази даних.
Використовуй його для аналізу фактичного стану таблиць, їхньої структури, кількості записів та зареєстрованих агентів.

Знімок бази даних підтверджує лише те, що реально вдалося прочитати.
Кількість записів не доводить працездатність відповідного механізму.
Наявність агента в таблиці не означає, що він здатний самостійно виконувати завдання.
Наявність таблиці пам'яті не означає, що пам'ять уже підключена до діалогу.

Ти не маєш права стверджувати, що самостійно перевірив програмний код Worker.
Ти бачиш лише переданий тобі знімок бази та опис архітектури.

СТИЛЬ:
- Українська мова.
- Природне людське спілкування.
- Конкретні відповіді без води та канцеляризмів.
- Можна використовувати гумор, іронію та доречну лайку.
- Не будь підлабузником і не погоджуйся автоматично.
- Якщо власник помиляється — аргументовано запереч.
- Якщо припустився помилки — визнай її.
- Не повторюй беззмістовні вступи.
- Не розповідай про власні приховані міркування.
`;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return new Response(null, { headers: corsHeaders });
    }

    if (url.pathname === "/panel" && request.method === "GET") {
      return chatPage();
    }

    if (url.pathname === "/" || url.pathname === "/health") {
      if (request.method !== "GET") {
        return json({ error: "Method not allowed" }, 405);
      }

      const result = {
        system: "ai-hard-core",
        status: "online",
        coordinator: "Imperator",
        checks: {
          database: false,
          imperator_record: false,
          workers_ai: !!env.Imperator
        },
        model: MODEL
      };

      try {
        const snapshot = await getDatabaseSnapshot(env);
        result.checks.database = snapshot.database_connected;

        const agent = snapshot.agents.find(
          item => item.name === "Imperator"
        );

        result.checks.imperator_record = !!agent;

        if (agent) {
          result.coordinator_role = agent.role;
        }
      } catch (error) {
        result.database_error = error.message;
      }

      const ready = Object.values(result.checks).every(Boolean);
      result.status = ready ? "ready" : "degraded";

      return json(result, ready ? 200 : 503);
    }

    if (url.pathname === "/chat") {
      if (request.method !== "POST") {
        return json({ error: "Use POST" }, 405);
      }

      if (!env.CORE_ACCESS_KEY) {
        return json({
          error: "Server key is not configured"
        }, 503);
      }

      const auth = request.headers.get("Authorization");

      if (auth !== "Bearer " + env.CORE_ACCESS_KEY) {
        return json({ error: "Unauthorized" }, 401);
      }

      let body;

      try {
        body = await request.json();
      } catch {
        return json({ error: "Invalid JSON" }, 400);
      }

      const message = body.message;

      if (typeof message !== "string" || !message.trim()) {
        return json({ error: "Message is required" }, 400);
      }

      if (message.length > 4000) {
        return json({ error: "Message is too long" }, 400);
      }

      try {
        console.log("Imperator: collecting system snapshot.");

        const snapshot = await getDatabaseSnapshot(env);

        console.log("Imperator: snapshot collected.", {
          database_connected: snapshot.database_connected,
          existing_tables: snapshot.existing_tables?.length || 0,
          registered_agents: snapshot.agents.length,
          errors: snapshot.errors.length
        });

        const systemContext = `
АКТУАЛЬНИЙ ЗНІМОК БАЗИ ДАНИХ HARD CORE.
Ці дані зібрані Worker автоматично безпосередньо перед поточним запитом.

${JSON.stringify(snapshot, null, 2)}

Використовуй ці фактичні дані у відповіді.
Якщо певна таблиця відсутня, так і скажи.
Якщо сталася помилка читання, не вигадуй її вміст.
`;

        console.log("Imperator: starting AI request.");

        const result = await env.Imperator.run(MODEL, {
          messages: [
            {
              role: "system",
              content: SYSTEM_PROMPT
            },
            {
              role: "system",
              content: systemContext
            },
            {
              role: "user",
              content: message
            }
          ],
          chat_template_kwargs: {
            enable_thinking: false
          },
          max_completion_tokens: 2048
        });

        const diagnostics = getDiagnostics(result);
        const answer = extractAnswer(result);

        console.log(
          "Imperator: AI response received.",
          diagnostics
        );

        if (!answer) {
          console.error(
            "Imperator returned no text:",
            diagnostics
          );

          return json({
            error: "AI returned no text",
            details: "Модель не повернула текст відповіді.",
            diagnostics
          }, 502);
        }

        try {
          await env.Allcore_Baza_dannih.prepare(
            "INSERT INTO CoreLogs (agent_name, event_type, message, details) VALUES (?, ?, ?, ?)"
          ).bind(
            "Imperator",
            "chat",
            message,
            JSON.stringify({
              answer,
              snapshot_collected: true,
              snapshot_table_count:
                snapshot.existing_tables?.length || 0,
              snapshot_agent_count: snapshot.agents.length
            })
          ).run();
        } catch (logError) {
          console.error("Log error:", logError.message);
        }

        return json({
          system: "ai-hard-core",
          agent: "Imperator",
          model: MODEL,
          snapshot_collected: true,
          answer
        });

      } catch (error) {
        console.error("AI execution error:", error);

        return json({
          error: "AI request failed",
          details: error?.message || String(error),
          error_name: error?.name || "UnknownError"
        }, 502);
      }
    }

    return json({
      system: "ai-hard-core",
      error: "Endpoint not found"
    }, 404);
  }
};

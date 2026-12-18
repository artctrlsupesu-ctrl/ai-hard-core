
const MODEL = "@cf/zai-org/glm-4.7-flash";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PATCH, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization"
};

const SYSTEM_PROMPT = `
Ти — Імператор, центральний координатор AI HARD CORE.

ТВОЇ ФУНКЦІЇ:
- Координація спеціалізованих агентів.
- Аналіз і розподіл завдань.
- Контроль виконання.
- Використання бази знань і пам'яті.
- Аналіз результатів.
- Виявлення помилок.
- Підготовка рішень для власника.

ПРАВИЛА:
- Спілкуйся українською.
- Не вигадуй виконаних дій.
- Не стверджуй, що агент виконав завдання, якщо цього не підтверджено.
- Не вигадуй доступ до зовнішніх сервісів.
- Не змінюй небезпечні дані без погодження власника.
- Працюй конкретно, без зайвої води.
`;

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
  return json({ error: message }, status);
}

async function readBody(request) {
  try {
    return await request.json();
  } catch {
    return null;
  }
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
  return await db.prepare(`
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

async function getSnapshot(db) {
  const result = {
    database_connected: false,
    tables: {},
    agents: [],
    errors: []
  };

  try {
    await db.prepare("SELECT 1").first();
    result.database_connected = true;
  } catch (e) {
    result.errors.push(e.message);
    return result;
  }

  const existing = await db.prepare(`
    SELECT name FROM sqlite_master
    WHERE type = 'table'
  `).all();

  const names = (existing.results || []).map(x => x.name);

  for (const table of TABLES) {
    if (!names.includes(table)) {
      result.tables[table] = { exists: false };
      continue;
    }

    const count = await db.prepare(
      `SELECT COUNT(*) AS total FROM "${table}"`
    ).first();

    result.tables[table] = {
      exists: true,
      records: count?.total ?? 0
    };
  }

  const agents = await db.prepare(`
    SELECT id, name, role, model, description, is_active
    FROM Agents
  `).all();

  result.agents = agents.results || [];

  return result;
}

async function callAI(env, model, messages, maxTokens = 2048) {
  if (!env.Imperator) {
    throw new Error("Workers AI binding Imperator is missing.");
  }

  const result = await env.Imperator.run(model || MODEL, {
    messages,
    chat_template_kwargs: {
      enable_thinking: false
    },
    max_completion_tokens: maxTokens
  });

  const answer = result?.choices?.[0]?.message?.content;

  if (typeof answer === "string" && answer.trim()) {
    return answer.trim();
  }

  if (Array.isArray(answer)) {
    const text = answer
      .filter(x => typeof x?.text === "string")
      .map(x => x.text)
      .join("\n");

    if (text.trim()) return text.trim();
  }

  throw new Error("AI returned an empty response.");
}

// -------------------------------
// AGENTS
// -------------------------------

async function listAgents(db) {
  const agents = await db.prepare(`
    SELECT * FROM Agents ORDER BY id
  `).all();

  const capabilities = await db.prepare(`
    SELECT * FROM CoreAgentCapabilities
  `).all();

  const links = await db.prepare(`
    SELECT * FROM CoreAgentLinks
  `).all();

  return {
    agents: agents.results || [],
    capabilities: capabilities.results || [],
    links: links.results || []
  };
}

async function createAgent(db, body) {
  const { name, role, model, description } = body;

  if (!name || !role) {
    return error("Agent name and role are required.");
  }

  if (name.length > 100 || role.length > 200) {
    return error("Agent name or role is too long.");
  }

  try {
    const result = await db.prepare(`
      INSERT INTO Agents
      (name, role, model, description, is_active)
      VALUES (?, ?, ?, ?, 1)
    `).bind(
      name.trim(),
      role.trim(),
      model || MODEL,
      description || ""
    ).run();

    await logEvent(
      db, "Imperator", "agent_created",
      `Створено агента ${name}`,
      { role }
    );

    return json({
      success: true,
      agent_id: result.meta.last_row_id,
      name
    }, 201);
  } catch (e) {
    return error(e.message);
  }
}

// -------------------------------
// TASK ENGINE
// -------------------------------

async function listTasks(db) {
  const result = await db.prepare(`
    SELECT * FROM CoreTasks ORDER BY priority DESC, id DESC
  `).all();

  return json({ tasks: result.results || [] });
}

async function createTask(db, body) {
  const { title, description, assigned_agent, priority } = body;

  if (!title || typeof title !== "string") {
    return error("Task title is required.");
  }

  if (title.length > 300) {
    return error("Task title is too long.");
  }

  if (assigned_agent) {
    const agent = await getAgent(db, assigned_agent);

    if (!agent || !agent.is_active) {
      return error("Assigned agent does not exist or is inactive.");
    }
  }

  const result = await db.prepare(`
    INSERT INTO CoreTasks
    (title, description, assigned_agent, status, priority)
    VALUES (?, ?, ?, 'pending', ?)
  `).bind(
    title.trim(),
    description || "",
    assigned_agent || "Imperator",
    Math.max(1, Math.min(5, Number(priority) || 2))
  ).run();

  await logEvent(
    db, "Imperator", "task_created",
    `Створено завдання: ${title}`,
    { task_id: result.meta.last_row_id }
  );

  return json({
    success: true,
    task_id: result.meta.last_row_id,
    status: "pending"
  }, 201);
}

async function runTask(db, env, taskId) {
  const task = await db.prepare(`
    SELECT * FROM CoreTasks WHERE id = ?
  `).bind(taskId).first();

  if (!task) return error("Task not found.", 404);

  if (task.status === "running") {
    return error("Task is already running.", 409);
  }

  if (task.status === "completed") {
    return error("Task is already completed.", 409);
  }

  const agentName = task.assigned_agent || "Imperator";
  const agent = await getAgent(db, agentName);

  if (!agent || !agent.is_active) {
    return error("Assigned agent is missing or inactive.", 409);
  }

  await db.prepare(`
    UPDATE CoreTasks
    SET status = 'running', updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `).bind(taskId).run();

  await logEvent(
    db, agentName, "task_started",
    `Розпочато завдання ${taskId}`
  );

  try {
    const memory = await getMemory(db, agentName);

    const answer = await callAI(
      env,
      agent.model || MODEL,
      [
        {
          role: "system",
          content: SYSTEM_PROMPT + `
ТВОЯ ОСОБИСТА РОЛЬ:
${agent.role}

ОПИС СПЕЦІАЛІЗАЦІЇ:
${agent.description || "Не вказано."}

ПАМ'ЯТЬ АГЕНТА:
${JSON.stringify(memory)}

Ти виконуєш конкретне завдання.
Поверни результат, висновки та можливі проблеми.
Не стверджуй, що виконав зовнішні дії, яких не виконував.
`
        },
        {
          role: "user",
          content: `
ЗАВДАННЯ:
${task.title}

ОПИС:
${task.description || "Відсутній"}

ID:
${task.id}

Пріоритет:
${task.priority}
`
        }
      ]
    );

    await db.prepare(`
      UPDATE CoreTasks
      SET status = 'completed',
          result = ?,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).bind(answer, taskId).run();

    await logEvent(
      db, agentName, "task_completed",
      `Завдання ${taskId} завершено`,
      { result: answer }
    );

    return json({
      success: true,
      task_id: taskId,
      agent: agentName,
      status: "completed",
      result: answer
    });

  } catch (e) {
    await db.prepare(`
      UPDATE CoreTasks
      SET status = 'failed',
          result = ?,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).bind(e.message, taskId).run();

    await logEvent(
      db, agentName, "task_failed",
      `Помилка завдання ${taskId}`,
      { error: e.message }
    );

    return error(e.message, 502);
  }
}

// -------------------------------
// AGENT COMMUNICATION
// -------------------------------

async function sendMessage(db, body) {
  const { sender_agent, receiver_agent, content, message_type } = body;

  if (!sender_agent || !receiver_agent || !content) {
    return error("Sender, receiver and content are required.");
  }

  const sender = await getAgent(db, sender_agent);
  const receiver = await getAgent(db, receiver_agent);

  if (!sender || !receiver) {
    return error("Sender or receiver agent does not exist.");
  }

  const result = await db.prepare(`
    INSERT INTO CoreAgentMessages
    (sender_agent, receiver_agent, message_type, content)
    VALUES (?, ?, ?, ?)
  `).bind(
    sender_agent,
    receiver_agent,
    message_type || "task",
    content
  ).run();

  await logEvent(
    db, sender_agent, "agent_message",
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
    ORDER BY id DESC LIMIT 100
  `).all();

  return json({ messages: result.results || [] });
}

// -------------------------------
// MEMORY ENGINE
// -------------------------------

async function addMemory(db, body) {
  const {
    agent_name,
    memory_type,
    title,
    content,
    importance
  } = body;

  if (!title || !content) {
    return error("Memory title and content are required.");
  }

  const agent = agent_name
    ? await getAgent(db, agent_name)
    : null;

  if (agent_name && !agent) {
    return error("Agent not found.");
  }

  const result = await db.prepare(`
    INSERT INTO CoreAgentMemory
    (agent_name, memory_type, title, content, importance)
    VALUES (?, ?, ?, ?, ?)
  `).bind(
    agent_name || "Imperator",
    memory_type || "general",
    title,
    content,
    Math.max(1, Math.min(5, Number(importance) || 2))
  ).run();

  await logEvent(
    db, agent_name || "Imperator", "memory_created",
    `Збережено пам'ять: ${title}`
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
      ORDER BY importance DESC, id DESC LIMIT 100
    `).all();

    return json({ memories: result.results || [] });
  }

  return json(await getMemory(db, agentName));
}

// -------------------------------
// APPROVAL SYSTEM
// -------------------------------

async function createApproval(db, body) {
  const {
    task_id,
    agent_name,
    action_type,
    target_file,
    proposed_changes
  } = body;

  if (!agent_name || !action_type || !proposed_changes) {
    return error("Agent, action type and proposed changes are required.");
  }

  const result = await db.prepare(`
    INSERT INTO CoreApprovals
    (task_id, agent_name, action_type, target_file,
     proposed_changes, status)
    VALUES (?, ?, ?, ?, ?, 'pending')
  `).bind(
    task_id || null,
    agent_name,
    action_type,
    target_file || null,
    typeof proposed_changes === "string"
      ? proposed_changes
      : JSON.stringify(proposed_changes)
  ).run();

  await logEvent(
    db, agent_name, "approval_requested",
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
    ORDER BY id DESC LIMIT 100
  `).all();

  return json({ approvals: result.results || [] });
}

async function reviewApproval(db, id, body) {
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

  await db.prepare(`
    UPDATE CoreApprovals
    SET status = ?, reviewed_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `).bind(status, id).run();

  await logEvent(
    db, "Imperator", "approval_reviewed",
    `Погодження ${id}: ${status}`
  );

  return json({
    success: true,
    approval_id: Number(id),
    status
  });
}

// -------------------------------
// PANEL
// -------------------------------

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
 try{
  const r=await fetch("/chat",{
   method:"POST",
   headers:{
    "Content-Type":"application/json",
    "Authorization":"Bearer "+key.value
   },
   body:JSON.stringify({message:message.value})
  });
  const d=await r.json();
  if(!r.ok)throw new Error(d.error+": "+(d.details||""));
  answer.textContent=d.answer;
  status.textContent="Імператор відповів.";
 }catch(e){
  answer.textContent=e.message;
  status.textContent="Помилка.";
 }finally{send.disabled=false;}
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

// -------------------------------
// MAIN WORKER
// -------------------------------

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method;

    if (method === "OPTIONS") {
      return new Response(null, { headers: corsHeaders });
    }

    if (path === "/" && method === "GET") {
      return json({
        system: "AI HARD CORE",
        coordinator: "Imperator",
        version: "2.0",
        status: "online"
      });
    }

    if (path === "/panel" && method === "GET") {
      return panel();
    }

    if (path === "/health" && method === "GET") {
      try {
        const snapshot = await getSnapshot(
          env.Allcore_Baza_dannih
        );

        return json({
          system: "AI HARD CORE",
          version: "2.0",
          status: snapshot.database_connected ? "ready" : "degraded",
          model: MODEL,
          workers_ai: !!env.Imperator,
          snapshot
        });
      } catch (e) {
        return json({
          status: "error",
          error: e.message
        }, 503);
      }
    }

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

    // CHAT
    if (path === "/chat" && method === "POST") {
      const body = await readBody(request);

      if (!body || typeof body.message !== "string") {
        return error("Message is required.");
      }

      if (body.message.length > 4000) {
        return error("Message is too long.");
      }

      try {
        const snapshot = await getSnapshot(db);
        const memory = await getMemory(db, "Imperator");

        const answer = await callAI(env, MODEL, [
          {
            role: "system",
            content: SYSTEM_PROMPT + `
АКТУАЛЬНИЙ СТАН СИСТЕМИ:
${JSON.stringify(snapshot)}

ПАМ'ЯТЬ:
${JSON.stringify(memory)}
`
          },
          {
            role: "user",
            content: body.message
          }
        ]);

        await logEvent(
          db, "Imperator", "chat",
          body.message,
          { answer }
        );

        return json({
          system: "AI HARD CORE",
          agent: "Imperator",
          model: MODEL,
          answer
        });
      } catch (e) {
        return error(e.message, 502);
      }
    }

    // AGENTS
    if (path === "/api/agents" && method === "GET") {
      return json(await listAgents(db));
    }

    if (path === "/api/agents" && method === "POST") {
      const body = await readBody(request);
      return body ? createAgent(db, body) : error("Invalid JSON.");
    }

    // TASKS
    if (path === "/api/tasks" && method === "GET") {
      return await listTasks(db);
    }

    if (path === "/api/tasks" && method === "POST") {
      const body = await readBody(request);
      return body ? createTask(db, body) : error("Invalid JSON.");
    }

    const runMatch = path.match(/^\\/api\\/tasks\\/(\\d+)\\/run$/);

    if (runMatch && method === "POST") {
      return await runTask(db, env, Number(runMatch[1]));
    }

    // MESSAGES
    if (path === "/api/messages" && method === "GET") {
      return await listMessages(db);
    }

    if (path === "/api/messages" && method === "POST") {
      const body = await readBody(request);
      return body ? sendMessage(db, body) : error("Invalid JSON.");
    }

    // MEMORY
    if (path === "/api/memory" && method === "GET") {
      return await listMemory(db, url.searchParams.get("agent"));
    }

    if (path === "/api/memory" && method === "POST") {
      const body = await readBody(request);
      return body ? addMemory(db, body) : error("Invalid JSON.");
    }

    // APPROVALS
    if (path === "/api/approvals" && method === "GET") {
      return await listApprovals(db);
    }

    if (path === "/api/approvals" && method === "POST") {
      const body = await readBody(request);
      return body ? createApproval(db, body) : error("Invalid JSON.");
    }

    const reviewMatch = path.match(
      /^\\/api\\/approvals\\/(\\d+)\\/review$/
    );

    if (reviewMatch && method === "POST") {
      const body = await readBody(request);
      return body
        ? reviewApproval(db, Number(reviewMatch[1]), body)
        : error("Invalid JSON.");
    }

    return error("Endpoint not found.", 404);
  }
};

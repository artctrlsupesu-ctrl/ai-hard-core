export const CLAN_CONFIG = Object.freeze({
  creationCost: 500,
  startingTreasury: 500,
  dailyMatchXpCap: 100,
  maxMembers: 50,
  maxMessageLength: 240,
  maxTransferQuantity: 20,
  historyLimit: 50,
  miningCooldownMs: 30 * 60 * 1000,
  dailyMiningLimit: 8
});

export const CLAN_RESOURCES = Object.freeze([
  Object.freeze({ id: "core_shard", name: "Осколок ядра", icon: "✦", source: "За зібрані частинки" }),
  Object.freeze({ id: "plasma_alloy", name: "Плазмовий сплав", icon: "⬡", source: "За поглинання суперників" }),
  Object.freeze({ id: "quantum_dust", name: "Квантовий пил", icon: "✧", source: "За пережиті події" }),
  Object.freeze({ id: "energy_crystal", name: "Енергокристал", icon: "◇", source: "За завершені матчі" }),
  Object.freeze({ id: "metal_scrap", name: "Металеві уламки", icon: "▧", source: "За активний збір частинок" }),
  Object.freeze({ id: "neutron_core", name: "Нейтронне ядро", icon: "◉", source: "За перемоги в матчах" })
]);
export const CLAN_FACILITIES = Object.freeze([
  Object.freeze({ id: "reactor", name: "Енергостанція", description: "Підсилює надходження енергокристалів.", max_level: 3, costs: Object.freeze([{energy_crystal:4,metal_scrap:3},{energy_crystal:8,metal_scrap:6,plasma_alloy:3},{energy_crystal:14,metal_scrap:10,neutron_core:1}]) }),
  Object.freeze({ id: "refinery", name: "Переробний завод", description: "Відкриває доступ до складніших ресурсних рецептів.", max_level: 3, costs: Object.freeze([{metal_scrap:5,core_shard:3},{metal_scrap:10,core_shard:6,quantum_dust:3},{metal_scrap:16,core_shard:10,neutron_core:1}]) }),
  Object.freeze({ id: "workshop", name: "Майстерня", description: "Відкриває рецепти посилених бустерів.", max_level: 3, costs: Object.freeze([{plasma_alloy:4,core_shard:4},{plasma_alloy:8,neutron_core:1,quantum_dust:5},{plasma_alloy:14,neutron_core:2,energy_crystal:8}]) }),
  Object.freeze({ id: "laboratory", name: "Лабораторія", description: "Відкриває кланові дослідження.", max_level: 3, costs: Object.freeze([{quantum_dust:5,energy_crystal:3},{quantum_dust:10,neutron_core:2},{quantum_dust:16,neutron_core:3,energy_crystal:10}]) }),
  Object.freeze({ id: "vault", name: "Сховище", description: "Збільшує рівень доступних кланових запасів.", max_level: 3, costs: Object.freeze([{metal_scrap:4,energy_crystal:4},{metal_scrap:9,energy_crystal:8,neutron_core:1},{metal_scrap:15,energy_crystal:14,neutron_core:2}]) })
]);
export const CLAN_RESEARCH = Object.freeze([
  Object.freeze({ id: "efficient_crafting", name: "Ефективний крафт", description: "Зменшує витрати ресурсів на крафт на 5% за рівень.", max_level: 2, costs: Object.freeze([{quantum_dust:5,core_shard:5},{quantum_dust:10,neutron_core:1}]) }),
  Object.freeze({ id: "rapid_production", name: "Швидке виробництво", description: "Додає +1 енергокристал за рівень, до загального ліміту 3 за матч.", max_level: 2, costs: Object.freeze([{energy_crystal:6,metal_scrap:5},{energy_crystal:12,plasma_alloy:6}]) }),
  Object.freeze({ id: "expanded_storage", name: "Розширене сховище", description: "Додає +500 місткості кожного ресурсу за кожен рівень.", max_level: 2, costs: Object.freeze([{metal_scrap:6,core_shard:4},{metal_scrap:12,neutron_core:1}]) })
]);
export const CLAN_TASKS = Object.freeze([
  Object.freeze({ id: "core_gather", name: "Збір ядра", description: "Збери 10 осколків ядра всією командою за день.", resource_id: "core_shard", target: 10, rewards: Object.freeze({ quantum_dust: 2 }) }),
  Object.freeze({ id: "plasma_mining", name: "Плазмовий видобуток", description: "Здобудь 5 одиниць плазмового сплаву за день.", resource_id: "plasma_alloy", target: 5, rewards: Object.freeze({ energy_crystal: 4 }) }),
  Object.freeze({ id: "event_watch", name: "Вартові подій", description: "Збери 5 одиниць квантового пилу за день.", resource_id: "quantum_dust", target: 5, rewards: Object.freeze({ neutron_core: 1 }) })
]);
export const CLAN_EXPEDITIONS = Object.freeze([
  Object.freeze({ id: "salvage_run", name: "Рейд за уламками", description: "Коротка експедиція по покинутих секторах.", duration_ms: 60 * 60 * 1000, costs: Object.freeze({ metal_scrap: 8, energy_crystal: 5 }), rewards: Object.freeze({ core_shard: 6, quantum_dust: 2 }) }),
  Object.freeze({ id: "nebula_survey", name: "Дослідження туманності", description: "Небезпечна експедиція за рідкісними ядрами.", duration_ms: 4 * 60 * 60 * 1000, costs: Object.freeze({ quantum_dust: 10, plasma_alloy: 6 }), rewards: Object.freeze({ energy_crystal: 8, neutron_core: 1 }) })
]);
export const CLAN_CRAFT_RECIPES = Object.freeze([
  Object.freeze({ id: "clan_craft_warp", name: "Варп-прискорювач", output_item_id: "warp_drive", required_workshop: 1, ingredients: Object.freeze([{item_id:"boost_5m",quantity:1},{resource_id:"core_shard",quantity:4},{resource_id:"energy_crystal",quantity:2}]) }),
  Object.freeze({ id: "clan_craft_magnet", name: "Магніт сингулярності", output_item_id: "singularity_magnet", required_workshop: 1, required_refinery: 1, ingredients: Object.freeze([{item_id:"pellet_magnet",quantity:1},{resource_id:"plasma_alloy",quantity:4},{resource_id:"quantum_dust",quantity:3}]) }),
  Object.freeze({ id: "clan_craft_mass", name: "Подвійний метаболізм", output_item_id: "double_mass", required_workshop: 2, required_refinery: 2, ingredients: Object.freeze([{item_id:"boost_5m",quantity:1},{item_id:"eject_efficiency",quantity:1},{resource_id:"neutron_core",quantity:1},{resource_id:"energy_crystal",quantity:3}]) }),
  Object.freeze({ id: "clan_craft_lens", name: "Лінза поглинання", output_item_id: "absorb_lens", required_workshop: 2, required_refinery: 2, ingredients: Object.freeze([{item_id:"shield_pulse",quantity:1},{resource_id:"neutron_core",quantity:1},{resource_id:"plasma_alloy",quantity:5}]) })
]);
export const CLAN_LEVEL_XP_REQUIREMENTS = Object.freeze({ 1: 250, 2: 650, 3: 1300, 4: 2200 });
export const CLAN_UPGRADE_COSTS = Object.freeze({
  1: Object.freeze({ core_shard: 5, plasma_alloy: 3, quantum_dust: 2, energy_crystal: 2, metal_scrap: 2 }),
  2: Object.freeze({ core_shard: 12, plasma_alloy: 8, quantum_dust: 6, energy_crystal: 5, metal_scrap: 5 }),
  3: Object.freeze({ core_shard: 24, plasma_alloy: 18, quantum_dust: 12, energy_crystal: 10, metal_scrap: 10, neutron_core: 1 }),
  4: Object.freeze({ core_shard: 40, plasma_alloy: 30, quantum_dust: 25, energy_crystal: 20, metal_scrap: 20, neutron_core: 2 })
});
export function getClanLevelPerks(level = 1) {
  const safeLevel = Math.max(1, Math.min(5, Math.floor(Number(level) || 1)));
  return { level: safeLevel, xp_percent: safeLevel >= 4 ? 3 : safeLevel >= 2 ? 2 : 0, gold_percent: safeLevel >= 5 ? 3 : safeLevel >= 3 ? 2 : 0 };
}

const cleanText = (value, max) => typeof value === "string" &&
  value.trim().length > 0 && value.trim().length <= max;
function getKyivPeriodKey(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Kyiv", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return values.year + "-" + values.month + "-" + values.day;
}

export async function ensureClanSchema(db) {
  if (!db) throw new Error("Clan database is unavailable.");
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS VoidClans (
      clan_id TEXT PRIMARY KEY,
      name TEXT NOT NULL COLLATE NOCASE UNIQUE,
      tag TEXT NOT NULL COLLATE NOCASE UNIQUE,
      leader_user_id TEXT NOT NULL,
      treasury INTEGER NOT NULL DEFAULT 500 CHECK(treasury >= 0),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS VoidClanMembers (
      clan_id TEXT NOT NULL,
      user_id TEXT NOT NULL UNIQUE,
      role TEXT NOT NULL DEFAULT 'member' CHECK(role IN ('leader','officer','member')),
      clan_rank TEXT NOT NULL DEFAULT 'member',
      joined_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY(clan_id, user_id)
    )`),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_void_clan_members_clan ON VoidClanMembers(clan_id, joined_at)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS VoidClanMessages (
      message_id TEXT PRIMARY KEY,
      clan_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      display_name TEXT NOT NULL,
      message TEXT NOT NULL DEFAULT '',
      message_type TEXT NOT NULL DEFAULT 'chat' CHECK(message_type IN ('chat','booster_offer','booster_request')),
      item_id TEXT,
      quantity INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','claimed','cancelled')),
      claimed_by TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_void_clan_messages ON VoidClanMessages(clan_id, created_at DESC)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS VoidClanInventory (
      clan_id TEXT NOT NULL, item_id TEXT NOT NULL, item_type TEXT NOT NULL,
      quantity INTEGER NOT NULL DEFAULT 0 CHECK(quantity >= 0),
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY(clan_id, item_id)
    )`),
    db.prepare("CREATE TABLE IF NOT EXISTS VoidClanDevelopment (clan_id TEXT PRIMARY KEY, level INTEGER NOT NULL DEFAULT 1 CHECK(level BETWEEN 1 AND 5), xp INTEGER NOT NULL DEFAULT 0 CHECK(xp >= 0), updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)"),
    db.prepare("CREATE TABLE IF NOT EXISTS VoidClanResources (clan_id TEXT NOT NULL, resource_id TEXT NOT NULL, quantity INTEGER NOT NULL DEFAULT 0 CHECK(quantity >= 0), updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(clan_id, resource_id))"),
    db.prepare("CREATE TABLE IF NOT EXISTS VoidClanMiningClaims (clan_id TEXT NOT NULL, user_id TEXT NOT NULL, period_key TEXT NOT NULL, slot INTEGER NOT NULL, resource_id TEXT NOT NULL, claimed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(clan_id, user_id, period_key, slot))"),
    db.prepare("CREATE TABLE IF NOT EXISTS VoidClanRoundResourceClaims (clan_id TEXT NOT NULL, user_id TEXT NOT NULL, round_id TEXT NOT NULL, resource_id TEXT NOT NULL, quantity INTEGER NOT NULL DEFAULT 1, PRIMARY KEY(user_id, round_id, resource_id))"),
    db.prepare("CREATE TABLE IF NOT EXISTS VoidClanFacilities (clan_id TEXT NOT NULL, facility_id TEXT NOT NULL, level INTEGER NOT NULL DEFAULT 0 CHECK(level BETWEEN 0 AND 3), updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(clan_id, facility_id))"),
    db.prepare("CREATE TABLE IF NOT EXISTS VoidClanResearch (clan_id TEXT NOT NULL, research_id TEXT NOT NULL, level INTEGER NOT NULL DEFAULT 0 CHECK(level BETWEEN 0 AND 2), updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(clan_id, research_id))"),
    db.prepare("CREATE TABLE IF NOT EXISTS VoidClanResourceLedger (entry_id TEXT PRIMARY KEY, clan_id TEXT NOT NULL, user_id TEXT NOT NULL, resource_id TEXT NOT NULL, delta INTEGER NOT NULL, reason TEXT NOT NULL, period_key TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)"),
    db.prepare("CREATE TABLE IF NOT EXISTS VoidClanTaskClaims (clan_id TEXT NOT NULL, task_id TEXT NOT NULL, period_key TEXT NOT NULL, user_id TEXT NOT NULL, claimed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(clan_id, task_id, period_key))"),
    db.prepare("CREATE TABLE IF NOT EXISTS VoidClanExpeditions (clan_id TEXT PRIMARY KEY, expedition_id TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'running' CHECK(status IN ('running','claimed')), started_at INTEGER NOT NULL, completes_at INTEGER NOT NULL, rewards_json TEXT NOT NULL, started_by TEXT NOT NULL, claimed_at INTEGER)"),
    db.prepare("CREATE TABLE IF NOT EXISTS VoidClanCraftClaims (craft_id TEXT PRIMARY KEY, clan_id TEXT NOT NULL, user_id TEXT NOT NULL, recipe_id TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)"),
  ]);
  try {
    await db.prepare("ALTER TABLE VoidClanDevelopment ADD COLUMN xp INTEGER NOT NULL DEFAULT 0 CHECK(xp >= 0)").run();
  } catch (error) {
    if (!/duplicate column/i.test(String(error?.message || error))) throw error;
  }
  try {
    await db.prepare("ALTER TABLE VoidClanResourceLedger ADD COLUMN period_key TEXT NOT NULL DEFAULT ''").run();
  } catch (error) {
    if (!/duplicate column/i.test(String(error?.message || error))) throw error;
  }
  try {
    await db.prepare("ALTER TABLE VoidClanMembers ADD COLUMN clan_rank TEXT NOT NULL DEFAULT 'member'").run();
  } catch (error) {
    if (!/duplicate column/i.test(String(error?.message || error))) throw error;
  }
  await db.prepare("UPDATE VoidClanMembers SET clan_rank = CASE role WHEN 'leader' THEN 'leader' WHEN 'officer' THEN 'officer' ELSE 'member' END WHERE clan_rank = 'member' AND role IN ('leader','officer')").run();
  await db.prepare("INSERT OR IGNORE INTO VoidClanDevelopment (clan_id) SELECT clan_id FROM VoidClans").run();
  await db.batch([
    ...CLAN_FACILITIES.map(item => db.prepare("INSERT OR IGNORE INTO VoidClanFacilities (clan_id, facility_id, level) SELECT clan_id, ?, 0 FROM VoidClans").bind(item.id)),
    ...CLAN_RESEARCH.map(item => db.prepare("INSERT OR IGNORE INTO VoidClanResearch (clan_id, research_id, level) SELECT clan_id, ?, 0 FROM VoidClans").bind(item.id))
  ]);
}

export async function getPlayerClan(db, userId) {
  return db.prepare(`
    SELECT c.clan_id, c.name, c.tag, c.leader_user_id, c.treasury, c.created_at,
           COALESCE(m.clan_rank, m.role) AS role, m.joined_at,
           (SELECT COUNT(*) FROM VoidClanMembers cm WHERE cm.clan_id = c.clan_id) AS member_count
    FROM VoidClanMembers m JOIN VoidClans c ON c.clan_id = m.clan_id
    WHERE m.user_id = ? LIMIT 1
  `).bind(String(userId)).first();
}

export async function getClanState(db, userId) {
  const clan = await getPlayerClan(db, userId);
  if (!clan) {
    const publicClans = await db.prepare(`
      SELECT c.clan_id, c.name, c.tag, c.treasury,
             COUNT(m.user_id) AS member_count
      FROM VoidClans c LEFT JOIN VoidClanMembers m ON m.clan_id = c.clan_id
      GROUP BY c.clan_id ORDER BY member_count DESC, c.created_at DESC LIMIT 20
    `).all();
    return { clan: null, members: [], messages: [], public_clans: publicClans.results || [] };
  }
  await db.batch([
    ...CLAN_FACILITIES.map(item => db.prepare("INSERT OR IGNORE INTO VoidClanFacilities (clan_id, facility_id, level) VALUES (?, ?, 0)").bind(clan.clan_id, item.id)),
    ...CLAN_RESEARCH.map(item => db.prepare("INSERT OR IGNORE INTO VoidClanResearch (clan_id, research_id, level) VALUES (?, ?, 0)").bind(clan.clan_id, item.id))
  ]);
  const periodKey = getKyivPeriodKey();
  const [members, messages, sharedInventory, development, resources, facilities, research, taskProgress, taskClaims, expedition] = await Promise.all([
    db.prepare(`SELECT m.user_id, COALESCE(m.clan_rank, m.role) AS role, m.joined_at, p.display_name
      FROM VoidClanMembers m LEFT JOIN VoidPlayerProfiles p ON p.user_id = m.user_id
      WHERE m.clan_id = ? ORDER BY CASE m.role WHEN 'leader' THEN 0 WHEN 'officer' THEN 1 ELSE 2 END, m.joined_at ASC`)
      .bind(clan.clan_id).all(),
    db.prepare(`SELECT message_id, user_id, display_name, message, message_type,
      item_id, quantity, status, claimed_by, created_at
      FROM VoidClanMessages WHERE clan_id = ?
      ORDER BY created_at DESC LIMIT ?`).bind(clan.clan_id, CLAN_CONFIG.historyLimit).all(),
    db.prepare(`SELECT item_id, item_type, quantity FROM VoidClanInventory
      WHERE clan_id = ? AND quantity > 0 ORDER BY item_id`).bind(clan.clan_id).all(),
    db.prepare("SELECT level, xp FROM VoidClanDevelopment WHERE clan_id = ?").bind(clan.clan_id).first(),
    db.prepare("SELECT resource_id, quantity FROM VoidClanResources WHERE clan_id = ? ORDER BY resource_id").bind(clan.clan_id).all(),
    db.prepare("SELECT facility_id, level FROM VoidClanFacilities WHERE clan_id = ? ORDER BY facility_id").bind(clan.clan_id).all(),
    db.prepare("SELECT research_id, level FROM VoidClanResearch WHERE clan_id = ? ORDER BY research_id").bind(clan.clan_id).all(),
    db.prepare("SELECT resource_id, SUM(delta) AS quantity FROM VoidClanResourceLedger WHERE clan_id = ? AND period_key = ? GROUP BY resource_id").bind(clan.clan_id, periodKey).all(),
    db.prepare("SELECT task_id FROM VoidClanTaskClaims WHERE clan_id = ? AND period_key = ?").bind(clan.clan_id, periodKey).all(),
    db.prepare("SELECT expedition_id, status, started_at, completes_at, rewards_json FROM VoidClanExpeditions WHERE clan_id = ?").bind(clan.clan_id).first()
  ]);
  const level = Math.max(1, Number(development?.level) || 1);
  const resourceMap = new Map((resources.results || []).map(item => [item.resource_id, Number(item.quantity) || 0]));
  const taskClaimsMap = new Map((taskClaims.results || []).map(item => [item.task_id, true]));
  const researchMap = new Map((research.results || []).map(item => [item.research_id, Number(item.level) || 0]));
  const craftingDiscount = Math.min(0.1, Math.max(0, researchMap.get("efficient_crafting") || 0) * 0.05);
  return { clan, members: members.results || [], messages: (messages.results || []).reverse(),
    shared_inventory: sharedInventory.results || [],
    development: { level, xp: Math.max(0, Number(development?.xp) || 0), next_level_xp: CLAN_LEVEL_XP_REQUIREMENTS[level] || null, perks: getClanLevelPerks(level), next_upgrade_cost: CLAN_UPGRADE_COSTS[level] || null },
    resources: CLAN_RESOURCES.map(item => ({ ...item, quantity: resourceMap.get(item.id) || 0 })),
    facilities: CLAN_FACILITIES.map(item => ({ ...item, level: Number((facilities.results || []).find(row => row.facility_id === item.id)?.level) || 0 })),
    research: CLAN_RESEARCH.map(item => ({ ...item, level: Number((research.results || []).find(row => row.research_id === item.id)?.level) || 0 })),
    craft_recipes: CLAN_CRAFT_RECIPES.map(recipe => ({ ...recipe, ingredients: recipe.ingredients.map(part => part.resource_id ? { ...part, quantity: Math.max(1, Math.ceil(part.quantity * (1 - craftingDiscount))) } : part) })),
    tasks: CLAN_TASKS.map(task => { const progress = Number((taskProgress.results || []).find(row => row.resource_id === task.resource_id)?.quantity) || 0; return { ...task, progress: Math.min(task.target, progress), completed: progress >= task.target, claimed: !!taskClaimsMap.get(task.id) }; }),
    expeditions: CLAN_EXPEDITIONS,
    active_expedition: expedition ? { ...expedition, rewards: JSON.parse(expedition.rewards_json || "{}"), ready: expedition.status === "running" && Number(expedition.completes_at) <= Date.now() } : null,
    public_clans: [] };
}

export async function createPlayerClan(db, userId, displayName, name, tag) {
  if (!cleanText(name, 32) || !/^[A-Z0-9]{2,5}$/.test(String(tag || "").trim().toUpperCase())) {
    return { success: false, error: "Назва: 1–32 символи; тег: 2–5 латинських літер або цифр." };
  }
  if (await getPlayerClan(db, userId)) return { success: false, error: "Ти вже перебуваєш у клані." };
  const clanId = crypto.randomUUID();
  const normalizedTag = String(tag).trim().toUpperCase();
  try {
    const results = await db.batch([
      db.prepare("UPDATE VoidPlayerProfiles SET coins = coins - ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ? AND coins >= ?")
        .bind(CLAN_CONFIG.creationCost, String(userId), CLAN_CONFIG.creationCost),
      db.prepare(`INSERT INTO VoidClans (clan_id, name, tag, leader_user_id, treasury)
        SELECT ?, ?, ?, ?, ? WHERE changes() = 1`).bind(clanId, name.trim(), normalizedTag, String(userId), CLAN_CONFIG.startingTreasury),
      db.prepare(`INSERT INTO VoidClanMembers (clan_id, user_id, role, clan_rank)
        SELECT ?, ?, 'leader', 'leader' WHERE changes() = 1`).bind(clanId, String(userId)),
      db.prepare(`INSERT INTO VoidClanMessages
        (message_id, clan_id, user_id, display_name, message, message_type)
        SELECT ?, ?, ?, ?, 'Клан засновано. Вітаємо!', 'chat'
        WHERE changes() = 1`).bind(crypto.randomUUID(), clanId, String(userId), String(displayName || "Pilot").slice(0, 64))
    ]);
    if (Number(results?.[0]?.meta?.changes) !== 1) {
      return { success: false, error: "Для створення клану потрібно 500 золота." };
    }
    if (Number(results?.[1]?.meta?.changes) !== 1 || Number(results?.[2]?.meta?.changes) !== 1) {
      return { success: false, error: "Не вдалося створити клан. Можливо, назва або тег уже зайняті." };
    }
    await db.prepare("INSERT OR IGNORE INTO VoidClanDevelopment (clan_id) VALUES (?)").bind(clanId).run();
    return { success: true, clan_id: clanId, starting_treasury: CLAN_CONFIG.startingTreasury };
  } catch (error) {
    if (/unique|constraint/i.test(error.message || "")) {
      return { success: false, error: "Назва або тег уже зайняті, або гравець уже в іншому клані." };
    }
    throw error;
  }
}


export async function joinPlayerClan(db, userId, clanId) {
  if (!/^[0-9a-f-]{36}$/i.test(String(clanId || ""))) return { success: false, error: "Некоректний ідентифікатор клану." };
  if (await getPlayerClan(db, userId)) return { success: false, error: "Ти вже перебуваєш у клані." };
  const clan = await db.prepare("SELECT clan_id FROM VoidClans WHERE clan_id = ?").bind(clanId).first();
  if (!clan) return { success: false, error: "Клан не знайдено." };
  const result = await db.prepare(`INSERT INTO VoidClanMembers (clan_id, user_id, role, clan_rank)
    SELECT ?, ?, 'member', 'newcomer' WHERE (SELECT COUNT(*) FROM VoidClanMembers WHERE clan_id = ?) < ?`)
    .bind(clanId, String(userId), clanId, CLAN_CONFIG.maxMembers).run();
  return Number(result?.meta?.changes) === 1
    ? { success: true, clan_id: clanId }
    : { success: false, error: "Клан заповнений або ти вже перебуваєш в іншому клані." };
}

export async function postClanMessage(db, userId, displayName, message) {
  if (!cleanText(message, CLAN_CONFIG.maxMessageLength)) {
    return { success: false, error: "Повідомлення має містити 1–240 символів." };
  }
  const id = crypto.randomUUID();
  const result = await db.prepare(`INSERT INTO VoidClanMessages
    (message_id, clan_id, user_id, display_name, message, message_type)
    SELECT ?, m.clan_id, ?, ?, ?, 'chat'
    FROM VoidClanMembers m WHERE m.user_id = ?`)
    .bind(id, String(userId), String(displayName || "Pilot").slice(0, 64), message.trim(), String(userId)).run();
  return Number(result?.meta?.changes) === 1
    ? { success: true, message_id: id }
    : { success: false, error: "Спочатку вступи до клану." };
}

export async function offerClanBooster(db, userId, displayName, itemId, quantity = 1) {
  const qty = Math.max(1, Math.min(CLAN_CONFIG.maxTransferQuantity, Math.floor(Number(quantity) || 1)));
  if (!/^[a-z0-9_]{2,48}$/.test(String(itemId || ""))) return { success: false, error: "Невідомий бустер." };
  const id = crypto.randomUUID();
  const results = await db.batch([
    db.prepare(`UPDATE VoidInventory SET quantity = quantity - ?
      WHERE user_id = ? AND item_id = ? AND item_type = 'booster' AND quantity >= ?
        AND EXISTS (SELECT 1 FROM VoidClanMembers WHERE user_id = ?)`)
      .bind(qty, String(userId), itemId, qty, String(userId)),
    db.prepare(`INSERT INTO VoidClanMessages
      (message_id, clan_id, user_id, display_name, message, message_type, item_id, quantity)
      SELECT ?, m.clan_id, ?, ?, 'Передано бустер до спільного сховища. Хто забере?', 'booster_offer', ?, ?
      FROM VoidClanMembers m WHERE m.user_id = ? AND changes() = 1`)
      .bind(id, String(userId), String(displayName || "Pilot").slice(0, 64), itemId, qty, String(userId)),
    db.prepare(`DELETE FROM VoidInventory WHERE user_id = ? AND item_id = ? AND quantity <= 0`)
      .bind(String(userId), itemId)
  ]);
  // The offer row is inserted only after the debit; if it is absent, no item was transferred.
  if (Number(results?.[0]?.meta?.changes) !== 1) {
    return { success: false, error: "Недостатньо бустерів у твоєму інвентарі або ти не в клані." };
  }
  if (Number(results?.[1]?.meta?.changes) !== 1) throw new Error("Booster debit completed without creating a clan offer.");
  return { success: true, offer_id: id };
}

export async function requestClanBooster(db, userId, displayName, itemId, quantity = 1, message = "") {
  const qty = Math.max(1, Math.min(CLAN_CONFIG.maxTransferQuantity, Math.floor(Number(quantity) || 1)));
  if (!/^[a-z0-9_]{2,48}$/.test(String(itemId || ""))) return { success: false, error: "Невідомий бустер." };
  const id = crypto.randomUUID();
  const result = await db.prepare(`INSERT INTO VoidClanMessages
    (message_id, clan_id, user_id, display_name, message, message_type, item_id, quantity)
    SELECT ?, m.clan_id, ?, ?, ?, 'booster_request', ?, ?
    FROM VoidClanMembers m WHERE m.user_id = ?`)
    .bind(id, String(userId), String(displayName || "Pilot").slice(0, 64),
      cleanText(message, 120) ? message.trim() : "Потрібна допомога з бустерами.", itemId, qty, String(userId)).run();
  return Number(result?.meta?.changes) === 1
    ? { success: true, request_id: id }
    : { success: false, error: "Спочатку вступи до клану." };
}


export async function purchaseFromClanTreasury(db, userId, item) {
  if (!item || !/^[a-z0-9_]{2,48}$/.test(String(item.id || "")) ||
      !["booster", "skin", "trail", "absorb_effect", "profile_frame"].includes(item.type) ||
      !Number.isSafeInteger(Number(item.price)) || Number(item.price) <= 0) {
    return { success: false, error: "Цей предмет не можна придбати за кланові кошти." };
  }
  const id = await getPlayerClan(db, userId);
  if (!id) return { success: false, error: "Спочатку вступи до клану." };
  if (!clanCanManage(id.role)) return { success: false, error: "Витрачати кланову казну можуть лише лідер, заступник або офіцер." };
  const results = await db.batch([
    db.prepare(`UPDATE VoidClans SET treasury = treasury - ?
      WHERE clan_id = ? AND treasury >= ?`).bind(Number(item.price), id.clan_id, Number(item.price)),
    db.prepare(`INSERT INTO VoidClanInventory (clan_id, item_id, item_type, quantity)
      SELECT ?, ?, ?, 1 WHERE changes() = 1
      ON CONFLICT(clan_id, item_id) DO UPDATE
      SET quantity = VoidClanInventory.quantity + 1, updated_at = CURRENT_TIMESTAMP`)
      .bind(id.clan_id, item.id, item.type)
  ]);
  if (Number(results?.[0]?.meta?.changes) !== 1) return { success: false, error: "У клановій казні недостатньо кредитів." };
  if (Number(results?.[1]?.meta?.changes) !== 1) throw new Error("Clan treasury was debited without granting the item.");
  return { success: true, item_id: item.id, remaining_treasury: id.treasury - Number(item.price) };
}

export async function claimFromClanTreasury(db, userId, itemId) {
  if (!/^[a-z0-9_]{2,48}$/.test(String(itemId || ""))) return { success: false, error: "Некоректний предмет." };
  const clan = await getPlayerClan(db, userId);
  if (!clan) return { success: false, error: "Спочатку вступи до клану." };
  const results = await db.batch([
    db.prepare(`UPDATE VoidClanInventory SET quantity = quantity - 1, updated_at = CURRENT_TIMESTAMP
      WHERE clan_id = ? AND item_id = ? AND quantity >= 1`).bind(clan.clan_id, itemId),
    db.prepare(`INSERT INTO VoidInventory (user_id, item_id, item_type, quantity)
      SELECT ?, item_id, item_type, 1 FROM VoidClanInventory
      WHERE clan_id = ? AND item_id = ? AND changes() = 1
      ON CONFLICT(user_id, item_id) DO UPDATE
      SET quantity = VoidInventory.quantity + 1`).bind(String(userId), clan.clan_id, itemId),
    db.prepare(`DELETE FROM VoidClanInventory WHERE clan_id = ? AND item_id = ? AND quantity <= 0`).bind(clan.clan_id, itemId)
  ]);
  if (Number(results?.[0]?.meta?.changes) !== 1) return { success: false, error: "Цього предмета немає у спільному сховищі." };
  if (Number(results?.[1]?.meta?.changes) !== 1) throw new Error("Clan inventory item was removed without being granted.");
  return { success: true, item_id: itemId };
}

export async function upgradeClan(db, userId) {
  const clan = await getPlayerClan(db, userId);
  if (!clan) return { success: false, error: "Спочатку вступи до клану." };
  if (!["leader", "deputy", "officer"].includes(clan.role)) return { success: false, error: "Підвищувати рівень клану можуть лише лідер або офіцер." };
  const development = await db.prepare("SELECT level, xp FROM VoidClanDevelopment WHERE clan_id = ?").bind(clan.clan_id).first();
  const level = Math.max(1, Number(development?.level) || 1);
  const cost = CLAN_UPGRADE_COSTS[level];
  if (!cost) return { success: false, error: "Клан уже досяг максимального рівня." };
  const xpRequired = CLAN_LEVEL_XP_REQUIREMENTS[level] || 0;
  const clanXp = Math.max(0, Number(development?.xp) || 0);
  if (clanXp < xpRequired) return { success: false, error: "Недостатньо досвіду клану: потрібно ще " + (xpRequired - clanXp) + " XP." };
  const ingredients = Object.entries(cost);
  const caseSql = "CASE resource_id " + ingredients.map(() => "WHEN ? THEN ?").join(" ") + " ELSE 0 END";
  const caseArgs = ingredients.flatMap(([id, quantity]) => [id, quantity]);
  const ids = ingredients.map(([id]) => id), placeholders = ids.map(() => "?").join(", "), count = ingredients.length;
  const results = await db.batch([
    db.prepare("UPDATE VoidClanResources SET quantity = quantity - (" + caseSql + "), updated_at = CURRENT_TIMESTAMP WHERE clan_id = ? AND resource_id IN (" + placeholders + ") AND quantity >= (" + caseSql + ") AND (SELECT COUNT(*) FROM VoidClanResources WHERE clan_id = ? AND resource_id IN (" + placeholders + ") AND quantity >= (" + caseSql + ")) = ?")
      .bind(...caseArgs, clan.clan_id, ...ids, ...caseArgs, clan.clan_id, ...ids, ...caseArgs, count),
    db.prepare("UPDATE VoidClanDevelopment SET level = level + 1, xp = xp - ?, updated_at = CURRENT_TIMESTAMP WHERE clan_id = ? AND level = ? AND xp >= ? AND changes() = ?")
      .bind(xpRequired, clan.clan_id, level, xpRequired, count)
  ]);
  if (Number(results?.[0]?.meta?.changes) !== count || Number(results?.[1]?.meta?.changes) !== 1) {
    return { success: false, error: "У клановому сховищі недостатньо ресурсів для підвищення." };
  }
  return { success: true, previous_level: level, level: level + 1, xp_remaining: clanXp - xpRequired, perks: getClanLevelPerks(level + 1) };
}

export async function claimClanBooster(db, userId, messageId) {
  if (!/^[0-9a-f-]{36}$/i.test(String(messageId || ""))) return { success: false, error: "Некоректна пропозиція." };
  const message = await db.prepare(`SELECT item_id, quantity FROM VoidClanMessages
    WHERE message_id = ? AND message_type = 'booster_offer' AND status = 'open'
      AND EXISTS (SELECT 1 FROM VoidClanMembers mine JOIN VoidClanMembers owner
        ON owner.clan_id = mine.clan_id WHERE mine.user_id = ? AND owner.user_id = VoidClanMessages.user_id)
  `).bind(messageId, String(userId)).first();
  if (!message) return { success: false, error: "Пропозиція вже забрана або недоступна." };
  const results = await db.batch([
    db.prepare(`INSERT INTO VoidInventory (user_id, item_id, item_type, quantity)
      SELECT ?, ?, 'booster', ? WHERE EXISTS (
        SELECT 1 FROM VoidClanMessages msg JOIN VoidClanMembers mine ON mine.clan_id = msg.clan_id
        WHERE msg.message_id = ? AND msg.status = 'open' AND msg.message_type = 'booster_offer'
          AND mine.user_id = ? AND msg.user_id <> ?)
      ON CONFLICT(user_id, item_id) DO UPDATE SET quantity = VoidInventory.quantity + excluded.quantity`)
      .bind(String(userId), message.item_id, message.quantity, messageId, String(userId), String(userId)),
    db.prepare(`UPDATE VoidClanMessages SET status = 'claimed', claimed_by = ?
      WHERE message_id = ? AND status = 'open' AND message_type = 'booster_offer'
        AND EXISTS (SELECT 1 FROM VoidClanMembers WHERE user_id = ? AND clan_id = VoidClanMessages.clan_id)`)
      .bind(String(userId), messageId, String(userId))
  ]);
  if (Number(results?.[0]?.meta?.changes) !== 1 || Number(results?.[1]?.meta?.changes) !== 1) {
    throw new Error("Clan booster claim could not be committed atomically.");
  }
  return { success: true, item_id: message.item_id, quantity: message.quantity };
}


function clanCanManage(role) { return ["leader", "deputy", "officer"].includes(String(role)); }
function safeResourceQuantity(value) { return Number.isSafeInteger(Number(value)) && Number(value) > 0 && Number(value) <= 10000; }
async function spendClanResources(db, clanId, costs) {
  const entries = Object.entries(costs || {}).filter(([, quantity]) => Number(quantity) > 0);
  if (!entries.length) return false;
  const ids = entries.map(([id]) => id), placeholders = ids.map(() => "?").join(",");
  const caseSql = "CASE resource_id " + entries.map(() => "WHEN ? THEN ?").join(" ") + " ELSE 0 END";
  const args = entries.flatMap(([id, quantity]) => [id, quantity]);
  const result = await db.prepare("UPDATE VoidClanResources SET quantity = quantity - (" + caseSql + "), updated_at = CURRENT_TIMESTAMP WHERE clan_id = ? AND resource_id IN (" + placeholders + ") AND quantity >= (" + caseSql + ") AND (SELECT COUNT(*) FROM VoidClanResources WHERE clan_id = ? AND resource_id IN (" + placeholders + ") AND quantity >= (" + caseSql + ")) = ?")
    .bind(...args, clanId, ...ids, ...args, clanId, ...ids, ...args, entries.length).run();
  return Number(result?.meta?.changes) === entries.length;
}

export async function craftClanBooster(db, userId, recipeId) {
  const recipe = CLAN_CRAFT_RECIPES.find(item => item.id === String(recipeId || ""));
  if (!recipe) return { success: false, error: "Невідомий клановий рецепт." };
  const clan = await getPlayerClan(db, userId);
  if (!clan) return { success: false, error: "Спочатку вступи до клану." };
  const [workshop, refinery, efficiency] = await Promise.all([
    db.prepare("SELECT level FROM VoidClanFacilities WHERE clan_id = ? AND facility_id = 'workshop'").bind(clan.clan_id).first(),
    db.prepare("SELECT level FROM VoidClanFacilities WHERE clan_id = ? AND facility_id = 'refinery'").bind(clan.clan_id).first(),
    db.prepare("SELECT level FROM VoidClanResearch WHERE clan_id = ? AND research_id = 'efficient_crafting'").bind(clan.clan_id).first()
  ]);
  if (Number(workshop?.level || 0) < recipe.required_workshop) return { success: false, error: "Потрібен вищий рівень кланової майстерні." };
  if (Number(refinery?.level || 0) < Number(recipe.required_refinery || 0)) return { success: false, error: "Для цього рецепта потрібен вищий рівень переробного заводу." };
  const discount = Math.min(0.1, Math.max(0, Number(efficiency?.level) || 0) * 0.05);
  const itemParts = recipe.ingredients.filter(item => item.item_id);
  const resourceParts = recipe.ingredients.filter(item => item.resource_id).map(item => ({ ...item, quantity: Math.max(1, Math.ceil(item.quantity * (1 - discount))) }));
  const resourceEntries = resourceParts.map(item => [item.resource_id, item.quantity]);
  const itemEntries = itemParts.map(item => [item.item_id, item.quantity]);
  const resourceIds = resourceEntries.map(([id]) => id), itemIds = itemEntries.map(([id]) => id);
  const resourceCase = "CASE resource_id " + resourceEntries.map(() => "WHEN ? THEN ?").join(" ") + " ELSE 0 END";
  const itemCase = "CASE item_id " + itemEntries.map(() => "WHEN ? THEN ?").join(" ") + " ELSE 0 END";
  const resourceArgs = resourceEntries.flatMap(([id, qty]) => [id, qty]);
  const itemArgs = itemEntries.flatMap(([id, qty]) => [id, qty]);
  const craftId = crypto.randomUUID();
  const statements = [
    db.prepare("UPDATE VoidClanResources SET quantity = quantity - (" + resourceCase + "), updated_at = CURRENT_TIMESTAMP WHERE clan_id = ? AND resource_id IN (" + resourceIds.map(() => "?").join(",") + ") AND quantity >= (" + resourceCase + ") AND (SELECT COUNT(*) FROM VoidClanResources WHERE clan_id = ? AND resource_id IN (" + resourceIds.map(() => "?").join(",") + ") AND quantity >= (" + resourceCase + ")) = ? AND (SELECT COUNT(*) FROM VoidClanInventory WHERE clan_id = ? AND item_id IN (" + itemIds.map(() => "?").join(",") + ") AND item_type = 'booster' AND quantity >= (" + itemCase + ")) = ?")
      .bind(...resourceArgs, clan.clan_id, ...resourceIds, ...resourceArgs, clan.clan_id, ...resourceIds, ...resourceArgs, resourceEntries.length, clan.clan_id, ...itemIds, ...itemArgs, itemEntries.length),
    db.prepare("UPDATE VoidClanInventory SET quantity = quantity - (" + itemCase + "), updated_at = CURRENT_TIMESTAMP WHERE clan_id = ? AND item_id IN (" + itemIds.map(() => "?").join(",") + ") AND item_type = 'booster' AND quantity >= (" + itemCase + ") AND changes() = ? AND (SELECT COUNT(*) FROM VoidClanInventory WHERE clan_id = ? AND item_id IN (" + itemIds.map(() => "?").join(",") + ") AND item_type = 'booster' AND quantity >= (" + itemCase + ")) = ?")
      .bind(...itemArgs, clan.clan_id, ...itemIds, ...itemArgs, resourceEntries.length, clan.clan_id, ...itemIds, ...itemArgs, itemEntries.length),
    db.prepare("INSERT INTO VoidClanCraftClaims (craft_id, clan_id, user_id, recipe_id) SELECT ?, ?, ?, ? WHERE changes() = ?")
      .bind(craftId, clan.clan_id, String(userId), recipe.id, itemEntries.length),
    db.prepare("INSERT INTO VoidClanInventory (clan_id, item_id, item_type, quantity) SELECT ?, ?, 'booster', 1 WHERE EXISTS (SELECT 1 FROM VoidClanCraftClaims WHERE craft_id = ?) ON CONFLICT(clan_id, item_id) DO UPDATE SET quantity = MIN(1000000, VoidClanInventory.quantity + 1), updated_at = CURRENT_TIMESTAMP")
      .bind(clan.clan_id, recipe.output_item_id, craftId)
  ];
  const results = await db.batch(statements);
  if (Number(results?.[0]?.meta?.changes) !== resourceEntries.length ||
      Number(results?.[1]?.meta?.changes) !== itemEntries.length) {
    return { success: false, error: "Недостатньо ресурсів або базових бустерів у спільному сховищі." };
  }
  if (Number(results?.[2]?.meta?.changes) !== 1 || Number(results?.[3]?.meta?.changes) !== 1) {
    throw new Error("Clan crafting debit completed without a committed output.");
  }
  return { success: true, recipe_id: recipe.id, item_id: recipe.output_item_id };
}

export async function upgradeClanFacility(db, userId, facilityId) {
  const facility = CLAN_FACILITIES.find(item => item.id === String(facilityId || ""));
  if (!facility) return { success: false, error: "Невідома споруда." };
  const clan = await getPlayerClan(db, userId);
  if (!clan) return { success: false, error: "Спочатку вступи до клану." };
  if (!clanCanManage(clan.role)) return { success: false, error: "Модернізувати споруди можуть лише лідер або офіцер." };
  const row = await db.prepare("SELECT level FROM VoidClanFacilities WHERE clan_id = ? AND facility_id = ?").bind(clan.clan_id, facility.id).first();
  const level = Math.max(0, Number(row?.level) || 0);
  const cost = facility.costs[level];
  if (!cost) return { success: false, error: "Споруда вже має максимальний рівень." };
  const results = await db.batch([
    db.prepare("UPDATE VoidClanResources SET quantity = quantity - CASE resource_id " + Object.entries(cost).map(() => "WHEN ? THEN ?").join(" ") + " ELSE 0 END, updated_at = CURRENT_TIMESTAMP WHERE clan_id = ? AND resource_id IN (" + Object.keys(cost).map(() => "?").join(",") + ") AND quantity >= CASE resource_id " + Object.entries(cost).map(() => "WHEN ? THEN ?").join(" ") + " ELSE 0 END AND (SELECT COUNT(*) FROM VoidClanResources WHERE clan_id = ? AND resource_id IN (" + Object.keys(cost).map(() => "?").join(",") + ") AND quantity >= CASE resource_id " + Object.entries(cost).map(() => "WHEN ? THEN ?").join(" ") + " ELSE 0 END) = ?").bind(...Object.entries(cost).flatMap(([id, qty]) => [id, qty]), clan.clan_id, ...Object.keys(cost), ...Object.entries(cost).flatMap(([id, qty]) => [id, qty]), clan.clan_id, ...Object.keys(cost), ...Object.entries(cost).flatMap(([id, qty]) => [id, qty]), Object.keys(cost).length),
    db.prepare("UPDATE VoidClanFacilities SET level = level + 1, updated_at = CURRENT_TIMESTAMP WHERE clan_id = ? AND facility_id = ? AND level = ? AND changes() = ?").bind(clan.clan_id, facility.id, level, Object.keys(cost).length)
  ]);
  if (Number(results[0]?.meta?.changes) !== Object.keys(cost).length || Number(results[1]?.meta?.changes) !== 1) return { success: false, error: "Недостатньо ресурсів для модернізації." };
  await db.prepare("UPDATE VoidClanDevelopment SET xp = xp + 10, updated_at = CURRENT_TIMESTAMP WHERE clan_id = ?").bind(clan.clan_id).run();
  return { success: true, facility_id: facility.id, level: level + 1, clan_xp_awarded: 10 };
}

export async function researchClanTechnology(db, userId, researchId) {
  const research = CLAN_RESEARCH.find(item => item.id === String(researchId || ""));
  if (!research) return { success: false, error: "Невідома технологія." };
  const clan = await getPlayerClan(db, userId);
  if (!clan) return { success: false, error: "Спочатку вступи до клану." };
  if (!clanCanManage(clan.role)) return { success: false, error: "Дослідження запускає лише керівництво клану." };
  const lab = await db.prepare("SELECT level FROM VoidClanFacilities WHERE clan_id = ? AND facility_id = 'laboratory'").bind(clan.clan_id).first();
  if (Number(lab?.level || 0) < 1) return { success: false, error: "Спочатку побудуйте лабораторію." };
  const row = await db.prepare("SELECT level FROM VoidClanResearch WHERE clan_id = ? AND research_id = ?").bind(clan.clan_id, research.id).first();
  const level = Math.max(0, Number(row?.level) || 0), cost = research.costs[level];
  if (!cost) return { success: false, error: "Технологію вже досліджено до максимуму." };
  const entries = Object.entries(cost), ids = entries.map(([id]) => id), caseSql = "CASE resource_id " + entries.map(() => "WHEN ? THEN ?").join(" ") + " ELSE 0 END", args = entries.flatMap(([id, qty]) => [id, qty]);
  const results = await db.batch([
    db.prepare("UPDATE VoidClanResources SET quantity = quantity - (" + caseSql + "), updated_at = CURRENT_TIMESTAMP WHERE clan_id = ? AND resource_id IN (" + ids.map(() => "?").join(",") + ") AND quantity >= (" + caseSql + ") AND (SELECT COUNT(*) FROM VoidClanResources WHERE clan_id = ? AND resource_id IN (" + ids.map(() => "?").join(",") + ") AND quantity >= (" + caseSql + ")) = ?").bind(...args, clan.clan_id, ...ids, ...args, clan.clan_id, ...ids, ...args, entries.length),
    db.prepare("UPDATE VoidClanResearch SET level = level + 1, updated_at = CURRENT_TIMESTAMP WHERE clan_id = ? AND research_id = ? AND level = ? AND changes() = ?").bind(clan.clan_id, research.id, level, entries.length)
  ]);
  if (Number(results[0]?.meta?.changes) !== entries.length || Number(results[1]?.meta?.changes) !== 1) return { success: false, error: "Недостатньо ресурсів для дослідження." };
  await db.prepare("UPDATE VoidClanDevelopment SET xp = xp + 15, updated_at = CURRENT_TIMESTAMP WHERE clan_id = ?").bind(clan.clan_id).run();
  return { success: true, research_id: research.id, level: level + 1, clan_xp_awarded: 15 };
}


export async function setClanMemberRole(db, actorId, targetId, nextRole) {
  const allowed = ["deputy", "officer", "member", "newcomer"];
  if (!allowed.includes(String(nextRole || ""))) return { success: false, error: "Неприпустима роль учасника." };
  const actor = await getPlayerClan(db, actorId), target = await getPlayerClan(db, targetId);
  if (!actor || !target || actor.clan_id !== target.clan_id) return { success: false, error: "Гравець не належить до твого клану." };
  if (!["leader", "deputy"].includes(actor.role) || String(actorId) === String(targetId)) return { success: false, error: "Змінювати ролі можуть лідер або заступник для інших учасників." };
  if (actor.role === "deputy" && nextRole === "deputy") return { success: false, error: "Заступник не може призначати іншого заступника." };
  if (target.role === "leader") return { success: false, error: "Роль лідера змінюється лише передачею лідерства." };
  if (nextRole === "deputy") {
    const existing = await db.prepare("SELECT user_id FROM VoidClanMembers WHERE clan_id = ? AND clan_rank = 'deputy' AND user_id <> ? LIMIT 1").bind(actor.clan_id, String(targetId)).first();
    if (existing) return { success: false, error: "У клану вже є заступник." };
  }
  const legacyRole = ["deputy", "officer"].includes(nextRole) ? "officer" : "member";
  const result = await db.prepare("UPDATE VoidClanMembers SET clan_rank = ?, role = ? WHERE clan_id = ? AND user_id = ? AND clan_rank <> 'leader'")
    .bind(nextRole, legacyRole, actor.clan_id, String(targetId)).run();
  return Number(result?.meta?.changes) === 1 ? { success: true, user_id: String(targetId), role: nextRole } : { success: false, error: "Не вдалося змінити роль." };
}

export async function kickClanMember(db, actorId, targetId) {
  const actor = await getPlayerClan(db, actorId), target = await getPlayerClan(db, targetId);
  if (!actor || !target || actor.clan_id !== target.clan_id) return { success: false, error: "Гравець не належить до твого клану." };
  if (!["leader", "deputy"].includes(actor.role) || target.role === "leader" || target.role === "deputy" && actor.role !== "leader") {
    return { success: false, error: "Недостатньо прав для виключення цього учасника." };
  }
  const result = await db.prepare("DELETE FROM VoidClanMembers WHERE clan_id = ? AND user_id = ? AND clan_rank <> 'leader'")
    .bind(actor.clan_id, String(targetId)).run();
  return Number(result?.meta?.changes) === 1 ? { success: true, user_id: String(targetId) } : { success: false, error: "Не вдалося виключити учасника." };
}

export async function leavePlayerClan(db, userId) {
  const clan = await getPlayerClan(db, userId);
  if (!clan) return { success: false, error: "Ти не перебуваєш у клані." };
  if (clan.role === "leader") return { success: false, error: "Лідер має передати лідерство перед виходом із клану." };
  const result = await db.prepare("DELETE FROM VoidClanMembers WHERE clan_id = ? AND user_id = ? AND clan_rank <> 'leader'")
    .bind(clan.clan_id, String(userId)).run();
  return Number(result?.meta?.changes) === 1 ? { success: true } : { success: false, error: "Не вдалося залишити клан." };
}

export async function transferClanLeadership(db, actorId, targetId) {
  const actor = await getPlayerClan(db, actorId), target = await getPlayerClan(db, targetId);
  if (!actor || actor.role !== "leader") return { success: false, error: "Передати лідерство може лише чинний лідер." };
  if (!target || target.clan_id !== actor.clan_id || String(actorId) === String(targetId)) return { success: false, error: "Обраний гравець не є учасником твого клану." };
  const results = await db.batch([
    db.prepare("UPDATE VoidClanMembers SET clan_rank = 'leader', role = 'leader' WHERE clan_id = ? AND user_id = ? AND clan_rank <> 'leader' AND EXISTS (SELECT 1 FROM VoidClans WHERE clan_id = ? AND leader_user_id = ?)").bind(actor.clan_id, String(targetId), actor.clan_id, String(actorId)),
    db.prepare("UPDATE VoidClanMembers SET clan_rank = 'officer', role = 'officer' WHERE clan_id = ? AND user_id = ? AND clan_rank = 'leader' AND changes() = 1").bind(actor.clan_id, String(actorId)),
    db.prepare("UPDATE VoidClans SET leader_user_id = ? WHERE clan_id = ? AND leader_user_id = ? AND changes() = 1").bind(String(targetId), actor.clan_id, String(actorId))
  ]);
  if (Number(results?.[0]?.meta?.changes) !== 1 || Number(results?.[1]?.meta?.changes) !== 1 || Number(results?.[2]?.meta?.changes) !== 1) {
    return { success: false, error: "Не вдалося передати лідерство." };
  }
  return { success: true, new_leader_user_id: String(targetId) };
}


export async function mineClanResource(db, userId, resourceId, now = Date.now()) {
  const resource = CLAN_RESOURCES.find(item => item.id === String(resourceId || ""));
  if (!resource || !db?.batch || !userId || !Number.isFinite(Number(now)) || Number(now) < 0) {
    return { success: false, error: "Некоректний запит на видобуток." };
  }
  const clan = await getPlayerClan(db, userId);
  if (!clan) return { success: false, error: "Спочатку вступи до клану." };
  const periodKey = getKyivPeriodKey();
  const slot = Math.floor(Number(now) / CLAN_CONFIG.miningCooldownMs);
  const results = await db.batch([
    db.prepare(`INSERT OR IGNORE INTO VoidClanMiningClaims
      (clan_id, user_id, period_key, slot, resource_id)
      SELECT ?, ?, ?, ?, ? WHERE EXISTS (
        SELECT 1 FROM VoidClanMembers WHERE clan_id = ? AND user_id = ?
      ) AND (SELECT COUNT(*) FROM VoidClanMiningClaims
        WHERE clan_id = ? AND user_id = ? AND period_key = ?) < ?`)
      .bind(clan.clan_id, String(userId), periodKey, slot, resource.id,
        clan.clan_id, String(userId), clan.clan_id, String(userId), periodKey, CLAN_CONFIG.dailyMiningLimit),
    db.prepare(`INSERT INTO VoidClanResources (clan_id, resource_id, quantity)
      SELECT ?, ?, 1 WHERE changes() = 1
      ON CONFLICT(clan_id, resource_id) DO UPDATE SET
        quantity = MIN(1000 + COALESCE((SELECT level FROM VoidClanFacilities WHERE clan_id = excluded.clan_id AND facility_id = 'vault'), 0) * 500
          + COALESCE((SELECT level FROM VoidClanResearch WHERE clan_id = excluded.clan_id AND research_id = 'expanded_storage'), 0) * 500,
          VoidClanResources.quantity + 1),
        updated_at = CURRENT_TIMESTAMP`).bind(clan.clan_id, resource.id),
    db.prepare(`INSERT INTO VoidClanResourceLedger
      (entry_id, clan_id, user_id, resource_id, delta, reason, period_key)
      SELECT lower(hex(randomblob(16))), ?, ?, ?, 1, 'lobby_mining', ? WHERE changes() = 1`)
      .bind(clan.clan_id, String(userId), resource.id, periodKey)
  ]);
  if (Number(results?.[0]?.meta?.changes) !== 1) {
    return { success: false, error: "Видобуток доступний раз на 30 хвилин, максимум 8 разів на день." };
  }
  if (Number(results?.[1]?.meta?.changes) !== 1 || Number(results?.[2]?.meta?.changes) !== 1) {
    throw new Error("Clan mining claim was recorded without crediting the shared resource.");
  }
  return { success: true, resource_id: resource.id, quantity: 1, cooldown_ms: CLAN_CONFIG.miningCooldownMs };
}

export async function claimClanTask(db, userId, taskId, periodKey = getKyivPeriodKey()) {
  const task = CLAN_TASKS.find(item => item.id === String(taskId || ""));
  if (!task) return { success: false, error: "Невідоме кланове завдання." };
  const clan = await getPlayerClan(db, userId);
  if (!clan) return { success: false, error: "Спочатку вступи до клану." };
  const progress = await db.prepare("SELECT SUM(delta) AS quantity FROM VoidClanResourceLedger WHERE clan_id = ? AND resource_id = ? AND period_key = ?").bind(clan.clan_id, task.resource_id, periodKey).first();
  if (Number(progress?.quantity || 0) < task.target) return { success: false, error: "Клан ще не виконав це завдання." };
  const rewards = Object.entries(task.rewards);
  const statements = [
    db.prepare("INSERT OR IGNORE INTO VoidClanTaskClaims (clan_id, task_id, period_key, user_id) VALUES (?, ?, ?, ?)").bind(clan.clan_id, task.id, periodKey, String(userId)),
    ...rewards.map(([resourceId, quantity]) => db.prepare("INSERT INTO VoidClanResources (clan_id, resource_id, quantity) SELECT ?, ?, ? WHERE changes() = 1 ON CONFLICT(clan_id, resource_id) DO UPDATE SET quantity = MIN(1000 + COALESCE((SELECT level FROM VoidClanFacilities WHERE clan_id = excluded.clan_id AND facility_id = 'vault'), 0) * 500 + COALESCE((SELECT level FROM VoidClanResearch WHERE clan_id = excluded.clan_id AND research_id = 'expanded_storage'), 0) * 500, VoidClanResources.quantity + excluded.quantity), updated_at = CURRENT_TIMESTAMP").bind(clan.clan_id, resourceId, quantity))
  ];
  const results = await db.batch(statements);
  if (Number(results?.[0]?.meta?.changes) !== 1) return { success: false, error: "Нагороду за це завдання вже отримано сьогодні." };
  if (results.slice(1).some(result => Number(result?.meta?.changes) !== 1)) throw new Error("Clan task was claimed without granting every reward.");
  await db.prepare("UPDATE VoidClanDevelopment SET xp = xp + 15, updated_at = CURRENT_TIMESTAMP WHERE clan_id = ?").bind(clan.clan_id).run();
  return { success: true, task_id: task.id, rewards: task.rewards, clan_xp_awarded: 15 };
}

export async function startClanExpedition(db, userId, expeditionId, now = Date.now()) {
  const expedition = CLAN_EXPEDITIONS.find(item => item.id === String(expeditionId || ""));
  if (!expedition) return { success: false, error: "Невідома експедиція." };
  const clan = await getPlayerClan(db, userId);
  if (!clan) return { success: false, error: "Спочатку вступи до клану." };
  if (!clanCanManage(clan.role)) return { success: false, error: "Запускати експедиції можуть лише керівники та офіцери." };
  const costs = Object.entries(expedition.costs), ids = costs.map(([id]) => id), caseSql = "CASE resource_id " + costs.map(() => "WHEN ? THEN ?").join(" ") + " ELSE 0 END", args = costs.flatMap(([id, qty]) => [id, qty]);
  const startedAt = Math.max(0, Math.floor(Number(now) || 0)), completesAt = startedAt + expedition.duration_ms;
  const statements = [
    db.prepare("UPDATE VoidClanResources SET quantity = quantity - (" + caseSql + "), updated_at = CURRENT_TIMESTAMP WHERE clan_id = ? AND resource_id IN (" + ids.map(() => "?").join(",") + ") AND quantity >= (" + caseSql + ") AND NOT EXISTS (SELECT 1 FROM VoidClanExpeditions WHERE clan_id = ? AND status = 'running') AND (SELECT COUNT(*) FROM VoidClanResources WHERE clan_id = ? AND resource_id IN (" + ids.map(() => "?").join(",") + ") AND quantity >= (" + caseSql + ")) = ?")
      .bind(...args, clan.clan_id, ...ids, ...args, clan.clan_id, clan.clan_id, ...ids, ...args, costs.length),
    db.prepare("INSERT INTO VoidClanExpeditions (clan_id, expedition_id, status, started_at, completes_at, rewards_json, started_by, claimed_at) SELECT ?, ?, 'running', ?, ?, ?, ?, NULL WHERE changes() = ? ON CONFLICT(clan_id) DO UPDATE SET expedition_id = excluded.expedition_id, status = 'running', started_at = excluded.started_at, completes_at = excluded.completes_at, rewards_json = excluded.rewards_json, started_by = excluded.started_by, claimed_at = NULL WHERE VoidClanExpeditions.status = 'claimed'")
      .bind(clan.clan_id, expedition.id, startedAt, completesAt, JSON.stringify(expedition.rewards), String(userId), costs.length)
  ];
  const results = await db.batch(statements);
  if (Number(results?.[0]?.meta?.changes) !== costs.length || Number(results?.[1]?.meta?.changes) !== 1) return { success: false, error: "Недостатньо ресурсів або інша експедиція ще не завершена." };
  return { success: true, expedition_id: expedition.id, completes_at: completesAt };
}

export async function claimClanExpedition(db, userId, now = Date.now()) {
  const clan = await getPlayerClan(db, userId);
  if (!clan) return { success: false, error: "Спочатку вступи до клану." };
  const expedition = await db.prepare("SELECT expedition_id, status, completes_at, rewards_json FROM VoidClanExpeditions WHERE clan_id = ?").bind(clan.clan_id).first();
  if (!expedition || expedition.status !== "running") return { success: false, error: "Немає активної експедиції." };
  if (Number(expedition.completes_at) > Number(now)) return { success: false, error: "Експедиція ще триває." };
  const rewards = JSON.parse(expedition.rewards_json || "{}");
  const entries = Object.entries(rewards);
  const statements = [
    ...entries.map(([resourceId, quantity]) => db.prepare("INSERT INTO VoidClanResources (clan_id, resource_id, quantity) SELECT ?, ?, ? WHERE EXISTS (SELECT 1 FROM VoidClanExpeditions WHERE clan_id = ? AND status = 'running' AND completes_at <= ?) ON CONFLICT(clan_id, resource_id) DO UPDATE SET quantity = MIN(1000 + COALESCE((SELECT level FROM VoidClanFacilities WHERE clan_id = excluded.clan_id AND facility_id = 'vault'), 0) * 500 + COALESCE((SELECT level FROM VoidClanResearch WHERE clan_id = excluded.clan_id AND research_id = 'expanded_storage'), 0) * 500, VoidClanResources.quantity + excluded.quantity), updated_at = CURRENT_TIMESTAMP").bind(clan.clan_id, resourceId, quantity, clan.clan_id, Number(now))),
    db.prepare("UPDATE VoidClanExpeditions SET status = 'claimed', claimed_at = ? WHERE clan_id = ? AND status = 'running' AND completes_at <= ? AND changes() = 1").bind(Number(now), clan.clan_id, Number(now))
  ];
  const results = await db.batch(statements);
  if (Number(results?.[results.length - 1]?.meta?.changes) !== 1) return { success: false, error: "Нагороду вже отримано або експедиція ще триває." };
  if (results.slice(0, -1).some(result => Number(result?.meta?.changes) !== 1)) throw new Error("Clan expedition was marked claimed without granting every reward.");
  await db.prepare("UPDATE VoidClanDevelopment SET xp = xp + 25, updated_at = CURRENT_TIMESTAMP WHERE clan_id = ?").bind(clan.clan_id).run();
  return { success: true, expedition_id: expedition.expedition_id, rewards, clan_xp_awarded: 25 };
}

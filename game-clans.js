export const CLAN_CONFIG = Object.freeze({
  startingTreasury: 6000,
  maxMembers: 50,
  maxMessageLength: 240,
  maxTransferQuantity: 20,
  historyLimit: 50
});

export const CLAN_RESOURCES = Object.freeze([
  Object.freeze({ id: "core_shard", name: "Осколок ядра", icon: "✦", source: "20 зібраних частинок за матч" }),
  Object.freeze({ id: "plasma_alloy", name: "Плазмовий сплав", icon: "⬡", source: "Поглинання суперника за матч" }),
  Object.freeze({ id: "quantum_dust", name: "Квантовий пил", icon: "✧", source: "Пережита подія за матч" })
]);
export const CLAN_UPGRADE_COSTS = Object.freeze({
  1: Object.freeze({ core_shard: 5, plasma_alloy: 3, quantum_dust: 2 }),
  2: Object.freeze({ core_shard: 12, plasma_alloy: 8, quantum_dust: 6 }),
  3: Object.freeze({ core_shard: 24, plasma_alloy: 18, quantum_dust: 12 }),
  4: Object.freeze({ core_shard: 40, plasma_alloy: 30, quantum_dust: 25 })
});
export function getClanLevelPerks(level = 1) {
  const safeLevel = Math.max(1, Math.min(5, Math.floor(Number(level) || 1)));
  return { level: safeLevel, xp_percent: safeLevel >= 4 ? 3 : safeLevel >= 2 ? 2 : 0, gold_percent: safeLevel >= 5 ? 3 : safeLevel >= 3 ? 2 : 0 };
}

const cleanText = (value, max) => typeof value === "string" &&
  value.trim().length > 0 && value.trim().length <= max;

export async function ensureClanSchema(db) {
  if (!db) throw new Error("Clan database is unavailable.");
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS VoidClans (
      clan_id TEXT PRIMARY KEY,
      name TEXT NOT NULL COLLATE NOCASE UNIQUE,
      tag TEXT NOT NULL COLLATE NOCASE UNIQUE,
      leader_user_id TEXT NOT NULL,
      treasury INTEGER NOT NULL DEFAULT 6000 CHECK(treasury >= 0),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS VoidClanMembers (
      clan_id TEXT NOT NULL,
      user_id TEXT NOT NULL UNIQUE,
      role TEXT NOT NULL DEFAULT 'member' CHECK(role IN ('leader','officer','member')),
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
    db.prepare("CREATE TABLE IF NOT EXISTS VoidClanDevelopment (clan_id TEXT PRIMARY KEY, level INTEGER NOT NULL DEFAULT 1 CHECK(level BETWEEN 1 AND 5), updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)"),
    db.prepare("CREATE TABLE IF NOT EXISTS VoidClanResources (clan_id TEXT NOT NULL, resource_id TEXT NOT NULL, quantity INTEGER NOT NULL DEFAULT 0 CHECK(quantity >= 0), updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(clan_id, resource_id))"),
    db.prepare("CREATE TABLE IF NOT EXISTS VoidClanRoundResourceClaims (clan_id TEXT NOT NULL, user_id TEXT NOT NULL, round_id TEXT NOT NULL, resource_id TEXT NOT NULL, quantity INTEGER NOT NULL DEFAULT 1, PRIMARY KEY(user_id, round_id, resource_id))"),
  ]);
  await db.prepare("INSERT OR IGNORE INTO VoidClanDevelopment (clan_id) SELECT clan_id FROM VoidClans").run();
}

export async function getPlayerClan(db, userId) {
  return db.prepare(`
    SELECT c.clan_id, c.name, c.tag, c.leader_user_id, c.treasury, c.created_at,
           m.role, m.joined_at,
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
  const [members, messages, sharedInventory, development, resources] = await Promise.all([
    db.prepare(`SELECT m.user_id, m.role, m.joined_at, p.display_name
      FROM VoidClanMembers m LEFT JOIN VoidPlayerProfiles p ON p.user_id = m.user_id
      WHERE m.clan_id = ? ORDER BY CASE m.role WHEN 'leader' THEN 0 WHEN 'officer' THEN 1 ELSE 2 END, m.joined_at ASC`)
      .bind(clan.clan_id).all(),
    db.prepare(`SELECT message_id, user_id, display_name, message, message_type,
      item_id, quantity, status, claimed_by, created_at
      FROM VoidClanMessages WHERE clan_id = ?
      ORDER BY created_at DESC LIMIT ?`).bind(clan.clan_id, CLAN_CONFIG.historyLimit).all(),
    db.prepare(`SELECT item_id, item_type, quantity FROM VoidClanInventory
      WHERE clan_id = ? AND quantity > 0 ORDER BY item_id`).bind(clan.clan_id).all(),
    db.prepare("SELECT level FROM VoidClanDevelopment WHERE clan_id = ?").bind(clan.clan_id).first(),
    db.prepare("SELECT resource_id, quantity FROM VoidClanResources WHERE clan_id = ? ORDER BY resource_id").bind(clan.clan_id).all()
  ]);
  const level = Math.max(1, Number(development?.level) || 1);
  const resourceMap = new Map((resources.results || []).map(item => [item.resource_id, Number(item.quantity) || 0]));
  return { clan, members: members.results || [], messages: (messages.results || []).reverse(),
    shared_inventory: sharedInventory.results || [],
    development: { level, perks: getClanLevelPerks(level), next_upgrade_cost: CLAN_UPGRADE_COSTS[level] || null },
    resources: CLAN_RESOURCES.map(item => ({ ...item, quantity: resourceMap.get(item.id) || 0 })),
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
      db.prepare(`INSERT INTO VoidClans (clan_id, name, tag, leader_user_id, treasury)
        VALUES (?, ?, ?, ?, ?)`).bind(clanId, name.trim(), normalizedTag, String(userId), CLAN_CONFIG.startingTreasury),
      db.prepare(`INSERT INTO VoidClanMembers (clan_id, user_id, role)
        SELECT ?, ?, 'leader' WHERE changes() = 1`).bind(clanId, String(userId)),
      db.prepare(`INSERT INTO VoidClanMessages
        (message_id, clan_id, user_id, display_name, message, message_type)
        SELECT ?, ?, ?, ?, 'Клан засновано. Вітаємо!', 'chat'
        WHERE changes() = 1`).bind(crypto.randomUUID(), clanId, String(userId), String(displayName || "Pilot").slice(0, 64))
    ]);
    if (Number(results?.[0]?.meta?.changes) !== 1 || Number(results?.[1]?.meta?.changes) !== 1) {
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
  const result = await db.prepare(`INSERT INTO VoidClanMembers (clan_id, user_id, role)
    SELECT ?, ?, 'member' WHERE (SELECT COUNT(*) FROM VoidClanMembers WHERE clan_id = ?) < ?`)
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
  if (!["leader", "officer"].includes(clan.role)) return { success: false, error: "Підвищувати рівень клану можуть лише лідер або офіцер." };
  const development = await db.prepare("SELECT level FROM VoidClanDevelopment WHERE clan_id = ?").bind(clan.clan_id).first();
  const level = Math.max(1, Number(development?.level) || 1);
  const cost = CLAN_UPGRADE_COSTS[level];
  if (!cost) return { success: false, error: "Клан уже досяг максимального рівня." };
  const ingredients = Object.entries(cost);
  const caseSql = "CASE resource_id " + ingredients.map(() => "WHEN ? THEN ?").join(" ") + " ELSE 0 END";
  const caseArgs = ingredients.flatMap(([id, quantity]) => [id, quantity]);
  const ids = ingredients.map(([id]) => id), placeholders = ids.map(() => "?").join(", "), count = ingredients.length;
  const results = await db.batch([
    db.prepare("UPDATE VoidClanResources SET quantity = quantity - (" + caseSql + "), updated_at = CURRENT_TIMESTAMP WHERE clan_id = ? AND resource_id IN (" + placeholders + ") AND quantity >= (" + caseSql + ") AND (SELECT COUNT(*) FROM VoidClanResources WHERE clan_id = ? AND resource_id IN (" + placeholders + ") AND quantity >= (" + caseSql + ")) = ?")
      .bind(...caseArgs, clan.clan_id, ...ids, ...caseArgs, clan.clan_id, ...ids, ...caseArgs, count),
    db.prepare("UPDATE VoidClanDevelopment SET level = level + 1, updated_at = CURRENT_TIMESTAMP WHERE clan_id = ? AND level = ? AND changes() = ?")
      .bind(clan.clan_id, level, count)
  ]);
  if (Number(results?.[0]?.meta?.changes) !== count || Number(results?.[1]?.meta?.changes) !== 1) {
    return { success: false, error: "У клановому сховищі недостатньо ресурсів для підвищення." };
  }
  return { success: true, previous_level: level, level: level + 1, perks: getClanLevelPerks(level + 1) };
}

export async function awardClanRoundResources(db, userId, roundId, stats = {}, claimToken = "") {
  if (!db?.batch || !userId || !roundId || !claimToken) return 0;
  const pellets = Math.max(0, Math.floor(Number(stats.pellets_collected) || 0));
  const eaten = Math.max(0, Math.floor(Number(stats.players_eaten) || 0));
  const events = Math.max(0, Math.floor(Number(stats.events_survived) || 0));
  const awards = [
    { id: "core_shard", quantity: Math.min(3, Math.floor(pellets / 20)) },
    { id: "plasma_alloy", quantity: eaten > 0 ? 1 : 0 },
    { id: "quantum_dust", quantity: events > 0 ? 1 : 0 }
  ].filter(item => item.quantity > 0);
  if (!awards.length) return 0;
  const statements = [];
  for (const award of awards) {
    statements.push(db.prepare(`INSERT OR IGNORE INTO VoidClanRoundResourceClaims
      (clan_id, user_id, round_id, resource_id, quantity)
      SELECT m.clan_id, ?, ?, ?, ? FROM VoidClanMembers m
      WHERE m.user_id = ? AND EXISTS (
        SELECT 1 FROM VoidPlayerRoundClaims WHERE user_id = ? AND round_id = ? AND claim_token = ?
      )`).bind(String(userId), String(roundId), award.id, award.quantity, String(userId), String(userId), String(roundId), claimToken));
    statements.push(db.prepare(`INSERT INTO VoidClanResources (clan_id, resource_id, quantity)
      SELECT clan_id, resource_id, quantity FROM VoidClanRoundResourceClaims
      WHERE user_id = ? AND round_id = ? AND resource_id = ? AND changes() = 1
      ON CONFLICT(clan_id, resource_id) DO UPDATE
      SET quantity = VoidClanResources.quantity + excluded.quantity, updated_at = CURRENT_TIMESTAMP`)
      .bind(String(userId), String(roundId), award.id));
  }
  const results = await db.batch(statements);
  return results.filter((item, index) => index % 2 === 0 && Number(item?.meta?.changes) === 1).length;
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

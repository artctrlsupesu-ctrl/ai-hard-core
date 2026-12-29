import test from "node:test";
import assert from "node:assert/strict";
import { GAMEPLAY_CONFIG } from "../game-simulation.js";
import { GameRoom, GAME_ROOM_IDS, isAllowedGameRoom, createGameTicket, verifyGameTicket, getEquippedSkinColor, getEquippedCosmetics, getAvatarStats, createPelletSpatialIndex, createVirusSpatialIndex, createArenaBooster, createArenaClanResource, ARENA_CLAN_RESOURCE_DEFINITIONS, applyArenaBooster, ARENA_BOOSTER_DEFINITIONS, randomPellet, getPelletTargetCount, getPelletRespawnRate, getArenaBoosterTargetCount, getArenaClanResourceTargetCount, getVirusTargetCount, getVirusMinimumSpacing, normalizeVirusField, replenishViruses, getArenaTargetSize, getBotTargetCount, getSpawnPoint, isSpawnPointInsideWorld, replenishPellets } from "../game-room.js";

function createSocket(player) {
  let attachment = structuredClone(player);
  const messages = [];
  return {
    messages,
    deserializeAttachment() { return structuredClone(attachment); },
    serializeAttachment(value) { attachment = structuredClone(value); },
    send(value) { messages.push(JSON.parse(value)); },
    close() {},
    get attachment() { return structuredClone(attachment); }
  };
}

function createRoom(players, now = 10_000, initialPellets = [{ id: 1, x: 10, y: 10, r: 3, color: "#73dfff" }]) {
  const data = new Map([
    ["round_started_at", now - 1000],
    ["pellets", initialPellets],
    ["ai_bots", []]
  ]);
  const sockets = players.map(createSocket);
  const storage = {
    async get(key) { return data.get(key); },
    async put(key, value) { data.set(key, structuredClone(value)); },
    async delete(key) { data.delete(key); }
  };
  const ctx = {
    storage,
    getWebSockets() { return sockets; },
    acceptWebSocket() {}
  };
  const room = new GameRoom(ctx, {});
  return { room, sockets, data, now };
}

test("starter arena food and respawn economy match the live server configuration", () => {
  assert.equal(getPelletTargetCount({ width: 500, height: 500 }), 50);
  assert.equal(getPelletTargetCount({ width: 3600, height: 3600 }), 50);
  assert.equal(getPelletRespawnRate({ width: 500, height: 500 }), 2);
  assert.equal(getPelletRespawnRate({ width: 3600, height: 3600 }), 4);
  assert.equal(GAMEPLAY_CONFIG.hungerAnchorRate, 1);
  assert.equal(GAMEPLAY_CONFIG.hungerMidRate, 4);
  assert.equal(GAMEPLAY_CONFIG.hungerHighRate, 50);
  assert.equal(GAMEPLAY_CONFIG.hungerMaxRate, 150);
});

test("arena pickup density stays sparse and scales within hard caps", () => {
  assert.equal(getArenaBoosterTargetCount({ width: 500, height: 500 }), 1);
  assert.equal(getArenaClanResourceTargetCount({ width: 500, height: 500 }), 2);
  assert.equal(getArenaBoosterTargetCount({ width: 1000, height: 1000 }), 2);
  assert.equal(getArenaClanResourceTargetCount({ width: 1000, height: 1000 }), 3);
  assert.equal(getArenaBoosterTargetCount({ width: 3600, height: 3600 }), 4);
  assert.equal(getArenaClanResourceTargetCount({ width: 3600, height: 3600 }), 6);
});

test("private live presence endpoint counts connected humans and rejects public access", async () => {
  const player = { id: "123456789", name: "Pilot One", mass: 42, eliminated: false, removed: false, leaving: false };
  const socket = createSocket(player);
  const storage = { async get() {}, async put() {}, async delete() {} };
  const room = new GameRoom({ storage, getWebSockets() { return [socket]; } }, { CORE_ACCESS_KEY: "internal-secret" });
  const denied = await room.fetch(new Request("https://room.internal/online?room=orbit-01"));
  assert.equal(denied.status, 403);
  const response = await room.fetch(new Request("https://room.internal/online?room=orbit-01", {
    headers: { "X-Asterion-Internal-Key": "internal-secret" }
  }));
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.online_count, 1);
  assert.equal(data.players[0].player_id, "123456789");
  assert.equal(data.players[0].name, "Pilot One");
  room.stopSimulationLoop();
});

test("recovery spawn validation rejects positions and split cells beyond the current map", () => {
  const world = { width: 500, height: 500 };
  assert.equal(isSpawnPointInsideWorld({ x: 250, y: 250 }, world), true);
  assert.equal(isSpawnPointInsideWorld({ x: 510, y: 250 }, world), false);
  assert.equal(isSpawnPointInsideWorld({ x: 250, y: -12 }, world), false);
  assert.equal(isSpawnPointInsideWorld({ x: 492, y: 250 }, world, 16), false);
});

test("new pilot spawn points always stay inside the current compact or expanded arena", () => {
  const compact = getSpawnPoint({ width: 500, height: 500 }, () => 0.5);
  assert.deepEqual(compact, { x: 250, y: 250 });
  const edge = getSpawnPoint({ width: 500, height: 500 }, () => 0.999999);
  assert.ok(edge.x < 500 && edge.y < 500);
  assert.ok(edge.x >= 0 && edge.y >= 0);
  const safeValues = [0.5, 0.5, 0.999999, 0.999999];
  let safeIndex = 0;
  const safe = getSpawnPoint({ width: 500, height: 500 }, () => safeValues[safeIndex++ % safeValues.length], [{ x: 250, y: 250, r: 34 }]);
  assert.ok(Math.hypot(safe.x - 250, safe.y - 250) > 46);
  const expanded = getSpawnPoint({ width: 2250, height: 2250 }, () => 0.5);
  assert.deepEqual(expanded, { x: 1125, y: 1125 });
});

test("pellet synchronization sends a full snapshot once and compact deltas afterward", () => {
  const room = new GameRoom({ storage: { async get() {}, async put() {} }, getWebSockets() { return []; } }, {});
  const initial = [{ id: 1, x: 10, y: 10, r: 3, mass: 1 }, { id: 2, x: 20, y: 20, r: 3, mass: 2 }];
  const first = room.createPelletSyncPayload(initial);
  assert.equal(first.pellets.length, 2);
  const changed = room.createPelletSyncPayload([{ ...initial[0], x: 12 }, { id: 3, x: 30, y: 30, r: 4, mass: 3 }]);
  assert.deepEqual(changed.pellet_delta.remove, [ "2" ]);
  assert.deepEqual(changed.pellet_delta.upsert.map(item => item.id), [1, 3]);
  room.stopSimulationLoop();
});

test("depleted food fields refill back to their target instead of remaining permanently empty",()=>{
 const pellets=Array.from({length:12},(_,index)=>({id:index+1,x:10+index,y:10,r:3,mass:1}));
 const added=replenishPellets(pellets,{width:500,height:500},()=>0.5);
 assert.equal(added,38);
 assert.equal(pellets.length,50);
 assert.equal(new Set(pellets.map(pellet=>pellet.id)).size,50);
});
test("pellet target density scales with the compact arena without growing linearly", () => {
  assert.equal(getPelletTargetCount({ width: 500, height: 500 }), 50);
  assert.equal(getPelletTargetCount({ width: 750, height: 750 }), 50);
  assert.equal(getPelletTargetCount({ width: 1000, height: 1000 }), 50);
  assert.equal(getPelletTargetCount({ width: 1250, height: 1250 }), 50);
  assert.equal(getPelletTargetCount({ width: 2250, height: 2250 }), 50);
  assert.equal(getPelletTargetCount({ width: 100000, height: 100000 }), 50);
});

test("only the owner can add the temporary 100-mass test increment", async () => {
  const owner = makePlayer("owner-pilot", 10, 500, 500);
  owner.is_owner = true;
  const ownerSocket = createSocket(owner);
  const room = new GameRoom({ storage: { async get() {}, async put() {} }, getWebSockets() { return [ownerSocket]; } }, {});
  await room.processWebSocketMessage(ownerSocket, JSON.stringify({ type: "owner_add_mass" }));
  assert.equal(ownerSocket.attachment.mass, 110);
  const regular = makePlayer("regular-pilot", 10, 500, 500);
  const regularSocket = createSocket(regular);
  const regularRoom = new GameRoom({ storage: { async get() {}, async put() {} }, getWebSockets() { return [regularSocket]; } }, {});
  await regularRoom.processWebSocketMessage(regularSocket, JSON.stringify({ type: "owner_add_mass" }));
  assert.equal(regularSocket.attachment.mass, 10);
  room.stopSimulationLoop(); regularRoom.stopSimulationLoop();
});

test("AI bots distribute across the compact starting arena instead of clustering at its center",async()=>{
 const {room}=createRoom([]);
 const bots=await room.getBots(0);
 assert.equal(bots.length,6);
 const xs=bots.map(bot=>bot.x),ys=bots.map(bot=>bot.y);
 assert.ok(Math.min(...xs)>=90&&Math.max(...xs)<=410);
 assert.ok(Math.min(...ys)>=90&&Math.max(...ys)<=410);
 assert.ok(Math.max(...xs)-Math.min(...xs)>=300);
 assert.ok(Math.max(...ys)-Math.min(...ys)>=250);
 room.stopSimulationLoop();
});

test("two pilots with 2000 combined mass receive gradual arena expansion",async()=>{
 const {room,data,sockets}=createRoom([makePlayer("mass-tier-one",1000,200,200),makePlayer("mass-tier-two",1000,300,300)]);
 room.pellets=[{id:1,x:260,y:170,r:3,mass:1}];
 const players=room.getPlayers();
 assert.equal(getArenaTargetSize(players),1800);
 assert.equal(await room.updateWorldBounds(players,10_000),true);
 assert.deepEqual(room.world,{width:560,height:560});
 assert.equal(data.get("arena_world").version,3);
 for(let tick=1;tick<=100;tick++) await room.updateWorldBounds(players,10_000+tick*250);
 assert.deepEqual(room.world,{width:1800,height:1800});
 assert.equal(data.get("arena_world").mass_tier,1);
 assert.ok(sockets.every(socket=>socket.attachment.x<=1800&&socket.attachment.y<=1800));
 room.stopSimulationLoop();
});

test("AI bots contribute mass but are excluded from the human population tier",async()=>{
 const {room,data}=createRoom([makePlayer("human-pilot",10,250,250)]);
 const bots=Array.from({length:24},(_,index)=>({...makePlayer("ai-"+(index+1),10,200+index*5,200),is_bot:true}));
 const participants=[...room.getPlayers(),...bots];
 assert.ok(Math.abs(getArenaTargetSize(participants) - 928.125) < 1e-9);
 assert.equal(await room.updateWorldBounds(participants,10_000),true);
 assert.deepEqual(room.world,{width:560,height:560});
 assert.equal(data.get("arena_world").population_tier,0);
 room.stopSimulationLoop();
});

test("arena target includes combined human and AI mass and resizes gradually",async()=>{
 const {room,data}=createRoom([makePlayer("human-pilot",1800,250,250)]);
 const bot={...makePlayer("ai-pilot",300,350,350),is_bot:true};
 const participants=[...room.getPlayers(),bot];
 const target=getArenaTargetSize(participants);
 assert.equal(target,1980);
 assert.equal(await room.updateWorldBounds(participants,10_000),true);
 assert.deepEqual(room.world,{width:560,height:560});
 for(let tick=1;tick<=120;tick++) await room.updateWorldBounds(participants,10_000+tick*250);
 assert.deepEqual(room.world,{width:target,height:target});
 const lowMass=[makePlayer("human-pilot",10,250,250)];
 assert.equal(getArenaTargetSize(lowMass),900);
 assert.equal(await room.updateWorldBounds(lowMass,40_250),true);
 assert.deepEqual(room.world,{width:1920,height:1920});
 assert.equal(data.get("arena_world").version,3);
 room.stopSimulationLoop();
});

test("legacy stored pellets are migrated to balanced one-to-three mass rewards",async()=>{
 const oldPellets=[{id:1,x:100,y:100,r:3},{id:2,x:200,y:200,r:3,mass:10},{id:3,x:300,y:300,r:3,mass:0.16}];
 const {room,data}=createRoom([],10_000,oldPellets);
 const migrated=await room.getPellets();
 assert.ok(migrated.every(p=>Number.isFinite(p.mass)&&p.mass>=1&&p.mass<=3));
 assert.ok(migrated.every(p=>p.r>2.5));
 assert.equal(migrated[1].mass,3);
 assert.equal(data.get("pellets")[0].mass,migrated[0].mass);
 room.stopSimulationLoop();
});

test("world pellets carry balanced mass rewards from one to three",()=>{
 const light=randomPellet(1,()=>0);
 const heavy=randomPellet(2,()=>0.999999);
 assert.equal(light.mass,1);
 assert.equal(heavy.mass,3);
 assert.ok(light.r>2.5&&heavy.r>light.r);
});

test("pellet respawn is time-limited and scales gradually with arena area",()=>{
  const {room}=createRoom([]);
  room.pellets=Array.from({length:42},(_,i)=>({id:i+1,x:10+i,y:10,r:3,mass:1}));
  assert.equal(room.replenishPelletsOverTime(room.pellets,10_000),0);
  assert.equal(room.replenishPelletsOverTime(room.pellets,11_000),2);
  assert.equal(room.pellets.length,44);
  room.world={width:750,height:750};
  room.pellets.length=0;
  room.lastPelletRefillAt=20_000;
  room.pelletRefillCredit=0;
  assert.equal(room.replenishPelletsOverTime(room.pellets,21_000),3);
});


test("three minutes of maximum food collection, including double-energy booster, stays below 10000 mass", () => {
  let availablePellets = 50; // Reduced, classic-style initial food field.
  for (let second = 1; second <= 180; second++) {
    const targetSize = getArenaTargetSize([makePlayer("growth-test", 10000, 250, 250)]);
    const refillRate = getPelletRespawnRate({ width: targetSize, height: targetSize });
    assert.ok(refillRate <= 7.5);
    availablePellets += refillRate;
  }
  // Upper bound: assume the pilot saves every available pellet until the end,
  // so hunger has no opportunity to reduce the accumulated food reward.
  const maximumMass = 20 + availablePellets * 3 * 2;
  assert.equal(maximumMass, 4640, "initial food plus 180 seconds of maximum refill and double-energy stays within the tighter ceiling");
});

test("arena target interpolates between mass milestones and accounts for population", () => {
  const pilot = mass => makePlayer("target-" + mass, mass, 250, 250);
  assert.equal(getArenaTargetSize([pilot(10)]), 900);
  assert.equal(getArenaTargetSize([pilot(500)]), 1350);
  assert.equal(getArenaTargetSize([pilot(1000)]), 1800);
  assert.equal(getArenaTargetSize([pilot(3000)]), 2250);
  assert.equal(getArenaTargetSize([pilot(5000)]), 2700);
  assert.equal(getArenaTargetSize([pilot(7500)]), 3150);
  assert.equal(getArenaTargetSize([pilot(10000)]), 3600);
  assert.equal(getArenaTargetSize(Array.from({ length: 32 }, (_, index) => makePlayer("max-pilot-" + index, 10, 250, 250))), 3600);
  assert.equal(getPelletRespawnRate({ width: 500, height: 500 }), 2);
  assert.equal(getPelletRespawnRate({ width: 750, height: 750 }), 3);
  assert.equal(getPelletRespawnRate({ width: 1250, height: 1250 }), 4);
  assert.equal(getPelletRespawnRate({ width: 3600, height: 3600 }), 4);
  assert.equal(getVirusTargetCount({ width: 500, height: 500 }), 1);
  assert.equal(getVirusTargetCount({ width: 900, height: 900 }), 2);
  assert.equal(getVirusTargetCount({ width: 3600, height: 3600 }), 4);
  const distributedViruses = [];
  assert.equal(replenishViruses(distributedViruses, { width: 900, height: 900 }, () => 0.5), 2);
  assert.equal(distributedViruses.length, 2);
  assert.ok(distributedViruses.every(virus => virus.x >= 0 && virus.x <= 900 && virus.y >= 0 && virus.y <= 900));
  assert.ok(new Set(distributedViruses.map(virus => Math.floor(virus.x / 150) + ":" + Math.floor(virus.y / 150))).size >= 2);
  const minimumSpacing = getVirusMinimumSpacing({ width: 900, height: 900 }, 4);
  for (let i = 0; i < distributedViruses.length; i++) {
    for (let j = i + 1; j < distributedViruses.length; j++) {
      assert.ok(Math.hypot(distributedViruses[i].x - distributedViruses[j].x,
        distributedViruses[i].y - distributedViruses[j].y) >= minimumSpacing);
    }
  }
  const legacyCrowd = Array.from({ length: 39 }, (_, index) => ({
    id: index + 1, x: (index % 9) * 100, y: Math.floor(index / 9) * 100, r: 34
  }));
  assert.ok(normalizeVirusField(legacyCrowd, { width: 900, height: 900 }) > 0);
  assert.ok(legacyCrowd.length <= 4);
  assert.equal(replenishViruses(legacyCrowd, { width: 900, height: 900 }), getVirusTargetCount({ width: 900, height: 900 }) - legacyCrowd.length);
  const crowded = Array.from({length:10},(_,index)=>makePlayer("crowd-"+index,100,250,250));
  assert.ok(getArenaTargetSize(crowded)>500);
});

test("restored arena dimensions are applied after a Durable Object restart", async () => {
  const { room } = createRoom([], 10_000, []);
  await room.ctx.storage.put("arena_world", { width: 900, height: 900, mass_tier: 2, version: 4 });
  const pilot = makePlayer("restored-world", 10, 700, 700);
  assert.equal(await room.updateWorldBounds([pilot], 20_000), false);
  assert.deepEqual(room.world, { width: 900, height: 900 });
  assert.equal(room.worldMassTier, 2);
  room.stopSimulationLoop();
});
test("mass milestones map to target sizes and resizing does not jump",async()=>{
 for (const [mass,size,tier] of [[1000,1800,1],[5000,2700,2],[10000,3600,3]]) {
  const {room}=createRoom([],10_000,[]);
  const pilot=makePlayer("milestone-"+mass,mass,250,250);
  assert.equal(getArenaTargetSize([pilot]),size);
  assert.equal(await room.updateWorldBounds([pilot],10_000),true);
  assert.deepEqual(room.world,{width:560,height:560});
  for(let tick=1;tick<=300;tick++) await room.updateWorldBounds([pilot],10_000+tick*250);
  assert.deepEqual(room.world,{width:size,height:size});
  assert.equal(room.worldMassTier,tier);
  room.stopSimulationLoop();
 }
});

test("arena booster definitions create bounded pickups and apply timed server-side effects", () => {
  const booster = createArenaBooster("test-speed", "speed", () => 0.5);
  assert.equal(booster.type, "speed");
  assert.equal(booster.x, 250);
  assert.equal(booster.y, 250);
  assert.equal(booster.r, 17);
  const pilot = makePlayer("booster-pilot", 40, 500, 500);
  assert.equal(applyArenaBooster(pilot, "double_mass", 5000), true);
  assert.equal(pilot.double_mass_until, 5000 + ARENA_BOOSTER_DEFINITIONS.double_mass.durationMs);
  assert.equal(pilot.last_arena_booster, "double_mass");
  assert.equal(applyArenaBooster(pilot, "not-a-booster", 5000), false);
});

test("legacy or malformed stored arena boosters are repaired before pickup handling", async () => {
  const { room } = createRoom([]);
  room.arenaBoosters = [{ id: "legacy-boost", type: "old_speed", x: 500, y: 500, r: 17 }];
  const visible = await room.getArenaBoosters([], 10_000);
  assert.equal(visible.length, 1);
  assert.ok(ARENA_BOOSTER_DEFINITIONS[visible[0].type]);
  assert.ok(Number.isFinite(visible[0].x) && Number.isFinite(visible[0].y));
  room.stopSimulationLoop();
});

test("arena pickup is server-authoritative, removed from the field, and respawns after its cooldown", async () => {
  const pilot = makePlayer("pickup-pilot", 40, 500, 500);
  const { room, data } = createRoom([pilot], 10_000);
  room.arenaBoosters = [{ id: "pickup-shield", type: "shield", x: 500, y: 500, r: 17 }];
  const livePlayer = room.getPlayers()[0];
  const visible = await room.getArenaBoosters([livePlayer], 10_000);
  assert.equal(visible.length, 0);
  assert.equal(livePlayer.shield_until, 15_000);
  assert.equal(room.arenaBoosters[0].collected_at, 10_000);
  assert.equal(data.get("arena_boosters")[0].respawn_at, 100_000);
  const beforeCooldown = await room.getArenaBoosters([], 25_001);
  assert.equal(beforeCooldown.length, 0);
  const respawned = await room.getArenaBoosters([], 100_001);
  assert.equal(respawned.length, 1);
  assert.equal(respawned[0].type, "shield");
  room.stopSimulationLoop();
});

test("arena gold coins are limited to two per round, collected once, and saved in round records", async () => {
  const pilot = makePlayer("coin-pilot", 40, 500, 500);
  const { room, data } = createRoom([pilot], 10_000);
  room.arenaCoins = {
    round_id: 9_000,
    items: [
      { id: "coin-1", x: 500, y: 500, r: 15, spawn_at: 9_500, collected_at: 0 },
      { id: "coin-2", x: 900, y: 900, r: 15, spawn_at: 9_500, collected_at: 0 }
    ]
  };
  const live = room.getPlayers()[0];
  const visible = await room.getArenaCoins([live], 10_000);
  assert.equal(visible.length, 1);
  assert.equal(visible[0].id, "coin-2");
  assert.equal(live.round_coins_collected, 1);
  assert.equal(room.roundParticipants.get("coin-pilot").coins_collected, 1);
  assert.equal(data.get("arena_coins").items[0].collected_by, "coin-pilot");
  assert.equal(room.getPlayers()[0].round_coins_collected, 0, "coin count stays in authoritative round participant state until the next socket update");
  assert.ok(room.getPlayers()[0]);
  assert.ok(room.ctx.getWebSockets()[0].messages.some(message =>
    message.type === "coin_pickup" && message.player_id === "coin-pilot" && message.amount === 1));
  room.stopSimulationLoop();
});

test("each arena round spawns sparse +1 +2 and +5 gold pickups", async () => {
  const { room } = createRoom([]);
  room.roundStartedAt = 9_000;
  await room.getArenaCoins([], 10_000);
  assert.deepEqual(room.arenaCoins.items.map(item => item.amount), [1, 2, 5]);
  assert.ok(room.arenaCoins.items[0].spawn_at < room.arenaCoins.items[1].spawn_at);
  assert.ok(room.arenaCoins.items[1].spawn_at < room.arenaCoins.items[2].spawn_at);
  room.stopSimulationLoop();
});

test("arena gold pickups credit the exact denomination to the persistent player balance", async () => {
  const pilot = makePlayer("gold-pilot", 40, 500, 500);
  const { room } = createRoom([pilot], 10_000);
  const batches = [];
  room.env = { Allcore_Baza_dannih: {
    prepare(sql) { return { sql, bind(...args) { this.args = args; return this; }, async run() { return { meta: { changes: 1 } }; } }; },
    async batch(items) { batches.push(items); return items.map(() => ({ meta: { changes: 1 } })); }
  } };
  room.arenaCoins = { round_id: 9_000, items: [
    { id: "coin-five", x: 500, y: 500, amount: 5, r: 17, spawn_at: 9_500, collected_at: 0 }
  ] };
  const visible = await room.getArenaCoins([room.getPlayers()[0]], 10_000);
  assert.equal(visible.length, 0);
  assert.equal(batches.length, 1);
  assert.match(batches[0][0].sql, /VoidArenaCoinClaims/);
  assert.deepEqual(batches[0][0].args, ["arena:coin-five", "gold-pilot", 5]);
  assert.match(batches[0][1].sql, /coins = coins \+ \?/);
  assert.deepEqual(batches[0][1].args, [5, "gold-pilot"]);
  assert.equal(room.arenaCoins.items[0].collected_at, 10_000);
  assert.equal(room.arenaCoins.items[0].collected_by, "gold-pilot");
  room.stopSimulationLoop();
});

test("clan resource pickups are server-authoritative, ledger-backed, and respawn on cooldown", async () => {
  const pilot = makePlayer("clan-pilot", 40, 500, 500);
  pilot.clan_id = "clan-alpha";
  const { room, sockets, data } = createRoom([pilot], 10_000);
  room.botClanAssignments = new Map([["clan-pilot", { clan_id: "clan-alpha", clan_tag: "ALFA" }]]);
  const batches = [];
  room.env = { Allcore_Baza_dannih: {
    prepare(sql) {
      return {
        bind(...args) { return { sql, args }; },
        async run() { return { meta: { changes: 0 } }; }
      };
    },
    async batch(statements) {
      batches.push(statements);
      return statements.map(() => ({ meta: { changes: 1 } }));
    }
  } };
  room.roundStartedAt = 9_000;
  room.arenaClanResources = {
    round_id: 9_000,
    items: [createArenaClanResource("pickup-core-1", "core_shard", () => 0.5, { width: 1000, height: 1000 }, 9_500)]
  };
  const visible = await room.getArenaClanResources([sockets[0].attachment], 10_000);
  assert.equal(visible.length, 0);
  assert.equal(batches.length, 1);
  assert.match(batches[0][0].sql, /INSERT OR IGNORE INTO VoidClanArenaResourceClaims/);
  assert.match(batches[0][1].sql, /INSERT INTO VoidClanResources/);
  assert.match(batches[0][2].sql, /INSERT INTO VoidClanResourceLedger/);
  assert.equal(room.arenaClanResources.items[0].collected_by, "clan-pilot", "pickup records the authenticated server-side collector");
  assert.equal(room.arenaClanResources.items[0].collected_clan_id, "clan-alpha");
  assert.equal(data.get("arena_clan_resources").items[0].collected_at, 10_000);
  assert.ok(sockets[0].messages.some(message => message.type === "clan_resource_pickup" &&
    message.resource_id === "core_shard" && message.quantity === 1));
  await room.getArenaClanResources([sockets[0].attachment], 10_001);
  assert.equal(batches.length, 1, "collected pickup cannot be claimed twice");
  const respawned = await room.getArenaClanResources([], 10_000 + ARENA_CLAN_RESOURCE_DEFINITIONS.core_shard.respawnMs + 1);
  assert.equal(respawned.length, 1);
  assert.equal(respawned[0].resource_id, "core_shard");
  room.stopSimulationLoop();
});

test("clan resource pickups remain on the map for players without clan membership", async () => {
  const pilot = makePlayer("solo-pilot", 40, 500, 500);
  const { room } = createRoom([pilot], 10_000);
  room.roundStartedAt = 9_000;
  room.arenaClanResources = {
    round_id: 9_000,
    items: [createArenaClanResource("pickup-core-solo", "core_shard", () => 0.5, { width: 1000, height: 1000 }, 9_500)]
  };
  const visible = await room.getArenaClanResources([pilot], 10_000);
  assert.equal(visible.length, 1);
  assert.equal(room.arenaClanResources.items[0].collected_at, 0);
  room.stopSimulationLoop();
});

test("clan resource pickup catalog uses bounded world positions and known resource types", () => {
  const pickup = createArenaClanResource("test-resource", "neutron_core", () => 0.5, { width: 1000, height: 1000 }, 1234);
  assert.equal(pickup.resource_id, "neutron_core");
  assert.equal(pickup.x, 500);
  assert.equal(pickup.y, 500);
  assert.equal(pickup.r, ARENA_CLAN_RESOURCE_DEFINITIONS.neutron_core.radius);
  assert.equal(pickup.spawn_at, 1234);
  assert.throws(() => createArenaClanResource("invalid", "not-real", () => 0.5), /Unknown clan resource/);
});

test("pellet spatial index preserves reverse-scan collection order and excludes consumed pellets", () => {
  const pellets = Array.from({ length: 520 }, (_, index) => ({
    id: index + 1,
    x: (index * 173 + 41) % 2600,
    y: (index * 97 + 83) % 1800,
    r: index % 9 === 0 ? 6 : 3,
    mass: 0.16
  }));
  const index = createPelletSpatialIndex(pellets);
  const consumed = new Set();

  for (let step = 0; step < 80; step++) {
    const x = (step * 311 + 127) % 2600;
    const y = (step * 197 + 211) % 1800;
    const reach = 12 + (step % 7) * 31;
    const expected = [];
    for (let pelletIndex = pellets.length - 1; pelletIndex >= 0; pelletIndex--) {
      const pellet = pellets[pelletIndex];
      if (consumed.has(pelletIndex)) continue;
      if (Math.hypot(x - pellet.x, y - pellet.y) <= reach + pellet.r) expected.push(pelletIndex);
    }
    const actual = index.query(x, y, reach).filter(pelletIndex => {
      const pellet = pellets[pelletIndex];
      return Math.hypot(x - pellet.x, y - pellet.y) <= reach + pellet.r;
    });
    assert.deepEqual(actual, expected);

    for (let hit = 0; hit < expected.length; hit += 2) {
      consumed.add(expected[hit]);
      index.consume(expected[hit]);
    }
  }

  const removed = index.compact();
  assert.equal(removed, consumed.size);
  assert.equal(pellets.length, 520 - consumed.size);
});


test("virus spatial index preserves source order, avoids distant candidates and indexes newly spawned viruses", () => {
  const viruses = Array.from({ length: 120 }, (_, index) => ({
    id: index + 1,
    x: (index * 193 + 17) % 2600,
    y: (index * 107 + 29) % 1800,
    r: index % 11 === 0 ? 42 : 34
  }));
  const index = createVirusSpatialIndex(viruses);
  for (let step = 0; step < 160; step++) {
    const x = (step * 313 + 91) % 2600;
    const y = (step * 211 + 53) % 1800;
    const reach = 8 + (step % 9) * 37;
    const expected = viruses.map((virus, i) => i).filter(i =>
      Math.hypot(x - viruses[i].x, y - viruses[i].y) <= reach + viruses[i].r
    );
    const actual = index.query(x, y, reach).filter(i =>
      Math.hypot(x - viruses[i].x, y - viruses[i].y) <= reach + viruses[i].r
    );
    assert.deepEqual(actual, expected);
  }

  const spawned = { id: 121, x: 2500, y: 1700, r: 55 };
  viruses.push(spawned);
  index.add(spawned);
  assert.deepEqual(index.query(2500, 1700, 0).filter(i =>
    Math.hypot(2500 - viruses[i].x, 1700 - viruses[i].y) <= viruses[i].r
  ), [120]);
});

test("booster synchronization is rate-limited per player before querying D1", async () => {
  let reads = 0;
  const db = {
    prepare() {
      return {
        bind() { return this; },
        async first() { reads++; return {}; }
      };
    }
  };
  const player = makePlayer("booster-sync", 40, 500, 500);
  const socket = createSocket(player);
  const room = new GameRoom({
    storage: { async get() {}, async put() {} },
    getWebSockets() { return [socket]; }
  }, { Allcore_Baza_dannih: db });

  await room.processWebSocketMessage(socket, JSON.stringify({ type: "sync_boosters" }));
  const firstSyncAt = socket.attachment.last_booster_sync_at;
  await room.processWebSocketMessage(socket, JSON.stringify({ type: "sync_boosters" }));

  assert.ok(firstSyncAt > 0);
  assert.equal(socket.attachment.last_booster_sync_at, firstSyncAt);
  assert.equal(reads, 2);
  assert.equal(socket.messages.filter(message => message.type === "booster_state").length, 1);
  room.stopSimulationLoop();
});

test("booster sync restores purchased double-mass, shield and absorption effects from D1", async () => {
  const now = Date.now();
  const db = {
    prepare(sql) {
      return {
        bind() { return this; },
        async first() {
          if (sql.includes("VoidPlayerBoosters")) return { speed_boost_until: 0 };
          return {
            pellet_magnet_until: 0,
            eject_efficiency_until: 0,
            double_mass_until: now + 8000,
            shield_until: now + 6000,
            absorb_radius_until: now + 7000
          };
        }
      };
    }
  };
  const player = makePlayer("booster-effects-sync", 40, 500, 500);
  const socket = createSocket(player);
  const room = new GameRoom({
    storage: { async get() {}, async put() {} },
    getWebSockets() { return [socket]; }
  }, { Allcore_Baza_dannih: db });

  await room.processWebSocketMessage(socket, JSON.stringify({ type: "sync_boosters" }));
  assert.equal(socket.attachment.double_mass_until, now + 8000);
  assert.equal(socket.attachment.shield_until, now + 6000);
  assert.equal(socket.attachment.absorb_radius_until, now + 7000);
  const state = socket.messages.find(message => message.type === "booster_state");
  assert.equal(state.active_boosters.double_mass_until, now + 8000);
  assert.equal(state.active_boosters.shield_until, now + 6000);
  assert.equal(state.active_boosters.absorb_radius_until, now + 7000);
  room.stopSimulationLoop();
});

test("state broadcasts send compact client snapshots without server-only player fields",()=>{
  const player=makePlayer("compact-pilot",40,120,140);
  player.is_owner=true;player.input_dx=0.8;player.input_dy=-0.4;player.last_input_at=1234;
  player.boost_energy=75;player.boost_active=true;player.speed_boost_until=9000;player.equipped_trail="trail_comet";
  player.cells[0].merge_ready_at=5000;player.cells[0].vx=22;player.cells[0].vy=-11;
  const {room,sockets}=createRoom([player]);
  room.broadcast({type:"state",players:[player]});
  const snapshot=sockets[0].messages.at(-1).players[0];
  assert.equal(snapshot.id,player.id);
  assert.equal(snapshot.is_owner,true);
  assert.equal(snapshot.boost_energy,75);
  assert.equal(snapshot.equipped_trail,"trail_comet");
  assert.equal(snapshot.input_dx,undefined);
  assert.equal(snapshot.last_input_at,undefined);
  assert.equal(snapshot.cells[0].merge_ready_at,undefined);
  assert.equal(snapshot.cells[0].vx,undefined);
  const fullBytes=new TextEncoder().encode(JSON.stringify(player)).byteLength;
  const compactBytes=new TextEncoder().encode(JSON.stringify(snapshot)).byteLength;
  assert.ok(compactBytes<fullBytes*0.75,"client snapshot should materially reduce per-player payload size");
  room.stopSimulationLoop();
});

test("removed and leaving sockets are excluded from players, simulation, and broadcasts", async () => {
  const now = 20_000;
  const removed = makePlayer("removed-session", 80, 500, 500, { dx: 1, updated_at: now });
  removed.removed = true;
  const leaving = makePlayer("leaving-session", 90, 700, 700, { dx: 1, updated_at: now });
  leaving.leaving = true;
  const active = makePlayer("active-session", 40, 400, 400, { dx: 1, updated_at: now });
  const { room, sockets } = createRoom([removed, leaving, active], now);
  room.adminBotsOverride = false;

  assert.deepEqual(room.getPlayers().map(player => player.id), ["active-session"]);
  await room.simulationStep(now);

  assert.equal(sockets[0].attachment.x, 500);
  assert.equal(sockets[1].attachment.x, 700);
  assert.ok(sockets[2].attachment.x > 400);
  assert.equal(sockets[0].messages.some(message => message.type === "state"), false);
  assert.equal(sockets[1].messages.some(message => message.type === "state"), false);
  assert.equal(sockets[2].messages.some(message => message.type === "state"), true);
  room.stopSimulationLoop();
});

test("removed or leaving WebSocket sessions cannot mutate the live room", async () => {
  const now = Date.now();
  const removedPlayer = makePlayer("stale-removed", 80, 500, 500);
  removedPlayer.removed = true;
  const leavingPlayer = makePlayer("stale-leaving", 80, 700, 700);
  leavingPlayer.leaving = true;
  const { room, sockets, data } = createRoom([removedPlayer, leavingPlayer], now);
  const beforePellets = structuredClone(data.get("pellets"));

  await room.processWebSocketMessage(sockets[0], JSON.stringify({
    type: "move", dx: 1, dy: 0, boost: true
  }));
  await room.processWebSocketMessage(sockets[1], JSON.stringify({
    type: "eject", dx: 1, dy: 0
  }));

  assert.equal(sockets[0].attachment.input_dx, 0);
  assert.equal(sockets[0].attachment.input_dy, 0);
  assert.equal(sockets[1].attachment.mass, 80);
  assert.deepEqual(data.get("pellets"), beforePellets);
  assert.equal(room.simulationTimer, null);
  room.stopSimulationLoop();
});

test("movement and action inputs reject missing or non-numeric direction vectors", async () => {
  const now = Date.now();

  const moveRoom = createRoom([makePlayer("invalid-move", 40, 500, 500)], now);
  const moveSocket = moveRoom.sockets[0];
  const moveBefore = moveSocket.attachment;
  await moveRoom.room.processWebSocketMessage(moveSocket, JSON.stringify({ type: "move" }));
  assert.equal(moveSocket.attachment.input_dx, moveBefore.input_dx);
  assert.equal(moveSocket.attachment.input_dy, moveBefore.input_dy);
  assert.equal(moveSocket.attachment.last_input_at, moveBefore.last_input_at);
  moveRoom.room.stopSimulationLoop();

  const splitRoom = createRoom([makePlayer("invalid-split", 100, 500, 500)], now);
  const splitSocket = splitRoom.sockets[0];
  const splitBefore = splitSocket.attachment;
  await splitRoom.room.processWebSocketMessage(splitSocket, JSON.stringify({
    type: "split", dx: null, dy: 1
  }));
  assert.equal(splitSocket.attachment.cells.length, 1);
  assert.equal(splitSocket.attachment.mass, splitBefore.mass);
  assert.equal(splitSocket.attachment.last_input_at, splitBefore.last_input_at);
  splitRoom.room.stopSimulationLoop();

  const ejectRoom = createRoom([makePlayer("invalid-eject", 100, 500, 500)], now);
  const ejectSocket = ejectRoom.sockets[0];
  const ejectBefore = ejectSocket.attachment;
  const pelletsBefore = ejectRoom.data.get("pellets");
  await ejectRoom.room.processWebSocketMessage(ejectSocket, JSON.stringify({
    type: "eject", dx: "not-a-number", dy: 0
  }));
  assert.equal(ejectSocket.attachment.mass, ejectBefore.mass);
  assert.deepEqual(ejectRoom.data.get("pellets"), pelletsBefore);
  assert.equal(ejectSocket.attachment.last_input_at, ejectBefore.last_input_at);
  ejectRoom.room.stopSimulationLoop();
});

test("failed split and eject actions still consume the non-movement input interval", async () => {
  const now = Date.now();
  const { room, sockets } = createRoom([makePlayer("action-throttle", 10, 500, 500)], now);
  const socket = sockets[0];
  const player = socket.attachment;
  player.last_input_at = now - 1000;
  socket.serializeAttachment(player);

  await room.processWebSocketMessage(socket, JSON.stringify({ type: "eject", dx: 1, dy: 0 }));
  const firstActionAt = socket.attachment.last_input_at;
  await room.processWebSocketMessage(socket, JSON.stringify({ type: "split", dx: 1, dy: 0 }));

  assert.ok(firstActionAt >= now);
  assert.equal(socket.attachment.last_input_at, firstActionAt);
  assert.equal(socket.attachment.cells.length, 1);
  room.stopSimulationLoop();
});

function makePlayer(id, mass, x, y, input = {}) {
  return {
    id,
    name: id,
    x,
    y,
    mass,
    color: "#73dfff",
    lastUpdate: 0,
    last_input_at: 0,
    input_dx: input.dx || 0,
    input_dy: input.dy || 0,
    input_boost: false,
    input_updated_at: input.updated_at || 0,
    round_coins_collected: 0,
    cells: [{
      id: id + ":0",
      x,
      y,
      mass,
      color: "#73dfff",
      vx: 0,
      vy: 0,
      merge_ready_at: 0
    }]
  };
}


test("WebSocket input rejects payloads exceeding the byte limit even when Unicode keeps character count small", async () => {
  const now = Date.now();
  const { room, sockets } = createRoom([makePlayer("oversized-unicode", 40, 500, 500)], now);
  const socket = sockets[0];
  const before = socket.attachment;

  const payload = JSON.stringify({ type: "move", dx: 1, dy: 0, padding: "😀".repeat(300) });
  assert.ok(payload.length <= 1024);
  assert.ok(new TextEncoder().encode(payload).byteLength > 1024);

  await room.processWebSocketMessage(socket, payload);
  assert.equal(socket.attachment.input_dx, before.input_dx);
  assert.equal(socket.attachment.input_dy, before.input_dy);
  assert.equal(socket.attachment.last_input_at, before.last_input_at);
  room.stopSimulationLoop();
});

test("round deadline is restored after a Durable Object restart and the round finalizes on time", async () => {
  const now = 50_000;
  const player = makePlayer("restart-round-pilot", 42, 700, 700);
  const { room, sockets, data } = createRoom([player], now);
  await room.simulationStep(now);
  assert.equal(room.roundEndsAt, data.get("round_started_at") + 300_000);
  room.stopSimulationLoop();

  const restartedRoom = new GameRoom({
    storage: {
      async get(key) { return data.get(key); },
      async put(key, value) { data.set(key, structuredClone(value)); },
      async delete(key) { data.delete(key); }
    },
    getWebSockets() { return sockets; }
  }, {});

  const roundStartedAt = data.get("round_started_at");
  await restartedRoom.simulationStep(roundStartedAt + 300_001);

  assert.equal(restartedRoom.roundEndsAt, null);
  assert.equal(data.get("round_started_at"), null);
  assert.ok(sockets[0].messages.some(message => message.type === "round_result"));
  assert.ok(sockets[0].messages.some(message => message.type === "round_end"));
  restartedRoom.stopSimulationLoop();
});

test("multiplayer accepts only the two configured public rooms and rejects forged room tickets", async () => {
  assert.deepEqual(GAME_ROOM_IDS, ["orbit-01", "nebula-02"]);
  assert.equal(isAllowedGameRoom("orbit-01"), true);
  assert.equal(isAllowedGameRoom("nebula-02"), true);
  assert.equal(isAllowedGameRoom("attacker-created-room"), false);
  const valid = await createGameTicket({
    user_id: "123456",
    room: "orbit-01",
    exp: Date.now() + 60_000
  }, "test-room-secret");
  const invalid = await createGameTicket({
    user_id: "123456",
    room: "attacker-created-room",
    exp: Date.now() + 60_000
  }, "test-room-secret");
  const verified = await verifyGameTicket(valid, "test-room-secret");
  assert.equal(verified?.room, "orbit-01");
  assert.match(verified?.ticket_id || "", /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
  const second = await createGameTicket({
    user_id: "123456",
    room: "orbit-01",
    exp: Date.now() + 60_000
  }, "test-room-secret");
  assert.notEqual((await verifyGameTicket(second, "test-room-secret"))?.ticket_id, verified.ticket_id);
  assert.equal(await verifyGameTicket(invalid, "test-room-secret"), null);
});

test("32-player room completes a simulation tick with the maximum 16 cells per player", async () => {
  let cellIndex = 0;
  const players = Array.from({ length: 32 }, (_, playerIndex) => {
    const player = makePlayer("load-pilot-" + playerIndex, 160, 50, 50);
    player.cells = Array.from({ length: 16 }, () => {
      const index = cellIndex++;
      return {
        id: player.id + ":" + index,
        x: 50 + (index % 25) * 100,
        y: 50 + Math.floor(index / 25) * 80,
        mass: 10,
        color: player.color,
        vx: 0,
        vy: 0,
        merge_ready_at: 0
      };
    });
    player.x = player.cells[0].x;
    player.y = player.cells[0].y;
    return player;
  });
  const { room, sockets } = createRoom(players, 50_000);
  room.world = { width: 2600, height: 1800 };
  await room.simulationStep(50_000);
  assert.equal(sockets.length, 32);
  for (const socket of sockets) {
    assert.equal(socket.attachment.cells.length, 16);
    const state = socket.messages.find(message => message.type === "state");
    assert.equal(state.real_player_count, 32);
    assert.equal(state.players.length, 48, "32 human pilots plus the capped 16 AI opponents");
  }
  room.stopSimulationLoop();
});

test("two connected players resolve server-authoritative PvP in the same room tick", async () => {
  const bigger = makePlayer("live-pvp-bigger", 100, 500, 500);
  const smaller = makePlayer("live-pvp-smaller", 40, 500, 500);
  const { room, sockets } = createRoom([bigger, smaller], 60_000);
  room.lastSimulationAt = 60_000;
  await room.simulationStep(60_000);

  const winner = sockets[0].attachment;
  const eliminated = sockets[1].attachment;
  assert.equal(winner.mass, 140);
  assert.equal(winner.round_players_eaten, 1);
  assert.equal(eliminated.eliminated, true);
  assert.equal(eliminated.mass, 0);

  const state = sockets[0].messages.find(message => message.type === "state");
  assert.equal(state.real_player_count, 2);
  assert.equal(state.players.length, 8, "one living and one eliminated player plus six AI pilots");
  assert.equal(state.bot_count, 6);
  assert.deepEqual(state.pvp_events.map(event => ({
    eater_id: event.eater_id,
    eaten_id: event.eaten_id,
    mass_gained: event.mass_gained
  })), [{
    eater_id: "live-pvp-bigger",
    eaten_id: "live-pvp-smaller",
    mass_gained: 40
  }]);
  room.stopSimulationLoop();
});

test("PvP daily stats are coalesced and written in one D1 batch outside the hot path", async () => {
  const batches = [];
  let schemaRuns = 0;
  const db = {
    prepare(sql) {
      const statement = {
        sql, args: [],
        bind(...args) { statement.args = args; return statement; },
        async run() { schemaRuns++; return { meta: { changes: 0 } }; }
      };
      return statement;
    },
    async batch(statements) { batches.push(statements.map(item => ({ sql: item.sql, args: item.args }))); return []; }
  };
  const room = new GameRoom({
    storage: { async get() {}, async put() {} },
    getWebSockets() { return []; }
  }, { Allcore_Baza_dannih: db });
  const now = 10_000;
  room.queuePvpDailyStats([
    { eater_id: "pilot-a", player_eliminated: true },
    { eater_id: "pilot-a", player_eliminated: true },
    { eater_id: "pilot-b", player_eliminated: true }
  ], now);

  assert.equal(await room.flushQueuedPvpDailyStats(now + 999), 0);
  assert.equal(batches.length, 0);
  assert.equal(await room.flushQueuedPvpDailyStats(now + 1000), 2);
  assert.equal(batches.length, 1);
  assert.equal(batches[0].length, 2);
  assert.deepEqual(batches[0].map(item => item.args.slice(0, 1)), [["pilot-a"], ["pilot-b"]]);
  assert.equal(batches[0][0].args[2], 2);
  assert.equal(batches[0][1].args[2], 1);
  assert.equal(room.pendingPvpDailyStats.size, 0);
  assert.equal(schemaRuns, 1);
  room.stopSimulationLoop();
});

test("failed PvP daily-stat batch remains queued for retry", async () => {
  let fail = true;
  let batches = 0;
  const db = {
    prepare() {
      return { bind() { return this; }, async run() { return {}; } };
    },
    async batch() { batches++; if (fail) throw new Error("temporary D1 failure"); return []; }
  };
  const room = new GameRoom({
    storage: { async get() {}, async put() {} },
    getWebSockets() { return []; }
  }, { Allcore_Baza_dannih: db });
  room.queuePvpDailyStats([{ eater_id: "retry-pilot", player_eliminated: true }], 20_000);

  assert.equal(await room.flushQueuedPvpDailyStats(21_000, true), 0);
  assert.equal(room.pendingPvpDailyStats.size, 1);
  fail = false;
  assert.equal(await room.flushQueuedPvpDailyStats(22_000, true), 1);
  assert.equal(room.pendingPvpDailyStats.size, 0);
  assert.equal(batches, 2);
  room.stopSimulationLoop();
});

test("live pellet reward flush batches only profile XP and pellet-count writes", async () => {
  let batchCalls = 0;
  let batchStatements = [];
  const db = {
    prepare(sql) {
      const statement = {
        sql, args: [],
        bind(...args) { statement.args = args; return statement; },
        async run() { return {}; },
        async all() {
          return { results: [
            { user_id: "batch-a", display_name: "A", xp: 10, coins: 20 },
            { user_id: "batch-b", display_name: "B", xp: 12, coins: 24 }
          ] };
        }
      };
      return statement;
    },
    async batch(statements) { batchCalls++; batchStatements = statements; return []; }
  };
  const room = new GameRoom({
    storage: { async get() {}, async put() {} },
    getWebSockets() { return []; }
  }, { Allcore_Baza_dannih: db });
  room.profileTableReady = true;
  room.dailyStatsTableReady = true;
  room.queuePelletRewards({ id: "batch-a", name: "A" }, 3, 0.48);
  room.queuePelletRewards({ id: "batch-b", name: "B" }, 4, 0.64);

  const updates = await room.flushQueuedPelletRewards(11_000);
  assert.equal(batchCalls, 1);
  assert.equal(batchStatements.length, 2);
  assert.equal(batchStatements.filter(item => item.sql.includes("INSERT INTO VoidPlayerProfiles")).length, 2);
  assert.deepEqual(updates.map(item => item.playerId), ["batch-a", "batch-b"]);
  assert.equal(room.pendingPelletRewards.size, 0);
  room.stopSimulationLoop();
});

test("GameRoom caches room entities and batches pellet reward persistence", async () => {
  const now = 20_000;
  const { room } = createRoom([makePlayer("cache-pilot", 10, 100, 100, { dx: 0, updated_at: now })], now);
  room.lastPelletRewardFlushAt = now;
  const firstViruses = await room.getViruses();
  assert.equal(await room.getViruses(), firstViruses);
  const firstBots = await room.getBots(1);
  assert.equal(await room.getBots(1), firstBots);
  room.queuePelletRewards({ id: "cache-pilot", name: "Pilot" }, 2, 0.32);
  room.queuePelletRewards({ id: "cache-pilot", name: "Pilot" }, 3, 0.48);
  assert.equal(room.pendingPelletRewards.get("cache-pilot").count, 5);
  assert.deepEqual(await room.flushQueuedPelletRewards(now + 100), []);
  assert.equal(room.pendingPelletRewards.get("cache-pilot").count, 5);
  const flushed = await room.flushQueuedPelletRewards(now + 1100);
  assert.deepEqual(flushed, []);
  assert.equal(room.pendingPelletRewards.size, 0);
  room.stopSimulationLoop();
});

test("GameRoom simulation moves cells on a fixed server tick and ignores stale input", async () => {
  const now = 10_000;
  const { room, sockets } = createRoom([
    makePlayer("moving", 10, 100, 100, { dx: 1, updated_at: now }),
    makePlayer("idle", 10, 200, 200, { dx: 1, updated_at: now - 1000 })
  ]);
  await room.simulationStep(now);
  assert.ok(sockets[0].attachment.x > 100);
  assert.ok(Math.abs(sockets[1].attachment.x - 224) < 1e-9);
  room.stopSimulationLoop();
});

test("GameRoom shows elimination stats and waits for an explicit respawn choice", async () => {
  const now = Date.now();
  const big = makePlayer("big", 100, 500, 500);
  const small = makePlayer("small", 50, 500, 500);
  Object.assign(small, {
    round_joined_at: now - 12000,
    life_started_at: now - 5000,
    life_peak_mass: 75,
    round_peak_mass: 75,
    round_pellets_collected: 20,
    round_players_eaten: 1
  });
  const { room, sockets } = createRoom([big, small], now);
  room.lastSimulationAt = now;
  await room.simulationStep(now);
  assert.equal(sockets[0].attachment.mass, 150);
  assert.equal(sockets[1].attachment.eliminated, true);
  assert.equal(sockets[1].attachment.mass, 0);
  assert.equal(sockets[1].attachment.respawn_at, 0);
  const death = sockets[1].messages.find(message => message.type === "player_eliminated");
  assert.ok(death);
  assert.equal(death.summary.round_time_ms, 12000);
  assert.equal(death.summary.survival_ms, 5000);
  assert.equal(death.summary.final_mass, 50);
  assert.equal(death.summary.peak_mass, 75);
  assert.equal(death.summary.pellets_collected, 20);
  assert.equal(death.summary.players_eaten, 1);
  assert.equal(death.summary.xp_estimate, 30, "includes live pellet XP and the estimated round bonus");
  const eliminationState = sockets[0].messages.filter(message => message.type === "state").at(-1);
  assert.equal(eliminationState.bot_count, 6, "solo rooms keep a manageable AI population after elimination");
  await room.simulationStep(now + 5000);
  assert.equal(sockets[1].attachment.eliminated, true, "elimination must not auto-respawn");
  await room.processWebSocketMessage(sockets[1], JSON.stringify({ type: "split", dx: 1, dy: 0 }));
  await room.processWebSocketMessage(sockets[1], JSON.stringify({ type: "eject", dx: 1, dy: 0 }));
  assert.equal(sockets[1].attachment.mass, 0, "dead players cannot regain mass through gameplay inputs");
  assert.equal(sockets[1].attachment.cells.length, 0, "dead players cannot recreate cells before choosing to respawn");
  await room.processWebSocketMessage(sockets[1], JSON.stringify({ type: "respawn" }));
  assert.equal(sockets[1].attachment.eliminated, false);
  assert.equal(sockets[1].attachment.mass, 10);
  assert.equal(sockets[1].attachment.life_peak_mass, 10);
  assert.equal(sockets[1].messages.some(message => message.type === "respawn"), true);
  const respawnState = sockets[1].messages.filter(message => message.type === "state").at(-1);
  assert.equal(respawnState.bot_count, 8, "AI population grows modestly when a second pilot joins");
  room.stopSimulationLoop();
});

test("absorbing one fragment does not count as eliminating a multi-cell player", async () => {
  const now = Date.now();
  const eater = makePlayer("fragment-eater", 500, 500, 500);
  const victim = makePlayer("fragment-victim", 50, 500, 500);
  victim.cells = [
    { id: "fragment-victim:a", x: 500, y: 500, mass: 25, color: "#fff", vx: 0, vy: 0, merge_ready_at: 0 },
    // Keep the surviving fragment well outside the eater's reach.
    { id: "fragment-victim:b", x: 100, y: 100, mass: 25, color: "#fff", vx: 0, vy: 0, merge_ready_at: 0 }
  ];
  const { room, sockets } = createRoom([eater, victim], now);
  // This test advances the room manually; disable the constructor's real-time loop
  // so wall-clock ticks cannot race the deterministic simulation step below.
  room.stopSimulationLoop();
  room.adminBotsOverride = false;
  room.pellets = [];
  // Keep unrelated random arena hazards out of this focused PvP-fragment regression.
  room.viruses = [{ id: 1, x: 0, y: 0, r: 34, feed_count: 0 }];
  room.arenaEvent = null;
  room.nextArenaEventAt = Number.POSITIVE_INFINITY;
  room.lastSimulationAt = now;
  await room.simulationStep(now);
  assert.equal(sockets[1].attachment.eliminated, undefined);
  assert.equal(sockets[1].attachment.mass, 25);
  assert.equal(sockets[0].attachment.round_players_eaten || 0, 0);
  const state = sockets[0].messages.find(message => message.type === "state");
  assert.equal(state.pvp_events[0].player_eliminated, false);
  room.stopSimulationLoop();
});

test("GameRoom accepts split input and persists the resulting cells in the socket attachment", async () => {
  const now = Date.now();
  const { room, sockets } = createRoom([
    makePlayer("splitter", 100, 500, 500)
  ], now);
  const player = sockets[0].attachment;
  player.last_input_at = now - 1000;
  sockets[0].serializeAttachment(player);

  await room.processWebSocketMessage(sockets[0], JSON.stringify({
    type: "split",
    dx: 1,
    dy: 0
  }));

  assert.equal(sockets[0].attachment.cells.length, 2);
  assert.equal(sockets[0].attachment.mass, 100);
  room.stopSimulationLoop();
});

test("GameRoom automatically merges eligible same-player cells during the server tick", async () => {
  const now = 10_000;
  const p = makePlayer("merger", 100, 500, 500);
  p.cells = [
    { id: "merger:a", x: 500, y: 500, mass: 50, color: "#fff", vx: 0, vy: 0, merge_ready_at: 0 },
    { id: "merger:b", x: 500, y: 500, mass: 50, color: "#fff", vx: 0, vy: 0, merge_ready_at: 0 }
  ];
  const { room, sockets } = createRoom([p]);
  room.lastSimulationAt = now;
  await room.simulationStep(now);
  assert.equal(sockets[0].attachment.cells.length, 1);
  assert.equal(sockets[0].attachment.mass, 100);
  room.stopSimulationLoop();
});


test("GameRoom virus collision splits a large player cell and preserves total mass", async () => {
  const now = 10_000;
  const { room, sockets } = createRoom([
    makePlayer("virus-hit", 200, 260, 300)
  ]);
  room.adminBotsOverride = false;
  room.pellets = [];
  room.viruses = [{ id: 1, x: 260, y: 300, r: 34, feed_count: 0, kind: "virus" }];
  room.lastSimulationAt = now;
  await room.simulationStep(now);
  assert.equal(sockets[0].attachment.cells.length, 4);
  assert.ok(Math.abs(sockets[0].attachment.mass - 200) < 1e-9);
  assert.equal(sockets[0].attachment.cells.every(cell => Math.abs(cell.mass - 200 / 4) < 1e-9), true);
  room.stopSimulationLoop();
});

test("GameRoom consumes seven ejected pellets to spawn a new virus", async () => {
  const now = 10_000;
  const ejected = Array.from({ length: 7 }, (_, index) => ({
    id: index + 1,
    x: 260,
    y: 300,
    r: 6,
    color: "#73dfff",
    kind: "ejected",
    vx: 0,
    vy: 0
  }));
  const { room, sockets, data } = createRoom([
    makePlayer("feeder", 10, 100, 100)
  ], now, ejected);
  room.adminBotsOverride = false;
  room.pellets = ejected;
  room.viruses = [{ id: 1, x: 260, y: 300, r: 34, feed_count: 0, kind: "virus" }];
  await room.simulationStep(now);
  const viruses = data.get("viruses");
  assert.equal(viruses.length, 2);
  assert.equal(viruses[0].feed_count, 0);
  const state = sockets[0].messages.find(message => message.type === "state");
  assert.equal(state.viruses.length, 2);
  assert.equal(state.virus_events.some(event => event.type === "virus_created"), true);
  room.stopSimulationLoop();
});


test("GameRoom ejects a moving server-owned mass pellet and charges the source cell", async () => {
  const now = Date.now();
  const { room, sockets, data } = createRoom([
    makePlayer("ejector", 100, 500, 500)
  ], now);
  const player = sockets[0].attachment;
  player.last_input_at = now - 1000;
  sockets[0].serializeAttachment(player);

  await room.processWebSocketMessage(sockets[0], JSON.stringify({
    type: "eject",
    dx: 1,
    dy: 0
  }));

  const pellets = data.get("pellets");
  const ejected = pellets.find(pellet => pellet.kind === "ejected");
  assert.ok(ejected);
  assert.equal(ejected.vx, 280);
  assert.equal(ejected.mass, 5);
  assert.equal(sockets[0].attachment.mass, 95);
  room.stopSimulationLoop();
});


test("reabsorbing ejected mass restores its full mass value without a pellet reward", async () => {
  const now = 10_000;
  const ejected = {
    id: 1, x: 500, y: 500, r: 6, mass: 5, color: "#73dfff",
    kind: "ejected", vx: 0, vy: 0
  };
  const { room, sockets } = createRoom([
    makePlayer("reabsorber", 100, 500, 500)
  ], now, [ejected]);
  room.lastSimulationAt = now;
  await room.simulationStep(now);
  assert.equal(sockets[0].attachment.mass, 105);
  room.stopSimulationLoop();
});


test("unexpected disconnect stores a short-lived server-authoritative player snapshot", async () => {
  const { room, sockets, data } = createRoom([
    makePlayer("recoverable", 45, 700, 800)
  ]);
  await room.remove(sockets[0]);
  const snapshot = data.get("player_state:recoverable");
  assert.ok(snapshot);
  assert.equal(snapshot.mass, 45);
  assert.equal(snapshot.x, 700);
  assert.equal(snapshot.y, 800);
  assert.equal(snapshot.round_started_at, 9000);
  assert.equal(sockets[0].attachment.removed, true);
  const participants = data.get("round_participants");
  assert.equal(participants.length, 1);
  assert.equal(participants[0].id, "recoverable");
  assert.equal(participants[0].peak_mass, 45);
  assert.ok(Number.isFinite(data.get("room_empty_at")));
  room.stopSimulationLoop();
});

test("explicit leave deletes recovery snapshot and closes an empty round", async () => {
  const { room, sockets, data } = createRoom([
    makePlayer("leaving", 25, 400, 500)
  ]);
  const player = sockets[0].attachment;
  player.leaving = true;
  sockets[0].serializeAttachment(player);
  await room.remove(sockets[0]);
  assert.equal(data.has("player_state:leaving"), false);
  assert.equal(data.get("round_started_at"), null);
  assert.equal(data.get("room_empty_at"), null);
  room.stopSimulationLoop();
});


test("an empty room starts a fresh round after the sixty-second recovery window", async () => {
  const now = Date.now();
  const { room, data } = createRoom([]);
  data.set("round_started_at", now - 200_000);
  data.set("room_empty_at", now - 60_001);
  const round = await room.getRoundTimes();
  assert.ok(round.round_started_at >= now);
  assert.equal(data.get("room_empty_at"), null);
  assert.deepEqual(data.get("ai_bots"), []);
  room.stopSimulationLoop();
});

test("AI population scales with real players instead of overwhelming a solo pilot", async () => {
  const alive = makePlayer("living-pilot", 30, 500, 500);
  const dead = makePlayer("eliminated-pilot", 0, 700, 700);
  dead.eliminated = true;
  dead.cells = [];
  const { room, sockets } = createRoom([alive, dead]);
  sockets[1].serializeAttachment(dead);
  const bots = await room.getBots();
  assert.equal(bots.length, 6);
  const twoPlayerBots = await room.getBots(2);
  assert.equal(twoPlayerBots.length, 8);
  assert.equal(getBotTargetCount(1), 6);
  assert.equal(getBotTargetCount(4), 12);
  assert.equal(getBotTargetCount(20), 16);
  assert.equal(new Set(twoPlayerBots.map(bot => bot.id)).size, 8);
  room.stopSimulationLoop();
});

test("an eliminated bot stays out of collisions until its delayed respawn", async () => {
  const now = Date.now();
  const bot = {
    id: "ai-delayed", name: "AI DELAYED", x: 700, y: 700, mass: 75,
    color: "#fff", is_bot: true, eliminated: true, respawn_at: now + 1500, cells: []
  };
  const { room, sockets, data } = createRoom([makePlayer("solo-pilot", 10, 1500, 1500)], now);
  room.bots = [bot];
  data.set("ai_bots", [bot]);
  await room.simulationStep(now);
  assert.equal(room.bots[0].eliminated, true);
  assert.equal(room.bots[0].cells.length, 0);
  assert.equal(sockets[0].messages.filter(message => message.type === "state").at(-1).players.find(player => player.id === "ai-delayed").eliminated, true);
  await room.simulationStep(now + 2000);
  assert.equal(room.bots[0].eliminated, false);
  assert.ok(room.bots[0].mass >= 10 && room.bots[0].mass < 75);
  room.stopSimulationLoop();
});

test("AI bots receive the double-energy multiplier for ordinary food but not ejected mass", async () => {
  const now = Date.now();
  const bot = { id: "ai-energy", name: "AI ENERGY", x: 500, y: 500, mass: 10, color: "#fff", is_bot: true };
  const pellet = { id: 1, x: 500, y: 500, r: 3, mass: 2, kind: "normal", vx: 0, vy: 0 };
  const { room, data } = createRoom([makePlayer("human-energy", 10, 1500, 1500)], now, [pellet]);
  room.bots = [bot];
  data.set("ai_bots", [bot]);
  await room.updateBots(now, { type: "double_energy" });
  assert.ok(Math.abs(room.bots[0].mass - 14) < 0.000001);
  assert.ok(Math.abs(room.bots[0].cells[0].mass - 14) < 0.000001);
  room.stopSimulationLoop();
});

test("overlapping AI pilots cannot consume the same pellet twice", async () => {
  const now = 56_000;
  const first = { id: "ai-overlap-1", name: "AI ONE", x: 500, y: 500, mass: 10, color: "#fff", is_bot: true, ai_style: "cautious" };
  const second = { id: "ai-overlap-2", name: "AI TWO", x: 500, y: 500, mass: 10, color: "#fff", is_bot: true, ai_style: "cautious" };
  const pellet = { id: 1, x: 500, y: 500, r: 3, mass: 1, kind: "normal", vx: 0, vy: 0 };
  const { room, data } = createRoom([], now, [pellet]);
  room.getBots = async () => [first, second];
  room.world = { width: 1000, height: 1000 };
  await room.updateBots(now + 200);
  assert.equal(data.get("pellets").length, 0);
  assert.ok(first.mass > second.mass, "only the first overlapping pilot should receive the pellet mass");
  room.stopSimulationLoop();
});

test("AI pilot update handles the maximum arena food field with spatial queries", async () => {
  const now = 57_000;
  const pellets = Array.from({ length: 18_000 }, (_, index) => ({
    id: index + 1,
    x: (index * 97) % 3600,
    y: (index * 193) % 3600,
    r: 3,
    mass: 1,
    kind: "normal"
  }));
  const bots = Array.from({ length: 16 }, (_, index) => ({
    id: "ai-stress-" + (index + 1),
    name: "STRESS-" + (index + 1),
    x: 180 + (index % 4) * 1000,
    y: 180 + Math.floor(index / 4) * 1000,
    mass: 10,
    color: "#73dfff",
    is_bot: true,
    ai_style: "cautious"
  }));
  const { room, data } = createRoom([], now, pellets);
  room.world = { width: 3600, height: 3600 };
  room.getBots = async () => bots;
  const startedAt = Date.now();
  await room.updateBots(now + 200);
  const durationMs = Date.now() - startedAt;
  assert.equal(bots.length, 16);
  assert.ok(bots.every(bot => bot.x >= 0 && bot.x <= 3600 && bot.y >= 0 && bot.y <= 3600));
  assert.ok(data.get("pellets").length <= 18_000);
  assert.ok(durationMs < 5000, "maximum-field AI update should finish within the generous 5-second CI budget");
  console.log("ASTERION_SERVER_AI_STRESS=" + JSON.stringify({ bots: 16, pellets: 18_000, durationMs }));
  room.stopSimulationLoop();
});

test("AI bots absorb the full mass value of ejected pellets", async () => {
  const now = Date.now();
  const bot = { id: "ai-test", name: "AI TEST", x: 500, y: 500, mass: 10, color: "#fff", is_bot: true };
  const pellet = { id: 1, x: 500, y: 500, r: 6, mass: 5, kind: "ejected", vx: 0, vy: 0 };
  const { room, data } = createRoom([makePlayer("human-pilot", 10, 1500, 1500)], now, [pellet]);
  room.bots = [bot];
  data.set("ai_bots", [bot]);
  room.lastBotUpdateAt = now - 150;
  await room.updateBots(now);
  assert.ok(Math.abs(room.bots[0].mass - 15) < 0.02, "bot absorbs the full pellet reward, less its small hunger upkeep");
  assert.ok(Math.abs(room.bots[0].cells[0].mass - room.bots[0].mass) < 1e-9, "bot cell mass must stay synchronized with its total");
  assert.equal(room.bots[0].cells[0].x, room.bots[0].x);
  assert.equal(data.get("pellets").some(item => item.kind === "ejected"), false);
  room.stopSimulationLoop();
});

test("GameRoom starts a scheduled random event and broadcasts it to connected players", async () => {
  const now = 30_000;
  const { room, sockets, data } = createRoom([makePlayer("event-pilot", 10, 500, 500)], now);
  data.set("arena_event_next_at", now - 1);
  await room.simulationStep(now);
  const started = sockets[0].messages.find(message => message.type === "arena_event_start");
  const state = sockets[0].messages.find(message => message.type === "state" && message.arena_event);
  assert.ok(started?.event?.id);
  assert.ok(state?.arena_event?.id);
  assert.equal(state.arena_event.id, started.event.id);
  assert.equal(data.get("arena_event").id, started.event.id);
  room.stopSimulationLoop();
});

test("Double energy doubles ordinary pellet mass but leaves ejected mass unchanged", async () => {
  const now = 30_000;
  const pellets = [
    { id: 1, x: 100, y: 100, r: 3, mass: 1, color: "#73dfff", kind: "normal" },
    { id: 2, x: 100, y: 100, r: 6, mass: 5, color: "#73dfff", kind: "ejected" }
  ];
  const { room, sockets, data } = createRoom([makePlayer("energy-pilot", 10, 100, 100)], now, pellets);
  room.adminBotsOverride = false;
  // This assertion isolates the event's pellet multiplier from random AI spawns.
  room.getBots = async () => [];
  room.pellets = pellets;
  room.viruses = [{ id: 99, x: 400, y: 400, r: 34, feed_count: 0, kind: "virus" }];
  data.set("arena_event", {
    id: "double-energy-test",
    type: "double_energy",
    title: "Подвійна енергія",
    description: "Тест",
    starts_at: now - 1000,
    ends_at: now + 10_000,
    multiplier: 2
  });
  data.set("arena_event_next_at", null);
  room.lastSimulationAt = now;
  await room.simulationStep(now);
  assert.ok(sockets[0].attachment.mass > 16.5 && sockets[0].attachment.mass <= 17.1,
    "double energy doubles normal food while ejected mass remains unchanged; observed mass=" + sockets[0].attachment.mass);
  room.stopSimulationLoop();
});

test("An active arena event survives a Durable Object restart without being recreated", async () => {
  const now = 30_000;
  const { room, sockets, data } = createRoom([makePlayer("event-restart-pilot", 10, 500, 500)], now);
  data.set("arena_event_next_at", now - 1);
  await room.simulationStep(now);
  const started = sockets[0].messages.find(message => message.type === "arena_event_start");
  assert.ok(started?.event?.id);
  room.stopSimulationLoop();

  const restartedRoom = new GameRoom({
    storage: {
      async get(key) { return data.get(key); },
      async put(key, value) { data.set(key, structuredClone(value)); }
    },
    getWebSockets() { return sockets; }
  }, {});
  await restartedRoom.simulationStep(now + 1000);
  const state = sockets[0].messages.filter(message => message.type === "state" && message.arena_event).at(-1);
  const startMessages = sockets[0].messages.filter(message => message.type === "arena_event_start");
  assert.equal(state?.arena_event?.id, started.event.id);
  assert.equal(startMessages.length, 1);
  restartedRoom.stopSimulationLoop();
});

test("Arena event reward claims are idempotent and hunter defeat grants the larger reward", async () => {
  const claimChanges = [1, 0];
  const statements = [];
  let profileUpdateCount = 0;
  const db = {
    prepare(sql) {
      statements.push(sql);
      const statement = {
        bind() { return statement; },
        async run(previousChanges = 0) {
          if (sql.includes("INSERT OR IGNORE INTO VoidPlayerEventClaims")) {
            return { meta: { changes: claimChanges.shift() ?? 0 } };
          }
          if (sql.includes("UPDATE VoidPlayerProfiles") ||
              sql.includes("INSERT OR IGNORE INTO VoidDailyRoundStats") ||
              sql.includes("UPDATE VoidDailyRoundStats")) {
            const changes = previousChanges === 1 ? 1 : 0;
            if (sql.includes("UPDATE VoidPlayerProfiles") && changes === 1) profileUpdateCount++;
            return { meta: { changes } };
          }
          return { meta: { changes: 1 } };
        },
        async first() {
          return { display_name: "Pilot", xp: 15, coins: 30, pellets_collected: 0 };
        }
      };
      return statement;
    },
    async batch(statements) {
      const results = [];
      let previousChanges = 0;
      for (const statement of statements) {
        const result = await statement.run(previousChanges);
        previousChanges = Number(result?.meta?.changes) || 0;
        results.push(result);
      }
      return results;
    }
  };
  const room = new GameRoom({ storage: { async get() {}, async put() {} }, getWebSockets() { return []; } }, { Allcore_Baza_dannih: db });
  const player = { id: "123456", name: "Pilot" };
  const event = { id: "hunter-reward-test", type: "hunter", defeated_by: "123456" };
  const first = await room.recordArenaEventReward(player, event);
  const second = await room.recordArenaEventReward(player, event);
  assert.deepEqual(first.reward, { xp: 15, coins: 30 });
  assert.deepEqual(second, { already_claimed: true });
  assert.equal(profileUpdateCount, 1);
  assert.ok(statements.some(sql => sql.includes("INSERT OR IGNORE INTO VoidPlayerEventClaims")));
});


test("final round result sends the pilot rank, stats, and single gold reward", async () => {
  const store = new Map();
  const sent = [];
  const socket = {
    deserializeAttachment() { return { id: "pilot-1" }; },
    send(raw) { sent.push(JSON.parse(raw)); }
  };
  const ctx = {
    storage: {
      async get(key) { return store.get(key); },
      async put(key, value) { store.set(key, value); },
      async setAlarm() {}
    },
    getWebSockets() { return [socket]; }
  };
  const room = new GameRoom(ctx, {});
  room.roomName = "orbit-01";
  room.roundParticipants.set("pilot-1", {
    id: "pilot-1", name: "Pilot", score: 55, peak_mass: 55,
    pellets_collected: 20, players_eaten: 1,
    events_survived: 2, hunter_defeats: 0
  });
  room.loadRoundParticipants = async () => {};
  room.trackRoundParticipant = async () => {};
  room.recordRoundReward = async () => ({
    reward: { xp: 14, coins: 1 },
    profile: { xp: 29, coins: 55 }
  });

  await room.finalizeRound(5000, 6000);

  assert.equal(sent.length, 1);
  assert.equal(sent[0].type, "round_result");
  assert.equal(sent[0].rank, 1);
  assert.equal(sent[0].already_claimed, false);
  assert.equal(sent[0].total_players, 1);
  assert.deepEqual(sent[0].reward, { xp: 14, coins: 1 });
  assert.equal(sent[0].stats.pellets_collected, 20);
});

test("Expired round is finalized before a fresh room round replaces its state", async () => {
  const now = 500_000;
  const previousRound = now - 310_000;
  const data = new Map([
    ["round_started_at", previousRound],
    ["room_empty_at", now - 1000],
    ["round_participants", [{ id: "pilot-1", name: "Pilot", peak_mass: 42 }]]
  ]);
  const storage = {
    async get(key) { return data.get(key); },
    async put(key, value) { data.set(key, structuredClone(value)); },
    async delete(key) { data.delete(key); }
  };
  const room = new GameRoom({ storage, getWebSockets() { return []; } }, {});
  const finalized = [];
  room.loadArenaEventState = async () => { room.arenaEvent = null; return null; };
  room.finalizeRound = async startedAt => { finalized.push(startedAt); return []; };
  const next = await room.getRoundTimes();
  assert.deepEqual(finalized, [previousRound]);
  assert.ok(next.round_started_at > previousRound);
  assert.equal(data.get("round_started_at"), next.round_started_at);
  assert.deepEqual(data.get("round_participants"), []);
});


test("Round rewards are idempotent and persist the ranked peak score", async () => {
  const claimChanges = [1, 0];
  const statements = [];
  let profileUpdates = 0;
  let roundStatUpdates = 0;
  const db = {
    prepare(sql) {
      const statement = {
        args: [],
        bind(...args) { statement.args = args; statements.push({ sql, args }); return statement; },
        async run(previousChanges = 0) {
          if (sql.includes("INSERT OR IGNORE INTO VoidPlayerRoundClaims")) {
            return { meta: { changes: claimChanges.shift() ?? 0 } };
          }
          if (/UPDATE VoidPlayerProfiles|INSERT OR IGNORE INTO VoidPlayerRoundStats|UPDATE VoidPlayerRoundStats|INSERT OR IGNORE INTO VoidDailyRoundStats|UPDATE VoidDailyRoundStats/.test(sql)) {
            const changes = previousChanges === 1 ? 1 : 0;
            if (sql.includes("UPDATE VoidPlayerProfiles") && changes === 1) profileUpdates++;
            if (sql.includes("UPDATE VoidPlayerRoundStats") && changes === 1) roundStatUpdates++;
            return { meta: { changes } };
          }
          return { meta: { changes: 1 } };
        },
        async first() {
          return sql.includes("FROM VoidPlayerRoundStats")
            ? { rounds_played: 1, wins: 0, best_score: 55, total_absorptions: 1 }
            : { display_name: "Pilot", xp: 29, coins: 55, pellets_collected: 20 };
        }
      };
      return statement;
    },
    async batch(batchStatements) {
      const results = [];
      let previousChanges = 0;
      for (const statement of batchStatements) {
        const result = await statement.run(previousChanges);
        previousChanges = Number(result?.meta?.changes) || 0;
        results.push(result);
      }
      return results;
    }
  };
  const room = new GameRoom({ storage: { async get() {}, async put() {} }, getWebSockets() { return []; } }, { Allcore_Baza_dannih: db });
  const participant = {
    id: "123456", name: "Pilot", score: 55, final_mass: 30,
    pellets_collected: 20, players_eaten: 1,
    events_survived: 2, hunter_defeats: 0, coins_collected: 1
  };
  const first = await room.recordRoundReward(participant, "orbit-01:5000", false);
  const second = await room.recordRoundReward(participant, "orbit-01:5000", false);
  assert.deepEqual(first.reward, { xp: 14, coins: 18 });
  assert.equal("resource_reward" in first, false);
  assert.equal(first.stats.best_score, 55);
  assert.deepEqual(second, { already_claimed: true });
  assert.equal(profileUpdates, 1);
  assert.equal(roundStatUpdates, 1);
  assert.ok(statements.some(item => item.sql.includes("UPDATE VoidPlayerRoundStats") && item.args[1] === 55));

});


test("Equipped Asterion skins resolve to fixed server-approved colors", () => {
  assert.equal(getEquippedSkinColor("skin_azure"), "#45cfff");
  assert.equal(getEquippedSkinColor("skin_nebula"), "#bd78ff");
  assert.equal(getEquippedSkinColor("skin_solar"), "#ffc857");
  assert.equal(getEquippedSkinColor("untrusted-color", "#123456"), "#123456");
});


test("equipped cosmetic slots accept only server catalog IDs and remain independent", () => {
  const loadout = getEquippedCosmetics([
    { item_type: "trail", item_id: "trail_comet" },
    { item_type: "absorb_effect", item_id: "absorb_nova" },
    { item_type: "profile_frame", item_id: "frame_gold" },
    { item_type: "trail", item_id: "url(https://evil.test)" },
    { item_type: "absorb_effect", item_id: "skin_solar" }
  ]);
  assert.equal(loadout.equipped_trail, "trail_comet");
  assert.equal(loadout.trail_color, "#6fe7ff");
  assert.equal(loadout.equipped_absorb_effect, "absorb_nova");
  assert.equal(loadout.absorb_effect_color, "#ffc857");
  assert.equal(loadout.equipped_profile_frame, "frame_gold");
  assert.equal(loadout.trail_color.includes("url("), false);
});

test("arena event completion does not double-count survival after a replayed completion", async () => {
  const now = 80_000;
  const { room, sockets, data } = createRoom([
    makePlayer("event-replay-pilot", 30, 900, 900)
  ], now);
  await room.simulationStep(now);
  const participant = { id: "event-replay-pilot", name: "Pilot" };
  const event = { id: "event-replay-01", type: "gravity" };
  room.arenaEventParticipants.set(participant.id, participant);

  await room.completeArenaEvent(event, now + 20_000);
  const first = sockets[0].attachment;
  assert.equal(first.round_events_survived, 1);
  assert.equal(first.arena_events_survived, 1);
  assert.deepEqual(first.round_completed_event_ids, [event.id]);

  // Simulate a Durable Object restart with the pre-completion participant list still persisted.
  room.arenaEventParticipants.set(participant.id, participant);
  await room.completeArenaEvent(event, now + 21_000);
  const second = sockets[0].attachment;
  assert.equal(second.round_events_survived, 1);
  assert.equal(second.arena_events_survived, 1);
  assert.equal(room.roundParticipants.get(participant.id).events_survived, 1);
  assert.deepEqual(data.get("round_participants")[0].completed_event_ids, [event.id]);
  room.stopSimulationLoop();
});

test("GameRoom attaches only server-approved absorption cosmetics to PvP events", async () => {
  const now = 10_000;
  const eater = makePlayer("eater", 200, 500, 500);
  eater.equipped_absorb_effect = "absorb_nova";
  const prey = makePlayer("prey", 50, 500, 500);
  const { room, sockets } = createRoom([eater, prey], now);
  await room.simulationStep(now);
  const states = sockets.flatMap(socket => socket.messages).filter(message => message.type === "state");
  const event = states.flatMap(message => message.pvp_events || []).find(item => item.eater_id === "eater");
  assert.ok(event);
  assert.equal(event.effect_id, "absorb_nova");
  assert.equal(event.effect_color, "#ffc857");
  assert.equal(event.x, 500);
  assert.equal(event.y, 500);
  room.stopSimulationLoop();
});



test("failed round rewards remain durable and retry without losing the participant", async () => {
  const now = 120_000;
  const { room, data } = createRoom([
    makePlayer("pending-reward-pilot", 65, 700, 700)
  ], now);
  await room.simulationStep(now);
  const roundStartedAt = data.get("round_started_at");
  let attempts = 0;
  room.recordRoundReward = async () => {
    attempts++;
    return attempts === 1 ? null : { reward: { xp: 5, coins: 10 } };
  };

  await room.finalizeRound(roundStartedAt, now + 1000);
  const pending = data.get("pending_round_rewards");
  assert.equal(attempts, 1);
  assert.equal(pending.length, 1);
  assert.equal(pending[0].participant.id, "pending-reward-pilot");
  assert.equal(pending[0].attempts, 1);
  assert.equal(pending[0].next_attempt_at, now + 16_000);

  const restartedRoom = new GameRoom({
    storage: {
      async get(key) { return data.get(key); },
      async put(key, value) { data.set(key, structuredClone(value)); }
    },
    getWebSockets() { return []; }
  }, {});
  restartedRoom.recordRoundReward = async () => {
    attempts++;
    return { reward: { xp: 5, coins: 10 } };
  };
  await restartedRoom.retryPendingRoundRewards(now + 16_000);
  assert.equal(attempts, 2);
  assert.deepEqual(data.get("pending_round_rewards"), []);
  room.stopSimulationLoop();
});


test("failed arena-event rewards stay queued and retry idempotently", async () => {
  const now = 95_000;
  const { room, sockets, data } = createRoom([
    makePlayer("pending-event-pilot", 45, 900, 900)
  ], now);
  await room.simulationStep(now);
  const participant = { id: "pending-event-pilot", name: "Pilot" };
  const event = { id: "pending-event-queue-01", type: "double_energy", ends_at: now + 20_000 };
  room.arenaEventParticipants.set(participant.id, participant);
  let attempts = 0;
  room.recordArenaEventReward = async () => {
    attempts++;
    return attempts === 1 ? null : { reward: { xp: 5, coins: 10 } };
  };

  await room.completeArenaEvent(event, now + 20_000);
  const pending = data.get("pending_arena_event_rewards");
  assert.equal(attempts, 1);
  assert.equal(pending.length, 1);
  assert.equal(pending[0].participant.id, participant.id);
  assert.equal(pending[0].event.id, event.id);
  assert.equal(pending[0].attempts, 1);
  assert.equal(sockets[0].attachment.round_events_survived, 1);

  const restartedRoom = new GameRoom({
    storage: {
      async get(key) { return data.get(key); },
      async put(key, value) { data.set(key, structuredClone(value)); }
    },
    getWebSockets() { return []; }
  }, {});
  restartedRoom.recordArenaEventReward = async () => {
    attempts++;
    return { reward: { xp: 5, coins: 10 } };
  };
  await restartedRoom.retryPendingArenaEventRewards(now + 35_000);
  assert.equal(attempts, 2);
  assert.deepEqual(data.get("pending_arena_event_rewards"), []);
  assert.equal(sockets[0].attachment.round_events_survived, 1);
  room.stopSimulationLoop();
});


test("Durable Object alarm retries queued round and event rewards without connected players", async () => {
  const data = new Map([
    ["pending_round_rewards", [{
      round_id: "orbit-01:1000",
      participant: { id: "alarm-pilot", name: "Alarm Pilot" },
      is_winner: false,
      attempts: 0,
      next_attempt_at: 1
    }]],
    ["pending_arena_event_rewards", [{
      event: { id: "alarm-event-1", type: "double_energy" },
      participant: { id: "alarm-pilot", name: "Alarm Pilot" },
      attempts: 0,
      next_attempt_at: 1
    }]]
  ]);
  const alarms = [];
  let cleared = 0;
  const room = new GameRoom({
    storage: {
      async get(key) { return data.get(key); },
      async put(key, value) { data.set(key, structuredClone(value)); },
      async setAlarm(at) { alarms.push(at); },
      async deleteAlarm() { cleared++; }
    },
    getWebSockets() { return []; }
  }, {});
  let roundAttempts = 0;
  let eventAttempts = 0;
  room.recordRoundReward = async () => { roundAttempts++; return { reward: { xp: 5, coins: 10 } }; };
  room.recordArenaEventReward = async () => { eventAttempts++; return { reward: { xp: 5, coins: 10 } }; };

  await room.alarm();

  assert.equal(roundAttempts, 1);
  assert.equal(eventAttempts, 1);
  assert.deepEqual(data.get("pending_round_rewards"), []);
  assert.deepEqual(data.get("pending_arena_event_rewards"), []);
  assert.ok(alarms.length >= 1);
  assert.ok(cleared >= 1);
  room.stopSimulationLoop();
});

test("replayed room tickets are rejected before an existing player socket can be replaced", async () => {
  const ticketId = "123e4567-e89b-42d3-a456-426614174000";
  const expiresAt = Date.now() + 60_000;
  const secret = "room-ticket-test-secret";
  const ticket = await createGameTicket({
    user_id: "123456",
    room: "orbit-01",
    exp: expiresAt,
    ticket_id: ticketId
  }, secret);
  const stored = new Map([["used_game_tickets", [{ id: ticketId, expires_at: expiresAt }]]]);
  const existingSocket = createSocket({ id: "123456", removed: false });
  let socketLookups = 0;
  const room = new GameRoom({
    storage: {
      async get(key) { return stored.get(key); },
      async put(key, value) { stored.set(key, structuredClone(value)); }
    },
    getWebSockets() { socketLookups++; return [existingSocket]; }
  }, { CORE_ACCESS_KEY: secret });
  const response = await room.fetch({
    url: "https://game.example/game/room-connect?room=orbit-01&ticket=" + encodeURIComponent(ticket),
    headers: new Headers({ Upgrade: "websocket" })
  });
  assert.equal(response.status, 401);
  assert.equal(socketLookups, 0);
  assert.equal(existingSocket.attachment.removed, false);
});

test("game tickets reject expired, tampered, oversized, and wrong-secret credentials", async () => {
  const expired = await createGameTicket({
    user_id: "123456", room: "orbit-01", exp: Date.now() - 1
  }, "ticket-secret");
  const valid = await createGameTicket({
    user_id: "123456", room: "orbit-01", exp: Date.now() + 60_000
  }, "ticket-secret");
  const [payload, signature] = valid.split(".");
  const tampered = payload.slice(0, -1) + (payload.endsWith("a") ? "b" : "a") + "." + signature;
  assert.equal(await verifyGameTicket(expired, "ticket-secret"), null);
  assert.equal(await verifyGameTicket(tampered, "ticket-secret"), null);
  assert.equal(await verifyGameTicket(valid, "wrong-secret"), null);
  assert.equal(await verifyGameTicket("x".repeat(2049), "ticket-secret"), null);
});


test("server simulation applies mass hunger continuously and respects the minimum mass", async () => {
  const now = 20_000;
  const { room, sockets } = createRoom([makePlayer("hunger-live", 1000, 250, 250)], now, []);
  room.adminBotsOverride = false;
  room.pellets = [];
  room.lastSimulationAt = now - 100;
  await room.simulationStep(now);
  assert.ok(sockets[0].attachment.mass < 1000);
  assert.ok(sockets[0].attachment.mass > 999);
  const tiny = makePlayer("hunger-floor", 10, 300, 300);
  const floorRoom = createRoom([tiny], now, []);
  floorRoom.room.adminBotsOverride = false;
  floorRoom.room.pellets = [];
  floorRoom.room.lastSimulationAt = now - 100;
  await floorRoom.room.simulationStep(now);
  assert.equal(floorRoom.sockets[0].attachment.mass, 10);
  room.stopSimulationLoop();
  floorRoom.room.stopSimulationLoop();
});

test("pellet collection adds its exact mass only to the live match", async () => {
  const now = 10_000;
  const { room, sockets, data } = createRoom([
    makePlayer("pellet-eater", 10, 500, 500)
  ], now, [{
    id: 77,
    x: 500,
    y: 500,
    r: 3,
    mass: 1,
    color: "#73dfff"
  }]);
  room.lastSimulationAt = now;

  await room.simulationStep(now);

  const player = sockets[0].attachment;
  assert.ok(Math.abs(player.mass - 11) < 1e-9);
  assert.ok(Math.abs(player.cells.reduce((sum, cell) => sum + cell.mass, 0) - 11) < 1e-9);
  assert.equal(player.round_pellets_collected, 1);
  assert.equal(data.get("pellets").some(pellet => pellet.x === 500 && pellet.y === 500), false);
  room.stopSimulationLoop();
});

test("invalid stored pellet mass falls back to a finite standard food value", async () => {
  const now = 10_000;
  const { room, sockets } = createRoom([
    makePlayer("invalid-pellet-mass", 10, 500, 500)
  ], now, [{
    id: 78,
    x: 500,
    y: 500,
    r: 3,
    mass: Number.POSITIVE_INFINITY,
    color: "#73dfff"
  }]);
  room.lastSimulationAt = now;

  await room.simulationStep(now);

  const player = sockets[0].attachment;
  assert.equal(Number.isFinite(player.mass), true);
  const awarded = Number(player.mass) - 10;
  assert.ok(awarded >= 1 && awarded <= 3);
  room.stopSimulationLoop();
});


test("GameRoom ejects mass from the largest cell and keeps the player total synchronized", async () => {
  const now = Date.now();
  const player = makePlayer("multi-cell-ejector", 50, 500, 500);
  player.cells = [
    { id: "multi-cell-ejector:a", x: 500, y: 500, mass: 30, color: "#fff", vx: 0, vy: 0 },
    { id: "multi-cell-ejector:b", x: 550, y: 500, mass: 20, color: "#fff", vx: 0, vy: 0 }
  ];
  const { room, sockets, data } = createRoom([player], now);
  room.world = { width: 1000, height: 1000 };
  const socket = sockets[0];
  const before = socket.attachment;
  before.last_input_at = now - 1000;
  socket.serializeAttachment(before);

  await room.processWebSocketMessage(socket, JSON.stringify({
    type: "eject",
    dx: 1,
    dy: 0
  }));

  const after = socket.attachment;
  const ejected = data.get("pellets").find(pellet => pellet.kind === "ejected");
  assert.ok(ejected);
  assert.equal(ejected.mass, 5);
  assert.equal(after.cells.find(cell => cell.id.endsWith(":a")).mass, 25);
  assert.equal(after.cells.find(cell => cell.id.endsWith(":b")).mass, 20);
  assert.equal(after.mass, 45);
  assert.equal(after.mass, after.cells.reduce((sum, cell) => sum + cell.mass, 0));
  assert.ok(after.cells.every(cell => cell.x >= 588), "mass eject should also blink the player's cells forward");
  assert.ok(after.mass_action_cooldowns.teleport > Date.now());
  room.stopSimulationLoop();
});

test("AI bots hunt weaker bots and evade stronger bots independently", async () => {
  const now = 41_000;
  const larger = { id: "ai-1", name: "HUNTER", x: 400, y: 400, mass: 100, color: "#8e91ff", is_bot: true, ai_style: "aggressive" };
  const smaller = { id: "ai-2", name: "PREY", x: 520, y: 400, mass: 10, color: "#73dfff", is_bot: true, ai_style: "aggressive" };
  const { room, data } = createRoom([], now, [{ id: 1, x: 2400, y: 1600, r: 3, mass: 1, color: "#73dfff" }]);
  room.world = { width: 2600, height: 1800 };
  data.set("admin_bots_override", true);
  data.set("ai_bots", [larger, smaller]);
  room.bots = [larger, smaller];
  await room.updateBots(now + 200);
  assert.ok(larger.x > 400, "larger bot should pursue the weaker bot");
  assert.ok(smaller.x > 520, "smaller bot should flee away from the stronger bot");
  assert.equal(larger.boost_active, true, "aggressive hunters should spend boost energy on a nearby prey");
  assert.equal(smaller.boost_active, true, "bots in immediate danger should boost to escape");
  assert.ok(larger.boost_energy < GAMEPLAY_CONFIG.boostEnergyMax);
  room.stopSimulationLoop();
});

test("bots evade nearby stronger players before pursuing pellets", async () => {
  const now = 40_000;
  const player = makePlayer("strong-pilot", 100, 500, 400);
  const pellets = [{ id: 1, x: 450, y: 400, r: 3, mass: 0.16, color: "#73dfff" }];
  const { room, data } = createRoom([player], now, pellets);
  data.set("admin_bots_override", true);
  data.set("ai_bots", [{
    id: "ai-1", name: "NOVA-AI", x: 400, y: 400, mass: 10,
    color: "#8e91ff", is_bot: true
  }]);

  await room.updateBots(now + 200);

  const bots = data.get("ai_bots");
  assert.equal(bots.length, 6);
  assert.ok(bots[0].x < 400, "bot should move away from the stronger player");
  room.stopSimulationLoop();
});


test("guardian AI stays near its clanmate instead of abandoning them to forage", async () => {
  const now = 52_000;
  const ally = makePlayer("guardian-ally", 40, 650, 500);
  ally.clan_id = "clan-alpha";
  const guardian = {
    ...makePlayer("ai-guardian", 30, 300, 500),
    is_bot: true,
    clan_id: "clan-alpha",
    ai_role: "guardian",
    ai_style: "cautious"
  };
  const { room } = createRoom([ally], now, [{ id: 1, x: 950, y: 950, r: 3, mass: 1 }]);
  room.world = { width: 1000, height: 1000 };
  room.getBots = async () => [guardian];
  await room.updateBots(now + 200);
  assert.ok(guardian.x > 300, "guardian should move toward its distant clanmate");
  assert.ok(Math.hypot(guardian.x - ally.x, guardian.y - ally.y) < 360);
  room.stopSimulationLoop();
});

test("guardian threat detection is independent of socket ordering and attacks only a winnable threat", async () => {
  const now = 53_000;
  const hostile = makePlayer("hostile-near-clanmate", 20, 480, 500);
  const ally = makePlayer("guardian-ally-order", 10, 700, 500);
  ally.clan_id = "clan-alpha";
  const guardian = {
    ...makePlayer("ai-guardian-order", 40, 500, 500),
    is_bot: true,
    clan_id: "clan-alpha",
    ai_role: "guardian",
    ai_style: "cautious"
  };
  // Hostile deliberately appears before the ally in the socket list.
  const { room } = createRoom([hostile, ally], now, [{ id: 1, x: 950, y: 950, r: 3, mass: 1 }]);
  room.world = { width: 1000, height: 1000 };
  room.getBots = async () => [guardian];
  await room.updateBots(now + 200);
  assert.ok(guardian.x < 500, "guardian should engage the nearby hostile rather than chase the ally");
  room.stopSimulationLoop();
});

test("clan scouts forage outside their ally's immediate food pocket", async () => {
  const now = 54_000;
  const ally = makePlayer("scout-ally", 30, 500, 500);
  ally.clan_id = "clan-alpha";
  const scout = {
    ...makePlayer("ai-scout", 30, 600, 500),
    is_bot: true,
    clan_id: "clan-alpha",
    ai_role: "scout",
    ai_style: "cautious"
  };
  const pellets = [
    { id: 1, x: 450, y: 500, r: 3, mass: 1 },
    { id: 2, x: 850, y: 500, r: 3, mass: 1 }
  ];
  const { room } = createRoom([ally], now, pellets);
  room.world = { width: 1000, height: 1000 };
  room.getBots = async () => [scout];
  await room.updateBots(now + 200);
  assert.ok(scout.x > 600, "scout should choose food beyond the ally's immediate pocket");
  room.stopSimulationLoop();
});

test("clan harvesters prioritize food over opportunistic prey", async () => {
  const now = 55_000;
  const ally = makePlayer("harvester-ally", 30, 500, 500);
  ally.clan_id = "clan-alpha";
  const prey = makePlayer("harvester-prey", 10, 720, 500);
  const harvester = {
    ...makePlayer("ai-harvester", 30, 600, 500),
    is_bot: true,
    clan_id: "clan-alpha",
    ai_role: "harvester",
    ai_style: "aggressive"
  };
  const { room } = createRoom([ally, prey], now, [{ id: 1, x: 450, y: 500, r: 3, mass: 1 }]);
  room.world = { width: 1000, height: 1000 };
  room.getBots = async () => [harvester];
  await room.updateBots(now + 200);
  assert.ok(harvester.x < 600, "harvester should collect food rather than chase a weaker opponent");
  room.stopSimulationLoop();
});

test("live clan members receive server-tagged AI allies with bounded database refresh", async () => {
  const human = makePlayer("123456789", 30, 180, 180);
  const socket = createSocket(human);
  const stored = new Map([["ai_bots", []], ["admin_bots_override", null]]);
  const storage = {
    async get(key) { return stored.get(key); },
    async put(key, value) { stored.set(key, structuredClone(value)); },
    async delete(key) { stored.delete(key); }
  };
  let clanQueries = 0;
  const db = {
    prepare(sql) {
      return {
        bind(...values) {
          return {
            async all() {
              clanQueries++;
              assert.match(sql, /VoidClanMembers/);
              assert.deepEqual(values, ["123456789"]);
              return { results: [{ user_id: "123456789", clan_id: "clan-alpha", tag: "ALFA" }] };
            }
          };
        }
      };
    }
  };
  const room = new GameRoom({ storage, getWebSockets() { return [socket]; } }, { Allcore_Baza_dannih: db });
  const bots = await room.getBots(1);
  assert.equal(socket.attachment.clan_id, "clan-alpha");
  assert.equal(socket.attachment.clan_tag, "ALFA");
  assert.ok(bots.length > 0);
  assert.ok(bots.every(bot => bot.clan_id === "clan-alpha" && bot.clan_tag === "ALFA"));
  assert.ok(bots.every(bot => ["guardian", "scout", "harvester"].includes(bot.ai_role)));
  await room.getBots(1);
  assert.equal(clanQueries, 1, "D1 clan membership lookup must be cached for at least five seconds");
  room.stopSimulationLoop();
});

test("arena pickup density is intentionally sparse and scales with arena size", async () => {
  const { room } = createRoom([]);
  const boosters = await room.getArenaBoosters([], 10_000);
  assert.equal(boosters.length, 1, "starter arena should expose only one live booster");
  room.roundStartedAt = 9_000;
  const resources = await room.getArenaClanResources([], 10_000);
  assert.equal(resources.length, 2, "starter arena should expose only two clan resources");
  room.world = { width: 3600, height: 3600 };
  room.arenaBoosters = null;
  const expandedBoosters = await room.getArenaBoosters([], 10_000);
  assert.ok(expandedBoosters.length <= 4);
  room.arenaClanResources = null;
  const expandedResources = await room.getArenaClanResources([], 10_000);
  assert.ok(expandedResources.length <= 6);
  room.stopSimulationLoop();
});


test("GameRoom applies four authoritative hero abilities with independent server cooldowns", async () => {
  const now = Date.now();
  const { room, sockets } = createRoom([
    makePlayer("hero-abilities", 40, 500, 500)
  ], now);
  const socket = sockets[0];
  const activate = async (ability, dx = 1, dy = 0) => {
    const current = socket.attachment;
    current.last_input_at = Date.now() - 1000;
    socket.serializeAttachment(current);
    await room.processWebSocketMessage(socket, JSON.stringify({
      type: "ability", ability, dx, dy
    }));
    return socket.attachment;
  };

  let player = await activate("dash");
  assert.ok(player.speed_boost_until > Date.now());
  assert.ok(player.ability_cooldowns.dash > Date.now());

  player = await activate("shield");
  assert.ok(player.shield_until > Date.now());
  assert.ok(player.ability_cooldowns.shield > Date.now());

  player = await activate("absorb");
  assert.ok(player.absorb_radius_until > Date.now());
  assert.ok(player.ability_cooldowns.absorb > Date.now());

  player = await activate("impulse", 0, 1);
  assert.ok(player.cells.some(cell => Number(cell.vy) > 0));
  assert.ok(player.ability_cooldowns.impulse > Date.now());

  const previousDashReadyAt = player.ability_cooldowns.dash;
  const previousDashUntil = player.speed_boost_until;
  player.last_input_at = Date.now() - 1000;
  socket.serializeAttachment(player);
  await room.processWebSocketMessage(socket, JSON.stringify({
    type: "ability", ability: "dash", dx: 1, dy: 0
  }));
  assert.equal(socket.attachment.ability_cooldowns.dash, previousDashReadyAt);
  assert.equal(socket.attachment.speed_boost_until, previousDashUntil);

  const beforeInvalid = socket.attachment;
  beforeInvalid.last_input_at = Date.now() - 1000;
  socket.serializeAttachment(beforeInvalid);
  await room.processWebSocketMessage(socket, JSON.stringify({
    type: "ability", ability: "teleport_everywhere", dx: 1, dy: 0
  }));
  assert.equal(socket.attachment.ability_cooldowns.teleport_everywhere, undefined);
  room.stopSimulationLoop();
});


test("GameRoom resolves server-authoritative elemental attacks against nearby opponents", async () => {
  const now=Date.now();
  const attacker=makePlayer("elemental-attacker",100,500,500);
  const target=makePlayer("elemental-target",100,560,500);
  attacker.hero_id="devourer";
  const {room,sockets}=createRoom([attacker,target],now);
  const source=sockets[0],victim=sockets[1];
  const ready=source.attachment;ready.last_input_at=now-1000;source.serializeAttachment(ready);
  await room.processWebSocketMessage(source,JSON.stringify({type:"combat_attack",attack:"poison",dx:1,dy:0}));
  assert.ok(victim.attachment.combat_statuses?.poison,"Devourer applies poison on the server");
  assert.ok(source.attachment.combat_cooldowns?.poison>Date.now(),"server owns attack cooldown");
  const before=victim.attachment;
  before.last_input_at=Date.now()-1000;victim.serializeAttachment(before);
  await room.processWebSocketMessage(source,JSON.stringify({type:"combat_attack",attack:"invalid",dx:1,dy:0}));
  assert.ok(victim.attachment.combat_statuses?.poison,"unknown attacks are ignored");
  room.stopSimulationLoop();
});


test("GameRoom mass recoil spends mass and pushes nearby opponents away", async () => {
  const now = Date.now();
  const { room, sockets } = createRoom([
    makePlayer("recoil-source", 40, 500, 500),
    makePlayer("recoil-target", 30, 600, 500)
  ], now);
  const source = sockets[0], target = sockets[1];
  const sourcePlayer = source.attachment;
  sourcePlayer.last_input_at = now - 1000;
  source.serializeAttachment(sourcePlayer);

  await room.processWebSocketMessage(source, JSON.stringify({
    type: "mass_recoil", dx: 1, dy: 0
  }));

  const afterSource = source.attachment;
  const afterTarget = target.attachment;
  assert.equal(afterSource.mass, 35);
  assert.ok(afterSource.mass_action_cooldowns.recoil > Date.now());
  assert.ok(afterTarget.cells.some(cell => Number(cell.vx) > 0), "nearby target should receive an outward impulse");

  const cooldownAt = afterSource.mass_action_cooldowns.recoil;
  afterSource.last_input_at = Date.now() - 1000;
  source.serializeAttachment(afterSource);
  await room.processWebSocketMessage(source, JSON.stringify({
    type: "mass_recoil", dx: 1, dy: 0
  }));
  assert.equal(source.attachment.mass, 35, "cooldown must prevent repeated mass spending");
  assert.equal(source.attachment.mass_action_cooldowns.recoil, cooldownAt);
  room.stopSimulationLoop();
});

test("mass recoil does not consume mass when no opponent is inside its radius", async () => {
  const now = Date.now();
  const { room, sockets, data } = createRoom([
    makePlayer("recoil-alone", 40, 500, 500),
    makePlayer("recoil-far", 30, 950, 500)
  ], now);
  data.set("admin_bots_override", false);
  room.adminBotsOverride = false;
  const source = sockets[0], player = source.attachment;
  player.last_input_at = now - 1000;
  source.serializeAttachment(player);
  await room.processWebSocketMessage(source, JSON.stringify({
    type: "mass_recoil", dx: 1, dy: 0
  }));
  assert.equal(source.attachment.mass, 40);
  assert.equal(source.attachment.mass_action_cooldowns?.recoil, undefined);
  room.stopSimulationLoop();
});


test("three equipped ball avatars expose small distinct passive bonuses", () => {
  assert.deepEqual(getAvatarStats("skin_azure"), {
    speedMultiplier: 1.02, absorbMultiplier: 1, boostRegenMultiplier: 1,
    passive: "ГІПЕРШВИДКІСТЬ · +2% РУХУ"
  });
  assert.deepEqual(getAvatarStats("skin_nebula"), {
    speedMultiplier: 1, absorbMultiplier: 1.04, boostRegenMultiplier: 1,
    passive: "СИНГУЛЯРНІСТЬ · +4% ПОГЛИНАННЯ"
  });
  assert.deepEqual(getAvatarStats("skin_solar"), {
    speedMultiplier: 1, absorbMultiplier: 1, boostRegenMultiplier: 1.05,
    passive: "СОНЯЧНЕ ЯДРО · +5% ВІДНОВЛЕННЯ РИВКА"
  });
  assert.equal(getAvatarStats("unknown_skin").speedMultiplier, 1);
});

test("hero impulse skills apply distinct server-side poison, burn, frost and knockback pulses",async()=>{
 for(const [heroId,expected] of [["devourer","poison"],["catastrophe","burn"],["chronomancer","chill"],["colossus","knockback"]]){
  const now=Date.now(),attacker=makePlayer("pulse-"+heroId,100,500,500),target=makePlayer("target-"+heroId,100,560,500);
  attacker.hero_id=heroId;
  const {room,sockets}=createRoom([attacker,target],now),source=sockets[0],victim=sockets[1];
  const current=source.attachment;current.last_input_at=now-1000;source.serializeAttachment(current);
  await room.processWebSocketMessage(source,JSON.stringify({type:"ability",ability:"impulse",dx:1,dy:0}));
  if(expected==="knockback")assert.ok(victim.attachment.cells.some(cell=>Number(cell.vx)>0),"Colossus sends nearby cells flying");
  else assert.ok(victim.attachment.combat_statuses?.[expected],"Hero pulse status is authoritative for "+heroId);
  room.stopSimulationLoop();
 }
});
test("room player snapshots expose mass resonance color and tier",()=>{
 const {room}=createRoom([makePlayer("resonance-pilot",250,200,200)]);
 const player=room.getPlayers()[0];
 assert.equal(player.mass_resonance,"БАЛАНС");
 assert.equal(player.mass_color,"#78baff");
 assert.equal(player.mass_tier,1);
 room.stopSimulationLoop();
});



test("Chronomancer chains different skills to refund cooldown and Catastrophe converts recoil into a stronger next impulse",async()=>{
 const now=Date.now();
 const chrono=makePlayer("chrono-cycle",100,500,500);chrono.hero_id="chronomancer";
 const chronoRoom=createRoom([chrono],now),chronoSocket=chronoRoom.sockets[0];
 const activateChrono=async ability=>{const current=chronoSocket.attachment;current.last_input_at=Date.now()-1000;chronoSocket.serializeAttachment(current);await chronoRoom.room.processWebSocketMessage(chronoSocket,JSON.stringify({type:"ability",ability,dx:1,dy:0}));return chronoSocket.attachment;};
 let chronoAfter=await activateChrono("dash");const dashBefore=chronoAfter.ability_cooldowns.dash;
 chronoAfter=await activateChrono("shield");
 assert.ok(chronoAfter.ability_cooldowns.dash<dashBefore,"Chronomancer skill cycling refunds part of the previous cooldown");
 assert.ok(chronoAfter.passive_cycle_ready_at>Date.now(),"The cooldown refund is rate-limited");
 chronoRoom.room.stopSimulationLoop();

 const cat=makePlayer("cat-resonance",100,500,500);cat.hero_id="catastrophe";
 const target=makePlayer("cat-target",30,600,500);
 const catRoom=createRoom([cat,target],now),catSocket=catRoom.sockets[0];
 let current=catSocket.attachment;current.last_input_at=Date.now()-1000;catSocket.serializeAttachment(current);
 await catRoom.room.processWebSocketMessage(catSocket,JSON.stringify({type:"mass_recoil",dx:1,dy:0}));
 const primed=catSocket.attachment;
 assert.ok(primed.passive_resonance_until>Date.now(),"A successful mass recoil arms Catastrophe resonance");
 current=catSocket.attachment;current.last_input_at=Date.now()-1000;catSocket.serializeAttachment(current);
 await catRoom.room.processWebSocketMessage(catSocket,JSON.stringify({type:"ability",ability:"impulse",dx:1,dy:0}));
 const boosted=catSocket.attachment;
 assert.equal(boosted.passive_resonance_until,0,"The next impulse consumes the stored resonance");
 assert.ok(boosted.cells.some(cell=>Number(cell.vx)>0),"The empowered impulse moves the hero forward");
 catRoom.room.stopSimulationLoop();
});

test("mass eject spends a controlled mass cost and damages a target in the aimed lane",async()=>{
 const now=Date.now(),attacker=makePlayer("mass-shot",1000,500,500),target=makePlayer("mass-shot-target",1000,560,500);
 attacker.hero_id="colossus";
 const {room,sockets,data}=createRoom([attacker,target],now),socket=sockets[0],beforeTarget=sockets[1].attachment.mass;
 const current=socket.attachment;current.last_input_at=now-1000;socket.serializeAttachment(current);
 await room.processWebSocketMessage(socket,JSON.stringify({type:"ability",ability:"eject",dx:1,dy:0}));
 assert.ok(socket.attachment.mass<1000,"mass projectile spends mass");
 assert.ok(sockets[1].attachment.mass<beforeTarget,"aimed mass projectile removes target mass");
 assert.ok(socket.attachment.ability_cooldowns.eject>Date.now(),"mass eject has server cooldown");
 assert.ok((await data.get("pellets")).some(p=>p.kind==="ejected"),"the spent mass becomes a collectible projectile");
 room.stopSimulationLoop();
});

test("mass split is the second hero skill and grants a short attribute-scaled guard",async()=>{
 const now=Date.now(),player=makePlayer("mass-split",1000,500,500);player.hero_id="colossus";
 const {room,sockets}=createRoom([player],now),socket=sockets[0],current=socket.attachment;current.last_input_at=now-1000;socket.serializeAttachment(current);
 await room.processWebSocketMessage(socket,JSON.stringify({type:"ability",ability:"split",dx:1,dy:0}));
 assert.equal(socket.attachment.cells.length,2);
 assert.equal(Math.round(socket.attachment.mass),1000);
 assert.ok(socket.attachment.mass_guard_until>Date.now(),"Core attribute adds brief protection after splitting");
 assert.ok(socket.attachment.ability_cooldowns.split>Date.now(),"split uses a server-authoritative cooldown");
 room.stopSimulationLoop();
});

test("hero ultimate consumes mass and applies a unique Devourer siphon effect",async()=>{
 const now=Date.now(),devourer=makePlayer("ultimate-devourer",1200,500,500),target=makePlayer("ultimate-target",1000,550,500);
 devourer.hero_id="devourer";
 const {room,sockets}=createRoom([devourer,target],now),socket=sockets[0],beforeTarget=sockets[1].attachment.mass;
 const current=socket.attachment;current.last_input_at=now-1000;socket.serializeAttachment(current);
 await room.processWebSocketMessage(socket,JSON.stringify({type:"ability",ability:"ultimate",dx:1,dy:0}));
 assert.ok(sockets[1].attachment.mass<beforeTarget,"Devourer ultimate drains enemy mass");
 assert.ok(socket.attachment.mass>1200-80,"Devourer returns part of drained mass");
 assert.ok(socket.attachment.ability_cooldowns.ultimate>Date.now(),"ultimate cooldown is enforced by the server");
 assert.ok(socket.attachment.absorb_radius_until>Date.now(),"Devourer gains an absorption window");
 room.stopSimulationLoop();
});

test("Catastrophe and Chronomancer ultimates apply their unique status effects",async()=>{
 for(const [heroId,expected] of [["catastrophe","burn"],["chronomancer","chill"]]){
  const now=Date.now(),player=makePlayer("ultimate-"+heroId,1400,500,500),target=makePlayer("target-"+heroId,1000,550,500);
  player.hero_id=heroId;
  const {room,sockets}=createRoom([player,target],now),socket=sockets[0],current=socket.attachment;current.last_input_at=now-1000;socket.serializeAttachment(current);
  await room.processWebSocketMessage(socket,JSON.stringify({type:"ability",ability:"ultimate",dx:1,dy:0}));
  assert.ok(sockets[1].attachment.combat_statuses?.[expected],heroId+" applies its signature ultimate status");
  room.stopSimulationLoop();
 }
});


test("WebSocket shield guard action is accepted and sets a directional server-authoritative block",async()=>{
 const now=Date.now(),player=makePlayer("shield-guard-pilot",80,500,500);
 player.last_input_at=now-1000;
 const {room,sockets}=createRoom([player],now),socket=sockets[0];
 await room.processWebSocketMessage(socket,JSON.stringify({type:"combat_guard",dx:1,dy:0}));
 assert.ok(socket.attachment.combat_guard_until>Date.now(),"guard window is active");
 assert.equal(socket.attachment.combat_guard_x,1,"guard faces the requested direction");
 assert.equal(socket.attachment.combat_guard_y,0);
 assert.ok(socket.attachment.combat_cooldowns.guard>Date.now(),"server enforces guard cooldown");
 assert.ok(socket.messages.some(message=>message.combat_events?.some(event=>event.type==="shield_guard")),"guard activation is broadcast to the arena");
 room.stopSimulationLoop();
});

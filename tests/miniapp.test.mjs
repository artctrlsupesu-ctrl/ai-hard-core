import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Script } from "node:vm";
import test from "node:test";

const html = await readFile(new URL("../miniapp/index.html", import.meta.url), "utf8");
const scriptBlocks = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
  .filter(([, attributes, source]) => !/\bsrc\s*=/.test(attributes) && source.trim());

test("VOID inline JavaScript parses without syntax errors", () => {
  assert.ok(scriptBlocks.length > 0, "Expected at least one inline script.");
  for (const [, , source] of scriptBlocks) {
    new Script(source, { filename: "miniapp/index.html:inline-script" });
  }
});

test("VOID HTML contains no duplicate element IDs", () => {
  const ids = [...html.matchAll(/\bid=["']([^"']+)["']/g)].map(match => match[1]);
  const duplicates = ids.filter((id, index) => ids.indexOf(id) !== index);
  assert.deepEqual([...new Set(duplicates)], []);
});

test("Every literal jQuery-style ID selector resolves to an HTML element", () => {
  const ids = new Set([...html.matchAll(/\bid=["']([^"']+)["']/g)].map(match => match[1]));
  const selectors = scriptBlocks.flatMap(([, , source]) =>
    [...source.matchAll(/\$\(['"]#([A-Za-z][\w-]*)['"]\)/g)].map(match => match[1])
  );
  const missing = [...new Set(selectors.filter(id => !ids.has(id)))];
  assert.deepEqual(missing, []);
});

test("Splash transition has a deterministic home-screen fallback", () => {
  assert.match(html, /<section id="loading" class="screen active">/);
  assert.match(html, /<section id="home" class="screen">/);
  assert.match(scriptBlocks.map(([, , source]) => source).join("\n"),
    /setTimeout\(\(\)=>show\(['"]home['"]\),2450\)/);
});


test("VOID game is multiplayer-only and offers exactly two named rooms", () => {
  assert.doesNotMatch(html, /id="soloStart"/);
  assert.doesNotMatch(html, /СОЛО\s*[·-]\s*ГРАТИ/iu);
  assert.match(html, /value="orbit-01"/);
  assert.match(html, /value="nebula-02"/);
  assert.match(html, /id="multiStart"/);
  assert.match(html, /id="roundClock"/);
  assert.match(html, /id="gameSettingsPanel"/);
  assert.match(html, /id="adminBotsToggle" class="action" hidden/);
});

test("Game exit control is pinned to the top and does not overlap bottom controls", () => {
  assert.ok(html.includes(".gameback{position:absolute;z-index:8;top:calc(68px + env(safe-area-inset-top));left:12px"));
  assert.ok(html.includes(".roundclock{position:absolute;z-index:3;top:calc(68px + env(safe-area-inset-top));left:50%;transform:translateX(-50%)"));
  assert.ok((html.match(/class="back" data-home/g) || []).length >= 4, "Expected Back controls on the home-level screens.");
  assert.match(html, /id="exitGame">← НАЗАД/);
  assert.match(html, /id="roundClock"/);
  assert.match(html, /roundEndsAt-Date\.now\(\)/);
});

test("Imperator exposes owner preferences and approval-first proposals", () => {
  for (const id of ["toneRange", "lengthRange", "projectIdeas", "addIdeas", "webIdeas", "showAgentWork", "showRiskAssessment"]) {
    assert.match(html, new RegExp('id="' + id + '"'));
  }
  for (const agent of ["Architect AI", "Programmer AI", "Backend Developer AI", "Frontend Developer AI", "QA Engineer AI", "Security Engineer AI", "Game Designer AI", "Game Balance AI", "UI Visual Designer AI"]) {
    assert.ok(html.includes(agent), "Missing selectable agent " + agent);
  }
  assert.match(html, /proposal_mode:proposalMode/);
  assert.match(html, /VOID_PROPOSAL_READY/);
  assert.match(html, /ЗАТВЕРДИТИ ФАНТОМНУ ВЕРСІЮ/);
});


test("Telegram SDK cannot block the app and optional methods are version-gated", () => {
  assert.match(html, /<script async src="https:\/\/telegram\.org\/js\/telegram-web-app\.js" onload=/);
  assert.match(html, /safeTelegramCall\('requestFullscreen','8\.0'\)/);
  assert.match(html, /safeTelegramCall\('setHeaderColor','6\.1'/);
  assert.match(html, /safeTelegramCall\('setBackgroundColor','6\.1'/);
  assert.match(html, /telegram-webapp-ready/);
  assert.match(html, /telegramAttached=false/);
});

test("Startup failures and stalled initialization show a retry screen", () => {
  assert.match(html, /id="startupError" hidden role="alert"/);
  assert.match(html, /addEventListener\('error'/);
  assert.match(html, /addEventListener\('unhandledrejection'/);
  assert.match(html, /ПОВТОРИТИ ЗАПУСК/);
  assert.match(html, /12000/);
});

test("Mobile canvas initialization is guarded and device pixel ratio is capped", () => {
  assert.match(html, /starCanvas\?\.getContext\?\.\('2d'\)/);
  assert.match(html, /gc\?\.getContext\?\.\('2d'\)/);
  assert.match(html, /Math\.min\(window\.devicePixelRatio\|\|1,1\.5\)/);
  assert.match(html, /if\(!ctx\)return/);
});

test("VOID is a static HTML mini app and does not require a Vite build", () => {
  assert.doesNotMatch(html, /type="module"/);
  assert.doesNotMatch(html, /from\s+['"]vite['"]/);
});


test("VOID exposes separate split and eject actions and renders authoritative cells", () => {
  assert.match(html, /id="splitBtn" aria-label="Розділити клітину">РОЗДІЛ/);
  assert.match(html, /id="ejectBtn" aria-label="Викинути масу">ВИКИД/);
  const source = scriptBlocks.map(([, , block]) => block).join("\\n");
  assert.match(source, /type:'split'/);
  assert.match(source, /type:'eject'/);
  assert.match(source, /function drawPlayerCells/);
  assert.match(source, /function smoothCells/);
  assert.match(source, /player\.cells=smoothCells/);
  assert.match(source, /p\.cells\|\|\[\]/);
});


test("VOID renders server-provided virus hazards in the game and minimap", () => {
  const source = scriptBlocks.map(([, , block]) => block).join("\\n");
  assert.match(source, /viruses=Array\.isArray\(data\.viruses\)\?data\.viruses:\[\]/);
  assert.match(source, /if\(Array\.isArray\(data\.viruses\)\)viruses=data\.viruses/);
  assert.match(source, /function drawVirus/);
  assert.match(source, /function drawVirus\(x,y,r=34,feedCount=0\)/);
  assert.match(source, /Math\.min\(7,Number\(feedCount\)\|\|0\)/);
  assert.ok(source.includes("ctx.fillText(fed+'/7',0,0)"));
  assert.match(source, /drawVirus\(v\.x,v\.y,v\.r,v\.feed_count\)/);
  assert.match(source, /for\(const v of viruses\)\{drawVirus\(v\.x,v\.y,v\.r,v\.feed_count\);\}/);
  assert.match(source, /function drawMinimap\(\)/);
  assert.match(source, /const darkness=arenaEvent\?\.type==='space_darkness'/);
  assert.match(source, /for\(const v of viruses\)if\(/);
  assert.match(source, /dot\(v\.x,v\.y,'#48e5a4'/);
});


test("VOID economy UI exposes gold, common resources, price anchor and live booster sync", () => {
  assert.match(html, /id="inventoryResources"/);
  assert.match(html, /id="priceAnchor"/);
  const source = scriptBlocks.map(([, , block]) => block).join("\\n");
  assert.match(source, /d\.profile\?\.gold\?\?d\.profile\?\.coins/);
  assert.match(source, /d\.price_anchor/);
  assert.match(source, /type:'sync_boosters'/);
});


test("VOID has eleven functional global navigation sections", () => {
  const navStart = html.indexOf('<nav id="globalNav"');
  const navEnd = html.indexOf('</nav>', navStart);
  const nav = navStart >= 0 && navEnd >= 0 ? html.slice(navStart, navEnd + 6) : "";
  assert.equal((nav.match(/data-go=/g) || []).length, 11);
  for (const id of ["game","shop","boosters","inventory","quests","rewards","achievements","rating","profile","economy","settings"]) {
    assert.match(nav, new RegExp('data-go="' + id + '"'));
    assert.match(html, new RegExp('id="' + id + '"'));
  }
  const source = scriptBlocks.map(([, , block]) => block).join("\\n");
  assert.match(source, /function updateGlobalNav/);
  assert.match(source, /async function loadQuests/);
  assert.match(source, /async function loadDailyReward/);
  assert.match(source, /async function claimQuest/);
  assert.match(source, /async function claimDailyReward/);
});


test("all cosmetic slots use equip flow and achievements render server-authoritative progress", () => {
  const source = scriptBlocks.map(([, , block]) => block).join("\\n");
  assert.match(source, /\['skin','trail','absorb_effect','profile_frame'\]\.includes\(item\.item_type\)/);
  assert.match(source, /document\.querySelectorAll\('\[data-equip\]'\)/);
  assert.match(source, /Array\.isArray\(p\.achievements\)/);
  assert.match(source, /item\.unlocked===true/);
  assert.match(source, /p\.round_stats/);
  assert.doesNotMatch(source, /const milestones=\[\{name:'Перші кроки'/);
});

test("VOID exposes Telegram Stars cosmetic checkout and purchase restoration", () => {
  assert.match(html, /id="restoreStars"/);
  assert.match(html, /Косметику можна придбати за золото або Telegram Stars/);
  const source = scriptBlocks.map(([, , block]) => block).join("\\n");
  assert.match(source, /data-stars/);
  assert.match(source, /async function purchaseWithStars/);
  assert.match(source, /API_BASE\+'\/game\/stars\/invoice'/);
  assert.match(source, /tg\.openInvoice/);
  assert.match(source, /status==='paid'/);
  assert.match(source, /async function restoreStarsPurchases/);
  assert.match(source, /\/game\/stars\/restore/);
});

test("arena HUD displays authoritative dash stamina and documents its recovery", () => {
  assert.match(html, /id="boostHud">РИВОК 100%/);
  assert.match(html, /Ривок витрачає заряд і відновлюється після відпускання/);
  const source = scriptBlocks.map(([, , block]) => block).join("\\n");
  assert.match(source, /function updateBoostHud\(value\)/);
  assert.match(source, /updateBoostHud\(data\.self\?\.boost_energy\)/);
  assert.match(source, /updateBoostHud\(mine\.boost_energy\)/);
  assert.match(source, /classList\.toggle\('depleted'/);
});

test("VOID workshop exposes resource crafting and calls the authenticated craft endpoint", () => {
  assert.match(html, /id="craftingList"/);
  assert.match(html, /МАЙСТЕРНЯ РЕСУРСІВ/);
  assert.match(html, /Ресурси надходять після завершення раундів/);
  const source = scriptBlocks.map(([, , block]) => block).join("\\n");
  assert.match(source, /d\.crafting\|\|\[\]/);
  assert.match(source, /async function craftItem\(recipeId\)/);
  assert.match(source, /API_BASE\+'\/game\/craft'/);
  assert.match(source, /data-craft/);
});

test("round completion shows server rank, match statistics and currency/resource rewards", () => {
  assert.match(html, /id="roundResultRank"/);
  assert.match(html, /id="roundResultStats"/);
  assert.match(html, /id="roundResultReward"/);
  const source = scriptBlocks.map(([, , block]) => block).join("\\n");
  assert.match(source, /function renderRoundResult\(result\)/);
  assert.match(source, /data\.type==='round_result'/);
  assert.match(source, /data\.type==='round_reward_settled'/);
  assert.match(source, /data\.resource_reward/);
  assert.match(source, /result\.reward_pending/);
  assert.match(source, /result\.already_claimed&&!reward/);
  assert.match(source, /already_claimed:data\.already_claimed===true/);
  assert.match(source, /renderRoundResult\(lastRoundResult\)/);
  assert.match(source, /loadPlayerProfile\(\);loadEconomy\(\);gameOn=false/);
});

test("control guide explains the in-match booster tray and next-round mass bonus", () => {
  assert.match(html, /Telegram: кнопка БУСТЕРИ відкриває швидке використання предметів; \+маса діє з наступного раунду/);
});

test("all owned boosters can be activated from the live match without leaving the room", () => {
  assert.match(html, /id="gameBoosterToggle"/);
  assert.match(html, /id="gameBoosterPanel"/);
  const source = scriptBlocks.map(([, , block]) => block).join("\\n");
  assert.match(source, /function renderGameBoosterTray\(items,catalog\)/);
  assert.match(source, /item\.item_type==='booster'&&Number\(item\.quantity\)>0/);
  assert.match(source, /button\.dataset\.gameActivate=item\.item_id/);
  assert.match(source, /button\.addEventListener\('click',\(\)=>activateBooster\(item\.item_id\)\)/);
  assert.match(source, /\$\('#gameBoosterToggle'\)\.onclick/);
  assert.match(source, /\$\('#gameBoosterToggle'\)\.hidden=!tg\?\.initData/);
  assert.match(source, /if\(tg\?\.initData\)loadEconomy\(\)/);
  assert.match(source, /type:'sync_boosters'/);
  assert.match(source, /API_BASE\+'\/game\/activate'/);
});

test("booster activation waits beyond the server sync throttle and cancels pending sync on exit", () => {
  const source = scriptBlocks.map(([, , block]) => block).join("\\n");
  assert.match(source, /function queueBoosterSync\(\)/);
  assert.match(source, /setTimeout\(\(\)=>\{boosterSyncTimer=null;if\(roomSocket\?\.readyState===WebSocket\.OPEN\)roomSocket\.send\(JSON\.stringify\(\{type:'sync_boosters'\}\)\);\},1050\)/);
  assert.match(source, /if\(boosterSyncTimer\)clearTimeout\(boosterSyncTimer\)/);
  assert.match(source, /queueBoosterSync\(\);await loadEconomy\(\)/);
  assert.match(source, /clearTimeout\(boosterSyncTimer\);boosterSyncTimer=null/);
});

test("in-match booster buttons expose accessible labels and prevent duplicate activation taps", () => {
  const source = scriptBlocks.map(([, , block]) => block).join("\\n");
  assert.match(source, /button\.setAttribute\('aria-label',String\(product\?\.name\|\|item\.item_id\)\+' · кількість '\+Number\(item\.quantity\)\)/);
  assert.match(source, /const button=Array\.from\(document\.querySelectorAll\('\[data-game-activate\]'\)\)\.find/);
  assert.match(source, /if\(button\)button\.disabled=true/);
  assert.match(source, /if\(button\)button\.disabled=false/);
});

test("live round standings rank the top five players and safely mark the current pilot", () => {
  assert.match(html, /id="liveStandings"/);
  const source = scriptBlocks.map(([, , block]) => block).join("\\n");
  assert.match(source, /function updateLiveStandings\(players=\[\]\)/);
  assert.match(source, /\.sort\(\(a,b\)=>b\.mass-a\.mass\)\.slice\(0,5\)/);
  assert.match(source, /String\(p\.id\)===String\(player\.id\)/);
  assert.match(source, /name\.textContent=item\.name/);
  assert.match(source, /updateLiveStandings\(data\.players\|\|\[\]\)/);
  assert.match(html, /\.standing-row\.self/);
});

test("event banner moves live standings down to avoid mobile HUD overlap", () => {
  const source = scriptBlocks.map(([, , block]) => block).join("\\n");
  assert.match(source, /standings\)standings\.style\.top='calc\(140px \+ env\(safe-area-inset-top\)\)'/);
  assert.match(source, /standings\)standings\.style\.top='calc\(184px \+ env\(safe-area-inset-top\)\)'/);
});

test("desktop keyboard supports movement, split, mass ejection and dash without hijacking text inputs", () => {
  const source = scriptBlocks.map(([, , block]) => block).join("\\n");
  assert.match(source, /keyboardAim=\{active:false,dx:0,dy:0\}/);
  assert.match(source, /heldKeys\.has\('arrowright'\)/);
  assert.match(source, /heldKeys\.has\('arrowup'\)/);
  assert.match(source, /if\(e\.code==='Space'\).*splitCells\(\)/);
  assert.match(source, /if\(key==='w'\).*ejectMass\(\)/);
  assert.match(source, /if\(key==='shift'\)\{e\.preventDefault\(\);boost=true;\}/);
  assert.match(source, /function keyboardTarget\(e\)/);
  assert.match(source, /boosterHotkeys=Object\.freeze\(\{a:'boost_5m',s:'mass_kit',d:'pellet_magnet',f:'eject_efficiency',g:'respawn_reserve'\}\)/);
  assert.match(source, /boosterHotkeys\[key\].*!e\.repeat&&tg\?\.initData/);
  assert.match(html, /A\/S\/D\/F\/G — п’ять бустерів/);
  assert.match(html, /Space — розділити · W — викинути масу · Shift — утримувати ривок\. A\/S\/D\/F\/G — п’ять бустерів/);
});

test("live booster HUD confirms queued next-round mass bonus", () => {
  const source = scriptBlocks.map(([, , block]) => block).join("\\n");
  assert.match(source, /const queuedMass=Math\.max\(0,Math\.min\(90,Number\(source\.next_round_mass\)\|\|0\)\)/);
  assert.match(source, /СТАРТ НАСТУПНОГО РАУНДУ \+'\+queuedMass/);
  assert.match(source, /hud\.hidden=effects\.length===0&&queuedMass===0/);
});

test("arena HUD shows live speed, magnet and eject booster timers", () => {
  assert.match(html, /id="activeEffectsHud"/);
  const source = scriptBlocks.map(([, , block]) => block).join("\\n");
  assert.match(source, /function updateActiveEffectsHud\(source=\{\}\)/);
  assert.match(source, /source\.speed_boost_until/);
  assert.match(source, /source\.pellet_magnet_until/);
  assert.match(source, /source\.eject_efficiency_until/);
  assert.match(source, /data\.type==='booster_state'/);
  assert.match(source, /updateActiveEffectsHud\(mine\)/);
});

test("arena events are announced and their hazards are visible in the game world", () => {
  assert.match(html, /id="arenaEventHud"/);
  const source = scriptBlocks.map(([, , block]) => block).join("\\n");
  assert.match(source, /function updateArenaEventHud\(event\)/);
  assert.match(source, /updateArenaEventHud\(data\.arena_event\)/);
  assert.match(source, /function drawArenaEventMarkers\(\)/);
  assert.match(source, /event\.type==='gravity_anomaly'/);
  assert.match(source, /event\.type==='meteor_shower'/);
  assert.match(source, /event\.type==='hunter'/);
  assert.match(source, /function drawDarknessOverlay\(\)/);
  assert.match(source, /arenaEvent\?\.type!=='space_darkness'/);
  assert.match(source, /const darkness=arenaEvent\?\.type==='space_darkness'/);
  assert.match(source, /Math\.hypot\(v\.x-player\.x,v\.y-player\.y\)<=visibility/);
});

test("mobile joystick floats on first lower-left touch and stops immediately on release", () => {
  const source = scriptBlocks.map(([, , block]) => block).join("\\n");
  assert.match(source, /function spawnDynamicJoystick/);
  assert.match(source, /e\.clientX>innerWidth\*\.25/);
  assert.match(source, /e\.clientY<innerHeight\*\.5/);
  assert.match(source, /joy\.classList\.add\('visible'\)/);
  assert.match(source, /joy\.classList\.remove\('visible'\)/);
  assert.match(source, /joystick\.dx=0;joystick\.dy=0/);
  assert.match(html, /\.joystick\.visible/);
  assert.match(html, /\.joystick\{opacity:1;visibility:visible;pointer-events:auto/);
  assert.match(html, /touch-action:none/);
});


test("game requests fullscreen when supported and blocks refresh gestures without intercepting OS edges", () => {
  const source = scriptBlocks.map(([, , block]) => block).join("\\n");
  assert.match(source, /function requestGameFullscreen/);
  assert.match(source, /requestFullscreen/);
  assert.match(source, /function exitGameFullscreen/);
  assert.match(source, /requestGameFullscreen\(\);/);
  assert.match(source, /document\.addEventListener\('touchmove'/);
  assert.match(source, /touches\.some\(isSystemEdgeTouch\)/);
  assert.match(source, /if\(!gameOn\)return/);
  assert.match(source, /document\.addEventListener\('visibilitychange'/);
});


test("VOID client retries dropped multiplayer sessions with bounded backoff and explicit leave", () => {
  const source = scriptBlocks.map(([, , block]) => block).join("\\n");
  assert.match(source, /function scheduleReconnect/);
  assert.match(source, /reconnectAttempts>=5/);
  assert.match(source, /\[1000,2000,4000,8000,16000\]/);
  assert.match(source, /connectMultiplayer\(currentGuestMode,true\)/);
  assert.match(source, /type:'leave'/);
  assert.match(source, /data\.reconnected/);
  assert.match(source, /if\(userExit\)return/);
});


test("Mobile gameplay has visible instructions and direct touch-to-move fallback", () => {
  const source = scriptBlocks.map(([, , block]) => block).join("\n");
  assert.match(html, /class="control-guide"/);
  assert.match(html, /тримай палець на лівому нижньому джойстику або торкнись поля в напрямку руху/);
  assert.match(source, /touchAim=\{active:false,pointerId:null,dx:0,dy:0\}/);
  assert.match(source, /function updateTouchAim\(e\)/);
  assert.match(source, /touchAim\.active=true/);
  assert.match(source, /touchAim\.active\?touchAim\.dx/);
  assert.match(source, /function releaseTouchAim\(e\)/);
  assert.match(source, /releaseTouchAim\(e\)/);
});

test("touch devices never reuse stale mouse aim and game canvas is opaque", () => {
  const source = scriptBlocks.map(([, , block]) => block).join("\\n");
  assert.match(source, /mouseAimEnabled=window\.matchMedia/);
  assert.match(source, /if\(!mouseAimEnabled&&e\.pointerType!=='mouse'\)return/);
  assert.match(source, /mouseAimEnabled\?mouse\.x:0/);
  assert.match(source, /mouseAimEnabled\?mouse\.y:0/);
  assert.match(source, /ctx\.fillStyle='#050d1d'/);
  assert.doesNotMatch(source, /rgba\(5,13,29,\.7\)/);
});

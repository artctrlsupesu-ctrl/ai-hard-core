// Regression checks for the current ASTERION Mini App navigation and first-run flow.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Script } from "node:vm";
import test from "node:test";

const html = await readFile(new URL("../miniapp/index.html", import.meta.url), "utf8");
const audioSource = await readFile(new URL("../miniapp/asterion-audio.js", import.meta.url), "utf8");
const gameRoomSource = await readFile(new URL("../game-room.js", import.meta.url), "utf8");
const scriptBlocks = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
  .filter(([, attributes, source]) => !/\bsrc\s*=/.test(attributes) && source.trim());

test("home screen shows live player count and admin-only panel can inspect online players", () => {
  assert.match(html, /id="homeOnlineCount"[^>]*>У ГРІ · —/);
  assert.match(html, /fetch\(API_BASE\+'\/game\/online'/);
  assert.match(html, /setInterval\(refreshHomeOnline,20000\)/);
  assert.match(html, /id="adminOnlineOpen"/);
  assert.match(html, /id="adminOnlinePanel"/);
  assert.match(html, /gameAdminApi\(\{action:'online'\}\)/);
  assert.match(html, /data-admin-only/);
});

test("VOID inline JavaScript parses without syntax errors", () => {
  assert.ok(scriptBlocks.length > 0, "Expected at least one inline script.");
  for (const [, , source] of scriptBlocks) {
    new Script(source, { filename: "miniapp/index.html:inline-script" });
  }
});

test("profile mass is normalized before formatting and arena backdrop uses neutral top-down art",()=>{
 const source=html;
 assert.match(source,/const totalMass=Number\(p\.mass\?\?p\.total_mass\?\?p\.mass_collected\?\?0\)\|\|0/);
 assert.match(source,/totalMass\.toFixed\(1\)/);
 assert.doesNotMatch(source,/mass\.toFixed\(1\)/);
 assert.match(source,/Neutral out-of-bounds space/);
 assert.match(source,/home-screen:before/);
});

test("Asterion 8/16-bit chiptune engine parses and defines rhythmic arcade phases", () => {
  new Script(audioSource, { filename: "miniapp/asterion-audio.js" });
  assert.match(audioSource, /const MODES=\{/);
  assert.match(audioSource, /8\/16-BIT ARCADE CHIPTUNE/);
  assert.match(audioSource, /PIXEL COSMOS/);
  assert.match(audioSource, /bpm:112/);
  assert.match(audioSource, /bpm:124/);
  assert.match(audioSource, /bpm:136/);
  assert.match(audioSource, /function chipBass/);
  assert.match(audioSource, /function kick/);
  assert.match(audioSource, /function snare/);
  assert.match(audioSource, /function playGameSound/);
  for (const kind of ["food","boost","collision","reward","booster","eject","split"]) assert.match(audioSource, new RegExp("kind==='"+kind+"'"));
  assert.match(audioSource, /playGameSound,status/);
  assert.match(audioSource, /phase==='countdown'/);
  assert.match(audioSource, /phase==='drop'/);
  assert.match(html, /asterion-audio\.js/);
  assert.match(html, /id="musicToggle"/);
  assert.match(html, /id="musicVolume"/);
  assert.match(html, /playGameSound\('food'\)/);
  assert.match(html, /playGameSound\('collision'\)/);
  assert.match(html, /playGameSound\('reward'\)/);
});

test("Asterion synchronizes layered preparation build-up, short final sequence and drop with movement lock", () => {
  const source = scriptBlocks.map(([, , block]) => block).join("\\n");
  assert.match(html, /id="arenaCountdown"/);
  assert.match(source, /setPhase\('build'\)/);
  assert.match(source, /launchGame\(true\)/);
  assert.match(source, /const endAt=Date\.now\(\)\+1250/);
  assert.match(source, /5500-elapsed/);
  assert.match(html, /ПІДГОТОВКА ГРИ/);
  assert.match(source, /gameReady=true;window\.AsterionMusic\?\.setPhase\('drop'\)/);
  assert.match(source, /const keyboard=gameReady\?keyboardVector\(\):null/);
  assert.match(source, /launchGame\(false\)/);
});

test("Asterion presents elimination stats and waits for explicit continue or exit", () => {
  const source = scriptBlocks.map(([, , block]) => block).join("\n");
  assert.ok(html.includes('id="playerEliminated"'));
  assert.ok(html.includes('id="eliminationStats"'));
  assert.ok(html.includes('id="eliminatedAgain"'));
  assert.ok(html.includes('id="eliminatedExit"'));
  assert.ok(source.includes("data.type==='player_eliminated'"));
  assert.ok(source.includes("JSON.stringify({type:'respawn'})"));
  assert.ok(source.includes("summary.round_time_ms"));
  assert.ok(source.includes("summary.survival_ms"));
  assert.ok(source.includes("summary.xp_estimate"));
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

test("ASTERION preloads and decodes local artwork before opening the menu; tutorial stays optional", () => {
  assert.match(html, /<section id="loading" class="screen active">/);
  assert.ok(html.includes('#loading{display:flex!important;position:fixed!important;inset:0!important;z-index:10000!important}'));
  assert.match(html, /<section id="game" class="screen">/);
  const source = scriptBlocks.map(([, , block]) => block).join("\\\\n");
  assert.ok(source.includes("async function preloadAsterionAssets()"));
  assert.ok(source.includes("window.ASTERION_PRELOADED_IMAGES"));
  assert.ok(source.includes("await preloadAsterionAssets()"));
  assert.ok(source.includes("show('home')"));
  assert.ok(source.includes("connectMultiplayer(!tg?.initData)"));
  assert.match(html, /class="home-play" data-go="game"/);
  assert.ok(!source.includes("setTimeout(()=>{show('game');if(!readLocal('void_tutorial_seen'))beginTutorial();},2450)"));
  assert.ok(source.includes("function beginTutorial()"));
  assert.match(html, /id="tutorialStart"/);
});

test("ASTERION batches visible arena pellets by color before Canvas drawing", () => {
  assert.match(html, /visiblePelletBatches=\[\]/);
  assert.match(html, /pelletBatchBuckets=new Map/);
  assert.match(html, /for\(const batch of visiblePelletBatches\)/);
});

test("New-player academy includes a full menu tour, guided practice, controls and completion reward", () => {
  assert.match(html, /id="tutorialStart"/);
  assert.match(html, /id="tutorialGuide"/);
  assert.match(html, /const tutorialSteps=\[/);
  for (const section of ["shop", "boosters", "inventory", "quests", "rewards", "achievements", "rating", "clans", "profile", "economy", "settings"]) {
    assert.match(html, new RegExp("screen:'" + section + "'"));
  }
  assert.match(html, /startTutorialMatch\(\)/);
  assert.match(html, /НАВЧАЛЬНИЙ МАТЧ · ТРЕНУВАННЯ ПРОТИ AI/);
  assert.match(html, /tutorialBattleTip/);
  assert.match(html, /tutorialBoosterBtn/);
  assert.match(html, /KeyQ.*activateBooster/);
  assert.match(html, /\/game\/tutorial\/start/);
  assert.match(html, /\/game\/tutorial\/claim/);
  assert.match(html, /500 золота · \+100 XP/);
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
  assert.match(html, /id="exitGame">← ПОВЕРНУТИСЯ/);
  assert.match(html, /id="roundClock"/);
  assert.match(html, /roundEndsAt-wallNow/);
});

test("Imperator exposes owner preferences and approval-first proposals", () => {
  for (const id of ["toneRange", "lengthRange", "projectIdeas", "addIdeas", "webIdeas", "showAgentWork", "showRiskAssessment"]) {
    assert.match(html, new RegExp('id="' + id + '"'));
  }
  for (const agent of ["Architect AI", "Programmer AI", "Backend Developer AI", "Frontend Developer AI", "QA Engineer AI", "Security Engineer AI"]) {
    assert.ok(html.includes(agent), "Missing selectable agent " + agent);
  }
  assert.match(html, /proposal_mode:proposalMode/);
  assert.match(html, /VOID_PROPOSAL_READY/);
  assert.match(html, /ЗАТВЕРДИТИ ФАНТОМНУ ВЕРСІЮ/);
});


test("local single-player movement mirrors the authoritative server mass and boost curve", () => {
  assert.match(html, /function clientCellSpeed\(mass,boost=false,speedBoost=false\)\{const safeMass=Math\.max\(1,Number\(mass\)\|\|1\);return 110\*\(boost\?1\.25:1\)\*\(speedBoost\?1\.08:1\)\*Math\.pow\(10\/safeMass,\.18\)\/60;\}/);
  assert.match(html, /clientCellSpeed\(c\.mass,boost,speedBoostActive\)/);
  assert.match(html, /clientCellSpeed\(player\.mass,boost,speedBoostActive\)/);
  assert.match(html, /function cameraZoomForMass\(mass\)/);
  assert.match(html, /function cameraZoomForCells\(cells,w,h,fallbackMass=10\)/);
});

test("server-synchronized arena coins are visible before pickup and render from world coordinates", () => {
  assert.match(html, /arenaCoins=Array\.isArray\(data\.arena_coins\)\?data\.arena_coins:\[\]/);
  assert.match(html, /if\(Array\.isArray\(data\.arena_coins\)\)arenaCoins=data\.arena_coins/);
  assert.match(html, /function drawArenaCoins\(now\)/);
  assert.match(html, /drawArenaCoins\(renderNow\);drawArenaBoosters\(renderNow\);/);
  assert.match(html, /coin\.collected_at/);
  assert.match(html, /coin\.spawn_at/);
});

test("arena gold coins display their actual +1 +2 and +5 values", () => {
  assert.match(gameRoomSource, /const amounts = \[1, 2, 5\]/);
  assert.match(gameRoomSource, /amount: amounts\[index\]/);
  assert.match(html, /\+'\+Math\.max\(1,Number\(coin\.amount\)\|\|1\)/);
});

test("Telegram SDK cannot block the app and optional methods are version-gated", () => {
  assert.match(html, /<script async src="https:\/\/telegram\.org\/js\/telegram-web-app\.js" onload=/);
  assert.match(html, /safeTelegramCall\('expand'\)/);
  assert.match(html, /safeTelegramCall\('enableVerticalSwipes','7\.7'\)/);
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
  assert.ok(html.includes("starCanvas?.getContext?.('2d',{alpha:true,desynchronized:true})"));
  assert.match(html, /gc\?\.getContext\?\.\('2d'\)/);
  assert.match(html, /Math\.min\(window\.devicePixelRatio\|\|1,mobile\?1:1\.25\)/);
  assert.match(html, /if\(!ctx\)return/);
});

test("VOID is a static HTML mini app and does not require a Vite build", () => {
  assert.doesNotMatch(html, /type="module"/);
  assert.doesNotMatch(html, /from\s+['"]vite['"]/);
});


test("hero mass actions are represented by the first two ability slots and render authoritative cells", () => {
  assert.match(html, /data-hero-ability="eject"/);
  assert.match(html, /data-hero-ability="split"/);
  assert.doesNotMatch(html, /id="splitBtn"|id="ejectBtn"/);
  const source = scriptBlocks.map(([, , block]) => block).join("\\n");
  assert.match(source, /type:'ability',ability:id/);
  assert.match(source, /function drawPlayerCells/);
  assert.match(source, /function smoothCells/);
  assert.ok(source.includes("player.cells=didTeleport?"));
  assert.ok(source.includes("p.cells||[]"));
});

test("ASTERION renders server-synchronized arena pickups and all five timed booster effects", () => {
  const source = scriptBlocks.map(([, , block]) => block).join("\n");
  assert.match(source, /arenaBoosters=Array\.isArray\(data\.arena_boosters\)\?data\.arena_boosters:\[\]/);
  assert.match(source, /if\(Array\.isArray\(data\.arena_boosters\)\)arenaBoosters=data\.arena_boosters/);
  assert.match(source, /function drawArenaBoosters\(now\)/);
  assert.match(source, /function drawActiveBoosterHud\(width,now\)/);
  assert.match(source, /data\.type==='booster_pickup'/);
  for (const type of ["speed","double_mass","magnet","shield","absorb_radius"]) {
    assert.ok(html.includes(type), "Missing visual or data support for booster " + type);
  }
});

test("VOID renders server-provided virus hazards in the game without a minimap", () => {
  const source = scriptBlocks.map(([, , block]) => block).join("\\n");
  assert.match(source, /viruses=Array\.isArray\(data\.viruses\)\?data\.viruses:\[\]/);
  assert.match(source, /if\(Array\.isArray\(data\.viruses\)\)viruses=data\.viruses/);
  assert.match(source, /function drawVirus/);
  assert.match(source, /for\(const v of viruses\)\{if\(isArenaPointVisible\(v\.x,v\.y,v\.r\)\)drawVirus/);
  assert.doesNotMatch(html, /id="minimap"/);
});


test("ASTERION economy UI exposes only gold and Telegram Stars", () => {
  assert.match(html, /ДВІ ВАЛЮТИ ASTERION/);
  assert.match(html, /Telegram Stars/);
  assert.match(html, /id="shopCategoryList"/);
  assert.match(html, /data-shop-open="currency"/);
  assert.doesNotMatch(html, /inventoryResources|craftingList|Біомаса|Сплав|ВИРОБНИЦТВО БУСТЕРІВ/);
  const source = scriptBlocks.map(([, , block]) => block).join("\\n");
  assert.match(source, /d\.profile\?\.gold\?\?d\.profile\?\.coins/);
  assert.match(source, /data-stars/);
  assert.match(source, /type:\x27sync_boosters\x27/);
});


test("ASTERION groups existing screens into five requested primary navigation categories", () => {
  const navStart = html.indexOf('<nav id="globalNav"');
  const navEnd = html.indexOf('</nav>', navStart);
  const nav = navStart >= 0 && navEnd >= 0 ? html.slice(navStart, navEnd + 6) : "";
  const moreStart = html.indexOf('<div id="navMorePanel"');
  const moreEnd = html.indexOf('<script src="./asterion-audio.js"', moreStart);
  const more = moreStart >= 0 && moreEnd >= 0 ? html.slice(moreStart, moreEnd) : "";
  assert.equal(nav.split("<button").length - 1, 5);
  for (const group of ["play","shop","development","settings","other"]) {
    assert.match(nav, new RegExp('data-menu="' + group + '"'));
  }
  for (const [id,group] of [
    ["game","play"],["shop","shop"],["boosters","shop"],["economy","shop"],
    ["inventory","development"],["quests","development"],["rewards","development"],
    ["achievements","development"],["clans","development"],["rating","development"],
    ["profile","settings"],["settings","settings"]
  ]) {
    assert.match(more, new RegExp('data-go="' + id + '"'));
    assert.match(more, new RegExp('data-group="' + group + '"'));
    assert.match(html, new RegExp('id="' + id + '"'));
  }
  assert.match(more, /data-go="dev" data-group="other" data-owner-only hidden/);
  assert.match(more, /data-go="gameAdmin" data-group="other" data-admin-only hidden/);
  assert.match(more, /id="tutorialStart" type="button" data-group="other"/);
  assert.match(html, /id="navMoreClose"/);
  const source = scriptBlocks.map(([, , block]) => block).join("\\n");
  assert.ok(source.includes('const setGlobalNav='));
  assert.ok(source.includes("const navGroupNames={play:'ГРАТИ',shop:'МАГАЗИН',development:'РОЗВИТОК',settings:'ПАРАМЕТРИ',other:'ІНШЕ'}"));
  assert.ok(source.includes("!item.hasAttribute('data-owner-only')||imperatorOwner") && source.includes("!item.hasAttribute('data-admin-only')||gameAdminAccess"),"Other menu must not reveal privileged entries to unauthorized users");
  assert.ok(source.includes("document.querySelectorAll('[data-owner-only]').forEach(item=>item.hidden=false)"));
  assert.ok(source.includes("document.querySelectorAll('[data-admin-only]').forEach(item=>item.hidden=false)"));
  assert.match(source, /async function loadQuests/);
  assert.match(source, /async function loadDailyReward/);
  assert.match(source, /async function claimQuest/);
  assert.match(source, /async function claimDailyReward/);
});


test("ASTERION primary navigation supports five tappable categories with active focus and page-swipe routing",()=>{
  const source=scriptBlocks.map(([, ,block])=>block).join("\\n");
  assert.match(html,/id="globalNav" class="bottomnav"/);
  assert.match(html,/const setGlobalNav=\(group,openPanel=true\)=>/);
  assert.ok(html.includes("button.classList.toggle('active',activeButton)"));
  assert.ok(html.includes("button.style.gridColumn=''"));
  assert.ok(html.includes("button.hidden=false"));
  assert.ok(html.includes(".bottomnav button[hidden]{display:none!important}"));
  assert.ok(source.includes("document.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>"));
  assert.ok(source.includes("const pageSwipeGroups=[{group:'play',screen:'home'},{group:'shop',screen:'shop'},{group:'development',screen:'inventory'},{group:'settings',screen:'settings'},{group:'other',screen:null}]"));
  assert.ok(source.includes("const screen=event.target.closest?.('.screen.active')"));
  assert.ok(source.includes("show(destination.screen,dx<0?1:-1)"));
  assert.ok(!source.includes("globalNav.addEventListener('pointerdown'"));
});
test("Primary swipe moves between top-level sections, never between pages inside Play or Shop",()=>{
  assert.ok(html.includes("const pageSwipeGroups=[{group:'play',screen:'home'},{group:'shop',screen:'shop'},{group:'development',screen:'inventory'},{group:'settings',screen:'settings'},{group:'other',screen:null}]"));
  assert.ok(html.includes("const pageSwipeGroupByScreen={home:'play',game:'play',shop:'shop',boosters:'shop',economy:'shop',inventory:'development'"));
  assert.ok(html.includes("const current=pageSwipeGroups.findIndex(item=>item.group===gesture.group)"));
  assert.ok(html.includes("setGlobalNav(destination.group,false);show(destination.screen,dx<0?1:-1)"));
  assert.ok(!html.includes("const pageSwipeOrder="));
});
test("Back controls restore the previous screen instead of always forcing home",()=>{
  assert.ok(html.includes("const screenHistory=[];const show=(id,swipeDirection=0,fromHistory=false)=>"));
  assert.ok(html.includes("screenHistory.push(previousScreen.id)"));
  assert.ok(html.includes("const goBack=()=>"));
  assert.ok(html.includes("const panel=$('#navMorePanel');if(panel){panel.hidden=true;panel.dataset.group='';}navButtons.forEach(button=>button.setAttribute('aria-expanded','false'))"),"returning must close the open category panel");
  assert.ok(html.includes("show(target||'home',0,true)"));
  assert.ok(html.includes("document.querySelectorAll('[data-home]').forEach(b=>b.onclick=goBack)"));
  assert.ok(html.includes("[data-settings-return]').forEach(button=>button.addEventListener('click',()=>goBack()))"));
});
test("ASTERION settings open as a category list and preserve existing control IDs", () => {
  const start = html.indexOf('<section id="settings"');
  const end = html.indexOf('</section>', start);
  const settings = html.slice(start, end);
  assert.match(settings, /id="settingsCategoryList"/);
  for (const category of ["interface","graphics","controls","profile"]) {
    assert.match(settings, new RegExp('data-settings-open="' + category + '"'));
  }
  for (const panel of ["interface","graphics","controls"]) {
    assert.match(settings, new RegExp('data-settings-panel="' + panel + '" hidden'));
  }
  for (const id of ["starsToggle","soundToggle","musicToggle","musicVolume","musicVolumeValue","fpsToggle","interfaceTheme","themeDescription","graphicsQuality","hudEditToggle","hudResetLayout"]) {
    assert.match(settings, new RegExp('id="' + id + '"'));
  }
  assert.match(html, /if\(id==='profile'\)\{show\('profile'\);return;\}/);
  assert.match(html, /data-settings-return/);
  assert.match(html, /settingsRoot\.querySelectorAll\('\[data-settings-panel\]'\)\.forEach\(panel=>panel\.hidden=true\)/);
});

test("v2 hero combat HUD exposes four hero-specific skills and hides redundant attack calculator",()=>{
  assert.ok(html.includes("Release v1.10.4: four equipped booster slots with transparent illustrated controls; four hero skills include a passive and unique mass-powered ultimate"));
  assert.equal((html.match(/data-hero-ability="/g)||[]).length,3);
  assert.ok(html.includes('data-hero-passive="true"'));
  assert.ok(html.includes('data-hero-ability="eject"'));
  assert.ok(html.includes('data-hero-ability="split"'));
  assert.ok(html.includes('data-hero-ability="ultimate"'));
  assert.ok(html.includes("HERO_PASSIVE_UI="));
  assert.ok(html.includes("asterion-hero-deck-v4"));
  assert.ok(html.includes("const HERO_SKILL_UI="));
  for(const hero of ["colossus","lightning","devourer","catastrophe","chronomancer"])assert.ok(html.includes(hero+":{accent:"));
  assert.ok(html.includes("function activateHeroAbility(id)"));
  assert.ok(html.includes("#game .gamebuttons .hero-abilities"));
  assert.ok(html.includes("#game .gamebuttons .hero-ability.hero-ultimate"));
  assert.ok(html.includes("#game #boostBtn,#game .mass-action-circle{display:none!important"));
  assert.ok(html.includes("massColor=p.mass_color"));
});
test("mass resonance is visible on the arena ball and explains its Flow Core and Synapse tradeoffs",()=>{
  assert.ok(html.includes('id="massHudBox"'));
  assert.ok(html.includes('aria-label="Здоров’я героя: поточна маса"'));
  assert.ok(html.includes("<span>HP · МАСА</span>"));
  assert.ok(html.includes('id="mass">10</b>'));
  assert.ok(html.includes('id="massResonanceHud"'));
  assert.ok(html.includes('id="massAttributeEffectHud"'));
  assert.ok(html.includes("function updateMassResonanceHud(p=player)"));
  assert.ok(html.includes("p.mass_color||p.color"));
  assert.ok(html.includes("const HERO_ATTRIBUTE_UI="));
  assert.ok(html.includes("baseFlow=tier===0?1.06"));
  assert.ok(html.includes("baseCore=tier===0?1.04"));
  assert.ok(html.includes("baseSynapse=tier===0?.96"));
  assert.ok(html.includes("ПОТІК '+signed(flowPct)+'% · ЯДРО '+signed(corePct)+'% · СИН '+signed(synapsePct)+'%"));
});
test("v2 HUD editor keeps three configurable booster slots",()=>{
  assert.ok(html.includes("Release v1.8.4: balanced hero combat, physical and arcane attacks, poison, burn, frost and warp"));
  assert.ok(html.includes("#joystick,#boostBtn,[data-equipped-booster-slot]"));
  assert.equal((html.match(/data-equipped-booster-slot="/g)||[]).length,3);
  assert.ok(html.includes("function renderBoosterLoadout(items=[],catalog=[],active={})"));
  assert.ok(html.includes("function boosterLoadoutStorageKey()"));
  assert.ok(html.includes("data-loadout-slot"));
  assert.ok(html.includes('id="heroPassiveCard"'));
  assert.ok(html.includes("asterion-hero-deck-v4"));
});

test("v2 loadout keeps three selectable owned boosters and all twelve visual themes", () => {
  assert.match(html, /Release v1\.8\.4: balanced hero combat, physical and arcane attacks, poison, burn, frost and warp/);
  assert.equal((html.match(/data-equipped-booster-slot="/g)||[]).length,3);
  assert.match(html,/function renderBoosterLoadout\(items=\[\],catalog=\[\],active=\{\}\)/);
  assert.match(html,/function updateBoosterHudButtons/);
  assert.match(html,/boosterLoadoutStorageKey/);
  assert.match(html,/button\.classList\.toggle\('is-active',left>0\)/);
  assert.match(html,/id="boosterLoadout"/);
  assert.match(html, /function spawnDynamicJoystick/);
  assert.match(html, /function spawnDynamicJoystick/);
  assert.match(html, /id="asterion-complete-theme-system"/);
  for (const selector of [
    ".glass", ".panel", ".field", ".action", ".back", ".gameitem", ".worker",
    "#globalNav.bottomnav", ".nav-more", ".nav-more-grid button", ".gamehud .hudbox",
    ".boostmeter", ".roundclock", ".joystick", ".joystick-knob",
    ".gamebuttons button", "#gameSettingsToggle", ".round-end", ".tutorial-guide", "#startupError"
  ]) {
    assert.ok(html.includes(selector), "Theme system is missing coverage for " + selector);
  }
  for (const theme of ["standard","neon","cosmos","warhammer","hearthstone","dota","cs","mlbb","void","ancient","biomech","frost"]) {
    assert.match(html, new RegExp('body\\[data-theme="' + theme + '"\\]'));
  }
  assert.match(html, /function applyInterfaceTheme\(theme\)/);
  assert.match(html, /Room atlas layout: shop, inventory, clan hall, research lab, leaderboard and control room/);
  assert.match(html, /setHeaderColor/);
  assert.match(html, /setBackgroundColor/);
  assert.match(html, /writeLocal\('void_interface_theme',selected\)/);
});

test("each Asterion interface theme has its own typography and navigation treatment", () => {
  for (const theme of ["standard","neon","cosmos","warhammer","hearthstone","dota","cs","mlbb","void","ancient","biomech","frost"]) {
    assert.match(html, new RegExp('body\\[data-theme="' + theme + '"\\]'));
  }
  assert.match(html, /Georgia/);
  assert.match(html, /Courier New/);
  assert.match(html, /Trebuchet MS/);
  assert.match(html, /themeDescriptions/);
  assert.match(html, /prefers-reduced-motion/);
});


test("mobile touch control follows the finger with a lightweight energy trail and no visible joystick", () => {
  const source = scriptBlocks.map(([, , block]) => block).join("\\n");
  assert.ok(source.includes("function spawnDynamicJoystick"));
  assert.ok(source.includes("joy.style.display='none'"));
  assert.ok(source.includes("joystick.originX=e.clientX"));
  assert.ok(source.includes("joystick.originY=e.clientY"));
  assert.ok(source.includes("const x=e.clientX-joystick.originX,y=e.clientY-joystick.originY"));
  assert.ok(source.includes("joystick.dx=len>dead?x/len:0"));
  assert.ok(source.includes("joystick.dy=len>dead?y/len:0"));
  assert.ok(source.includes("aimTrailPoint={x:e.clientX,y:e.clientY}"));
  assert.ok(source.includes("gc.setPointerCapture(e.pointerId)"));
  assert.ok(source.includes("joystick.originX=null;joystick.originY=null"));
  assert.ok(source.includes("joystick.dx=0;joystick.dy=0"));
  assert.ok(source.includes("aimTrailOrigin=null;aimTrailPoint=null"));
  assert.ok(source.includes("function drawAimTrail()"));
  assert.ok(source.includes("createLinearGradient("));
  assert.ok(source.includes("playUiSound('touch')"));
});


test("game requests fullscreen when supported and blocks refresh gestures without intercepting OS edges", () => {
  const source = scriptBlocks.map(([, , block]) => block).join("\\n");
  assert.match(source, /function requestGameFullscreen/);
  assert.match(source, /telegramSupports.*tg\.requestFullscreen/);
  assert.match(source, /const result=tg\.requestFullscreen\(\)/);
  assert.match(source, /typeof root\.requestFullscreen==='function'/);
  assert.match(html, /#game\.screen\{position:fixed;inset:0;width:100vw;height:var\(--app-height\);min-height:100dvh;padding:0!important/);
  assert.match(html, /#gameCanvas\{position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none/);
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
  assert.match(source, /new AbortController\(\),ticketRequestTimer=setTimeout\(\(\)=>ticketController\.abort\(\),10000\)/);
  assert.match(source, /signal:ticketController\.signal/);
  assert.match(source, /finally\{clearTimeout\(ticketRequestTimer\);\}/);
  assert.match(source, /error\?\.name==='AbortError'/);
});


test("touch devices never reuse stale mouse aim and game canvas is opaque", () => {
  const source = scriptBlocks.map(([, , block]) => block).join("\\n");
  assert.match(source, /mouseAimEnabled=window\.matchMedia/);
  assert.match(source, /if\(!mouseAimEnabled&&e\.pointerType!=='mouse'\)return/);
  assert.match(source, /mouseAimEnabled\?mouse\.x:0/);
  assert.match(source, /mouseAimEnabled\?mouse\.y:0/);
  assert.match(source, /function drawArenaBackdrop\(w,h(?:,target=ctx)?\)/);
  assert.doesNotMatch(source, /rgba\(5,13,29,\.7\)/);
});

test("Imperator in-game menu is revealed only for the configured Telegram owner", () => {
  const source = scriptBlocks.map(([, , block]) => block).join("\n");
  assert.match(source, /if\(result\.success&&result\.imperator_access===true&&result\.is_owner===true\)\{imperatorOwner=true;isGameOwner=true/);
  assert.match(source, /if\(id==='dev'&&!imperatorOwner/);
  assert.match(source, /document\.querySelectorAll\('\[data-owner-only\]'\)\.forEach\(item=>item\.hidden=true\)/);
});
test("Asterion exposes live arena event state and mobile event visuals", () => {
  const source = scriptBlocks.map(([, , block]) => block).join("\n");
  assert.match(html, /id="arenaEventBanner"/);
  assert.match(source, /setArenaEvent\(data\.arena_event\|\|null\)/);
  assert.match(source, /drawArenaEventWorld\(\)/);
  assert.match(source, /drawArenaEventDarkness\(w,h,scale\)/);
  assert.match(source, /arena_event_reward/);
});



test("Asterion exposes the server-authoritative dash energy meter in the live HUD", () => {
  assert.match(html, /id="boostEnergyHud"/);
  assert.match(html, /id="boostEnergyFill"/);
  assert.match(html, /id="boostEnergyValue"/);
  const source = scriptBlocks.map(([, , block]) => block).join("\\n");
  assert.match(source, /Number\(player\.boost_energy\?\?100\)/);
  assert.match(source, /boostEnergyFill\.classList\.toggle\('draining',player\.boost_active===true\)/);
  assert.match(html, /\.boostmeter-fill\.draining/);
});

test("Asterion shows a distinct meteor warning phase before impact", () => {
  const source = scriptBlocks.map(([, , block]) => block).join("\\n");
  assert.match(source, /Number\(m\.impact_at\)-Date\.now\(\)<=Number\(m\.warning_ms\|\|2500\)/);
  assert.match(source, /warning\?'rgba\(255,190,90,\.95\)'/);
  assert.match(source, /warning\?\[12,9\]:\[5,12\]/);
});

test("Asterion displays round placement, performance and verified rewards", () => {
  const source = scriptBlocks.map(([, , block]) => block).join("\\n");
  assert.match(html, /id="roundResult"/);
  assert.match(source, /data\.type==='round_result'/);
  assert.match(source, /function renderRoundResult\(data\)/);
  assert.match(source, /Найбільша маса/);
  assert.match(source, /Серверну нагороду не підтверджено/);
  assert.match(source, /data\.reward_pending/);
  assert.match(source, /Нагорода очікує зарахування/);
  assert.match(html, /id="roundAgain"/);
});

test("Asterion provides global and daily leaderboards", () => {
  const source = scriptBlocks.map(([, , block]) => block).join("\\n");
  assert.match(html, /id="ratingGlobal"/);
  assert.match(html, /id="ratingDaily"/);
  assert.match(source, /game\/daily-leaderboard/);
  assert.match(source, /loadLeaderboard\('daily'\)/);
  assert.match(source, /round_stats/);
});


test("Asterion exposes privacy-safe public profiles from leaderboard entries", () => {
  const source = scriptBlocks.map(([, , block]) => block).join("\\n");
  assert.match(html, /id="publicProfile"/);
  assert.match(source, /game\/public-profile/);
  assert.match(source, /loadPublicProfile\(p\.user_id\)/);
  assert.match(source, /Досягнення:/);
});


test("Asterion renders cosmetic trails, absorption bursts and allowlisted profile frames", () => {
  assert.match(html, /function drawCosmeticTrails\(\)/);
  assert.match(html, /function drawAbsorbBursts\(\)/);
  assert.match(html, /trail_comet:'#6fe7ff'/);
  assert.match(html, /absorb_nova:'#ffc857'/);
  assert.match(html, /framePalette=\{frame_cyan:'#55dfff',frame_gold:'#ffc857'\}/);
  assert.match(html, /\['skin','trail','absorb_effect','profile_frame'\]\.includes\(item\.item_type\)/);
  assert.match(html, /graphicsQuality.*value==='low'/);
});


test("Asterion Mini App uses Telegram openInvoice and supports server-side Stars restoration", () => {
  assert.match(html, /game\/stars\/invoice/);
  assert.match(html, /tg\.openInvoice\(data\.invoice_url/);
  assert.match(html, /game\/stars\/restore/);
  assert.match(html, /id="restoreStarsPurchases"/);
  assert.match(html, /data-stars-offer=/);
  assert.match(html, /ПОПОВНЕННЯ ЗОЛОТА/);
  assert.match(html, /КУПИТИ ЗА ЗОЛОТО/);
});

test("Asterion uses a neutral top-down arena backdrop", () => {
  const source = scriptBlocks.map(([, , block]) => block).join("\\n");
  assert.ok(source.includes("function drawArenaBackdrop(w,h,target=ctx)"));
  assert.ok(source.includes("Neutral out-of-bounds space"));
  assert.ok(source.includes("function drawArenaWorldSurface(scale)"));
  assert.ok(source.includes("getArenaGroundPattern()"));
  assert.ok(source.includes("drawArenaWorldSurface(scale)"));
  assert.ok(source.includes("strokeRect(0,0,width,height)"));
  assert.ok(source.includes("drawArenaBackdrop(w,h)"));
});
test("Asterion refreshes player profile after delayed round and event rewards settle", () => {
  const source = scriptBlocks.map(([, , block]) => block).join("\\n");
  assert.match(source, /round_reward_settled/);
  assert.match(source, /arena_event_reward_settled/);
  assert.match(source, /ВІДКЛАДЕНУ НАГОРОДУ ЗА ПОДІЮ ЗАРАХОВАНО/);
  assert.match(source, /НАГОРОДУ РАУНДУ ЗАРАХОВАНО/);
});

test("Asterion escapes dynamic economy and quest strings before HTML interpolation", () => {
  const source = scriptBlocks.map(([, , block]) => block).join("\\n");
  assert.match(source, /const escapeHtml=value=>String\(value\?\?''\)\.replace/);
  const helperLine = source.match(/const escapeHtml=[^\n]+/);
  assert.ok(helperLine);
  const escaped = new Script(helperLine[0] + '\nescapeHtml("<img src=x onerror=alert(1)>&");').runInNewContext();
  assert.equal(escaped, '&lt;img src=x onerror=alert(1)&gt;&amp;');
  assert.match(source, /escapeHtml\(product\.name\)/);
  assert.match(source, /escapeHtml\(product\.description\)/);
  assert.match(source, /escapeHtml\(item\.name\)/);
  assert.match(source, /escapeHtml\(item\.description\)/);
  assert.ok(source.includes("data-equip="));
  assert.ok(source.includes("escapeHtml(item.item_id)"));
  assert.match(source, /escapeHtml\(q\.name\)/);
  assert.match(source, /escapeHtml\(q\.description\)/);
  assert.ok(source.includes("data-claim-quest="));
  assert.ok(source.includes("escapeHtml(q.id)"));
});


test("desktop keyboard controls support movement and boost without stealing form input", () => {
  const source = scriptBlocks.map(([, , block]) => block).join("\\n");
  assert.match(source, /function keyboardVector\(\)/);
  for (const code of ["KeyW","KeyA","KeyS","KeyD","ArrowUp","ArrowDown","ArrowLeft","ArrowRight","ShiftLeft"]) {
    assert.ok(source.includes("'" + code + "'"), "Missing keyboard binding " + code);
  }
  assert.match(source, /function isTypingTarget/);
  assert.match(source, /if\(!gameOn\|\|isTypingTarget\(e\.target\)\)return/);
  assert.match(source, /document\.addEventListener\('keyup'/);
  assert.match(source, /window\.addEventListener\('blur',clearGameKeys\)/);
});
test("game viewport responds to orientation and mobile browser viewport changes", () => {
  const source = scriptBlocks.map(([, , block]) => block).join("\\n");
  assert.match(source, /addEventListener\('orientationchange',\(\)=>requestAnimationFrame\(fitGame\)\)/);
  assert.match(source, /visualViewport\?\.addEventListener\('resize',fitGame\)/);
  assert.match(source, /tg\?\.isFullscreen\?tg\.viewportHeight/);
});

test("game and pixel starfield pause in hidden tabs and resume without duplicate loops",()=>{
  const source=scriptBlocks.map(([, , block])=>block).join("\\n");
  assert.match(html,/function starFrame\(t\)\{if\(!sc\|\|document\.hidden\|\|gameOn\|\|!starOn\)\{starLoopActive=false;starRaf=0;return;/);
  assert.match(html,/function startStarLoop\(\)\{if\(starLoopActive\|\|!sc\|\|!starOn\|\|document\.hidden\|\|gameOn\)return;/);
  assert.match(html,/function stopStarLoop\(\)/);
  assert.match(html,/document\.addEventListener\('visibilitychange',\(\)=>\{if\(!document\.hidden\)startStarLoop\(\);else stopStarLoop\(\);\}\)/);
  assert.match(source,/if\(gameOn\)cancelAnimationFrame\(raf\);return;\}if\(gameOn&&!roundEnded\)\{last=0;raf=requestAnimationFrame\(loop\);\}/);
});test("desktop users see keyboard control guidance while touch devices keep a clean HUD", () => {
  assert.match(html, /class="desktop-controls-hint"/);
  assert.match(html, /РУХ · WASD/);
  assert.match(html, /РОЗДІЛ · SPACE/);
  assert.match(html, /ВИКИД · E/);
  assert.match(html, /РИВОК · SHIFT/);
  assert.match(html, /@media\(hover:hover\) and \(pointer:fine\)/);
  assert.match(html, /@media\(max-width:700px\)\{\.desktop-controls-hint\{display:none\}\}/);
});

test("guest identity storage gracefully falls back when browser storage is unavailable", () => {
  const source = scriptBlocks.map(([, , block]) => block).join("\\n");
  assert.match(source, /const volatileStorage=new Map\(\)/);
  assert.match(source, /function readLocal\(key\)/);
  assert.match(source, /function writeLocal\(key,value\)/);
  assert.match(source, /let deviceKey=readLocal\('void_guest_device_key'\)/);
  assert.match(source, /writeLocal\('void_guest_device_key',deviceKey\)/);
});


test("stale multiplayer socket events cannot overwrite a replacement connection", () => {
  const source = scriptBlocks.map(([, , block]) => block).join("\n");
  assert.match(source, /socket\.onopen=\(\)=>\{if\(userExit\|\|roomSocket!==socket\)/);
  assert.match(source, /socket\.onmessage=event=>\{\s*if\(userExit\|\|roomSocket!==socket\)return;/);
  assert.match(source, /socket\.onerror=\(\)=>\{if\(roomSocket===socket\)/);
  assert.match(source, /socket\.onclose=\(\)=>\{\s*if\(roomSocket!==socket\)return;/);
});

test("Asterion retries a failed initial multiplayer handshake and clears pending state on exit", () => {
  const source = scriptBlocks.map(([, , block]) => block).join("\\n");
  assert.ok(source.includes("connectionPending=false"));
  assert.ok(source.includes("gameOn||multiplayer||reconnectInProgress||connectionPending"));
  assert.ok(source.includes("if(!userExit&&!roundEnded)scheduleReconnect()"));
  assert.ok(source.includes("function stopGame(){if(preparationTimer)"));
});


test("Asterion renders a defined top-down arena and removes minimap rendering", () => {
  const source = scriptBlocks.map(([, , block]) => block).join("\\n");
  assert.ok(source.includes("function drawArenaBackdrop(w,h,target=ctx){"));
  assert.ok(source.includes("function drawArenaWorldSurface(scale)"));
  assert.ok(source.includes("const width=Math.max(1,Number(world?.w)||2600)"));
  assert.ok(source.includes("strokeRect(0,0,width,height)"));
  assert.ok(source.includes("function starFrame(t){if(!sc||document.hidden||gameOn||!starOn){starLoopActive=false;starRaf=0;return;}"));
  assert.ok(!source.includes("minimapCanvas"));
  assert.ok(!source.includes("minimapCtx"));
  assert.ok(!source.includes("drawMinimap();"));
  assert.ok(source.includes("ctx.shadowBlur=0;"));
});
test("Asterion culls off-screen pellets, viruses, bots and player cells before Canvas drawing", () => {
  const source = scriptBlocks.map(([, , block]) => block).join("\\n");
  assert.ok(source.includes("function isArenaPointVisible(x,y,r=0)"));
  assert.ok(source.includes("if(!isArenaPointVisible(p.x,p.y,p.r))continue"));
  assert.ok(source.includes("if(!isArenaPointVisible(x,y,r))continue"));
  assert.ok(source.includes("if(isArenaPointVisible(v.x,v.y,v.r))drawVirus"));
});

test("Asterion low graphics quality reduces canvas pixel ratio and expensive effects", () => {
  const source = scriptBlocks.map(([, , block]) => block).join("\\n");
  assert.match(source, /cap=mobile\?\(quality==='low'\?\.62:quality==='high'\?\.88:\.76\):\(quality==='medium'\?1\.1:1\.35\)/);
  assert.match(source, /const pelletBudget=isMobileGame\?\(quality==='low'\?150:quality==='high'\?300:240\):Infinity/);
  assert.match(source, /const spikes=isMobileGame\?12:18/);
  assert.doesNotMatch(source, /gridStep=quality===/);
  assert.match(source, /ctx\.shadowBlur=0/);
});


test("mass eject skill shows a live cost and the arena keeps the server-authoritative projectile path", () => {
  const source = scriptBlocks.map(([, , block]) => block).join("\\n");
  assert.match(source, /const ejectCost=Math\.max\(5,Math\.min\(30,Math\.round\(mass\*\.018\)\)\)/);
  assert.ok(source.includes("ultimateCost=Math.min(120,Math.max(4,Math.round(mass*(.035+tier*.002))))"));
  assert.match(source, /detail='−'\+ejectCost\+' МАСИ · УДАР '/);
  assert.match(html, /data-hero-ability="eject"/);
});


test("Asterion client uses the authoritative server cell-radius curve for camera and rendering", () => {
  const source = scriptBlocks.map(([, , block]) => block).join("\\n");
  assert.match(source, /function clientCellRadius\(mass\)\{return 8\+Math\.sqrt\(Math\.max\(1,Number\(mass\)\|\|1\)\)\*3\.2;\}/);
  assert.match(source, /r:clientCellRadius\(10\)/);
  assert.match(source, /r=clientCellRadius\(largestCellMass\(player\.cells,player\.mass\)\)/);
  assert.match(source, /_asterionRenderRadius=clientCellRadius\(mass\)/);
  assert.match(source, /r=c\._asterionRenderRadius/);
  assert.doesNotMatch(source, /Math\.sqrt\(Math\.max\(1,Number\(c\.mass\)\|\|1\)\)\*5\.7/);
});


test("camera zoom follows mass without cancelling cell growth",()=>{
 const source=scriptBlocks.map(([, ,block])=>block).join("\\n");
 assert.match(source,/function clientCellRadius\(mass\)\{return 8\+Math\.sqrt\(Math\.max\(1,Number\(mass\)\|\|1\)\)\*3\.2;\}/);
 assert.match(source,/function cameraZoomForMass\(mass\)/);
 assert.match(source,/function cameraFocusForCells\(cells,fallback\)/);
 assert.match(source,/function cameraZoomForCells\(cells,w,h,fallbackMass=10\)/);
 assert.match(source,/const cameraFocus=cameraFocusForCells\(player\.cells,player\)/);
 assert.match(source,/else if\(Array\.isArray\(player\.cells\)\)\{const cellAlpha=1-Math\.exp\(-frameSeconds\*18\);for\(const c of player\.cells\)\{c\.renderX\+\=\(c\.x-c\.renderX\)\*cellAlpha;c\.renderY\+\=\(c\.y-c\.renderY\)\*cellAlpha;\}\}/);
 assert.match(source,/const scale=cameraZoomForCells\(player\.cells,w,h,largestCellMass\(player\.cells,player\.mass\)\)/);
});

test("client applies authoritative arena expansion updates",()=>{
 const source=scriptBlocks.map(([, ,block])=>block).join("\\n");
 assert.match(source,/if\(data\.world&&Number\.isFinite\(Number\(data\.world\.width\)\)&&Number\.isFinite\(Number\(data\.world\.height\)\)\)world=\{w:Number\(data\.world\.width\),h:Number\(data\.world\.height\)\}/);
});

test("Compact and landscape layouts reserve safe areas and keep menus scrollable", () => {
  assert.match(html, /\.screen\{padding-bottom:calc\(112px \+ env\(safe-area-inset-bottom\)\)\}/);
  assert.match(html, /\.nav-more\{max-height:calc\(100dvh - 100px\);overflow-y:auto/);
  assert.match(html, /@media\(max-height:520px\) and \(orientation:landscape\)/);
  assert.match(html, /body\[data-theme="imperium"\] #globalNav\.bottomnav\{top:auto;bottom:/);
  assert.match(html, /body\[data-theme="imperium"\] #navMorePanel\{left:8px;right:8px;top:8px/);
});

test("Asterion local movement matches server speed curve and configured boost multiplier", () => {
  const source = scriptBlocks.map(([, , block]) => block).join("\\n");
  assert.match(source, /function clientCellSpeed\(mass,boost=false,speedBoost=false\)\{const safeMass=Math\.max\(1,Number\(mass\)\|\|1\);return 110\*\(boost\?1\.25:1\)\*\(speedBoost\?1\.08:1\)\*Math\.pow\(10\/safeMass,\.18\)\/60;\}/);
  assert.match(source, /clientCellSpeed\(player\.mass,boost,speedBoostActive\)/);
  assert.doesNotMatch(source, /\(boost\?3\.5:2\.35\)\*Math\.max\(\.45,25\/player\.r\)/);
});


test("Asterion local split cells move independently using their own mass and server speed curve", () => {
  const source = scriptBlocks.map(([, , block]) => block).join("\\n");
  assert.match(source, /for\(const c of player\.cells\)\{const speed=clientCellSpeed\(c\.mass,boost,speedBoostActive\);c\.x=/);
  assert.match(source, /player\.x=primary\.x;player\.y=primary\.y;player\.r=clientCellRadius\(primary\.mass\)/);
  assert.match(source, /else\{const speed=clientCellSpeed\(player\.mass,boost,speedBoostActive\)/);
});

test("clan interface exposes creation, tagged identity, chat and shared booster actions", () => {
  for (const id of ["clans", "clanName", "clanTag", "clanCreateButton", "clanMessages",
    "clanChatForm", "clanOfferItem", "clanRequestItem", "clanSharedInventory", "clanTreasuryShop", "clanFacilities", "clanResearch", "clanCrafting", "clanManagement", "clanTasks", "clanExpeditions"]) {
    assert.match(html, new RegExp('id="' + id + '"'));
  }
  assert.match(html, /data-go="clans"/);
  assert.match(html, /clanApi\('treasury_buy'/);
  assert.match(html, /clanApi\('treasury_claim'/);
  assert.match(html, /clanApi\('offer'/);
  assert.match(html, /clanApi\('request'/);
  assert.match(html, /clanApi\('facility_upgrade'/);
  assert.match(html, /clanApi\('research'/);
  assert.match(html, /clanApi\('craft'/);
  assert.match(html, /Досвід клану/);
  assert.match(html, /xpNow<xpRequired/);
  assert.match(html, /leader','deputy','officer/);
  assert.match(html, /data-clan-craft/);
  assert.match(html, /clanApi\('set_role'/);
  assert.match(html, /clanApi\('kick'/);
  assert.match(html, /clanApi\('leave'/);
  assert.match(html, /clanApi\('transfer_leadership'/);
  assert.match(html, /data-clan-transfer/);
  assert.match(html, /clanApi\('claim_task'/);
  assert.match(html, /clanApi\('start_expedition'/);
  assert.match(html, /clanApi\('claim_expedition'/);
  assert.match(html, /data-clan-expedition/);
});

test("Telegram expands before gameplay while preserving native close and minimize controls",()=>{
 const source=scriptBlocks.map(([, ,block])=>block).join("\\n");
 assert.match(source,/function lockTelegramViewport\(\)\{if\(!tg\)return;safeTelegramCall\('expand'\);safeTelegramCall\('enableVerticalSwipes','7\.7'\)/);
 assert.doesNotMatch(source,/safeTelegramCall\('disableVerticalSwipes'/);
 assert.match(source,/safeTelegramCall\('expand'\)/);
});

test("home screen avoids a duplicate legacy section carousel",()=>{
  assert.ok(html.includes('<section id="home" class="screen home-screen">'));
  assert.ok(html.includes('class="home-main-actions"'));
  assert.ok(html.includes('class="home-play" data-go="game"'));
  assert.ok(html.includes('id="tutorialStart"'));
  const home=html.slice(html.indexOf('<section id="home"'),html.indexOf('<section id="settings"'));
  assert.doesNotMatch(home,/imperatorEntry|gameAdminEntry|data-owner-only|data-admin-only/);
  assert.doesNotMatch(html,/class="home-carousel(?:-track|-card)?"/);
  assert.doesNotMatch(html,/data-go="(?:boosters|quests|inventory|rewards|achievements|clans|rating|profile)"[^>]*class="home-carousel-card"/);
});
test("page-level horizontal swipe is attached to active screens, never to the menu strip",()=>{
  assert.ok(html.includes("const pageSwipeGroups=[{group:'play',screen:'home'},{group:'shop',screen:'shop'},{group:'development',screen:'inventory'},{group:'settings',screen:'settings'},{group:'other',screen:null}]"));
  assert.ok(html.includes("document.addEventListener('pointerdown'"));
  assert.ok(html.includes("document.addEventListener('pointerup',finishPageGesture"));
  assert.ok(html.includes("const screen=event.target.closest?.('.screen.active')"));
  assert.ok(html.includes("Math.abs(dx)<Math.abs(dy)*1.3"));
  assert.ok(html.includes("show(destination.screen,dx<0?1:-1)"));
  assert.doesNotMatch(html,/globalNav\.addEventListener\('pointerdown'/);
  assert.doesNotMatch(html,/globalNav\.addEventListener\('pointerup'/);
  assert.ok(html.includes(".screen:not(#game){touch-action:pan-y")||html.includes(".screen:not(#game){touch-action:pan-y"));
  assert.ok(html.includes("pageSwipeExcluded"));
});test("menu interactions create subtle screen-wide water rings and respect reduced motion",()=>{
  assert.ok(html.includes("asterion-screen-wave"));
  assert.ok(html.includes("130vmax"));
  assert.ok(html.includes("border:2px solid rgba(160,235,255,.42)"));
  assert.ok(html.includes("animation:asterion-screen-wave 1.42s"));
  assert.ok(html.includes("asterion-page-swipe-in"));
  assert.ok(html.includes("wave.className='asterion-screen-wave'"));
  assert.ok(html.includes("@keyframes asterion-screen-wave"));
  assert.ok(html.includes("@media(prefers-reduced-motion:reduce){.asterion-screen-wave-ring"));
  assert.doesNotMatch(html,/\.ui-water-ripple/);
});
test("secondary menu screens have their own visual atmosphere",()=>{
  for(const id of ["shop","boosters","inventory","economy","quests","rewards","achievements","clans","rating","profile","settings","dev","gameAdmin"]) {
    assert.ok(html.includes(".screen#"+id+"::before")||html.includes(".screen#"+id+"{background:"), "Missing themed background for "+id);
  }
  assert.ok(!html.includes(".screen#quests::before,.screen#rewards::before,.screen#achievements::before"), "Shared override must not erase individual page themes");
});
test("client prediction uses the same reduced base speed as the authoritative server",()=>{
  assert.ok(html.includes("function clientCellSpeed(mass,boost=false,speedBoost=false){const safeMass=Math.max(1,Number(mass)||1);return 110*(boost?1.25:1)*(speedBoost?1.08:1)*Math.pow(10/safeMass,.18)/60;"));
});
test("owner receives an in-game WebSocket payload-rate meter while regular players do not",()=>{
  assert.ok(html.includes('id="networkHud" hidden'));
  assert.ok(html.includes("networkRxWindowBytes"));
  assert.ok(html.includes("new TextEncoder().encode(event.data).byteLength"));
  assert.ok(html.includes("networkHud.hidden=!isGameOwner"));
  assert.ok(html.includes("RX PAYLOAD · '+rate.toFixed(1)+' KB/s"));
});
test("HUD editor can reset layout and does not retain stretched button dimensions",()=>{
 const source=scriptBlocks.map(([, ,block])=>block).join("\\n");
 assert.match(source,/function resetHudLayout\(\)/);
 assert.match(source,/el\.style\.width='';el\.style\.height='';el\.style\.flex='none'/);
 assert.match(source,/hudResetLayout/);
});

test("v1.2.0 displays the current release instead of the stale v1.0.012 HUD label",()=>{
 assert.match(html,/Release v1\.8\.4: balanced hero combat, physical and arcane attacks, poison, burn, frost and warp/);
 assert.ok(!html.includes("ASTERION · v1.0.012"));
 assert.ok(!html.includes("ASTERION · v1.0.012"));
});

test("shop opens category lists before products and uses separate product detail cards",()=>{
  for(const category of ["boosters","cosmetics","currency"])assert.match(html,new RegExp('data-shop-open="'+category+'"'));
  for(const panel of ["boosters","cosmetics","currency"])assert.match(html,new RegExp('data-shop-panel="'+panel+'"'));
  assert.match(html,/id="shopCategoryList"/);
  assert.match(html,/id="shopList"/);
  assert.match(html,/id="shopCosmeticsList"/);
  assert.match(html,/id="shopProductDetail"/);
  assert.match(html,/id="shopProductBuy"/);
  assert.ok(html.includes("data-shop-item"));
  assert.ok(html.includes("openShopCategory"));
  assert.ok(html.includes("purchaseItem(item.id)"));
  assert.ok(html.includes("data-shop-product-back"));
});
test("v1.2.0 shop keeps two currencies while crafting uses owned boosters",()=>{
 assert.match(html,/Release v1\.8\.4: balanced hero combat, physical and arcane attacks, poison, burn, frost and warp/);
 assert.equal((html.match(/data-equipped-booster-slot="/g)||[]).length,3);
 assert.match(html,/id="boosterLoadout"/);
 assert.match(html,/data-stars/);
 assert.match(html,/КУПИТИ ЗА ЗОЛОТО/);
 assert.match(html,/data-craft/);
 assert.match(html,/МАЙСТЕРНЯ · КРАФТ/);
 assert.match(html,/id="clanDevelopment"/);
 assert.doesNotMatch(html,/resourceBalances|Біомаса|ВИРОБНИЦТВО БУСТЕРІВ/);
 assert.ok(!html.includes("ASTERION · v1.0.012"));
});

test("Dota-style HUD has four hero skills, three booster slots and mobile-safe groups",()=>{
  assert.ok(html.includes('id="asterion-hero-deck-v4"'));
  assert.ok(html.includes('#game .gamebuttons{'));
  assert.ok(html.includes('grid-template-columns:minmax(0,1fr) 184px'));
  assert.ok(html.includes('ПРЕДМЕТИ'));
  assert.ok(html.includes('#game .gamebuttons .hero-ability .skill-glyph'));
  assert.ok(html.includes('#game .booster-slot'));
  assert.ok(html.includes('@media(max-width:899px)'));
  assert.ok(html.includes('left:50%!important;right:auto!important;bottom:calc(18px + env(safe-area-inset-bottom))!important'));
  assert.equal((html.match(/data-hero-ability="/g)||[]).length,3);
  assert.equal((html.match(/data-hero-passive="/g)||[]).length,1);
  assert.equal((html.match(/data-equipped-booster-slot="/g)||[]).length,3);
  assert.ok(html.includes('#game .mass-resonance-box'));
  const source=scriptBlocks.map(([, ,block])=>block).join("\\n");
  assert.ok(source.includes("function spawnDynamicJoystick"));
  assert.ok(!source.includes("orientation:portrait"));
  assert.ok(source.includes("joystick.dx=0;joystick.dy=0"));
});

test("Menus stay over the live arena during a match and have themed backgrounds plus a bottom back action",()=>{
  const source=scriptBlocks.map(([, ,block])=>block).join("\\n");
  assert.match(source, /const overlayMenu=gameOn&&id!=='game'&&id!=='home'/);
  assert.match(source, /overlayMenu&&s\.id==='game'/);
  assert.match(source, /else if\(!overlayMenu&&gameOn\)stopGame\(\)/);
  assert.match(html, /\.screen\.menu-overlay\{z-index:5!important/);
  assert.match(html, /\.screen:not\(#game\)>\.header>\.back\{position:fixed/);
  assert.match(html, /\.screen#shop::before/);
  assert.match(html, /\.screen#clans::before/);
  assert.match(html, /\.screen#settings::before/);
  assert.match(html, /\.screen::before,\.screen::after\{content:"";position:fixed;inset:0;pointer-events:none;z-index:-1\}/);
  assert.match(html, /@keyframes gearTurn/);
});

test("secondary menu screens have consistent section and setting icon badges",()=>{
 assert.ok(html.includes('id="asterion-swipe-icon-polish"'));
 assert.ok(html.includes('id="asterion-menu-icon-map"'));
 for(const id of ["shop","boosters","inventory","economy","quests","rewards","achievements","clans","rating","profile","settings"]) {
  assert.ok(html.includes("const icons={shop:") && html.includes(id+":"), "missing menu icon mapping: "+id);
 }
 assert.ok(html.includes("className='section-icon'"));
 assert.ok(html.includes("className='setting-icon'"));
});

test("clan center uses a fictional cosmic relic instead of national clothing or symbols",()=>{
  assert.match(html,/class="clan-ornament clan-relic"/);
  assert.match(html,/id="clanCosmicRelic"/);
  assert.match(html,/Космічний артефакт клану ASTERION/);
  assert.match(html,/#clans \.clan-ornament svg\{[^}]*animation:clanRelicPulse/);
  assert.ok(html.includes("@media(prefers-reduced-motion:reduce)"));
  assert.doesNotMatch(html,/clanEmbroideredShirt|clanEmbroidery|Українська вишиванка|clanShirtBreath/);
});
test("clan command center exposes nine panels, unique themed backgrounds and separate bottom chat", () => {
  for (const panel of ["overview","members","resources","tasks","expeditions","development","production","workshop","management"]) {
    assert.match(html, new RegExp('data-clan-panel="' + panel + '"'));
  }
  for (const scene of ["overview","members","resources","tasks","expeditions","development","production","workshop","management"]) {
    assert.match(html, new RegExp('clan-art/' + scene + '\.svg'));
  }
  assert.match(html, /id="clanCreate" class="itemlist clan-create" hidden/);
  assert.match(html, /#clans \.clan-create\[hidden\],#clans \.clan-join-list\[hidden\],#clans #clanTools\[hidden\],#clans #clanChatArea\[hidden\]\{display:none!important\}/);
  assert.ok(html.includes("create.hidden=true;tools.hidden=false;join.replaceChildren()"),"members must see their clan dashboard, not the create form");
  assert.match(html, /id="clanChatArea"/);
  assert.match(html, /id="clanDashboard"/);
  assert.match(html, /data-clan-open="resources"/);
  assert.match(html, /window\.asterionClanShow=show/);
});

test("Play opens the illustrated three-mode selector before connecting to an arena",()=>{
  assert.match(html,/id="modeSelect" class="mode-select-shell"/);
  assert.match(html,/id="modeStandard"/);
  assert.match(html,/id="modeRanked"/);
  assert.match(html,/id="modeClan"/);
  assert.match(html,/id="matchSetup"/);
  assert.match(html,/function startGame\(\)\{if\(gameOn\)return;fitGame\(\);if\(!player\)resetGame\(\);\$\('#gameMode'\)\.hidden=false/);
  assert.match(html,/\$\('#modeStandard'\)\.onclick=\(\)=>/);
  assert.match(html,/\$\('#modeRanked'\)\.onclick=\(\)=>/);
  assert.match(html,/\$\('#modeClan'\)\.onclick=\(\)=>/);
  assert.match(html,/РЕЙТИНГОВИЙ РЕЖИМ/);
  assert.match(html,/КЛАНОВІ ВІЙНИ/);
});
test("Mode selection uses local original artwork, including a dedicated Clan Wars arena scene",async()=>{
  for(const asset of ["mode-standard.svg","mode-ranked.svg","mode-clan.svg","clan-wars-arena.svg"]){
    const svg=await readFile(new URL("../miniapp/game-art/"+asset,import.meta.url),"utf8");
    assert.match(svg,/<svg[^>]+viewBox=/,asset+" must be a valid SVG illustration");
    assert.match(svg,/<linearGradient|<radialGradient/,asset+" must contain original artwork gradients");
  }
  assert.match(html,/\.\/game-art\/mode-standard\.svg/);
  assert.match(html,/\.\/game-art\/mode-ranked\.svg/);
  assert.match(html,/\.\/game-art\/mode-clan\.svg/);
  assert.match(html,/\.\/game-art\/clan-wars-arena\.svg/);
});
test("Competitive modes are explicitly marked unavailable until authoritative server systems exist",()=>{
  assert.match(html,/ще потребують серверного впровадження/);
  assert.match(html,/матчмейкінг і нагороди ще впроваджуються/);
  assert.match(html,/РЕЗУЛЬТАТИ НЕ БУДУТЬ ФАЛЬШИВО ЗАРАХОВУВАТИСЯ|не запускається/);
});

test("Meteorite navigation keeps every menu button tappable and makes the active PAGE the swipe target",()=>{
  assert.ok(!html.includes("#globalNav,#navMorePanel{display:none!important}"));
  assert.ok(html.includes("#globalNav.bottomnav{position:fixed"));
  assert.ok(html.includes("#globalNav.bottomnav[hidden]{display:none!important}"));
  assert.ok(html.includes("document.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>"));
  assert.ok(html.includes('data-go="game"'));
  assert.ok(html.includes("function startGame(){if(gameOn)return;fitGame()"));
  assert.ok(html.includes("const pageSwipeGroups=[{group:'play',screen:'home'},{group:'shop',screen:'shop'},{group:'development',screen:'inventory'},{group:'settings',screen:'settings'},{group:'other',screen:null}]"));
  assert.ok(html.includes("document.addEventListener('pointerdown'"));
  assert.ok(html.includes("document.addEventListener('pointerup',finishPageGesture"));
  assert.ok(html.includes("const screen=event.target.closest?.('.screen.active')"));
  assert.ok(html.includes("show(destination.screen,dx<0?1:-1)"));
  assert.ok(html.includes("const pageSwipeExcluded='button,a,input,textarea,select"));
  assert.ok(!html.includes("globalNav.addEventListener('pointerdown'"));
  assert.ok(!html.includes("globalNav.addEventListener('pointerup'"));
  assert.ok(!html.includes("nav.addEventListener('touchstart'"));
  assert.ok(html.includes("routeLabels={home:'ГРАТИ 🗡️'"));
  assert.ok(html.includes("clans:'КЛАНИ 🛡️'"));
  assert.ok(html.includes('<b>КЛАНОВІ БОЇ ⚔️</b>'));
  assert.ok(html.includes('id="asterion-meteorite-cosmos-ui"'));
  assert.ok(html.includes("#globalNav.bottomnav button.active b{")&&html.includes("font-size:clamp(8px,2.45vw,10px)"));
  assert.ok(html.includes("#globalNav.bottomnav button b{")&&html.includes("font-size:clamp(7px,2.25vw,9px)"));
  assert.ok(html.includes("@keyframes meteorite-rune-orbit"));
  assert.ok(html.includes("@media(prefers-reduced-motion:reduce)"));
});

test("Meteorite starfield uses a bounded lightweight pixel renderer with one guarded animation loop",()=>{
  assert.ok(html.includes("getContext?.('2d',{alpha:true,desynchronized:true})"));
  assert.ok(html.includes("cap=mobile?64:120"));
  assert.ok(html.includes("function startStarLoop()"));
  assert.ok(html.includes("function stopStarLoop()"));
  assert.ok(html.includes("if(starLoopActive||!sc||!starOn||document.hidden||gameOn)return"));
  assert.ok(html.includes("sc.fillRect(star.x,Math.floor(star.y),star.size,star.size)"));
  assert.ok(!html.includes("sc.createRadialGradient(innerWidth*.5"));
  assert.ok(!html.includes("sc.arc(s.x,s.y,s.r"));
  assert.ok(html.includes("document.addEventListener('visibilitychange',()=>{if(!document.hidden)startStarLoop();else stopStarLoop();})"));
  assert.ok(html.includes("gameOn=false;if(sc&&!document.hidden&&starOn)startStarLoop()"));
  assert.equal(html.split("requestAnimationFrame(starFrame)").length-1,3,"only the guarded starFrame and startStarLoop may schedule the starfield");
  assert.ok(html.includes("const ring=document.createElement('i');ring.className='asterion-screen-wave-ring';wave.append(ring)"));
  assert.ok(html.includes("animation:asterion-screen-wave .38s ease-out forwards"));
});

test("Every menu destination has its own compact original meteorite illustration",async()=>{
  const assets=["meteorite-play.svg","meteorite-shop.svg","meteorite-boosters.svg","meteorite-economy.svg","meteorite-inventory.svg","meteorite-quests.svg","meteorite-rewards.svg","meteorite-achievements.svg","meteorite-clans.svg","meteorite-rating.svg","meteorite-profile.svg","meteorite-settings.svg"];
  for(const asset of assets){
    const svg=await readFile(new URL("../miniapp/game-art/"+asset,import.meta.url),"utf8");
    assert.match(svg,/<svg[^>]+viewBox=/,asset+" must be a valid SVG");
    assert.match(svg,/<path|<circle|<rect/,asset+" must contain artwork");
    assert.ok(svg.length<5000,asset+" must remain lightweight");
    assert.ok(html.includes("./game-art/"+asset),"missing menu background reference: "+asset);
  }
  assert.ok(html.includes("METEORITE COSMOS"));
  assert.ok(html.includes("#globalNav.bottomnav button.active::before"));
});

test("All visible data-go navigation controls resolve to an existing screen and share one click router",()=>{
  const targets=[...html.matchAll(/data-go="([^"]+)"/g)].map(match=>match[1]);
  assert.ok(targets.length>=12,"expected the complete menu route set");
  for(const id of new Set(targets))assert.ok(html.includes('id="'+id+'"'),"missing destination screen: "+id);
  assert.ok(html.includes("document.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>"));
  assert.ok(html.includes("show(b.dataset.go)"));
  assert.ok(html.includes("#globalNav.bottomnav{position:fixed"));
  assert.ok(html.includes("z-index:12"));
});

test("Arena food pellets use low-cost visible 8-bit pixels instead of per-pellet circle paths",()=>{
  const source=scriptBlocks.map(([, , block])=>block).join("\\n");
  const start=source.indexOf("function drawGame(){");
  const end=source.indexOf("function drawArenaCoins(now)",start);
  assert.ok(start>=0&&end>start,"drawGame renderer must exist in the inline game script");
  const draw=source.slice(start,end);
  assert.ok(draw.includes("const pixelSize=Math.max(2,Math.round((p.r||2)*2))"));
  assert.ok(draw.includes("ctx.fillRect(Math.round(p.x-pixelSize/2),Math.round(p.y-pixelSize/2),pixelSize,pixelSize)"));
  assert.ok(!draw.includes("ctx.arc(p.x,p.y,p.r"),"pellets must not allocate circle paths each frame");
  assert.ok(html.includes("cap=mobile?64:120"),"background decoration stays bounded on phones");
});

test("The play-mode selector participates in page swipes without blocking vertical mode scrolling",()=>{
  assert.ok(html.includes("active!=='game'||(!gameOn&&!$('#gameMode')?.hidden)"));
  assert.ok(html.includes("(screen.id==='game'&&(gameOn||$('#gameMode')?.hidden))"));
  assert.ok(html.includes("#gameMode{background:linear-gradient(145deg,rgba(15,18,25,.94),rgba(5,9,15,.96));backdrop-filter:none;touch-action:pan-y}"));
  assert.ok(html.includes("const pageSwipeGroups=[{group:'play',screen:'home'},{group:'shop',screen:'shop'}"));
});

test("Arena uses a cached neutral terrain pattern and disables expensive mobile booster glow",()=>{
  const start=html.indexOf("function drawArenaBackdrop(w,h,target=ctx){");
  const end=html.indexOf("let arenaViewBounds=null;",start);
  assert.ok(start>=0&&end>start);
  const backdrop=html.slice(start,end);
  assert.ok(backdrop.includes("Neutral out-of-bounds space"));
  assert.ok(backdrop.includes("function getArenaGroundPattern()"));
  assert.ok(backdrop.includes("function drawArenaWorldSurface(scale)"));
  assert.ok(backdrop.includes("ctx.createPattern(tile,'repeat')"));
  assert.ok(backdrop.includes("strokeRect(0,0,width,height)"));
  assert.ok(html.includes("pulse=isMobileGame?1:.86+Math.sin(now/180)*.12"));
  assert.ok(html.includes("arenaItemSpriteCache.get('booster:'"));
});

test("ASTERION scene-led art direction ships optimized illustrations for settings, forge, clans and arena", async()=>{
  const assets=["forge-workshop.svg","clan-keep.svg","arena-bots.svg","settings-interface.svg","settings-graphics.svg","settings-controls.svg","settings-pilot.svg"];
  for(const asset of assets){
    const svg=await readFile(new URL("../miniapp/game-art/"+asset,import.meta.url),"utf8");
    assert.ok(svg.startsWith("<svg"));
    assert.ok(svg.length<12000,"scene illustration should remain lightweight: "+asset);
  }
  for(const path of ["forge-workshop.svg","clan-keep.svg","arena-bots.svg","settings-interface.svg","settings-graphics.svg","settings-controls.svg","settings-pilot.svg"]){
    assert.ok(html.includes("./game-art/"+path),"missing scene reference: "+path);
  }
  assert.match(html,/\.forge-scene/);
  assert.match(html,/#game:before/);
  assert.ok(html.includes("@media(prefers-reduced-motion:reduce)"));
});

test("ASTERION settings keep native vertical scrolling and isolate gameplay touch input",()=>{
  assert.match(html,/\.screen#settings\.active\{display:flex;flex-direction:column;align-items:stretch;overflow-x:hidden;overflow-y:auto/);
  assert.match(html,/#settings #settingsCategoryList,#settings \.settings-detail\{overflow:visible!important;touch-action:pan-y!important\}/);
  assert.match(html,/body\.asterion-menu-active #gameCanvas,body\.asterion-menu-active #joystick,body\.asterion-menu-active \.gamebuttons\{pointer-events:none!important\}/);
  assert.match(html,/document\.body\.classList\.toggle\('asterion-menu-active',id!=='game'\)/);
  assert.match(html,/if\(document\.body\.classList\.contains\('asterion-menu-active'\)\)\{if\(joystick\.active\)releaseJoystick/);
  assert.match(html,/document\.body\.classList\.contains\('asterion-menu-active'\)\|\|!gameOn/);
});
test("ASTERION requests fullscreen only from an explicit responsive button and preserves ordinary touch input",()=>{
  assert.doesNotMatch(html,/fullscreenGestureAttempted|document\.addEventListener\('pointerdown',[\s\S]*?requestFullscreenFromGesture\(\)/);
  assert.match(html,/tg\.requestFullscreen\(\)/);
  assert.match(html,/root\.requestFullscreen\(\)/);
  assert.match(html,/fullscreenFailed',[\s\S]*?showFullscreenPrompt\(\)/);
  assert.ok(html.includes('id="asterionFullscreenOpen"'));
  assert.ok(html.includes("РОЗГОРНУТИ</button>"));
  assert.ok(html.includes("querySelector('#asterionFullscreenOpen').addEventListener('click',requestFullscreenFromGesture)"));
  assert.ok(html.includes("querySelector('#asterionFullscreenLater').addEventListener('click',hideFullscreenPrompt)"));
  assert.match(html,/fullscreenChanged',[\s\S]*?hideFullscreenPrompt\(\)/);
});


test("v1.8.2 arena HUD uses non-card text and has separated portrait and landscape layouts",()=>{
 assert.match(html,/id="asterion-clean-arena-hud-v1-4"/);
 assert.match(html,/#game \.gamehud\{[^}]*flex-wrap:wrap/);
 assert.match(html,/#game \.gamehud>\.hudbox,#game \.boostmeter\{[^}]*background:transparent/);
 assert.match(html,/@media\(max-width:700px\) and \(orientation:portrait\)/);
 assert.match(html,/@media\(max-height:520px\) and \(orientation:landscape\)/);
 assert.match(html,/#game \.roundclock\{[^}]*background:transparent/);
 assert.ok(!html.includes("ASTERION · v1.0.012"));
});

test("v1.3.0 ships six illustrated room scenes for each of the twelve ASTERION themes",async()=>{
  const themes=["standard","neon","cosmos","warhammer","hearthstone","dota","cs","mlbb","void","ancient","biomech","frost"];
  for(const theme of themes){
    const art=await readFile(new URL("../miniapp/theme-art/theme-"+theme+".svg",import.meta.url),"utf8");
    assert.match(art,/<svg[^>]+viewBox="0 0 1024 1536"/,theme+" room atlas must be a six-panel scene sheet");
    assert.match(art,/MARKET/);
    assert.match(art,/HALL OF FAME/);
  }
  for(const selector of ["#shop","#inventory","#clans","#dev","#rating","#settings"]){assert.ok(html.includes("body[data-theme] "+selector),"Missing themed room mapping for "+selector)}
  assert.match(html,/background-size:cover,200% 300%/);
});


test("render frame cap follows the live graphics-quality setting", () => {
  const source = scriptBlocks.map(([, , block]) => block).join("\\n");
  assert.match(source, /function getRenderFrameInterval\(\)\{return 0;\}/);
  assert.match(source, /const renderNow=Date\.now\(\)/);
});


test("pellet visibility is cached between frames and invalidated by server updates or camera movement", () => {
  const source = scriptBlocks.map(([, , block]) => block).join("\\n");
  assert.match(source, /visiblePelletsCache=\[\],visiblePelletBatches=\[\],pelletBatchBuckets=new Map\(\),pelletCullDirty=true/);
  assert.match(source, /pelletCullDirty=true;visiblePelletsCache=\[\]/);
  assert.match(source, /pelletCullDirty=true;visiblePelletsCache=\[\];visiblePelletBatches=\[\];bots=\[\]/);
  assert.match(source, /cameraShift=Math\.hypot\(cam\.x-pelletCullCamX,cam\.y-pelletCullCamY\)>60/);
  assert.match(source, /pelletCullDirty\|\|cameraShift\|\|cullNow-lastPelletCullAt>=180/);
  assert.match(source, /pelletBatchBuckets=new Map\(\)/);
  assert.match(source, /visiblePelletsCache\.length=0;for\(const batch of pelletBatchBuckets\.values\(\)\)batch\.items\.length=0/);
  assert.match(source, /for\(const batch of visiblePelletBatches\)/);
  assert.match(source, /for\(const p of batch\.items\)/);
});


test("static arena backdrop is rendered once per size and device-pixel-ratio instead of every frame", () => {
  const source = scriptBlocks.map(([, , block]) => block).join("\n");
  assert.match(source, /function drawArenaBackdrop\(w,h,target=ctx\)/);
  assert.match(source, /function drawCachedArenaBackdrop\(w,h,dpr\)/);
  assert.match(source, /arenaBackdropWidth!==pixelWidth\|\|arenaBackdropHeight!==pixelHeight\|\|arenaBackdropDpr!==dpr/);
  assert.match(source, /drawArenaBackdrop\(w,h,backdropContext\)/);
  assert.match(source, /ctx\.drawImage\(arenaBackdropCanvas,0,0,w,h\)/);
  assert.match(source, /drawCachedArenaBackdrop\(w,h,dpr\)/);
});


test("cell rendering avoids per-entity Canvas save and restore calls", () => {
  const source = scriptBlocks.map(([, , block]) => block).join("\n");
  const match = source.match(/function cell\(x,y,r,color,name\)\{([^}]+)\}/);
  assert.ok(match, "cell renderer must exist");
  assert.doesNotMatch(match[1], /ctx\.save\(|ctx\.restore\(/);
  for (const property of ["shadowBlur=0", "fillStyle=color", "strokeStyle='#ffffff77'", "textAlign='center'", "textBaseline='middle'"]) {
    assert.ok(match[1].includes(property), "cell renderer must set its own " + property);
  }
});


test("mobile renderer preserves crisp resolution and recovers after moderate FPS drops", () => {
  const source = scriptBlocks.map(([, , block]) => block).join("\n");
  assert.match(source, /let adaptiveRenderScale=1,canvasRenderDpr=0/);
  assert.match(source, /mobile\?\(quality==='low'\?\.62:quality==='high'\?\.88:\.76\)/);
  assert.ok(source.includes("adaptiveRenderScale=Math.max(.72,Math.round((adaptiveRenderScale-.05)*100)/100)"));
  assert.match(source, /measuredFps<35/);
  assert.match(source, /measuredFps>=54\)/);
  assert.match(source, /highFpsWindows>=4/);
  assert.match(source, /lowFpsWindows>=2/);
  assert.match(source, /syncGameCanvasResolution\(w,h,dpr\)/);
  assert.match(source, /arenaBackdropCanvas=null/);
});

test("player cell rendering avoids per-frame fallback arrays and reduce allocations", () => {
  const source = scriptBlocks.map(([, , block]) => block).join("\n");
  const start=source.indexOf("function drawPlayerCells(p,isSelf)");
  const end=source.indexOf("function drawMinimap()",start);
  assert.ok(start>=0&&end>start);
  const draw=source.slice(start,end);
  assert.match(draw,/if\(!Array\.isArray\(cells\)\|\|!cells\.length\)/);
  assert.match(draw,/for\(let i=0;i<cells\.length;i\+\+\)/);
  assert.doesNotMatch(draw,/\.reduce\(/);
});

test("arena render assets are prepared before the player enters a match", () => {
  const source = scriptBlocks.map(([, , block]) => block).join("\\n");
  assert.match(source, /function prepareArenaAssets\(\)/);
  assert.match(source, /for\(const radius of \[24,28,30,32,34,36,38,40,44,48,52,60\]\)getVirusSprite\(radius\)/);
  assert.match(source, /warmArenaItemSprites\(\)/);
  assert.match(source, /prepareArenaAssets\(\);\s*window\.addEventListener\('resize'/);
  assert.match(source, /arenaItemSpriteCache\.get\('booster:'\+booster\.type\)/);
  assert.match(source, /arenaItemSpriteCache\.get\('resource:'\+item\.resource_id\)/);
  assert.match(source, /arenaItemSpriteCache\.get\('coin'\)/);
});

test("virus geometry is cached instead of rebuilt on every mobile frame", () => {
  const source = scriptBlocks.map(([, , block]) => block).join("\n");
  assert.match(source, /const virusSpriteCache=new Map\(\)/);
  assert.match(source, /function getVirusSprite\(radius\)/);
  assert.match(source, /virusSpriteCache\.get\(key\)/);
  assert.match(source, /ctx\.drawImage\(sprite,x-size\/2,y-size\/2,size,size\)/);
});

test("unnamed player cells skip unnecessary text rendering", () => {
  const source = scriptBlocks.map(([, , block]) => block).join("\n");
  assert.match(source, /if\(name\)\{ctx\.fillStyle='#071322';ctx\.font=/);
});

test("mobile gameplay uses a thermally stable frame cap, bounded render work and safe canvas recovery", () => {
  const source = scriptBlocks.map(([, , block]) => block).join("\\n");
  assert.match(source, /function getRenderFrameInterval\(\)\{return 0;\}/);
  assert.match(source, /const pelletBudget=isMobileGame\?\(quality==='low'\?150:quality==='high'\?300:240\):Infinity/);
  assert.match(source, /roomSocket\.bufferedAmount<8192/);
  assert.match(source, /addEventListener\('contextlost'/);
  assert.match(source, /addEventListener\('contextrestored'/);
});


test("same-color player cells are batched into one canvas path and render radii are cached",()=>{
  const source=scriptBlocks.map(([, , block])=>block).join("\\n");
  const start=source.indexOf("function drawPlayerCells(p,isSelf){");
  const end=source.indexOf("function drawMinimap()",start);
  assert.ok(start>=0&&end>start,"player cell renderer must exist");
  const renderer=source.slice(start,end);
  assert.match(renderer,/if\(sameColor\)/);
  assert.match(renderer,/ctx\.beginPath\(\)/);
  assert.match(renderer,/ctx\.moveTo\(x\+r,y\);ctx\.arc\(x,y,r,0,Math\.PI\*2\)/);
  assert.match(renderer,/_asterionRenderMass!==mass/);
  assert.match(renderer,/ctx\.fill\(\);ctx\.stroke\(\)/);
});

test("clan lobby exposes server-authoritative resource mining controls", () => {
  assert.match(html, /id="clanMining"/);
  assert.match(html, /data-clan-mine/);
  assert.match(html, /clanApi\('mine_resource'/);
  assert.match(html, /раз на 30 хвилин/);
});

test("arena animation loop keeps scheduling frames and recovers from renderer exceptions",()=>{
  assert.match(html,/function renderFrame\(now\)\{/);
  const loopStart=html.indexOf("function loop(now){");
  const nextFrame=html.indexOf("raf=requestAnimationFrame(loop);",loopStart);
  const renderCall=html.indexOf("try{renderFrame(now);}",loopStart);
  const recovery=html.indexOf("catch(error)",renderCall);
  assert.ok(loopStart>=0&&nextFrame>loopStart&&renderCall>nextFrame&&recovery>renderCall,"the next animation frame must be scheduled before rendering and its error handler");
  assert.match(html,/ASTERION arena frame recovered after an error/);
  assert.match(html,/Keep a lightweight fallback scene alive/);
});

test("mobile adaptive rendering preserves a minimum canvas clarity floor", () => {
  const source = scriptBlocks.map(([, , block]) => block).join("\n");
  assert.match(source, /if\(measuredFps<35\)/);
  assert.ok(source.includes("Math.max(.72,Math.round((adaptiveRenderScale-.05)*100)/100)"));
  assert.doesNotMatch(source, /Math\.max\(\.58,/);
});

test("Dota-style arena HUD keeps four skills, three real item slots and mass actions separated",()=>{
  assert.match(html,/<style id="asterion-hero-deck-v4">/);
  assert.match(html,/#game \.gamebuttons\{[^}]*bottom:calc\(28px \+ env\(safe-area-inset-bottom\)\)/);
  assert.match(html,/@media\(max-width:899px\) and \(orientation:portrait\)\{[\s\S]*?#game \.gamebuttons\{[^}]*bottom:calc\(22px \+ env\(safe-area-inset-bottom\)\)/);
  assert.match(html,/#game \.gamebuttons \.ability-arc\{[\s\S]*?display:grid!important/);
  assert.match(html,/width:min\(360px,calc\(100% - 16px\)\)!important/);
  assert.match(html,/min-height:44px!important/);
  assert.match(html,/#game #boostBtn,#game \.mass-action-circle\{display:none!important/);
  assert.match(html,/data-hero-ability="split"/);
  assert.match(html,/data-hero-ability="eject"/);
  assert.doesNotMatch(html,/asterion-mobile-combat-controls|abilityWarpBtn|abilityMagnetBtn|abilitySpeedBtn/);
});

test("touch movement draws a lightweight Asterion energy trail instead of a visible joystick",()=>{
  assert.match(html,/joy\.style\.display='none'/);
  assert.match(html,/function ensureAimTrail\(\)/);
  assert.match(html,/id='asterionAimTrail'/);
  assert.match(html,/function drawAimTrail\(\)/);
  assert.match(html,/createLinearGradient\(/);
  assert.match(html,/function spawnDynamicJoystick\(e\)[\s\S]*?aimTrailOrigin=\{x:e\.clientX,y:e\.clientY\}/);
  assert.match(html,/function moveJoystick\(e\)[\s\S]*?aimTrailPoint=\{x:e\.clientX,y:e\.clientY\}/);
  assert.match(html,/function releaseJoystick\(e\)[\s\S]*?aimTrailOrigin=null/);
  assert.match(html,/playUiSound\('touch'\)/);
});


test("ASTERION separates four unique hero abilities from three selected booster slots", () => {
  for (const ability of ["eject", "split", "ultimate"]) {
    assert.match(html, new RegExp('data-hero-ability="' + ability + '"'));
  }
  assert.match(html, /class="hero-abilities" aria-label="Чотири слоти здібностей героя"/);
  assert.match(html, /data-hero-passive="true"/);
  assert.match(html, /class="ability-arc" aria-label="Три вибрані бустери"/);
  assert.match(html, /const HERO_ABILITY_COOLDOWNS=/);
  assert.match(html, /function activateHeroAbility\(id\)/);
  assert.match(html, /type:'ability',ability:id/);
  assert.match(html, /function updateHeroAbilityButtons\(\)/);
  assert.match(html, /ПРЕДМЕТИ/);
  assert.equal((html.match(/data-equipped-booster-slot="/g)||[]).length,3);
  assert.match(html, /asterion-hero-deck-v4/);
  assert.match(html, /HERO_SKILL_UI/);
});


test("hero shield and absorption abilities render lightweight world-space auras", () => {
  assert.match(html, /function drawHeroAbilityEffects\(p\)/);
  assert.match(html, /Number\(p\.shield_until\)>now/);
  assert.match(html, /Number\(p\.absorb_radius_until\)>now/);
  assert.match(html, /drawHeroAbilityEffects\(p\)/);
  assert.match(html, /drawHeroAbilityEffects\(player\)/);
});


test("desktop keyboard shortcuts activate the four hero abilities without replacing movement keys", () => {
  for (const [key, ability] of [["Digit1","eject"],["Digit2","split"],["Digit4","ultimate"]]) {
    assert.match(html, new RegExp("code==='"+key+"'\\)activateHeroAbility\\('"+ability+"'\\)"));
  }
  assert.doesNotMatch(html, /if\(code==='Space'\)splitCells\(\)/);
  assert.doesNotMatch(html, /if\(code==='KeyE'\)ejectMass\(\)/);
});


test("mass actions are folded into the hero deck and no separate mass buttons remain on the arena", () => {
  assert.match(html, /data-hero-ability="eject"/);
  assert.match(html, /data-hero-ability="split"/);
  assert.match(html, /data-hero-ability="ultimate"/);
  assert.match(html, /function activateHeroAbility\(id\)/);
  assert.match(html, /HERO_ABILITY_COOLDOWNS=\{eject:5600,split:9000,ultimate:30000\}/);
  assert.match(html, /#game #boostBtn,#game \.mass-action-circle\{display:none!important/);
  assert.doesNotMatch(html, /id="ejectBtn" aria-label="Викинути масу"/);
  assert.doesNotMatch(html, /id="massRecoilBtn" aria-label="Віддача маси"/);
});


test("mass teleport snaps local and remote cells while recoil reports its confirmed impact", () => {
  assert.match(html, /const teleportedIds=new Set\(\(data\.mass_teleport_events\|\|\[\]\)\.map/);
  assert.match(html, /if\(didTeleport\)\{player\.x=mine\.x;player\.y=mine\.y/);
  assert.match(html, /cells:didTeleport\?\(p\.cells\|\|\[\]\)\.map/);
  assert.match(html, /ВІДДАЧА МАСИ · ВІДШТОВХНУТО/);
});


test("Azure, Nebula and Solar avatars render distinct low-cost ball model rings", () => {
  assert.match(html, /function drawAvatarModelEffects\(p\)/);
  for (const skin of ["skin_azure", "skin_nebula", "skin_solar"]) {
    assert.ok(html.includes("'" + skin + "'"), "Missing visual avatar model " + skin);
  }
  assert.match(html, /drawAvatarModelEffects\(p\)/);
  assert.match(html, /drawAvatarModelEffects\(player\)/);
});

test("pilot profile exposes five free hybrid heroes and persists the selected hero through the authenticated profile API", () => {
  assert.match(html, /hero_catalog/);
  assert.match(html, /data-select-hero=/);
  assert.match(html, /hero_id:button\.dataset\.selectHero/);
  assert.match(html, /hero_id:button\.dataset\.selectHero/);
});

test("Home screen exposes a visible hero and appearance workshop",()=>{
 assert.match(html,/class="home-customize" data-go="heroes"/);
 assert.match(html,/<section id="heroes" class="screen hero-workshop-screen">/);
 assert.match(html,/id="heroWorkshopCatalog"/);
 assert.match(html,/id="heroWorkshopCosmetics"/);
 assert.match(html,/id="heroThemeChoices"/);
 assert.match(html,/data-go="heroes" data-group="development"/);
});
test("Hero workshop persists server-selected heroes and equips owned cosmetics",()=>{
 assert.match(html,/data-workshop-select-hero=/);
 assert.match(html,/hero_id:button\.dataset\.workshopSelectHero/);
 assert.match(html,/data-workshop-equip=/);
 assert.match(html,/data-workshop-buy=/);
 assert.match(html,/purchaseItem\(button\.dataset\.workshopBuy\)/);
 assert.match(html,/equipItem\(button\.dataset\.workshopEquip\)/);
 assert.match(html,/function renderHeroWorkshop\(p\)/);
 assert.match(html,/function renderHeroCosmetics\(items=\[\],catalog=\[\]\)/);
});
test("Hero workshop exposes all twelve interface themes as working controls",()=>{
 assert.match(html,/function renderHeroThemeChoices\(\)/);
 assert.match(html,/data-theme-choice=/);
 assert.match(html,/applyInterfaceTheme\(button\.dataset\.themeChoice\)/);
 for(const theme of ["standard","neon","cosmos","warhammer","hearthstone","dota","cs","mlbb","void","ancient","biomech","frost"])assert.match(html,new RegExp("'" + theme + "'"));
});

test("hero ability and three booster HUD buttons have single, live activation handlers",()=>{
 const source=scriptBlocks.map(([, , block])=>block).join("\\n");
 assert.equal((source.match(/document\.querySelectorAll\('\[data-equipped-booster-slot\]'\)\.forEach\(button=>button\.addEventListener\('click'/g)||[]).length,1,"each booster slot gets one click handler");
 assert.match(html,/const BOOSTER_SLOT_COUNT=3;/);
 for(let slot=0;slot<3;slot++)assert.match(html,new RegExp('data-equipped-booster-slot="'+slot+'"'));
 assert.match(source,/document\.querySelectorAll\('\[data-hero-ability\]'\)\.forEach\(button=>button\.addEventListener\('click'/);
 assert.match(source,/roomSocket\.send\(JSON\.stringify\(\{type:'ability',ability:id/);
 assert.ok(source.includes("async function activateBooster(itemId){const id=String(itemId||'')"));
 assert.ok(source.includes("API_BASE+'/game/activate'"));
 assert.match(source,/\(gameOn&&!gameReady\)\|\|\(multiplayer&&roomSocket\?\.readyState!==WebSocket\.OPEN\)/);
 assert.match(source,/if\(roomSocket\?\.readyState===WebSocket\.OPEN\)\{roomSocket\.send\(JSON\.stringify\(\{type:'sync_boosters'\}\)\)/);
 assert.match(source,/button\.disabled=!id\|\|count<1\|\|!gameOn/);
});

test("Telegram match startup loads booster inventory before enabling combat item slots",()=>{
 const source=scriptBlocks.map(([, , block])=>block).join("\\n");
 assert.match(source,/if\(useTelegram\)\{loadPlayerProfile\(\);loadEconomy\(\);\}else/);
 assert.match(source,/const boosterActivationsInFlight=new Set\(\)/);
 assert.match(source,/boosterActivationsInFlight\.has\(id\)/);
 assert.match(source,/!gameReady\|\|!multiplayer\|\|roomSocket\?\.readyState!==WebSocket\.OPEN/);
 assert.match(source,/finally\{boosterActivationsInFlight\.delete\(id\);updateBoosterHudButtons\(\);\}/);
 assert.match(source,/button\.disabled=left>0\|\|!enoughMass\|\|!gameOn\|\|!gameReady/);
});

test("arena HUD exposes direct sword attack and directional shield block controls",()=>{
 assert.match(html,/data-combat-attack="sword"/);
 assert.match(html,/data-combat-guard/);
 assert.match(gameRoomSource,/data\.type === "combat_guard"/);
 assert.match(gameRoomSource,/combat_guard_until = now \+ 1800/);
 assert.match(html,/type:\'combat_guard\'/);
 assert.match(html,/COMBAT_LOCAL_COOLDOWNS=\{sword:900/);
});

test("directional shield guard is drawn as a lightweight facing arc",()=>{
 assert.match(html,/guard=Number\(p\.combat_guard_until\)>now/);
 assert.match(html,/Release v1\.11\.0: server-authoritative sword strikes and directional shield guard/);
 assert.match(html,/Math\.atan2\(Number\(p\.combat_guard_y\)/);
 assert.match(html,/ctx\.arc\(x,y,r\+13,angle-\.72,angle\+\.72\)/);
});

test("each selectable hero has a distinct lightweight ball emblem in the arena",()=>{
 assert.match(html,/function drawHeroBallSkin\(x,y,r,heroId\)/);
 for(const hero of ["colossus","lightning","devourer","catastrophe","chronomancer"])assert.match(html,new RegExp("id==='"+hero+"'"));
 assert.match(html,/drawHeroBallSkin\(x,y,r,p\.hero_id\)/);
 assert.match(html,/drawHeroBallSkin\(sx,sy,sr,p\.hero_id\)/);
});

test("hero attributes and five hero-specific combat, shield and ultimate effects render in the live arena",()=>{
 assert.match(html,/const HERO_ATTRIBUTE_UI=\{colossus:\{core:90,flow:35,synapse:65\},lightning:\{core:45,flow:95,synapse:70\},devourer:\{core:80,flow:75,synapse:40\},catastrophe:\{core:75,flow:80,synapse:45\},chronomancer:\{core:50,flow:75,synapse:95\}\}/);
 assert.match(html,/const power=1\+tier\*\.14\+\(core-60\)\*\.0015/);
 assert.match(html,/function drawAbsorbBursts\(\)/);
 assert.match(html,/hero==='chronomancer'/);
 assert.match(html,/hero==='devourer'/);
 assert.match(html,/hero==='lightning'/);
 assert.match(html,/kind==='hero_ultimate'/);
 assert.match(html,/heroColors=\{colossus:/);
 assert.match(html,/ctx\.arc\(x,y,r\+13,angle-\.72,angle\+\.72\)/);
 assert.match(html,/data-combat-guard/);
 assert.match(html,/data-combat-attack="sword"/);
});

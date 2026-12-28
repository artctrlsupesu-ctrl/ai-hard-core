import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import { chromium, firefox, webkit } from "playwright";

const root = resolve(process.cwd(), "miniapp");
const mime = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".jpg": "image/jpeg"
};
const server = createServer(async (request, response) => {
  try {
    const pathname = decodeURIComponent(new URL(request.url || "/", "http://127.0.0.1").pathname);
    const relative = pathname === "/" ? "/index.html" : pathname;
    const file = resolve(root, "." + relative);
    if (file !== root && !file.startsWith(root + sep)) {
      response.writeHead(403).end("Forbidden");
      return;
    }
    const body = await readFile(file);
    response.writeHead(200, { "Content-Type": mime[extname(file)] || "application/octet-stream", "Cache-Control": "no-store" });
    response.end(body);
  } catch {
    response.writeHead(404).end("Not found");
  }
});
await new Promise(resolveListen => server.listen(0, "127.0.0.1", resolveListen));
const address = server.address();
const origin = `http://127.0.0.1:${address.port}`;
const engines = [
  ["Chromium", chromium],
  ["Firefox", firefox],
  ["WebKit", webkit]
];
const viewports = [
  { name: "small-portrait", width: 320, height: 568 },
  { name: "large-portrait", width: 390, height: 844 },
  { name: "landscape-phone", width: 844, height: 390 },
  { name: "desktop", width: 1365, height: 768 }
];
let failures = [];
try {
  for (const [engineName, engine] of engines) {
    const browser = await engine.launch({ headless: true });
    for (const viewport of viewports) {
      const page = await browser.newPage({ viewport: { width: viewport.width, height: viewport.height } });
      const pageErrors = [];
      page.on("pageerror", error => pageErrors.push(error.message));
      await page.route("**/*", route => {
        const url = new URL(route.request().url());
        return url.origin === origin ? route.continue() : route.abort();
      });
      await page.addInitScript(() => {
        const noop = () => {};
        window.Telegram = { WebApp: {
          initData: "",
          initDataUnsafe: {},
          platform: "unknown",
          version: "7.0",
          colorScheme: "dark",
          themeParams: {},
          viewportHeight: window.innerHeight,
          viewportStableHeight: window.innerHeight,
          isExpanded: true,
          ready: noop,
          expand: noop,
          close: noop,
          onEvent: noop,
          offEvent: noop,
          disableVerticalSwipes: noop,
          enableClosingConfirmation: noop,
          requestFullscreen: () => Promise.resolve(),
          exitFullscreen: noop,
          isVersionAtLeast: () => true,
          setHeaderColor: noop,
          setBackgroundColor: noop,
          setBottomBarColor: noop,
          BackButton: { show: noop, hide: noop, onClick: noop, offClick: noop },
          MainButton: { show: noop, hide: noop, setText: noop, onClick: noop, offClick: noop, showProgress: noop, hideProgress: noop },
          HapticFeedback: { impactOccurred: noop, notificationOccurred: noop, selectionChanged: noop }
        }};
      });
      await page.goto(origin, { waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => document.querySelector("#home")?.classList.contains("active"), null, { timeout: 15000 });
      await page.waitForTimeout(80);
      await page.evaluate(() => {
        const game = document.querySelector("#game");
        game?.classList.add("active");
      });
      await page.waitForTimeout(80);
      const metrics = await page.evaluate(() => {
        const game = document.querySelector("#game");
        const arc = game?.querySelector(".ability-arc");
        const buttons = [...(arc?.querySelectorAll("[data-equipped-booster-slot]") || [])];
        const skills = [...(game?.querySelectorAll("[data-hero-ability], [data-hero-passive]") || [])];
        const skillRects = skills.map(button => { const rect=button.getBoundingClientRect(); return {x:rect.x,y:rect.y,right:rect.right,bottom:rect.bottom,width:rect.width,height:rect.height}; });
        const deck=game?.querySelector(".gamebuttons")?.getBoundingClientRect();
        const massActions=game?.querySelector(".mass-action-circle")?.getBoundingClientRect();
        const boost=game?.querySelector("#boostBtn")?.getBoundingClientRect();
        const rectOverlap=(a,b)=>!!a&&!!b&&Math.min(a.right,b.right)-Math.max(a.left,b.left)>1&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1;
        const hudOverlap={deckMass:rectOverlap(deck,massActions),deckBoost:rectOverlap(deck,boost)};
        const skillOverlaps=[];
        for(let i=0;i<skillRects.length;i++)for(let j=i+1;j<skillRects.length;j++){const a=skillRects[i],b=skillRects[j];if(Math.min(a.right,b.right)-Math.max(a.x,b.x)>1&&Math.min(a.bottom,b.bottom)-Math.max(a.y,b.y)>1)skillOverlaps.push([i,j]);}
        const rects = buttons.map(button => {
          const rect = button.getBoundingClientRect();
          return { x: rect.x, y: rect.y, right: rect.right, bottom: rect.bottom, width: rect.width, height: rect.height };
        });
        const overlaps = [];
        for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
          const a = rects[i], b = rects[j];
          if (Math.min(a.right, b.right) - Math.max(a.x, b.x) > 1 &&
              Math.min(a.bottom, b.bottom) - Math.max(a.y, b.y) > 1) overlaps.push([i, j]);
        }
        return {
          slotCount: buttons.length,
          skillCount: skills.length,
          skillRects,
          deckRect: deck ? {x:deck.x,y:deck.y,right:deck.right,bottom:deck.bottom,width:deck.width,height:deck.height} : null,
          hudOverlap,
          skillOverlaps,
          gridDisplay: arc ? getComputedStyle(arc).display : "missing",
          rects,
          overlaps,
          width: innerWidth,
          height: innerHeight,
          scrollWidth: document.documentElement.scrollWidth
        };
      });
      console.log(`BROWSER_METRICS ${engineName} ${viewport.name} ${JSON.stringify(metrics)}`);
      assert.equal(metrics.slotCount, 3, `${engineName} ${viewport.name}: exactly three selected booster slots render`);
      assert.equal(metrics.skillCount, 4, `${engineName} ${viewport.name}: four hero skills`);
      assert.ok(metrics.deckRect && metrics.deckRect.x>=-1 && metrics.deckRect.y>=-1 && metrics.deckRect.right<=metrics.width+1 && metrics.deckRect.bottom<=metrics.height+1, `${engineName} ${viewport.name}: full hero and item deck stays on screen`);
      assert.ok(metrics.rects.every(rect=>rect.width>=40&&rect.height>=40&&rect.x>=-1&&rect.y>=-1&&rect.right<=metrics.width+1&&rect.bottom<=metrics.height+1), `${engineName} ${viewport.name}: all three booster slots stay visible and tappable`);
      assert.ok(metrics.skillRects.every(rect => rect.width >= 44 && rect.height >= 44), `${engineName} ${viewport.name}: hero skills retain 44px touch targets`);
      assert.ok(Math.max(...metrics.skillRects.map(rect=>rect.width))-Math.min(...metrics.skillRects.map(rect=>rect.width))<=2, `${engineName} ${viewport.name}: all four hero slots have equal width`);
      assert.equal(metrics.skillOverlaps.length, 0, `${engineName} ${viewport.name}: hero skills do not overlap`);
      assert.equal(metrics.hudOverlap.deckMass, false, `${engineName} ${viewport.name}: skill deck and mass controls stay separated`);
      assert.equal(metrics.hudOverlap.deckBoost, false, `${engineName} ${viewport.name}: skill deck and boost control stay separated`);
      assert.ok(metrics.skillRects.every(rect => rect.x >= -1 && rect.y >= -1 && rect.right <= metrics.width + 1 && rect.bottom <= metrics.height + 1), `${engineName} ${viewport.name}: hero skills stay inside viewport`);
      assert.equal(metrics.gridDisplay, "grid", `${engineName} ${viewport.name}: booster grid layout`);
      assert.ok(metrics.rects.every(rect => rect.width > 0 && rect.height > 0), `${engineName} ${viewport.name}: all slots have dimensions`);
      assert.ok(metrics.rects.every(rect => rect.width >= 44 && rect.height >= 44), `${engineName} ${viewport.name}: slots retain 44px touch targets`);
      assert.ok(metrics.rects.every(rect => rect.x >= -1 && rect.y >= -1 && rect.right <= metrics.width + 1 && rect.bottom <= metrics.height + 1), `${engineName} ${viewport.name}: slots remain inside the viewport: ${JSON.stringify(metrics)}`);
      assert.equal(metrics.overlaps.length, 0, `${engineName} ${viewport.name}: booster slots do not overlap`);
      assert.ok(metrics.scrollWidth <= metrics.width + 4, `${engineName} ${viewport.name}: no horizontal page overflow`);
      console.log(`BROWSER_SMOKE ${engineName} ${viewport.name} ${JSON.stringify({ slots: metrics.slotCount, grid: metrics.gridDisplay, overlaps: metrics.overlaps.length, scrollWidth: metrics.scrollWidth })}`);
      assert.deepEqual(pageErrors, [], `${engineName} ${viewport.name}: no uncaught page errors`);
      await page.close();
    }
    await browser.close();
  }
} finally {
  await new Promise(resolveClose => server.close(resolveClose));
}

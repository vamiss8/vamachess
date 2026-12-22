const {chromium} = require("playwright-core");
const assert = require("node:assert/strict");
const path = require("node:path");
const {pathToFileURL} = require("node:url");

(async () => {
  const browser = await chromium.launch({channel:"chrome", headless:true});
  try {
    const page = await browser.newPage({offline:true});
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(pathToFileURL(path.resolve(__dirname, "../dist/vamachess/vamachess.html")).href);
    const sizes = [[320,568],[375,667],[390,844],[700,768],[768,1024],[1280,720],[1366,768],[1920,1080]];
    for (const [width,height] of sizes) {
      await page.setViewportSize({width,height});
      await page.waitForFunction(() => $("training-navigation").parentElement.id ===
        (innerWidth<=700 ? "mobile-training-navigation" : "training-actions"));
      assert.ok(await page.evaluate(() => {
        const nav = document.querySelector("nav");
        return nav.scrollWidth <= nav.clientWidth && document.body.scrollWidth <= innerWidth &&
          $("board").getBoundingClientRect().bottom <= innerHeight &&
          $("next").getBoundingClientRect().bottom <= innerHeight;
      }), "Training layout at " + width);
    }

    for (const selector of ["#next", "#practice-line"]) {
      if (selector==="#practice-line") await page.click('[data-tab="theory"]');
      await page.hover(selector);
      assert.ok(await page.locator(selector).evaluate(button => {
        const style = getComputedStyle(button);
        const channels = rgb => rgb.match(/\d+/g).slice(0,3).map(Number);
        return Math.max(...channels(style.color)) < 60 && Math.min(...channels(style.backgroundColor)) > 190;
      }), "Dark text on a light hover background for " + selector);
    }

    await page.click('[data-tab="practice"]');
    await page.evaluate(() => {
      const line = data.lines.vienna.reduce((longest,item) => item.s.length>longest.s.length ? item : longest);
      const game = gameFrom(line.s);
      enterPlay(game,line,"vienna",game.turn()==="w",false);
    });
    const currentVisible = () => page.evaluate(() => {
      const list = $("practice-moves");
      const box = list.getBoundingClientRect();
      const current = list.querySelector("[aria-current]").getBoundingClientRect();
      return current.top >= box.top && current.bottom <= box.bottom && list.scrollWidth <= list.clientWidth;
    });
    for (const [width,height] of sizes) {
      await page.setViewportSize({width,height});
      await page.click("#history-first");
      await page.click("#history-forward");
      assert.ok(await currentVisible(), "First move at " + width);
      assert.ok(await page.evaluate(() => {
        const list = $("practice-moves");
        const [white,black,next] = [...list.querySelectorAll("button")].map(b => b.getBoundingClientRect());
        return white.y===black.y && white.x<black.x && white.x===next.x && white.y<next.y &&
          list.scrollHeight>list.clientHeight && list.querySelector(".history-marker") &&
          $("history-controls").getBoundingClientRect().bottom+scrollY<=innerHeight &&
          document.body.scrollWidth<=innerWidth;
      }), "Practice layout at " + width);
      await page.click("#history-last");
      assert.ok(await currentVisible(), "Last move at " + width);
    }
    assert.deepEqual(errors, []);
    console.log("Menu, board controls and scrolling move columns verified at " + sizes.length + " sizes");
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });

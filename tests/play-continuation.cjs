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
    await page.goto(pathToFileURL(path.resolve(__dirname,"../dist/vamachess/vamachess.html")).href);
    const button = name => page.getByRole("button", {name, exact:true});
    const undo = button("Undo move");
    await button("Practice").click();
    await page.locator("#play-length").selectOption("game");
    await page.locator("#play-strength").selectOption("20");
    assert.equal(await page.locator("#page-detail").textContent(),"Stockfish 19 · Browser Lite");
    await page.evaluate(() => enterPlay(gameFrom(["f3","e5","g4"]), {title:"Mate exercise"}, "french", false, false));
    assert.equal(await button("Play to game end").isVisible(), false);
    await page.locator('[data-square="d8"]').click();
    await page.locator('[data-square="h4"]').click();
    await page.waitForFunction(() => livePractice.done && livePractice.game.isCheckmate());
    await undo.click();
    assert.deepEqual(await page.evaluate(() => livePractice.game.history()), ["f3","e5","g4"]);
    assert.equal(await page.evaluate(() => practiceBoard().active && livePractice.limit === Infinity), true);

    await page.evaluate(() => {
      enterPlay(gameFrom(["e4","e5"]), {title:"Short exercise"}, "vienna", true, false, 1);
      void makePracticeMove(livePractice,"g1f3");
    });
    await page.waitForFunction(() => livePractice.done && livePractice.message.startsWith("Move target reached."));
    const completedLine = await page.evaluate(() => livePractice.game.history());
    await button("Play to game end").click();
    assert.deepEqual(await page.evaluate(() => livePractice.game.history()), completedLine);
    assert.equal(await page.evaluate(() => practiceBoard().active && livePractice.limit === Infinity), true);
    await undo.click();
    assert.deepEqual(await page.evaluate(() => livePractice.game.history()), ["e4","e5"]);
    assert.equal(await page.evaluate(() => livePractice.grades.size), 0);
    assert.equal(await undo.isVisible(), false);

    await page.clock.install();
    await page.evaluate(() => {
      const evaluate = evaluateFen;
      evaluateFen = (fen,options) => options?.opponent && options.skill===20 && options.nodes===110000
        ? new Promise(resolve => { window.completeOldReply = resolve; })
        : evaluate(fen,options);
      void makePracticeMove(livePractice,"g1f3");
    });
    await page.waitForFunction(() => livePractice.wait && typeof window.completeOldReply==="function");
    await undo.click();
    await page.evaluate(() => window.completeOldReply({move:"b8c6"}));
    await page.clock.runFor(500);
    assert.deepEqual(await page.evaluate(() => livePractice.game.history()), ["e4","e5"]);
    assert.equal(await page.evaluate(() => practiceBoard().active && livePractice.error === ""), true);
    assert.deepEqual(errors, []);
    console.log("Full-length practice, checkmate, undo, and outdated reply handling verified");
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });

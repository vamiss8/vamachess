const {chromium} = require("playwright-core");
const assert = require("node:assert/strict");
const path = require("node:path");
const {pathToFileURL} = require("node:url");

(async () => {
  const browser = await chromium.launch({channel:"chrome", headless:true});
  try {
    const page = await browser.newPage({offline:true});
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(pathToFileURL(path.resolve(__dirname,"../dist/vamachess/vamachess.html")).href);
    const button = name => page.getByRole("button", {name, exact:true});
    const undo = button("Undo move");
    await button("Practice").click();
    await page.locator("#play-length").selectOption("game");
    await page.locator("#play-strength").selectOption("20");
    assert.equal(await page.locator("#page-detail").textContent(),"Stockfish 19 · Browser Lite");
    const opening=["e4","e5","Nc3","Bc5","Nf3","Nc6","Nxe5","f5"];
    await page.evaluate(moves=>{
      const line=data.lines.vienna.find(item=>item.s.join(" ")===moves.slice(0,-1).join(" "));
      enterPlay(gameFrom(moves),line,"vienna",true,false);
    },opening);
    const history=()=>page.evaluate(()=>livePractice.game.history());
    const view=()=>page.evaluate(()=>livePractice.view);
    assert.ok(await undo.isEnabled());
    assert.ok(await button("Finish and review").isVisible());
    await button("Previous move").click();
    assert.equal(await view(),7);
    assert.equal(await page.evaluate(()=>practiceBoard().last),"f3e5");
    await page.keyboard.press("ArrowLeft");
    assert.equal(await view(),6);
    await page.keyboard.press("ArrowRight");
    assert.equal(await view(),7);
    await button("First position").click();
    assert.equal(await page.evaluate(()=>practiceBoard().fen===new Chess().fen()),true);
    await button("Next move").click();
    assert.equal(await view(),1);
    await button("Latest position").click();
    assert.equal(await view(),null);
    assert.deepEqual(await history(),opening);
    assert.ok(await page.evaluate(()=>practiceBoard().active));
    await undo.click();
    assert.deepEqual(await history(),opening.slice(0,6));
    await page.locator('#practice-moves [data-move-index="3"]').click();
    await button("Continue here").click();
    assert.deepEqual(await history(),opening.slice(0,4));
    assert.ok(await page.evaluate(()=>practiceBoard().active && !livePractice.own.length));
    await button("First position").click();
    await button("Continue here").click();
    assert.deepEqual(await history(),[]);
    assert.ok(await undo.isDisabled());
    await button("Finish and review").click();
    assert.ok(await button("Start position").isVisible());
    await page.evaluate(() => enterPlay(gameFrom(["f3","e5","g4"]), {title:"Mate exercise"}, "french", false, false));
    assert.equal(await button("Play to game end").isVisible(), false);
    await page.locator('[data-square="d8"]').click();
    await page.locator('[data-square="h4"]').click();
    await page.waitForFunction(() => livePractice.done && livePractice.game.isCheckmate());
    await page.keyboard.press("ArrowLeft");
    assert.equal(await view(),3);
    await page.keyboard.press("ArrowRight");
    assert.equal(await view(),null);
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
    assert.ok(await undo.isEnabled());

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
    await page.evaluate(()=>{
      window.completeOldReply=null;
      void makePracticeMove(livePractice,"g1f3");
    });
    await page.waitForFunction(()=>typeof window.completeOldReply==="function");
    await page.locator('[data-square="f1"]').click();
    await page.locator('[data-square="c4"]').click();
    assert.ok(await page.evaluate(()=>pendingPremove!==null));
    await button("First position").click();
    await button("Continue here").click();
    await page.evaluate(()=>window.completeOldReply({move:"b8c6"}));
    await page.clock.runFor(500);
    assert.deepEqual(await history(),[]);
    assert.ok(await page.evaluate(()=>practiceBoard().active && !pendingPremove && livePractice.grades.size===0));
    await button("Training").click();
    assert.ok(await page.locator("#history-controls").isHidden());
    assert.deepEqual(errors, []);
    console.log("Live history, branching, opening undo, checkmate, and stale replies verified");
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });

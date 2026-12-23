const {chromium} = require("playwright-core");
const assert = require("node:assert/strict");
const path = require("node:path");
const {pathToFileURL} = require("node:url");

(async () => {
  const browser = await chromium.launch({channel:"chrome", headless:true});
  try {
    const page = await browser.newPage({offline:true, viewport:{width:375,height:667}, isMobile:true, hasTouch:true});
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(pathToFileURL(path.resolve(__dirname, "../dist/vamachess/vamachess.html")).href);
    const next = page.getByRole("button", {name:"Next line", exact:true});
    const toggle = page.getByRole("button", {name:"Auto-next", exact:true});
    const countdown = () => page.locator("#next").evaluate(button =>
      button.getAnimations().map(animation => animation.effect.getTiming().duration));
    const board = await page.locator("#board").boundingBox();
    const button = await next.boundingBox();
    assert.ok(button.y >= board.y+board.height && button.y+button.height <= 667);
    assert.equal(await page.getByRole("heading", {name:"Module plan"}).count(), 0);
    assert.equal(await toggle.getAttribute("aria-pressed"), "false");

    await page.clock.install();
    const finishLine = () => page.evaluate(() => {
      const group = $("module").value;
      const line = data.lines[group][0];
      startLine(group, line, line.u.length-1);
      if (!exercise.wait) attempt(line.u.at(-1), false);
    });
    const stillDone = () => page.evaluate(() => exercise.done);
    await finishLine();
    await page.clock.runFor(450);
    assert.equal(await stillDone(), true);
    await page.clock.runFor(3000);
    assert.equal(await stillDone(), true);

    await toggle.tap();
    assert.deepEqual(await countdown(), [3000]);
    await page.clock.runFor(2400);
    assert.equal(await stillDone(), true);
    await page.waitForFunction(() => !exercise.done);
    await finishLine();
    await page.clock.runFor(450);
    await next.tap();
    assert.deepEqual(await countdown(), []);
    await page.evaluate(() => window.testExercise = exercise);
    await page.clock.runFor(3100);
    assert.equal(await page.evaluate(() => exercise === window.testExercise), true);

    await page.locator("#module").selectOption("errors");
    const nextPosition = page.getByRole("button", {name:"Next position", exact:true});
    assert.equal(await nextPosition.count(), 1);
    await page.setViewportSize({width:320,height:568});
    assert.equal((await nextPosition.boundingBox()).height, (await toggle.boundingBox()).height);
    await page.setViewportSize({width:375,height:667});
    await page.evaluate(() => attempt(allowed()[0], false));
    assert.deepEqual(await countdown(), [7000]);
    await page.clock.runFor(6400);
    assert.equal(await stillDone(), true);
    await page.waitForFunction(() => !exercise.done);

    await page.evaluate(()=>{
      imported.games.push({id:"local-first",s:["a3"],white:true,date:"2026-12-01",time:"300"});
      imported.cards.push({id:"local-first",ply:0,best:"e2e4",bestCp:30,playedCp:0,
        line:["e4"],playedLine:["a3"],text:"First move"});
      rebuildImportedCards();
      $("error-family").value="imports";
      $("mode").value="review";
      newExercise();
      attempt("e2e4",false);
    });
    await page.clock.runFor(7100);
    assert.equal(await page.locator("#feedback-title").textContent(),"Nothing due for review");
    assert.equal(await page.locator("#progress").textContent(),"Correct 1/1 · 0 due");
    await page.locator("#mode").selectOption("main");
    await page.evaluate(() => attempt(allowed()[0], false));
    await toggle.tap();
    assert.deepEqual(await countdown(), []);
    await page.clock.runFor(7200);
    assert.equal(await stillDone(), true);
    await page.emulateMedia({reducedMotion:"reduce"});
    await toggle.tap();
    assert.deepEqual(await countdown(), []);
    await page.getByRole("button", {name:"Theory", exact:true}).tap();
    await page.clock.runFor(7200);
    assert.equal(await nextPosition.isVisible(), false);
    await page.reload();
    assert.equal(await toggle.getAttribute("aria-pressed"), "true");
    await page.setViewportSize({width:1360,height:850});
    await page.waitForFunction(() => $("training-navigation").parentElement.id === "training-actions");
    const sampled=await page.evaluate(() => {
      $("module").value="french";
      $("mode").value="main";
      const pool=data.lines.french.filter(line=>line.source==="course");
      localStorage.removeItem(trainingCycleKey("french","main"));
      const seen=new Set();
      for (let i=0;i<pool.length;i++) {
        newExercise();
        seen.add(exercise.line);
      }
      const last=exercise.line;
      newExercise();
      const different=last!==exercise.line;
      const deep=data.lines.french.find(line=>line.drillAt);
      startLine("french",deep);
      return {unique:seen.size,total:pool.length,different,startsAtReply:exercise.at===deep.drillAt};
    });
    assert.equal(sampled.unique,sampled.total);
    assert.ok(sampled.different && sampled.startsAtReply);
    await page.locator("#module").selectOption("vienna");
    const chosen=await page.evaluate(() => trainingLineKey(exercise.line));
    await page.reload();
    assert.equal(await page.evaluate(() => trainingLineKey(exercise.line)),chosen);

    await page.evaluate(() => {
      // Older saves can include positions absent from the current repertoire.
      progress["vienna/obsolete"]={attempts:1,right:0,misses:1,streak:0,due:0};
      status();
    });
    const review = page.locator("#training-review");
    assert.ok(await review.isHidden());
    await page.evaluate(() => {
      const start=data.starts.vienna;
      const at=start + start%2 + 2;
      const line=data.lines.vienna.find(item=>item.source==="course" &&
        item.u.length>at && !item.drillAt);
      startLine("vienna",line,at);
      savePositionAttempt(currentKey(),"miss");
      window.retryStart={line,at,key:currentKey()};
      status();
    });
    assert.equal(await review.textContent(),"Review due (1)");
    await review.click();
    assert.equal(await page.locator("#mode").inputValue(),"review");
    assert.ok(await review.isHidden());
    assert.equal(await page.evaluate(() => currentKey()),await page.evaluate(() => window.retryStart.key));

    const retry=page.getByRole("button",{name:"Retry",exact:true});
    const start=await page.evaluate(() => {
      const {line,at}=window.retryStart;
      startLine("vienna",line,at);
      return statePosition();
    });
    assert.ok(await retry.isHidden());
    await page.evaluate(async () => {
      const clock=window.setTimeout;
      while (!exercise.done) {
        if (exercise.wait) await new Promise(resolve=>clock(resolve,450));
        else attempt(allowed()[0],false);
      }
    });
    await retry.click();
    assert.equal(await page.evaluate(() => statePosition()),start);
    assert.ok(await retry.isHidden());

    await page.locator("#mode").selectOption("main");
    await page.locator("#module").selectOption("errors");
    const card=await page.evaluate(() => {
      const current=exercise.card;
      attempt(allowed()[0],false);
      return cardProgressKey(current);
    });
    await retry.click();
    assert.equal(await page.evaluate(() => cardProgressKey(exercise.card)),card);
    assert.ok(await retry.isHidden());
    assert.deepEqual(errors, []);
    console.log("Mobile navigation, auto-next, review shortcut and retry verified");
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });

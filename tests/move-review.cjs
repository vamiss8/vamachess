const {chromium}=require("playwright-core");
const assert=require("node:assert/strict");
const path=require("node:path");
const {pathToFileURL}=require("node:url");
const root=path.resolve(__dirname,"..");
const url=pathToFileURL(path.join(root,"dist","vamachess","vamachess.html")).href;

const button=(page,text)=>page.getByRole("button",{name:text,exact:true});
const square=(page,name)=>page.locator(`[data-square=${name}]`);

(async()=>{
  const chrome=await chromium.launch({channel:"chrome",headless:true});
  const context=await chrome.newContext({offline:true,viewport:{width:1440,height:1040}});
  const page=await context.newPage();
  page.setDefaultTimeout(15000);
  const errors=[];
  page.on("pageerror",error=>errors.push(String(error)));
  await page.goto(url);
  assert.equal(await page.title(),"vamachess");
  assert.equal(await page.locator(".brand small").count(),0);
  await page.getByText("Opponent played Nf6",{exact:true}).waitFor();
  await square(page,"f2").click();
  await square(page,"f4").click();
  await square(page,"e4").click();
  await square(page,"e5").click();
  await page.waitForFunction(()=>exercise.line.s[exercise.at-1]==="Ng8");
  assert.deepEqual(await page.evaluate(()=>exercise.line.s.slice(4,8)),["f4","exf4","e5","Ng8"]);
  assert.equal(await page.evaluate(()=>pendingPremove),null);
  await page.locator(".sound-menu summary").click();
  await button(page,"Test sound").click();
  await page.waitForFunction(()=>audio?.state==="running");
  const sounds=await page.evaluate(async()=>{
    const expected=["white","black","white","black","check","check","check","wrong","done"];
    const buffers=await soundBuffers;
    const played=[];
    const start=AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start=function(when) {
      const match=[...buffers].find(([,buffer])=>buffer===this.buffer);
      played.push({event:match?.[0],when,duration:this.buffer.duration});
      return start.call(this,when);
    };
    try {
      await moveSound("Nf3","w");
      await moveSound("Nc6","b");
      await moveSound("exd5","w");
      await moveSound("dxe4","b");
      await moveSound("Bb5+","w");
      await moveSound("Nxf3+","b");
      await moveSound("Qxh7#","w");
      await playSound("wrong");
      await playSound("done");
      return {played,expected:expected.filter(event=>Object.hasOwn(soundSources,event))};
    } finally { AudioBufferSourceNode.prototype.start=start; }
  });
  assert.deepEqual(sounds.played.map(event=>event.event),sounds.expected);
  const lastCheck=sounds.played.filter(event=>event.event==="check").at(-1);
  const done=sounds.played.find(event=>event.event==="done");
  if (lastCheck && done) assert.ok(done.when>=lastCheck.when+lastCheck.duration);
  assert.equal(await page.locator(".sound-menu input[type=file]").count(),0);
  await page.locator(".sound-menu summary").click();
  await button(page,"Practice").click();
  await page.locator("#eval-strip").waitFor();
  await page.waitForFunction(()=>document.querySelector("#eval-score").textContent!=="…");
  assert.ok((await page.locator("#eval-strip").boundingBox()).x<(await page.locator("#board").boundingBox()).x);
  await page.evaluate(()=>enterPlay(gameFrom(["e4","e5","Bc4","Nc6","Qh5"]),{title:"Test position",note:""},"french",false,true));
  await square(page,"g8").click();
  await square(page,"f6").click();
  await page.getByText("Try again",{exact:true}).waitFor();
  assert.match(await page.locator("#practice-feedback").textContent(),/Blunder · Nf6.*Позиция возвращена/);
  const mistake=page.locator('#board [data-square="g8"] .move-marker[data-grade=blunder]');
  await mistake.waitFor();
  assert.equal(await mistake.textContent(),"??");
  assert.equal(await mistake.getAttribute("aria-label"),"Blunder");
  assert.equal(await page.evaluate(()=>livePractice.game.get("g8").type),"n");
  await button(page,"Play best move").click();
  await page.waitForFunction(()=>livePractice.own.length===1 && livePractice.grades.get(5)?.review && practiceBoard().active);
  assert.ok(["great","best","excellent","brilliant"].includes(await page.evaluate(()=>livePractice.grades.get(5).review.key)));
  await page.waitForFunction(()=>livePractice.grades.get(6)?.review);
  const reply=await page.evaluate(()=>livePractice.game.history({verbose:true}).at(-1).to);
  await square(page,reply).locator(".move-marker").waitFor();
  assert.equal(await page.locator("#practice-moves .history-marker").count(),2);
  assert.equal(await page.locator("#practice-moves .history-marker").last().getAttribute("data-grade"),
    await square(page,reply).locator(".move-marker").getAttribute("data-grade"));
  assert.match(await page.locator("#practice-moves .history-marker").first().textContent(),/^[★!✓+]+$/);
  await button(page,"Finish and review").click();
  await page.getByText("Practice complete",{exact:true}).waitFor();
  await page.locator("#practice-moves [data-move-index='5'] .history-marker").click();
  await page.getByText("Engine comparison",{exact:true}).waitFor();
  const replay=await page.evaluate(()=>livePractice.game.history({verbose:true})[5].to);
  await square(page,replay).locator(".move-marker").waitFor();
  assert.equal(await page.getByText("How ratings work",{exact:true}).count(),0);
  const accepted=await page.evaluate(async()=>{
    const originalReview=reviewPracticeMove;
    const originalReply=replyPlay;
    const kept=[];
    try {
      replyPlay=async()=>{};
      for (const key of ["good","inaccuracy","mistake","miss"]) {
        enterPlay(gameFrom(["e4","e5"]),{title:"Coach test"},"vienna",true,true);
        reviewPracticeMove=async move=>({key,move,loss:175,best:{move:"g1f3",pv:["g1f3"]},played:{pv:["d2d3"]}});
        await coachMove(livePractice,"d2d3");
        kept.push(livePractice.game.history().at(-1));
      }
    } finally {
      reviewPracticeMove=originalReview;
      replyPlay=originalReply;
    }
    return kept;
  });
  assert.deepEqual(accepted,["d3","d3","d3","d3"]);
  await page.evaluate(()=>enterPlay(gameFrom(["e4"]),{title:"Test position",note:""},"vienna",true,false));
  await square(page,"g1").click();
  await square(page,"f3").click();
  await page.waitForFunction(()=>livePractice.own.some(step=>step.move.san==="Nf3"));
  await page.waitForFunction(()=>practiceBoard().active);
  await page.locator("#practice-type").selectOption("exam");
  assert.ok(await page.locator("#eval-strip").isHidden());
  await button(page,"Analysis").click();
  await page.getByText("962 games",{exact:true}).waitFor();
  assert.equal(await page.locator("#report-scope").count(),0);
  assert.equal(await page.getByText("5+0 Blitz",{exact:true}).count(),0);
  const combined=await page.evaluate(()=>{
    imported.games.push({date:"2026-12-14",white:true,time:"900+10",score:1,timeout:false,s:["e4","e5","Nc3"]});
    const s=fullArchiveStats();
    return {count:s.count,vienna:s.filters.find(row=>row.name==="Vienna Game").result};
  });
  assert.deepEqual(combined,{count:963,vienna:[91,5,63]});
  const mobile=await context.newPage();
  await mobile.setViewportSize({width:390,height:844});
  await mobile.goto(url);
  await button(mobile,"Practice").click();
  await mobile.locator("#eval-strip").waitFor();
  assert.ok(!await mobile.evaluate(()=>document.documentElement.scrollWidth>innerWidth));
  assert.deepEqual(errors,[]);
  await chrome.close();
  console.log("Brand, full archive, board audio, premoves, eval, grades and coach replay checked");
})().catch(err=>{console.error(err);process.exit(1);});

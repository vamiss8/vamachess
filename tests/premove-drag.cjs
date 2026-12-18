const {chromium}=require("playwright-core");
const assert=require("node:assert/strict");
const path=require("node:path");
const {pathToFileURL}=require("node:url");

const url=pathToFileURL(path.resolve(__dirname,"../dist/vamachess/vamachess.html")).href;

async function center(page,square) {
  const box=await page.locator(`[data-square="${square}"]`).boundingBox();
  return {x:box.x+box.width/2,y:box.y+box.height/2};
}

async function run(page,touch) {
  const errors=[];
  page.on("pageerror",error=>errors.push(error.message));
  await page.goto(url);
  await page.getByText("Opponent played Nf6",{exact:true}).waitFor();
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now()+2000));
  const session=touch?await page.context().newCDPSession(page):null;
  const sendTouch=(type,point)=>session.send("Input.dispatchTouchEvent",{type,touchPoints:point?[point]:[]});
  async function press(square) {
    const point=await center(page,square);
    if (touch) return sendTouch("touchStart",point);
    await page.mouse.move(point.x,point.y);
    await page.mouse.down();
  }
  async function move(square) {
    const point=await center(page,square);
    if (touch) return sendTouch("touchMove",point);
    await page.mouse.move(point.x,point.y,{steps:4});
  }
  async function release() {
    if (touch) await sendTouch("touchEnd");
    else await page.mouse.up();
    await page.clock.runFor(1);
    assert.equal(await page.locator(".drag-piece").count(),0);
  }
  const held=async square=>{
    assert.equal(await page.locator(".drag-piece").count(),1);
    assert.equal(await page.locator(".drag-source").getAttribute("data-square"),square);
  };

  // The opponent captures f4 while White is dragging e4 to e5.
  await page.evaluate(()=>attempt("f2f4",false));
  await press("e4");
  await move("e5");
  await held("e4");
  await page.clock.runFor(450);
  await held("e4");
  assert.equal(await page.evaluate(()=>exercise.at),6);
  await release();
  assert.equal(await page.evaluate(()=>exercise.at),7);
  await page.clock.runFor(450);
  assert.equal(await page.evaluate(()=>exercise.at),8);
  await press("g1");
  await move("f3");
  await release();
  assert.equal(await page.evaluate(()=>exercise.at),9);

  // Resolve the engine at a controlled point in the gesture.
  await page.evaluate(()=>{
    changeTab("practice");
    const evaluate=evaluateFen;
    evaluateFen=(fen,options)=>options?.opponent?
      new Promise(resolve=>{window.reply=move=>resolve({move});}):evaluate(fen,options);
    window.startTest=moves=>enterPlay(gameFrom(moves),{title:"Premove"},"vienna",true,false);
    window.startTest(["e4"]);
  });
  async function reply(uci) {
    await page.evaluate(move=>window.reply(move),uci);
    await page.clock.runFor(500);
  }
  // A press held still across the reply must also be draggable afterwards.
  await press("g1");
  await reply("e7e5");
  await move("f3");
  await held("g1");
  await release();
  assert.deepEqual(await page.evaluate(()=>livePractice.game.history()),["e4","e5","Nf3"]);

  await page.evaluate(()=>window.startTest(["e4","d5","Nf3"]));
  await press("e4");
  await move("e5");
  await reply("d5e4");
  assert.equal(await page.locator(".drag-piece").count(),0);
  await release();
  assert.equal(await page.evaluate(()=>livePractice.game.history().at(-1)),"dxe4");

  await page.evaluate(()=>window.startTest(["e4"]));
  await press("g1");
  await move("f3");
  await release();
  assert.equal(await page.evaluate(()=>pendingPremove?.to),"f3");
  await reply("e7e5");
  assert.deepEqual(await page.evaluate(()=>livePractice.game.history()),["e4","e5","Nf3"]);

  await page.evaluate(()=>window.startTest(["e4"]));
  await press("g1");
  await move("f3");
  if (touch) await sendTouch("touchCancel");
  else {
    await page.keyboard.press("Escape");
    await release();
  }
  await reply("e7e5");
  assert.equal(await page.locator(".drag-piece").count(),0);
  assert.deepEqual(await page.evaluate(()=>livePractice.game.history()),["e4","e5"]);

  await page.evaluate(()=>window.startTest(["e4"]));
  await press("g1");
  await release();
  await reply("e7e5");
  assert.equal(await page.evaluate(()=>selected),"g1");
  const destination=page.locator('[data-square="f3"]');
  if (touch) await destination.tap();
  else await destination.click();
  assert.deepEqual(await page.evaluate(()=>livePractice.game.history()),["e4","e5","Nf3"]);
  assert.deepEqual(errors,[]);
}

(async()=>{
  const browser=await chromium.launch({channel:"chrome",headless:true});
  try {
    for (const touch of [false,true]) {
      const page=await browser.newPage({offline:true,hasTouch:touch,isMobile:touch,
        viewport:touch?{width:390,height:844}:{width:1400,height:960}});
      await run(page,touch);
      await page.close();
    }
    console.log("Mouse and touch premoves survive a reply until release in Training and Practice");
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});

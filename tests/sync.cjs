const {chromium}=require("playwright-core");
const assert=require("node:assert/strict");
const fs=require("node:fs/promises");
const {spawn}=require("node:child_process");
const {once}=require("node:events");
const path=require("node:path");
const {pathToFileURL}=require("node:url");
const root=path.resolve(__dirname,"..");
const offlineUrl=pathToFileURL(path.join(root,"dist","vamachess","vamachess.html")).href;
const testRoot=path.join(root,"test-results");
let server;
let testFolder;

async function startTestServer() {
  await fs.mkdir(testRoot,{recursive:true});
  testFolder=await fs.mkdtemp(path.join(testRoot,"sync-"));
  for (const file of ["trainer_server.py","native_engine.py","vamachess.html"]) {
    await fs.copyFile(path.join(root,"dist","vamachess",file),path.join(testFolder,file));
  }
  server=spawn(process.env.VAMACHESS_PYTHON || "python",
    ["-B","trainer_server.py","--no-browser","--port","0"],{cwd:testFolder,windowsHide:true});
  return new Promise((resolve,reject)=>{
    const timeout=setTimeout(()=>reject(Error("The isolated trainer did not start.")),10000);
    server.on("error",error=>{clearTimeout(timeout);reject(error);});
    server.on("exit",code=>{clearTimeout(timeout);reject(Error("The isolated trainer exited with code "+code));});
    let output="";
    server.stdout.on("data",chunk=>{
      output+=chunk;
      const origin=output.match(/http:\/\/127\.0\.0\.1:(?!43817\b)\d+(?=\.)/);
      if (origin) {clearTimeout(timeout);resolve(origin[0]);}
    });
    server.stderr.on("data",chunk=>process.stderr.write(chunk));
  });
}

async function stopTestServer() {
  if (server?.pid && server.exitCode===null && server.signalCode===null) {
    const stopped=once(server,"exit");
    server.kill();
    await stopped;
  }
  if (testFolder) {
    for (const file of ["trainer_server.py","native_engine.py","vamachess.html","trainer-progress.json"]) {
      await fs.rm(path.join(testFolder,file),{force:true});
    }
    await fs.rmdir(testFolder);
  }
}

const button=(page,label)=>page.getByRole("button",{name:label,exact:true});

async function squareCenter(page,square) {
  const b=await page.locator(`[data-square=${square}]`).boundingBox();
  return [b.x+b.width/2,b.y+b.height/2];
}

async function drag(page,from,to) {
  await page.mouse.move(...await squareCenter(page,from));
  await page.mouse.down();
  await page.mouse.move(...await squareCenter(page,to),{steps:8});
  await page.mouse.up();
}

(async()=>{
  const browser=await chromium.launch({channel:"chrome",headless:true});
  const qc=[];
  const offline=await browser.newContext({offline:true,viewport:{width:1440,height:1040}});
  const page=await offline.newPage();
  page.setDefaultTimeout(15000);
  page.on("pageerror",error=>qc.push(String(error)));
  await page.goto(offlineUrl);
  await page.getByText("Opponent played Nf6",{exact:true}).waitFor();
  assert.equal(await page.locator("html").getAttribute("lang"),"en");
  assert.equal(await page.locator("#module option").first().textContent(),"Vienna Game");
  assert.equal(await page.locator(".board .square").count(),64);
  assert.deepEqual(await page.evaluate(()=>arrowPoints("a3","c4",true)),[[.5,5.5],[2.5,5.5],[2.5,4.5]]);
  await drag(page,"f2","f4");
  await page.getByText("Opponent played exf4",{exact:true}).waitFor();
  await page.locator(".sound-menu summary").click();
  await page.locator("#volume").fill("24");
  await button(page,"Test sound").click();
  assert.equal(await page.locator("#volume-value").textContent(),"24%");
  await page.waitForFunction(()=>audio?.state==="running" && gain.gain.value<.27);
  await page.reload();
  await page.getByText("Opponent played Nf6",{exact:true}).waitFor();
  assert.equal(await page.locator("#volume").inputValue(),"24");
  await button(page,"Practice").click();
  await page.evaluate(()=>{
    $("play-guidance").value="coach";
    enterPlay(gameFrom(["e4","e5","Bc4","Nc6","Qh5"]),
      {title:"Test position",note:""}, "french",false,true);
  });
  await drag(page,"g8","f6");
  await page.getByText("Try again",{exact:true}).waitFor().catch(async error=>{
    console.error(await page.evaluate(()=>({title:document.querySelector("#practice-feedback").textContent,fen:livePractice.game.fen(),wait:livePractice.wait,own:livePractice.own.length,error:livePractice.error,active:practiceBoard().active})));
    throw error;
  });
  assert.equal(await page.evaluate(()=>livePractice.game.get("g8").type),"n");
  assert.equal(await page.evaluate(()=>livePractice.game.get("f6")),undefined);
  assert.equal(await page.evaluate(()=>livePractice.own.length),0);
  await page.getByText(/Соперник ставит мат/).waitFor();
  await button(page,"Show engine line").click();
  await page.getByText("Engine line",{exact:true}).waitFor();
  await button(page,"Play best move").click();
  await page.waitForFunction(()=>livePractice.own.length===1 && practiceBoard().active);
  await button(page,"Finish and review").click();
  await page.getByText("Practice complete",{exact:true}).waitFor();
  await button(page,"Theory").click();
  await page.locator("#theory-module").selectOption("gambits");
  assert.match(await page.locator("#line-list option").first().textContent(),/King's Gambit/);
  await button(page,"Progress").click();
  await button(page,"Download backup").waitFor();

  const liveUrl=await startTestServer();
  const local=await browser.newContext();
  const synced=await local.newPage();
  synced.setDefaultTimeout(20000);
  synced.on("pageerror",error=>qc.push(String(error)));
  const gameUrl="https://www.chess.com/game/live/990000000001";
  const fixture=[
    '[Event "Sync fixture"]','[Site "Chess.com"]','[Date "2026.12.14"]','[Round "-"]',
    '[White "TestOpponent"]','[Black "vamiss8"]','[Result "1-0"]','[TimeControl "300"]',
    '[Link "'+gameUrl+'"]','','1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7# 1-0'
  ].join("\n");
  let fetches=0;
  await synced.route("**/api/games?*",route=>{
    fetches++;
    return route.fulfill({json:{games:[{url:gameUrl,pgn:fixture,time_control:"300",end_time:Math.floor(Date.now()/1000)}]}});
  });
  await synced.goto(liveUrl);
  await synced.waitForFunction(url=>imported.games.some(game=>game.id===url&&game.analyzed) &&
    imported.cards.some(card=>card.id===url),gameUrl);
  assert.equal(fetches,1);
  await synced.waitForFunction(()=>companionSavedAt>0&&!companionDirty&&!companionSaving);
  const saved=JSON.parse(await fs.readFile(path.join(testFolder,"trainer-progress.json"),"utf8"));
  assert.equal(saved.imported.games[0].url,gameUrl);
  assert.equal(saved.imported.cards[0].id,gameUrl);
  assert.match(saved.imported.cards[0].text,/Nf6/);
  await synced.locator("#module").selectOption("errors");
  await synced.locator("#error-family").selectOption("imports");
  await synced.locator("#mode").selectOption("review");
  assert.match(await synced.locator("#progress").textContent(),/1 due/);
  await button(synced,"Show move").click();
  await synced.getByText(/Move review ·/).waitFor();
  await button(synced,"Analysis").click();
  await button(synced,"Sync now").click();
  await synced.getByText("Chess.com is up to date.",{exact:true}).waitFor();
  assert.equal(await synced.evaluate(()=>imported.games.length),1);
  const clean=await browser.newContext();
  const restore=await clean.newPage();
  await restore.route("**/api/games?*",route=>route.fulfill({json:{games:[]}}));
  await restore.goto(liveUrl);
  await restore.waitForFunction(()=>imported.cards.length===1);
  assert.deepEqual(qc,[]);
  await browser.close();
  console.log("English UI, drag-and-drop, volume, coach rewind, Chess.com import, review queue, and disk auto-save passed");
})().then(stopTestServer, async error=>{
  console.error(error);
  try { await stopTestServer(); }
  finally { process.exit(1); }
});

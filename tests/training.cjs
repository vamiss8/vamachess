const {chromium}=require("playwright-core");
const assert=require("node:assert/strict");
const path=require("node:path");
const {pathToFileURL}=require("node:url");

const root=path.resolve(__dirname,"..");
const url=pathToFileURL(path.join(root,"dist","vamachess","vamachess.html")).href;
async function clickMove(page,uci) {
  await page.locator(`[data-square=${uci.slice(0,2)}]`).click();
  await page.locator(`[data-square=${uci.slice(2,4)}]`).click();
}

(async()=>{
  const browser=await chromium.launch({channel:"chrome",headless:true});
  const context=await browser.newContext({offline:true,viewport:{width:1380,height:940}});
  const page=await context.newPage();
  page.setDefaultTimeout(20000);
  const errors=[];
  page.on("pageerror",error=>errors.push(String(error)));
  await page.goto(url);
  await page.getByText("Opponent played Nf6").waitFor();
  assert.equal(await page.locator("body").evaluate(el=>getComputedStyle(el).backgroundColor),"rgb(0, 0, 0)");
  async function arrow(from,to) {
    const position=async name=>{
      const b=await page.locator(`[data-square=${name}]`).boundingBox();
      return [b.x+b.width/2,b.y+b.height/2];
    };
    await page.mouse.move(...await position(from));
    await page.mouse.down({button:"right"});
    await page.mouse.move(...await position(to),{steps:8});
    await page.mouse.up({button:"right"});
  }
  await arrow("g1","f3");
  assert.equal(await page.locator("canvas").getAttribute("data-count"),"1");
  const knight=await page.evaluate(()=>arrowPoints("g1","f3",true));
  assert.deepEqual(knight,[[6.5,7.5],[6.5,5.5],[5.5,5.5]]);
  const pixel=await page.evaluate(()=>{
    const c=document.querySelector("canvas");
    const a=c.getContext("2d").getImageData(Math.round(c.width*6.5/8),Math.round(c.height*6.5/8),1,1).data;
    return [...a];
  });
  assert.ok(pixel[0]>200 && pixel[3]>160,pixel);
  await page.locator("#flip").click();
  assert.equal(await page.locator("canvas").getAttribute("data-count"),"1");
  assert.deepEqual(await page.evaluate(()=>arrowPoints("g1","f3",false)),[[1.5,.5],[1.5,2.5],[2.5,2.5]]);
  await arrow("e4","e5");
  assert.equal(await page.locator("canvas").getAttribute("data-count"),"2");
  await page.keyboard.press("Escape");
  assert.equal(await page.locator("canvas").getAttribute("data-count"),"0");
  assert.equal(await page.getByRole("button",{name:"Clear arrows"}).count(),0);
  await page.locator("#flip").click();
  await arrow("e2","f4");
  const pawnBend=await page.evaluate(()=>{
    const c=document.querySelector("canvas");
    return c.getContext("2d").getImageData(Math.round(c.width*4.5/8),Math.round(c.height*5.5/8),1,1).data[3];
  });
  assert.ok(pawnBend>160);
  await arrow("a3","c4");
  assert.deepEqual(await page.evaluate(()=>arrowPoints("a3","c4",true)),[[.5,5.5],[2.5,5.5],[2.5,4.5]]);
  assert.equal(await page.locator("canvas").getAttribute("data-count"),"2");
  await page.locator("[data-square=f2]").click();
  assert.equal(await page.locator("canvas").getAttribute("data-count"),"0");
  assert.equal(await page.locator(".square.selected").getAttribute("data-square"),"f2");
  await page.getByRole("button",{name:"Practice",exact:true}).click();
  await page.locator("#play-length").selectOption("6");
  await page.locator("#play-guidance").selectOption("free");
  await page.locator("#play-start").click();
  await page.waitForFunction(()=>practiceBoard().active);
  for (let i=0;i<6;i++) {
    await page.waitForFunction(()=>livePractice.done||practiceBoard().active);
    if (await page.evaluate(()=>livePractice.done)) break;
    const uci=await page.evaluate(()=>{
      const p=livePractice.game.moves({verbose:true});
      return uciOf(p.find(move=>move.captured)||p[0]);
    });
    await clickMove(page,uci);
  }
  await page.waitForFunction(()=>livePractice.done && !livePractice.reviewing);
  assert.ok(!await page.evaluate(()=>livePractice.error));
  assert.ok(await page.evaluate(()=>livePractice.own.length>=1));
  await page.locator("#practice-type").selectOption("exam");
  await page.locator("#exam-start").click();
  assert.equal(await page.evaluate(()=>livePractice.items.length),10);
  for (let i=0;i<10;i++) {
    const answer=await page.evaluate(i=>{
      const item=livePractice.items[livePractice.i];
      return i===0 ? undefined : item.route.u[item.at];
    },i);
    const uci=answer||await page.evaluate(()=>{
      const item=livePractice.items[livePractice.i], correct=Object.keys(data.choices[item.group][item.pos]);
      return Object.keys(practiceBoard().legal).find(uci=>!correct.includes(uci));
    });
    await clickMove(page,uci);
    const label=await page.evaluate(()=>livePractice.items[livePractice.i].options[0]);
    await page.getByRole("button",{name:label,exact:true}).click();
    await page.locator("#practice-next").click();
  }
  assert.match(await page.locator("#practice-feedback").textContent(),/Moves 9\/10 · Plans 10\/10/);
  const original=await page.evaluate(()=>exams.queue[0].items.map(i=>i.pos));
  await page.evaluate(()=>{exams.queue[0].due=Date.now()-1;storeState(examStorage,exams);refreshExamCalendar();});
  await page.locator("#exam-review").click();
  assert.deepEqual(await page.evaluate(()=>livePractice.items.map(i=>i.pos)),original);
  await page.getByRole("button",{name:"Repertoire",exact:true}).click();
  await page.locator("#map-module").selectOption("french");
  assert.ok(await page.locator("#repertoire-map tbody tr").count()>20);
  await page.locator("#repertoire-map").getByRole("button",{name:"Train",exact:true}).first().click();
  await page.waitForFunction(()=>tab==="train" && exercise.group==="french");
  await page.getByRole("button",{name:"Analysis",exact:true}).click();
  const example='[Event "Test A"]\n[Site "Local"]\n[Date "2026.12.14"]\n[Round "-"]\n[White "tester"]\n[Black "vamiss8"]\n[Result "1-0"]\n[TimeControl "300"]\n\n1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7# 1-0';
  const next=example.replace("Test A","Test B").replace("tester","tester2");
  await page.locator("#pgn-text").fill(example+"\n\n"+next+"\n\n"+example);
  await page.locator("#pgn-import").click();
  await page.getByText("New games analyzed: 2.",{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>imported.games.length),2);
  assert.equal(await page.evaluate(()=>imported.games.filter(g=>g.tactics).length),2);
  await page.locator("#pgn-results summary").first().click();
  await page.locator("#pgn-results details").first().getByRole("button",{name:"View on board",exact:true}).last().click();
  await page.getByRole("heading",{name:"Game position",exact:true}).waitFor();
  await page.getByRole("button",{name:"Back to imported games",exact:true}).click();
  await page.locator("#pgn-results summary").first().click();
  await page.locator("#pgn-results details").first().getByRole("button",{name:"Add to review",exact:true}).last().click();
  await page.locator("#pgn-results details").first().getByRole("button",{name:"Added",exact:true}).waitFor();
  await page.reload();
  await page.locator("#module").selectOption("errors");
  await page.locator("#error-family").selectOption("imports");
  await page.locator("#mode").selectOption("review");
  await page.locator("#reveal").click();
  await page.getByText("В партии было",{exact:false}).last().waitFor();
  const mobile=await context.newPage();
  await mobile.setViewportSize({width:390,height:844});
  await mobile.goto(url);
  await mobile.getByRole("button",{name:"Practice",exact:true}).click();
  assert.equal(await mobile.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  const rotationPage=await (await browser.newContext({offline:true})).newPage();
  await rotationPage.goto(url);
  const picks=await rotationPage.evaluate(()=>{
    const group="vienna";
    const drills=new Map();
    for (const line of data.lines[group].filter(line=>line.source==="course")) {
      const drillAt=2*Math.floor((line.u.length-1)/2);
      drills.set(line.p[drillAt],{...line,drillAt});
      if (drills.size===6) break;
    }
    data.lines[group]=[...drills.values()];
    data.lines[group].forEach((line,i)=>{
      if (i===2 || i===3) return;
      const streak=i<2?1:2;
      progress[reviewKey(group,line,line.drillAt)]={attempts:streak,streak,due:0};
    });
    const draws=[];
    const random=Math.random;
    try {
      for (let i=0;i<18;i++) {
        let next=(i%9+.5)/9;
        Math.random=()=>{
          const value=next;
          next=.5;
          return value;
        };
        newExercise();
        draws.push(data.lines[group].indexOf(exercise.line));
      }
    } finally { Math.random=random; }
    return draws;
  });
  assert.equal(picks.filter(i=>i<2).length,10);
  assert.equal(picks.filter(i=>i>=2 && i<4).length,6);
  assert.equal(picks.filter(i=>i>=4).length,2);
  assert.equal(new Set(picks.slice(0,2)).size,2);
  assert.ok(picks.every((item,i)=>i===0 || item!==picks[i-1]));
  assert.deepEqual(errors,[]);
  await browser.close();
  console.log("Offline engine, exam, map, PGN, L-arrows, persistence, and mastery rotation checked");
})().catch(err=>{console.error(err);process.exit(1);});

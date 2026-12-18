const {chromium}=require("playwright-core");
const assert=require("node:assert/strict");
const path=require("node:path");
const {pathToFileURL}=require("node:url");

const url=pathToFileURL(path.resolve(__dirname,"../dist/vamachess/vamachess.html")).href;

async function clickMove(page,uci) {
  await page.locator(`[data-square=${uci.slice(0,2)}]`).click();
  await page.locator(`[data-square=${uci.slice(2,4)}]`).click();
}

(async()=>{
  const browser=await chromium.launch({channel:"chrome",headless:true});
  try {
    const page=await browser.newPage({offline:true});
    await page.goto(url);
    const rotation=await page.evaluate(()=>{
      const original=data.lines.vienna;
      const countergambit=original.filter(line=>line.s.slice(0,4).join(" ")==="e4 e5 Nc3 Bb4");
      data.lines.vienna=countergambit;
      try {
        return ["main","wide"].flatMap(mode=>{
          $("mode").value=mode;
          return countergambit.map(()=>{
            newExercise();
            return exercise.line.s[4];
          });
        });
      } finally {
        data.lines.vienna=original;
        $("mode").value="main";
      }
    });
    assert.ok(rotation.length>0 && rotation.every(move=>move==="Nd5"));
    for (const move of ["c3d5","d2d4"]) {
      const options=await page.evaluate(()=>{
        const line=data.lines.vienna.find(item=>item.s.slice(0,4).join(" ")==="e4 e5 Nc3 Bb4");
        startLine("vienna",line,4);
        return allowed();
      });
      assert.equal(options[0],"c3d5");
      assert.ok(options.includes(move));
      assert.ok(!options.includes("g1e2"));
      await clickMove(page,move);
      assert.equal(await page.evaluate(()=>exercise.line.u[4]),move);
    }

    const alternate=await page.evaluate(()=>{
      for (const [group,lines] of Object.entries(data.lines)) {
        for (const line of lines) {
          for (let at=line.drillAt ?? data.starts[group]; at<line.u.length; at++) {
            if ((at%2===0)!==papers[group].side) continue;
            const pos=line.p[at];
            const answer=Object.entries(data.choices[group][pos]).find(([move,reply])=>reply.length===3 &&
              !lines.some(candidate=>candidate.p.some((id,i)=>i>=(candidate.drillAt ?? data.starts[group]) &&
                id===pos && candidate.u[i]===move)));
            if (answer) {
              const [move,[san,,to]]=answer;
              startLine(group,line,at);
              return {move,san,to};
            }
          }
        }
      }
      return null;
    });
    assert.ok(alternate);
    await clickMove(page,alternate.move);
    assert.deepEqual(await page.evaluate(()=>({san:exercise.line.s.at(-1),to:statePosition(),done:exercise.done})),
      {san:alternate.san,to:alternate.to,done:true});
    const played=await page.evaluate(()=>exercise.line.s);
    await page.locator("#continue-line").click();
    assert.deepEqual(await page.evaluate(()=>livePractice.game.history().slice(0,exercise.line.s.length)),played);
    await page.getByRole("button",{name:"Training",exact:true}).click();
    await page.evaluate(()=>{
      const line=data.lines.french.find(item=>item.s.slice(0,6).join(" ")==="e4 e6 Nc3 d5 Nf3 Nf6");
      startLine("french",line,5);
    });
    await clickMove(page,"d5d4");
    assert.deepEqual(await page.evaluate(()=>exercise.line.s.slice(0,6)),["e4","e6","Nc3","d5","Nf3","d4"]);

    await page.getByRole("button",{name:"Theory",exact:true}).click();
    await page.locator("#line-query").fill("Zhuravlev");
    await page.locator("#line-list").selectOption({label:"Zhuravlev Countergambit · Alternative · 3.d4"});
    assert.equal(await page.getByRole("button",{name:"Train",exact:true}).isEnabled(),true);
    await page.locator("#line-query").fill("");
    await page.locator("#theory-source").selectOption("named");
    const reference=await page.evaluate(()=>visibleLines.findIndex(line=>line.referenceOnly));
    assert.ok(reference>=0);
    await page.locator("#line-list").selectOption(String(reference));
    assert.equal(await page.getByRole("button",{name:"Reference only"}).isDisabled(),true);
    console.log("Zhuravlev replies, engine alternatives, and reference-only lines verified");
  } finally {
    await browser.close();
  }
})().catch(error=>{console.error(error);process.exitCode=1;});

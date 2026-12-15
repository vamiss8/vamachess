const {chromium}=require("playwright-core");
const assert=require("node:assert/strict");
const path=require("node:path");
const fs=require("node:fs/promises");
const http=require("node:http");
const {pathToFileURL}=require("node:url");

const root=path.resolve(__dirname,"..");
const url=pathToFileURL(path.join(root,"dist","vamachess","vamachess.html")).href;
const copy=path.join(root,"test-results","backup-fixture.json");
const button=(page,name)=>page.getByRole("button",{name,exact:true});
const dataReady=page=>page.getByText("Opponent played Nf6",{exact:true}).waitFor();

(async()=>{
  await fs.mkdir(path.dirname(copy),{recursive:true});
  const browser=await chromium.launch({channel:"chrome",headless:true});
  const source=await browser.newContext({offline:true,acceptDownloads:true});
  const page=await source.newPage();
  page.setDefaultTimeout(7500);
  const errors=[];
  page.on("pageerror",error=>errors.push(String(error)));
  await page.goto(url);
  await dataReady(page);
  assert.equal(await page.evaluate(()=>typeof showSaveFilePicker),"function");
  const expected=await page.evaluate(()=>{
    const stable=reviewKey(exercise.group,exercise.line,exercise.at);
    savePositionAttempt(stable,"right");
    savePositionAttempt(stable,"right");
    const rows=examItems("core");
    exams.last={at:Date.now(),scope:"core",moves:9,plans:8};
    exams.queue=[{id:Date.now(),due:Date.now()+sevenDays,scope:"core",items:rows.map(({group,pos})=>({group,pos}))}];
    exams.retired=[10];
    imported.games=[{id:"local-fixture",url:"",name:"QA",date:"2026-12-14",white:false,time:"300",score:0,analyzed:true,
      s:["e4","e5","Bc4","Nc6","Qh5","Nf6","Qxf7#"],departure:{ply:1,text:"Проверка"},
      tactics:{ply:5,text:"Мат после Nf6",played:"Nf6",best:"g6",bestCp:20,playedCp:-1500,line:["g6"],playedLine:["Nf6","Qxf7#"]}}];
    imported.cards=[{id:"local-fixture",ply:5,best:"g7g6",bestCp:20,playedCp:-1500,line:["g6"],playedLine:["Nf6","Qxf7#"],text:"Проверка"}];
    rebuildImportedCards();
    return {stable,positions:Object.keys(progressSnapshot().positions).length};
  });
  await button(page,"Progress").click();
  await page.getByText(/1 of \d+ course positions mastered/).waitFor();
  assert.ok(await page.locator("#progress-page tbody tr").count()>=8);
  const downloading=page.waitForEvent("download");
  await button(page,"Download backup").click();
  const download=await downloading;
  await download.saveAs(copy);
  const before=JSON.parse(await fs.readFile(copy,"utf8"));
  assert.equal(before.progress[expected.stable].right,2);
  assert.equal(before.imported.cards.length,1);
  assert.equal(before.exams.queue[0].items.length,10);
  assert.equal(Object.keys(before.positions).length,expected.positions);

  const fresh=await browser.newContext({offline:true});
  const restore=await fresh.newPage();
  restore.setDefaultTimeout(7500);
  restore.on("pageerror",error=>errors.push(String(error)));
  await restore.goto(url);
  await dataReady(restore);
  await button(restore,"Progress").click();
  await restore.getByText(/0 of \d+ course positions mastered/).waitFor();
  await restore.locator("#backup-restore-file").setInputFiles(copy);
  await restore.getByText(/Backup merged/).waitFor();
  await restore.getByText(/1 of \d+ course positions mastered/).waitFor();
  assert.deepEqual(await restore.evaluate(()=>imported.games[0].tactics.line),["g6"]);
  assert.equal(await restore.evaluate(()=>Object.values(data.errors.imports).length),1);
  await restore.reload();
  await dataReady(restore);
  await button(restore,"Progress").click();
  await restore.getByText(/1 of \d+ course positions mastered/).waitFor();
  await restore.locator("#backup-restore-file").setInputFiles({name:"invalid.json",mimeType:"application/json",buffer:Buffer.from('{"version":3}')});
  await restore.getByText(/The progress file is damaged/).waitFor();
  assert.equal(await restore.evaluate(key=>progress[key].right,expected.stable),2);

  const contents=await fs.readFile(path.join(root,"dist","vamachess","vamachess.html"));
  const host=http.createServer((request,response)=>{
    response.writeHead(200,{"Content-Type":"text/html; charset=utf-8"});
    response.end(contents);
  });
  await new Promise(resolve=>host.listen(0,"127.0.0.1",resolve));
  const served=await browser.newPage();
  served.setDefaultTimeout(7500);
  await served.goto(`http://127.0.0.1:${host.address().port}/`);
  await dataReady(served);
  await button(served,"Progress").click();
  await served.locator("#backup-restore-file").setInputFiles(copy);
  await served.getByText(/1 of \d+ course positions mastered/).waitFor();
  await served.evaluate(()=>{
    window.showSaveFilePicker=async()=>{
      const directory=await navigator.storage.getDirectory();
      return directory.getFileHandle("trainer-auto-save-test.json",{create:true});
    };
  });
  await button(served,"Connect auto-save file").click();
  await served.getByText(/Saved to trainer-auto-save-test\.json/).waitFor().catch(async error=>{
    console.error("After connecting:",await served.locator("#backup-status").textContent());
    throw error;
  });
  await served.evaluate(key=>savePositionAttempt(key,"miss"),expected.stable);
  await served.waitForFunction(async key=>{
    const file=await backupFile.getFile();
    const state=JSON.parse(await file.text());
    return state.progress[key].misses===1;
  },expected.stable);
  await served.evaluate(()=>localStorage.clear());
  await served.reload();
  await dataReady(served);
  await button(served,"Progress").click();
  await served.getByText(/Saved to trainer-auto-save-test\.json/).waitFor().catch(async error=>{
    console.error("After reload:",await served.locator("#backup-status").textContent());
    throw error;
  });
  assert.equal(await served.evaluate(key=>progress[key].misses,expected.stable),1);
  const failed=await served.evaluate(async()=>{
    const dir=await navigator.storage.getDirectory();
    const file=await dir.getFileHandle("non-trainer-test.json",{create:true});
    const writer=await file.createWritable();await writer.write("unrelated file");await writer.close();
    window.showSaveFilePicker=async()=>file;
    await connectBackup();
    return (await (await file.getFile()).text())==="unrelated file";
  });
  assert.equal(failed,true);
  assert.deepEqual(errors,[]);
  await browser.close();
  await new Promise(resolve=>host.close(resolve));
  console.log("Disk download, fresh-profile restore, corrupt-file handling and automatic backup verified");
})().catch(err=>{console.error(err);process.exit(1);});

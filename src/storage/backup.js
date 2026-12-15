const backupFormat="vamiss8-opening-progress";
const backupFilename="vamiss8-progress.json";
let backupFile=null;
let backupFileText="";
let backupPermission=false;
let backupRemembered=true;
let backupLinking=false;
let backupWriting=false;
let backupQueued=false;
let backupWrittenAt=0;
let backupNotice="";

const isRecord=value=>value!==null && typeof value==="object" && !Array.isArray(value);
const isCount=value=>Number.isSafeInteger(value) && value>=0;
const checkedNumber=(value,min=-1500,max=1500)=>Number.isFinite(value) && value>=min && value<=max;

function cardProgressKey(card) {
  return "g/"+card.index+"/"+card.p.length;
}

function baseCardKeys() {
  return Object.values(data.errors).flat()
    .filter(card=>Number.isSafeInteger(card.index) && card.url)
    .map(card=>[cardProgressKey(card),card.url+"@"+card.p.length]);
}

function progressSnapshot() {
  const positions={};
  for (const key of Object.keys(progress)) {
    if (key.startsWith("g/")) continue;
    const id=key.match(/\/(\d+)$/)?.[1];
    if (id!=null && data.p[id]) positions[id]=data.p[id];
  }
  for (const exam of exams.queue) {
    for (const item of exam.items) if (data.p[item.pos]) positions[item.pos]=data.p[item.pos];
  }
  const personal=Object.fromEntries(baseCardKeys().filter(([key])=>Object.hasOwn(progress,key)));
  return {
    format:backupFormat,version:1,savedAt:new Date().toISOString(),
    positions,personal,progress,exams,imported,sync:syncState,sound:audioSettings
  };
}

function invalidBackup() {
  throw Error("The progress file is damaged or uses an unsupported format.");
}

function normalizeMarker(entry,length) {
  if (entry==null) return null;
  if (!isRecord(entry)||!isCount(entry.ply)||entry.ply>length||typeof entry.text!=="string") invalidBackup();
  return {ply:entry.ply,text:entry.text};
}

function normalizeWords(words) {
  if (!Array.isArray(words)||words.some(word=>typeof word!=="string")) invalidBackup();
  return words;
}

function normalizeTactics(entry,length) {
  const marker=normalizeMarker(entry,length);
  if (!marker) return null;
  if (!["played","best"].every(field=>typeof entry[field]==="string") ||
      !checkedNumber(entry.bestCp)||!checkedNumber(entry.playedCp)) invalidBackup();
  return {...marker,played:entry.played,best:entry.best,bestCp:entry.bestCp,playedCp:entry.playedCp,
    line:normalizeWords(entry.line),playedLine:normalizeWords(entry.playedLine)};
}

function normalizeImported(saved) {
  const legalByGame=new Map();
  const games=saved.games.map(game=>{
    if (!isRecord(game)||typeof game.id!=="string"||!game.id||typeof game.white!=="boolean" ||
        typeof game.date!=="string"||typeof game.time!=="string"||!checkedNumber(game.score,0,1)) invalidBackup();
    const moves=normalizeWords(game.s);
    if (!moves.length) invalidBackup();
    let history;
    try { history=gameFrom(moves).history({verbose:true}); } catch { invalidBackup(); }
    if (legalByGame.has(game.id)) invalidBackup();
    legalByGame.set(game.id,{history,white:game.white});
    return {
      id:game.id,url:typeof game.url==="string"?strictGameLink(game.url):"",date:game.date,time:game.time,
      white:game.white,name:typeof game.name==="string"?game.name:"",s:moves,score:game.score,analyzed:game.analyzed===true,
      eco:typeof game.eco==="string"?game.eco:"",rating:isCount(game.rating)?game.rating:null,timeout:game.timeout===true,
      departure:normalizeMarker(game.departure,moves.length),opponent:normalizeMarker(game.opponent,moves.length),
      tactics:normalizeTactics(game.tactics,moves.length),source:game.source==="chesscom"?"chesscom":"pgn"
    };
  });
  const cards=saved.cards.map(card=>{
    if (!isRecord(card)||!isCount(card.ply)||!checkedNumber(card.bestCp)||!checkedNumber(card.playedCp)||
        typeof card.best!=="string"||!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(card.best)||typeof card.text!=="string") invalidBackup();
    const fixture=legalByGame.get(card.id);
    const start=fixture?.history[card.ply];
    if (!start||(start.color==="w")!==fixture.white) invalidBackup();
    try { new Chess(start.before).move(asMove(card.best)); } catch { invalidBackup(); }
    return {id:card.id,ply:card.ply,best:card.best,bestCp:card.bestCp,playedCp:card.playedCp,
      line:normalizeWords(card.line),playedLine:normalizeWords(card.playedLine),text:card.text};
  });
  return {games,cards};
}

function parseBackup(text) {
  let source;
  try { source=JSON.parse(text); } catch { invalidBackup(); }
  if (!isRecord(source)||source.format!==backupFormat||source.version!==1||
      !isRecord(source.progress)||!isRecord(source.positions)||!isRecord(source.personal)||
      !isRecord(source.exams)||!Array.isArray(source.exams.queue)||
      !isRecord(source.imported)||!Array.isArray(source.imported.games)||!Array.isArray(source.imported.cards)) invalidBackup();
  const dataIndex=new Map(data.p.map((fen,id)=>[fen,id]));
  const cardIndex=new Map(baseCardKeys().map(([key,identity])=>[identity,key]));
  const safeProgress={};
  for (const [key,item] of Object.entries(source.progress)) {
    if (!isRecord(item)||!["attempts","right","misses","streak","due"].every(field=>isCount(item[field]))||
        item.right+item.misses!==item.attempts || item.streak>item.right) invalidBackup();
    const entry={attempts:item.attempts,right:item.right,misses:item.misses,streak:item.streak,
      due:item.due,changedAt:isCount(item.changedAt)?item.changedAt:0};
    if (key.startsWith("g/")) {
      const actual=Object.hasOwn(source.personal,key)?cardIndex.get(source.personal[key]):
        /^g\/(?:https:\/\/www\.chess\.com\/game\/(?:live|daily)\/\d+|local-[a-z0-9]+)\/\d+$/.test(key)?key:null;
      if (actual) safeProgress[actual]=entry;
      continue;
    }
    const match=key.match(/^([a-z]+)\/(.*\/)?(\d+)$/);
    if (!match||!data.lines[match[1]]) continue;
    const position=dataIndex.get(source.positions[match[3]]);
    if (position!=null) safeProgress[match[1]+"/"+(match[2]||"")+position]=entry;
  }
  const retired=source.exams.retired??[];
  if (!Array.isArray(retired)||!retired.every(isCount)) invalidBackup();
  const queue=source.exams.queue.flatMap(exam=>{
    if (!isRecord(exam)||!isCount(exam.id)||!isCount(exam.due)||!Array.isArray(exam.items)||
        !["core","all"].includes(exam.scope)) invalidBackup();
    const items=exam.items.flatMap(item=>{
      if (!isRecord(item)||!isCount(item.pos)||!data.lines[item.group]) invalidBackup();
      const pos=dataIndex.get(source.positions[item.pos]);
      return pos==null?[]:[{pos,group:item.group}];
    });
    return items.length===exam.items.length && items.length ? [{id:exam.id,due:exam.due,scope:exam.scope,items}] : [];
  });
  const last=source.exams.last;
  if (last!=null && (!isRecord(last)||!isCount(last.at)||!isCount(last.moves)||!isCount(last.plans)||
      last.moves>10||last.plans>10||!["core","all"].includes(last.scope))) invalidBackup();
  return {progress:safeProgress,exams:{retired,queue,last:last?{at:last.at,moves:last.moves,plans:last.plans,scope:last.scope}:null},
    imported:normalizeImported(source.imported),sync:source.sync,sound:source.sound};
}

function mergeBackup(saved) {
  for (const [key,entry] of Object.entries(saved.progress)) {
    const old=progress[key];
    const newer=(entry.changedAt||0)-(old?.changedAt||0);
    if (!old||newer>0||newer===0&&entry.attempts>old.attempts) progress[key]=entry;
  }
  const retired=new Set([...(exams.retired||[]),...saved.exams.retired]);
  const pending=new Map([...saved.exams.queue,...exams.queue].map(exam=>[exam.id,exam]));
  exams.retired=[...retired];
  exams.queue=[...pending.values()].filter(exam=>!retired.has(exam.id)).sort((a,b)=>a.due-b.due);
  if ((saved.exams.last?.at||0)>(exams.last?.at||0)) exams.last=saved.exams.last;
  const games=new Map(imported.games.map(game=>[game.id,game]));
  for (const game of saved.imported.games) {
    const old=games.get(game.id);
    if (!old||game.analyzed&&!old.analyzed) {
      if (old) Object.assign(old,game);
      else {imported.games.push(game);games.set(game.id,game);}
    }
  }
  const seen=new Set(imported.cards.map(card=>`${card.id}@${card.ply}`));
  for (const card of saved.imported.cards) {
    const key=`${card.id}@${card.ply}`;
    if (!seen.has(key)) {imported.cards.push(card);seen.add(key);}
  }
  mapReport=null;
  rebuildImportedCards();
  storeState(storageKey,progress);
  storeState(examStorage,exams);
  storeState(pgnStorage,imported);
  mergeSyncState(saved.sync);
  mergeAudioSettings(saved.sound);
}

const accessOptions={mode:"readwrite"};

function backupHandleDB(mode,handle) {
  return new Promise((resolve,reject)=>{
    const opening=indexedDB.open("vamiss8-backup-file",1);
    opening.onerror=()=>reject(opening.error);
    opening.onupgradeneeded=()=>opening.result.createObjectStore("connection");
    opening.onsuccess=()=>{
      const db=opening.result;
      const tx=db.transaction("connection",mode);
      const store=tx.objectStore("connection");
      const request=mode==="readonly"?store.get("handle"):store.put(handle,"handle");
      tx.oncomplete=()=>{db.close();resolve(request.result);};
      tx.onabort=()=>{db.close();reject(tx.error);};
    };
  });
}

async function initBackup() {
  if (typeof window.showSaveFilePicker!=="function") return;
  try {
    const remembered=await backupHandleDB("readonly");
    if (!remembered||backupLinking||backupFile) return;
    backupFile=remembered;
    const allowed=await remembered.queryPermission(accessOptions)==="granted";
    if (backupFile===remembered) {
      backupPermission=allowed;
      if (allowed) queueBackup();
    }
  } catch {backupRemembered=false;}
  finally {updateBackupPanel();}
}

async function connectBackup() {
  if (backupLinking||backupWriting) return;
  backupLinking=true;
  updateBackupPanel();
  try {
    const selected=await window.showSaveFilePicker({
      suggestedName:backupFilename,types:[{description:"Trainer progress",accept:{"application/json":[".json"]}}]
    });
    const disk=await (await selected.getFile()).text();
    if (disk) mergeBackup(parseBackup(disk));
    backupFile=selected;
    backupFileText=disk;
    backupPermission=true;
    backupWrittenAt=0;
    backupNotice="";
    try { await backupHandleDB("readwrite",selected);backupRemembered=true; } catch {backupRemembered=false;}
    queueBackup();
    if (tab==="progress") renderCourseProgress();
  } catch(error) {
    if (error.name!=="AbortError") backupNotice=error.message;
  } finally {backupLinking=false;updateBackupPanel();}
}

async function renewBackup() {
  if (!backupFile) return;
  try {
    backupPermission=await backupFile.requestPermission(accessOptions)==="granted";
    backupNotice=backupPermission?"":"The browser denied write access.";
    if (backupPermission) queueBackup();
  } catch(error) {backupNotice=error.message;}
  updateBackupPanel();
}

function queueBackup() {
  queueCompanionSave();
  if (!backupFile||!backupPermission) return;
  backupQueued=true;
  if (!backupWriting) void writeBackup();
}

async function writeBackup() {
  backupWriting=true;
  updateBackupPanel();
  try {
    while (backupQueued && backupPermission) {
      backupQueued=false;
      const disk=await (await backupFile.getFile()).text();
      const merged=Boolean(disk && disk!==backupFileText);
      if (merged) mergeBackup(parseBackup(disk));
      const snapshot=JSON.stringify(progressSnapshot(),null,2);
      const writer=await backupFile.createWritable({mode:"exclusive"});
      try { await writer.write(snapshot);await writer.close(); }
      catch(error) { await writer.abort().catch(()=>{});throw error; }
      backupFileText=snapshot;
      backupWrittenAt=Date.now();
      backupNotice="";
      if (merged && tab==="progress") renderCourseProgress();
      if (merged && tab==="map") renderMap();
      if (merged && tab==="train") status();
    }
  } catch(error) {
    backupQueued=false;
    backupPermission=false;
    backupNotice=error.name==="NotFoundError"?"File not found. Connect a save file again.":error.message;
  } finally {
    backupWriting=false;
    updateBackupPanel();
  }
}

function downloadBackup() {
  const text=JSON.stringify(progressSnapshot(),null,2);
  const url=URL.createObjectURL(new Blob([text],{type:"application/json"}));
  const link=node("a");
  link.download=`vamiss8-progress-${new Date().toISOString().slice(0,10)}.json`;
  link.href=url;document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}

async function restoreBackup(file) {
  if (!file) return;
  try {
    mergeBackup(parseBackup(await file.text()));
    queueBackup();
    backupNotice="Backup merged with the progress in this browser.";
    renderCourseProgress();
  } catch(error) {
    backupNotice=error.message;
    updateBackupPanel();
  }
}

function updateBackupPanel() {
  const status=$("backup-status");
  if (!status) return;
  const readableDate=backupWrittenAt?new Intl.DateTimeFormat("en",{dateStyle:"short",timeStyle:"medium"}).format(backupWrittenAt):"";
  let value=backupWriting?`Saving ${backupFile?.name||"backup"}…`:
    backupPermission&&readableDate?`Saved to ${backupFile.name} · ${readableDate}.`:
      backupFile?`${backupFile.name} is selected. Allow writing to resume auto-save.`:
        "No auto-save file is connected.";
  if (!backupRemembered&&backupPermission) value+="Choose the file again after closing the tab.";
  if (companionMode) {
    const date=companionSavedAt?new Intl.DateTimeFormat("en",{dateStyle:"short",timeStyle:"medium"}).format(companionSavedAt):"";
    value=companionError?`Auto-save issue: ${companionError}`:
      companionSaving?"Saving trainer-progress.json…":date?`Auto-saved to trainer-progress.json · ${date}.`:
        "Auto-save uses trainer-progress.json next to the trainer.";
  }
  status.textContent=[value,backupNotice].filter(Boolean).join(" ");
  const connect=$("backup-connect");
  connect.disabled=backupLinking||backupWriting;
  connect.textContent=backupFile?"Change save file":"Connect auto-save file";
  $("backup-renew").hidden=!backupFile||backupPermission;
  $("backup-renew").disabled=backupLinking||backupWriting;
}

function backupPanel() {
  const panel=node("section","","card report-block flow");
  const automatic=typeof window.showSaveFilePicker==="function";
  panel.innerHTML='<h2>Progress backup</h2><p>В копию попадают решения, результаты экзаменов, пересдачи, импортированные партии и задания из них. Файл можно открыть в другом браузере через этот же раздел.</p><div class="actions"><button type="button" class="primary" id="backup-connect">Connect auto-save file</button><button type="button" id="backup-renew">Allow writing</button><button type="button" id="backup-download">Download backup</button><button type="button" id="backup-restore">Restore from file</button><input type="file" id="backup-restore-file" accept=".json,application/json" hidden></div><p id="backup-status" role="status"></p>';
  panel.querySelector("#backup-connect").hidden=!automatic;
  if (!automatic) panel.append(node("p","В этом браузере доступны скачивание копии и восстановление."));
  panel.querySelector("#backup-connect").addEventListener("click",connectBackup);
  panel.querySelector("#backup-renew").addEventListener("click",renewBackup);
  panel.querySelector("#backup-download").addEventListener("click",downloadBackup);
  const input=panel.querySelector("#backup-restore-file");
  panel.querySelector("#backup-restore").addEventListener("click",()=>input.click());
  input.addEventListener("change",()=>{const file=input.files[0];input.value="";void restoreBackup(file);});
  return panel;
}

function openCoursePosition(group,item) {
  $("module").value=group;
  $("mode").value="main";
  $("card-filter").hidden=true;
  changeTab("train",true);
  startLine(group,item.route,item.at);
}

function renderCourseProgress() {
  const root=$("progress-page");
  const heading=node("div","","report-top");
  heading.append(node("h1","Progress"));
  const now=Date.now();
  const modules=Object.keys(data.lines).map(group=>{
    const rows=[...graphFor(group).values()].filter(item=>item.at>=data.starts[group] && (item.at%2===0)===papers[group].side);
    const trained=item=>progress[group+"/"+item.id];
    const ready=rows.filter(item=>trained(item)?.streak>=2).length;
    const due=rows.filter(item=>trained(item)?.due<=now);
    const newItem=rows.find(item=>!trained(item))||rows.find(item=>trained(item)?.streak<2);
    return {group,rows,ready,due,next:due[0]||newItem||rows[0]};
  });
  const complete=sum(modules.map(module=>module.ready));
  const total=sum(modules.map(module=>module.rows.length));
  const next=modules.find(module=>module.due.length)||modules.find(module=>module.ready<module.rows.length);
  const course=node("section","","card report-block flow");
  course.append(node("h2","Course progress"),
    node("p",`${complete} of ${total} course positions mastered. Позиция засчитывается после двух точных ответов подряд.`));
  if (next) {
    const start=node("button",`Continue · ${papers[next.group].title}`,"primary");
    start.addEventListener("click",()=>openCoursePosition(next.group,next.next));
    course.append(start);
  }
  course.append(table(["Module","Mastered","Due",""],modules.map(module=>{
    const start=node("button",module.due.length?"Review":"Open","small-button");
    start.addEventListener("click",()=>openCoursePosition(module.group,module.next));
    return [papers[module.group].title,`${module.ready} / ${module.rows.length}`,module.due.length,start];
  })));
  if (exams.last) {
    const scope=exams.last.scope==="core"?"Vienna Game and French Defense":"Full repertoire";
    course.append(node("p",`Latest exam · ${scope} · moves ${exams.last.moves}/10 · plans ${exams.last.plans}/10.`));
  }
  root.replaceChildren(heading,backupPanel(),course);
  updateBackupPanel();
}

const companionMode=location.protocol==="http:"&&location.hostname==="127.0.0.1"&&
  (location.port==="43817"||document.querySelector('meta[name="trainer-runtime"]')?.content==="local");
const syncKey="vamiss8-chesscom-sync-v1";
const syncInterval=15*60*1000;
let syncState={enabled:true,latest:0,lastCheck:0,...loadState(syncKey,{})};
let syncBusy=false;
let lastSyncAttempt=0;
let syncMessage="";
let companionEtag="";
let companionSaving=false;
let companionDirty=false;
let companionSavedAt=0;
let companionError="";

async function companionRead() {
  const response=await fetch("/api/progress",{cache:"no-store"});
  if (!response.ok) throw Error("Could not read the local save file.");
  const etag=response.headers.get("ETag");
  if (!etag) throw Error("The local trainer service is not available.");
  const disk=await response.text();
  if (disk!=="null") mergeBackup(parseBackup(disk));
  companionEtag=etag;
}

function queueCompanionSave() {
  if (!companionMode) return;
  companionDirty=true;
  if (!companionSaving) void flushCompanionSave();
}

async function flushCompanionSave() {
  if (companionSaving) return;
  companionSaving=true;
  updateBackupPanel();
  try {
    while (companionDirty) {
      companionDirty=false;
      if (!companionEtag) await companionRead();
      const request=async()=>fetch("/api/progress",{
        method:"POST",headers:{"Content-Type":"application/json","If-Match":companionEtag,"X-Trainer-Request":"1"},
        body:JSON.stringify(progressSnapshot())
      });
      let response=await request();
      if (response.status===412) {await companionRead();response=await request();}
      if (!response.ok) throw Error((await response.json()).error||"Could not write trainer-progress.json.");
      companionEtag=response.headers.get("ETag");
      companionSavedAt=Date.now();
      companionError="";
    }
  } catch(error) {
    companionError=error.message;
    companionDirty=true;
  } finally {companionSaving=false;updateBackupPanel();}
}

function updateSyncPanel(root=document) {
  const status=root.querySelector("#sync-status");
  if (!status) return;
  root.querySelector("#sync-now").disabled=syncBusy||!companionMode;
  root.querySelector("#sync-toggle").disabled=!companionMode;
  root.querySelector("#sync-toggle").checked=syncState.enabled;
  if (!companionMode) {
    status.textContent="Open Start vamachess.cmd to enable automatic sync.";
    return;
  }
  status.textContent=syncMessage || (syncState.enabled?"Automatic sync is on.":"Automatic sync is paused.");
}

function installSyncPanel(card) {
  const section=card.querySelector("#chess-sync");
  section.querySelector("#sync-now").addEventListener("click",()=>void syncChessCom(true));
  section.querySelector("#sync-toggle").addEventListener("change",event=>{
    syncState.enabled=event.target.checked;
    syncMessage="";
    storeState(syncKey,syncState);
    queueCompanionSave();
    if (syncState.enabled) void syncChessCom(true);
    updateSyncPanel();
  });
}

function mergeSyncState(saved) {
  if (!isRecord(saved)) return;
  const latest=isCount(saved.latest)?saved.latest:0;
  const lastCheck=isCount(saved.lastCheck)?saved.lastCheck:0;
  const enabled=syncState.lastCheck===0 && typeof saved.enabled==="boolean"?saved.enabled:syncState.enabled;
  syncState={enabled,latest:Math.max(latest,syncState.latest),lastCheck:Math.max(lastCheck,syncState.lastCheck)};
  storeState(syncKey,syncState);
}

async function syncChessCom(manual=false) {
  if (!companionMode||syncBusy||!manual&&(!syncState.enabled||Date.now()-Math.max(syncState.lastCheck,lastSyncAttempt)<syncInterval)) return;
  lastSyncAttempt=Date.now();
  syncBusy=true;syncMessage="Checking Chess.com…";updateSyncPanel();
  try {
    const first=data.archives.at(-1)+"-01";
    const overlap=syncState.latest?new Date((syncState.latest-3*86400)*1000).toISOString().slice(0,10):first;
    const response=await fetch("/api/games?since="+encodeURIComponent(overlap),{cache:"no-store"});
    const body=await response.json();
    if (!response.ok) throw Error(body.error||"Chess.com is unavailable.");
    const seen=new Set(imported.games.map(g=>g.id));
    let added=0;
    let latest=syncState.latest;
    for (const entry of body.games) {
      latest=Math.max(latest,entry.end_time||0);
      const url=strictGameLink(entry.url);
      if (!url||seen.has(url)||savedUrls.has(url)) continue;
      try {
        const game=readPgn(entry.pgn,"");
        if (!game) continue;
        game.url=game.id=url;
        game.source="chesscom";
        Object.assign(game,findDeparture(game));
        imported.games.push(game);
        seen.add(url);
        added++;
      } catch {}
    }
    syncState.latest=latest;syncState.lastCheck=Date.now();
    storeState(syncKey,syncState);
    mapReport=null;
    persistImport();
    syncMessage=added?`${added} new game${added===1?"":"s"} imported. Confirmed mistakes will enter review.`:"Chess.com is up to date.";
    if (!importTask && imported.games.some(game=>game.source==="chesscom"&&!game.analyzed)) void runImported();
  } catch(error) {syncMessage=error.message;}
  finally {syncBusy=false;updateSyncPanel();updateArchivePanel();}
}

async function initCompanion() {
  if (!companionMode) return;
  try {await companionRead();status();}
  catch(error) {companionError=error.message;}
  queueCompanionSave();
  if (imported.games.some(game=>game.source==="chesscom"&&!game.analyzed)) void runImported();
  void syncChessCom();
  setInterval(()=>{
    if (companionDirty&&!companionSaving) queueCompanionSave();
    void syncChessCom();
  },60000);
  addEventListener("focus",()=>{void syncChessCom();});
}

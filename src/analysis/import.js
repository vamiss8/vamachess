const pgnStorage="vamiss8-imported-games-v1";
let imported=loadState(pgnStorage,{games:[],cards:[]});
let importTask=null;
let importedNotice="";
const savedUrls=new Set(data.games.map(g=>g.url).filter(Boolean));
const studyGraphs={};

function strictGameLink(text="") {
  const link=text.match(/https?:\/\/(?:www\.)?chess\.com\/game\/(live|daily)\/(\d+)/i);
  return link?`https://www.chess.com/game/${link[1].toLowerCase()}/${link[2]}`:"";
}

function gameHash(input) {
  let hash=2166136261;
  for (const char of input) hash=Math.imul(hash^char.charCodeAt(0),16777619);
  return (hash>>>0).toString(36);
}

function splitPgn(text) {
  const source=text.replace(/^\ufeff/,"").trim();
  const segments=[];
  let current=[],inComment=false,hasMoves=false;
  for (const line of source.split(/\r?\n/)) {
    if (!inComment && /^\s*\[\w+\s+"/.test(line) && hasMoves) {
      segments.push(current.join("\n"));current=[];hasMoves=false;
    }
    current.push(line);
    if (!inComment && /^\s*\[\w+\s+"/.test(line)) continue;
    for (const token of line.split(";")[0]) {
      if (token==="{") inComment=true;
      else if (token==="}") inComment=false;
      else if (!inComment && /\w/.test(token)) hasMoves=true;
    }
  }
  if (current.length) segments.push(current.join("\n"));
  return segments;
}

function readPgn(raw,fallbackSide) {
  const chess=new Chess();
  chess.loadPgn(raw);
  const h=chess.getHeaders();
  if (h.SetUp==="1" || (h.Variant && !/^(?:standard|chess)$/i.test(h.Variant))) return null;
  if (!["1-0","0-1","1/2-1/2"].includes(h.Result)) return null;
  const white=h.White?.trim().toLowerCase()==="vamiss8" ? true :
    h.Black?.trim().toLowerCase()==="vamiss8" ? false : fallbackSide==="w" ? true : fallbackSide==="b" ? false : null;
  const moves=chess.history({verbose:true});
  if (white===null || !moves.length) return null;
  const url=strictGameLink([h.Link,h.Site].filter(Boolean).join(" "));
  const date=(h.UTCDate||h.Date||"").replaceAll(".","-");
  const s=moves.map(move=>move.san);
  const rawTime=h.TimeControl||"";
  const time=rawTime==="300+0"?"300":rawTime;
  const name=white?h.Black:h.White;
  return {id:url||"local-"+gameHash([date,h.White,h.Black,h.Result,s.join(" ")].join("|")),
    url,date,white,time,name,s,eco:h.Opening||h.ECO||"",rating:Number(white?h.WhiteElo:h.BlackElo)||null,
    timeout:/on time|time forfeit/i.test(h.Termination||""),
    score:h.Result==="1/2-1/2"?.5:Number((h.Result==="1-0")===white)};
}

function findDeparture(game) {
  const group=repertoireGroup(game.white,game.s,true);
  if (!group) return {departure:{ply:0,text:"Первый ход белых вне выбранного репертуара."},opponent:null};
  const graph=graphFor(group);
  const all=gameFrom(game.s).history({verbose:true});
  let departure=null,opponent=null;
  for (const [i,move] of all.slice(0,22).entries()) {
    const isOwn=(move.color==="w")===game.white;
    const current=graph.get(fenKey(move.before));
    if (current?.replies.has(uciOf(move))) continue;
    if (!departure) departure={ply:isOwn?i:i+1,text:current?`Ход ${move.san} отсутствует в учебной ветке.`:"На этом ходу закончилась знакомая ветка."};
    if (!isOwn && current && !opponent) opponent={ply:i+1,text:`Непокрытый ответ соперника ${move.san}.`};
  }
  return {departure,opponent};
}

function persistImport() {
  const saved=storeState(pgnStorage,imported);
  queueBackup();
  if (tab==="report" && Number($("report").dataset.importedCount)!==imported.games.length) renderReport(true);
  if (!saved) importedNotice="Browser storage is full. Export a backup to keep the imports.";
  return saved;
}

async function analyzeImportedGame(game,signal) {
  const hist=gameFrom(game.s).history({verbose:true});
  for (const [i,move] of hist.entries()) {
    if (signal.aborted) return;
    if (i<4 || (move.color==="w")!==game.white) continue;
    const coarse=await assessMove(move,5000);
    if (coarse && coarse.loss>=145) {
      const checked=await assessMove(move,45000);
      if (checked && checked.loss>=155) {
        if (!signal.aborted) {
          game.tactics={...checked,ply:i,text:`${move.san} уступает ходу ${checked.best} по оценке движка.`};
          if (game.source==="chesscom" && !imported.cards.some(card=>card.id===game.id&&card.ply===i)) {
            imported.cards.push({id:game.id,ply:i,best:checked.bestUci,bestCp:checked.bestCp,playedCp:checked.playedCp,
              line:checked.line,playedLine:checked.playedLine,text:game.tactics.text});
            rebuildImportedCards();
          }
        }
        break;
      }
    }
  }
  if (!signal.aborted) game.analyzed=true;
}

function archivePanel() {
  const card=node("section","","card report-block flow");
  card.id="pgn-panel";
  card.innerHTML='<h2>Imported Games</h2><p>Добавь завершённые партии из PGN. Разбор идёт в браузере.</p><div class="split"><label>Chess.com PGN<input type="file" id="pgn-file" accept=".pgn,.txt"></label><label>My color if the PGN has no username<select id="pgn-side"><option value="">Find vamiss8</option><option value="w">White</option><option value="b">Black</option></select></label></div><label>Or paste PGN<textarea id="pgn-text" spellcheck="false"></textarea></label><div class="actions"><button type="button" class="primary" id="pgn-import">Import and analyze</button><button type="button" id="pgn-resume">Resume analysis</button><button type="button" id="pgn-stop">Stop</button></div><p id="pgn-status" role="status"></p><div class="pgn-items" id="pgn-results"></div>';
  card.querySelector("#pgn-import").addEventListener("click",()=>void importPgnInputs());
  card.querySelector("#pgn-resume").addEventListener("click",()=>void runImported());
  card.querySelector("#pgn-stop").addEventListener("click",()=>importTask?.abort());
  const sync=node("section","","flow");
  sync.id="chess-sync";
  sync.innerHTML='<h2>Chess.com Sync</h2><p id="sync-status" role="status"></p><div class="actions sync-actions"><label class="inline-field"><input type="checkbox" id="sync-toggle"> Auto-sync</label><button type="button" id="sync-now">Sync now</button></div>';
  card.prepend(sync);
  installSyncPanel(card);
  updateSyncPanel();
  updateArchivePanel(card);
  return card;
}

function dateLabel(date) { return /^\d{4}-\d{2}-\d{2}$/.test(date)?formatDate(date):"Unknown date"; }

function updateArchivePanel(root=$("pgn-panel")) {
  if (!root) return;
  updateSyncPanel(root);
  const target=root.querySelector("#pgn-results");
  const open=new Set([...target.querySelectorAll("details[open]")].map(d=>d.dataset.game));
  root.querySelector("#pgn-status").textContent=importedNotice||`Imported ${imported.games.length} · analyzed ${imported.games.filter(g=>g.analyzed).length}`;
  root.querySelector("#pgn-import").disabled=Boolean(importTask);
  root.querySelector("#pgn-resume").hidden=Boolean(importTask)||!imported.games.some(g=>!g.analyzed);
  root.querySelector("#pgn-stop").hidden=!importTask;
  target.replaceChildren();
  for (const game of [...imported.games].reverse()) {
    const details=node("details");
    details.dataset.game=game.id;details.open=open.has(game.id) || imported.games.length===1;
    details.append(node("summary",`${dateLabel(game.date)} · ${game.white?"White":"Black"}${game.name?" · "+game.name:""}`));
    if (game.url) {
      const link=node("a","Open game");link.href=game.url;link.target="_blank";link.rel="noopener";details.append(link);
    }
    for (const [label,entry] of [["First departure from theory",game.departure],["Uncovered reply",game.opponent],["Confirmed tactical mistake",game.tactics]]) {
      if (!entry) continue;
      const line=node("div","","flow");
      line.append(node("p",label+" · "+entry.text));
      const actions=node("div","","actions");
      const show=node("button","View on board","small-button");
      show.addEventListener("click",()=>openArchivePosition(game,entry));
      actions.append(show);
      if (entry.ply<game.s.length) {
        const saved=imported.cards.some(card=>card.id===game.id && card.ply===entry.ply);
        const add=node("button",saved?"Added":"Add to review","small-button");
        add.disabled=saved;
        add.addEventListener("click",()=>void addImportedCard(game,entry,add));
        actions.append(add);
      }
      line.append(actions);details.append(line);
    }
    if (game.analyzed && !game.tactics) details.append(node("p","В быстрой проверке крупный тактический промах не подтверждён."));
    target.append(details);
  }
}

async function importPgnInputs() {
  if (importTask) return;
  const file=$("pgn-file").files[0];
  const raw=[file?await file.text():"",$("pgn-text").value].filter(Boolean).join("\n\n");
  if (!raw.trim()) { importedNotice="Choose a file or paste PGN.";updateArchivePanel();return; }
  const duplicates=new Set(imported.games.map(g=>g.id));
  let added=0,skipped=0;
  for (const segment of splitPgn(raw)) {
    try {
      const game=readPgn(segment,$("pgn-side").value);
      if (!game || duplicates.has(game.id) || savedUrls.has(game.url)) {skipped++;continue;}
      duplicates.add(game.id);
      Object.assign(game,findDeparture(game));
      imported.games.push(game);added++;
    } catch { skipped++; }
  }
  mapReport=null;
  importedNotice=`Imported ${added}; skipped ${skipped} (duplicates, format, or unknown color).`;
  persistImport();
  if (added) {
    $("pgn-text").value="";$("pgn-file").value="";
    await runImported();
  } else updateArchivePanel();
}

async function runImported() {
  if (importTask) return;
  const pending=imported.games.filter(game=>!game.analyzed);
  if (!pending.length) return;
  const controller=new AbortController();importTask=controller;
  let count=0;
  try {
    for (const game of pending) {
      if (controller.signal.aborted) break;
      importedNotice=`Analyzing game ${count+1} of ${pending.length}.`;
      updateArchivePanel();
      await analyzeImportedGame(game,controller.signal);
      if (game.analyzed) count++;
      persistImport();
    }
    importedNotice=controller.signal.aborted?`Analysis stopped. Games completed: ${count}.`:`New games analyzed: ${count}.`;
  } catch(error) { importedNotice=error.message+"You can resume analysis."; }
  finally { importTask=null;updateArchivePanel(); }
}

function openArchivePosition(game,entry) {
  practiceMode="play";
  livePractice={kind:"position",game:gameFrom(game.s),white:game.white,view:entry.ply,headline:entry.text,done:true,entry,url:game.url};
  changeTab("practice");
}

function renderImportedPosition(P) {
  $("play-setup").hidden=true;
  practiceFeedback(P.headline,P.entry.best?`Ход движка ${P.entry.best}. ${P.entry.line.join(" ")}.`:"Выбери ход в записи, чтобы посмотреть соседние позиции.");
  moveText($("practice-moves"),P.game.history(),P.view,step=>{P.view=step;renderPractice();});
  if (P.view>0) reviewForPlay(P,P.view-1,P.game.history({verbose:true})[P.view-1]);
  refreshPracticeGrades(P);
  const back=node("button","Back to imported games");
  back.addEventListener("click",()=>changeTab("report"));
  const reset=node("button","New practice");
  reset.addEventListener("click",()=>{ livePractice=null;renderPractice(); });
  const actions=node("div","","actions");
  if ((P.view%2===0)===P.white) {
    const coach=node("button","Practice this position","primary");
    coach.addEventListener("click",()=>{
      const moves=P.game.history().slice(0,P.view);
      enterPlay(gameFrom(moves),{title:"Game position",note:"Найди ход из этой позиции и проверь ответ соперника."},
        repertoireGroup(P.white,moves,true)||"vienna",P.white,true);
    });
    actions.append(coach);
  }
  actions.append(back,reset);
  $("practice-results").append(actions);
}

function positionId(fen) {
  const key=fenKey(fen);
  let id=data.p.indexOf(key);
  if (id<0) {id=data.p.length;data.p.push(key);}
  return id;
}

function rebuildImportedCards() {
  data.errors.imports=imported.cards.flatMap(card=>{
    const game=imported.games.find(g=>g.id===card.id);
    if (!game) return [];
    const chess=gameFrom(game.s);
    const hist=chess.history({verbose:true});
    const h=hist[card.ply];
    if (!h) return [];
    const board=new Chess(h.before);
    const positions=hist.slice(0,card.ply+1).map(move=>positionId(move.before));
    const id=positions.at(-1);
    data.legal[id]=Object.fromEntries(board.moves({verbose:true}).map(move=>[uciOf(move),move.san]));
    const move=board.move(asMove(card.best));
    return [{p:positions,s:game.s.slice(0,card.ply),u:hist.slice(0,card.ply).map(uciOf),
      date:game.date,actual:h.san,
      best:card.bestCp,after:card.playedCp,reply:card.playedLine,white:game.white,url:game.url,
      answers:{[card.best]:{uci:card.best,san:move.san,pv:card.line,to:positionId(board.fen())}},
      family:"imports",phase:"Import",time:game.time,index:game.id,note:card.text}];
  });
  fillSelect($("error-family"),[["","All positions"],...Object.keys(data.errors).map(key=>[key,families[key]])],true);
}

async function addImportedCard(game,entry,button) {
  button.disabled=true;button.textContent="Checking";
  try {
    const h=gameFrom(game.s).history({verbose:true})[entry.ply];
    if (!h || (h.color==="w")!==game.white) throw Error("There is no next move for your side.");
    const optimal=await evaluateFen(h.before,{nodes:55000});
    if (!optimal.move) throw Error("The game has already ended.");
    const played=optimal.move===uciOf(h)?optimal:await evaluateFen(h.before,{nodes:40000,root:uciOf(h)});
    if (!imported.cards.some(card=>card.id===game.id && card.ply===entry.ply)) imported.cards.push({
      id:game.id,ply:entry.ply,best:optimal.move,bestCp:optimal.cp,playedCp:played.cp,
      line:pvSan(h.before,optimal.pv),playedLine:pvSan(h.before,played.pv),text:entry.text
    });
    persistImport();rebuildImportedCards();updateArchivePanel();
  } catch(error) {
    button.textContent=error.message;
    button.disabled=false;
  }
}

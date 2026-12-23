"use strict";
const data = JSON.parse(document.getElementById("data").textContent);
const $ = id => document.getElementById(id);
const pieceImages = JSON.parse($("piece-images").textContent);
const papers = {
  vienna: {title:"Vienna Game", side:true, detail:"1.e4 e5 2.Nc3 · White",
    focus:"Против 2…Nf6 играй 3.f4. На принятие 3…exf4 отвечай 4.e5, а против 3…d5 начни с 4.fxe5. Против 2…Nc6 репертуар строится вокруг 3.Bc4."},
  french: {title:"French Defense", side:false, detail:"1.e4 e6 · Black",
    focus:"Начни с двух структур. При e5 подрывай d4 ходом …c5. При exd5 возвращай пешку ходом …exd5 и развивай слона c8. На 3.Nc3 основной выбор — классическое 3…Nf6."},
  scandi: {title:"Scandinavian Defense as White", side:true, detail:"1.e4 d5 2.exd5 · White",
    focus:"После 2…Qxd5 развей коня с темпом 3.Nc3. После 2…Nf6 поставь пешку на d4 и развивайся в зависимости от ответа."},
  white: {title:"Other replies to 1.e4", side:true, detail:"Caro–Kann, French, Sicilian, and other defenses",
    focus:"Начни с Caro–Kann Defense и French Defense: 2.d4 и 3.e5 после …d5. Для Sicilian Defense выучи Alapin Variation с 2.c3. На 1…Nf6 используй 2.e5 с темпом."},
  dutch: {title:"Dutch Defense", side:false, detail:"1.d4 f5 · Trial repertoire for Black",
    focus:"Основная схема — …Nf6, …e6, …Be7, …O-O, …d6. Сначала отдельно отработай 2.e4, 2.Bg5 и London System. Оцени, насколько комфортно играть с ослабленной диагональю короля."},
  black: {title:"English, Réti, and flank openings", side:false, detail:"Black against 1.c4, 1.Nf3, 1.b4, and others",
    focus:"Базовые ответы: 1.c4 e5, 1.Nf3 d5, 1.b4 e5. На 1.Nf3 и 2.c4 можно удержать пешку d5 ходом …e6; после d4 получишь структуру Queen's Gambit."},
  gambits: {title:"Gambits and the Scotch Game", side:true, detail:"Evans, King's, Danish, and Smith–Morra gambits",
    focus:"Выбери один вариант как запасной. В гамбитах проведи развитие и найди конкретную компенсацию за пешку."},
  defenses: {title:"Additional Black defenses", side:false, detail:"Caro–Kann, Dragon, Queen's Gambit, Slav, and King's Indian",
    focus:"Как запасную защиту начни с одной расстановки. Сравни, какой пешкой подрываешь центр в ней и во French Defense."},
  errors: {title:"Positions from your games", side:true, detail:"Positions across all time controls",
    focus:"Сначала проверь шахи, взятия и непосредственную угрозу соперника. После попытки сравни свой игровой ход с проверенными продолжениями."}
};
const families = {
  vienna:"Vienna Game", scandi:"Scandinavian Defense", white:"Other White openings",
  advance:"French Advance", french:"French Defense", d4:"Against 1.d4",
  black:"Black outside the main repertoire", middle:"Middlegame", end:"Endgame", imports:"New games"
};
const groups = Object.keys(papers);
const storageKey = "vamiss8-opening-trainer-v1";
let progress = {};
try { progress = JSON.parse(localStorage.getItem(storageKey) || "{}"); } catch {}
let tab = "train";
let exercise = null;
let theory = null;
let selected = "";
let hinted = "";
let flipped = false;
let timer = 0;
let logPage = 0;
let version = 0;

const pieceNames = {k:"king",q:"queen",r:"rook",b:"bishop",n:"knight",p:"pawn"};
const seq = moves => moves.map((m,i) => (i%2===0 ? `${i/2+1}.` : "") + m).join(" ");
const cp = val => val < -950 ? "решающий перевес соперника" : val > 950 ? "решающий перевес" :
  (val > 0 ? "+" : val < 0 ? "−" : "") + (Math.abs(val)/100).toFixed(2).replace(".",",");
const formatDate = iso => iso.split("-").reverse().join(".");
const pct = n => new Intl.NumberFormat("ru", {maximumFractionDigits:0,style:"percent"}).format(n);
const sum = list => list.reduce((a,b) => a+b, 0);

function node(tag, value="", cls="") {
  const el = document.createElement(tag);
  if (value) el.textContent = value;
  if (cls) el.className = cls;
  return el;
}

function fillSelect(select, options, retain = false) {
  const prior = select.value;
  select.replaceChildren(...options.map(([value,label]) => new Option(label,value)));
  if (retain && options.some(([value]) => value === prior)) select.value = prior;
}

function clearTimer() {
  window.clearTimeout(timer);
  cancelAutoNext();
  version++;
}

function moveText(container, moves, inclusive, action) {
  const content = [];
  moves.forEach((move,i) => {
    if (i%2===0) content.push(node("span", `${i/2+1}.`));
    const item = node(action ? "button" : "b", move);
    item.dataset.moveIndex=i;
    if (action) {
      item.type = "button";
      if (i+1===inclusive) item.setAttribute("aria-current","step");
      item.addEventListener("click", () => action(i+1));
    }
    content.push(item);
  });
  container.replaceChildren(...content);
}

function boardMap(position) {
  const map = {};
  position.split(" ")[0].split("/").forEach((rank,r) => {
    let f = 0;
    for (const piece of rank) {
      if (/\d/.test(piece)) f += Number(piece);
      else map["abcdefgh"[f++]+(8-r)] = piece;
    }
  });
  return map;
}

function statePosition() {
  if (tab==="theory") return theory?.line.p[theory.step] ?? 0;
  return exercise?.finishPos ?? exercise?.line.p[exercise.at] ?? 0;
}

function renderBoard() {
  const id = statePosition();
  const live = tab==="practice" ? practiceBoard() : null;
  const fen = live?.fen || data.p[id];
  const pieces = boardMap(fen);
  const actualWhite = live ? live.white : tab==="theory" ? papers[$("theory-module").value].side : (exercise?.white ?? true);
  const drawWhite = flipped ? !actualWhite : actualWhite;
  updateEvalBar(drawWhite,fen);
  const active = live ? live.active : tab==="train" && exercise && !exercise.done && !exercise.wait && exercise.white === (fen.split(" ")[1]==="w");
  const canPremove=live ? live.premove : tab==="train" && Boolean(exercise?.wait&&!exercise.done);
  const legal = active ? live?.legal || data.legal[id] || {} : {};
  const owner=live ? livePractice : exercise;
  inputBoard={active,premove:canPremove,owner,white:actualWhite,pieces,legal};
  const targets = new Set(Object.keys(legal).filter(move => move.startsWith(selected) && selected).map(move => move.slice(2,4)));
  const ranks = drawWhite ? [8,7,6,5,4,3,2,1] : [1,2,3,4,5,6,7,8];
  const files = drawWhite ? "abcdefgh" : "hgfedcba";
  const previous = live ? live.last : tab==="theory" ? theory?.line.u[theory.step-1] : (exercise?.last || exercise?.line.u[exercise.at-1]);
  const activeSquare = document.activeElement?.matches(":focus-visible") ? document.activeElement.dataset.square : null;
  const squares = [];
  ranks.forEach((rank,r) => [...files].forEach((file,c) => {
    const coord = file+rank;
    const piece = pieces[coord];
    const square = node("button", "", "square "+((r+c)%2 ? "dark" : "light"));
    square.dataset.square=coord;
    square.type="button";
    if (piece) square.classList.add("occupied");
    if (selected===coord) square.classList.add("selected");
    if ((canPremove && premoveFrom===coord) || (pendingPremove && pendingPremove.owner===owner &&
        (pendingPremove.from===coord || pendingPremove.to===coord))) square.classList.add("premove-mark");
    if (hinted===coord) square.classList.add("hint-square");
    if (targets.has(coord)) square.classList.add("target");
    if (previous && [previous.slice(0,2),previous.slice(2,4)].includes(coord)) square.classList.add("last");
    const white = piece && piece===piece.toUpperCase();
    const label = piece ? ` · ${pieceNames[piece.toLowerCase()]} (${white?"White":"Black"})` : "";
    square.setAttribute("aria-label", coord+label);
    square.tabIndex = active && (coord===(selected || "e2") || coord===activeSquare) ? 0 : -1;
    if (piece) {
      const icon = node("img", "", "piece");
      icon.alt = "";
      icon.draggable = false;
      icon.src = pieceImages[piece];
      square.append(icon);
    }
    if (c===0) square.append(node("span",String(rank),"rank"));
    if (r===7) square.append(node("span",file,"file"));
    if (active) square.addEventListener("click", () => live ? clickPractice(coord) : clickSquare(coord));
    else if (canPremove) square.addEventListener("click",()=>clickPremove(coord));
    square.addEventListener("keydown", event => {
      const offsets = {ArrowUp:[-1,0],ArrowDown:[1,0],ArrowLeft:[0,-1],ArrowRight:[0,1]};
      if (!offsets[event.key]) return;
      event.preventDefault();
      const [dr,dc] = offsets[event.key];
      const nr=ranks[r+dr], nf=files[c+dc];
      if (nr && nf) $("board").querySelector(`[data-square="${nf+nr}"]`)?.focus();
    });
    squares.push(square);
  }));
  $("board").replaceChildren(...squares);
  syncPieceDrag();
  syncBoardArrows(fen,drawWhite);
  paintPracticeMarker(livePractice);
  if (activeSquare) $("board").querySelector(`[data-square="${activeSquare}"]`)?.focus({preventScroll:true});
  $("opponent-label").textContent = drawWhite ? "Black" : "White";
  $("player-label").textContent = drawWhite ? "White" : "Black";
  const feedback=tab==="train" && active ? $("feedback").dataset.kind : "";
  $("turn-label").dataset.kind=feedback;
  const queued=pendingPremove?.owner===owner?pendingPremove:null;
  $("turn-label").textContent = queued?`Premove ${queued.from}–${queued.to}`:live?.label || (tab==="train" && exercise?.done ? "Exercise complete" :
    tab==="train" && exercise?.wait ? "Opponent to move" : feedback==="bad" ? "Try again" :
    feedback==="hint" ? "Piece highlighted" : active ? "Your move" :
      ((fen.split(" ")[1]==="w" ? "White to move" : "Black to move")));
}

function writeFeedback(title, text, kind="neutral", url="") {
  $("feedback").dataset.kind=kind;
  $("feedback-title").textContent=title;
  $("feedback-body").textContent=text;
  $("example-link").hidden=!url;
  if (url) $("example-link").href=url;
}

function currentKey() {
  if (exercise.card) return cardProgressKey(exercise.card);
  return reviewKey(exercise.group,exercise.line,exercise.at);
}

function reviewKey(group,line,at) {
  const book=line.eco ? "book/"+line.title+"/" : "";
  return group+"/"+book+line.p[at];
}

function recordAttempt(result) {
  savePositionAttempt(currentKey(),result);
}

function savePositionAttempt(id,result) {
  const old = progress[id] || {attempts:0, right:0, misses:0, streak:0, due:0};
  old.changedAt=Date.now();
  old.attempts++;
  if (result === "right") {
    old.right++;
    old.streak++;
    const hours = [1,24,72,168,336][Math.min(4,old.streak-1)];
    old.due = Date.now()+hours*3600000;
  } else {
    old.streak = 0;
    old.misses++;
    old.due = Date.now();
  }
  progress[id]=old;
  storeState(storageKey,progress);
  queueBackup();
}

function selectedGameCards() {
  const filter=$("error-family").value;
  return filter ? data.errors[filter] || [] : Object.values(data.errors).flat();
}

function cardDue(card,now) {
  const state=progress[cardProgressKey(card)];
  return state ? state.due<=now : card.family==="imports";
}

function dueOpeningPositions(group, now) {
  const candidates = new Map();
  const replays = data.theory.filter(line => line.group===group && !line.referenceOnly);
  for (const line of [...data.lines[group], ...replays]) {
    for (let at=line.drillAt ?? data.starts[group]; at<line.u.length; at++) {
      if ((at%2===0)!==papers[group].side) continue;
      const key = reviewKey(group,line,at);
      const item = progress[key];
      if (!item || item.due>now) continue;
      const old = candidates.get(key);
      if (!old || line.source==="course" && old.line.source!=="course") {
        candidates.set(key,{line,at,item});
      }
    }
  }
  return candidates;
}

function status() {
  const group=exercise?.group;
  if (!group) return;
  const cards=group==="errors"?selectedGameCards():null;
  const states=cards ? cards.map(card=>progress[cardProgressKey(card)]).filter(Boolean) :
    Object.entries(progress).filter(([id])=>id.startsWith(group+"/")).map(([,state])=>state);
  const now=Date.now();
  const ready=cards ? cards.filter(card=>cardDue(card,now)).length : dueOpeningPositions(group,now).size;
  const attempts=sum(states.map(state=>state.attempts));
  const wins=sum(states.map(state=>state.right));
  $("progress").textContent = attempts || ready ? `Correct ${wins}/${attempts} · ${ready} due` :
    "Progress is saved in this browser.";
  const review = $("training-review");
  review.hidden = !ready || $("mode").value==="review";
  review.textContent = `Review due (${ready})`;
}

function showTraining() {
  renderBoard();
  const played = exercise?.card ? [...exercise.card.s, ...(exercise.solved?[exercise.solved]:[])] :
    (exercise ? exercise.line.s.slice(0,exercise.at) : []);
  moveText($("training-moves"),played);
  $("hint").disabled = $("reveal").disabled = !exercise || exercise.done || exercise.wait;
  $("retry-training").hidden=!(exercise?.done && (exercise.card || exercise.start));
  $("continue-line").hidden=!(exercise?.done && exercise.line.source==="course");
  $("next").textContent = (exercise?.card || $("module").value==="errors") ? "Next position" : "Next line";
  status();
}

function startLine(group, line, at = line.drillAt ?? data.starts[group]) {
  clearTimer();
  cancelPremove();
  exercise = {group, line, start:{line,at}, white:papers[group].side, at, wrong:false, done:false, wait:false};
  selected = hinted = "";
  const side = exercise.white ? "White" : "Black";
  writeFeedback(`Training as ${side}`, "Перетащи фигуру или выбери её и нажми на поле назначения.");
  stepTraining();
}

function startCard(card) {
  clearTimer();
  cancelPremove();
  exercise = {group:"errors", line:card, card, at:card.p.length-1, white:card.white, wrong:false, done:false, wait:false};
  selected = hinted = "";
  const note = [dateLabel(card.date), families[card.family], card.time&&fmtControl(card.time),
    `Move ${Math.floor(exercise.at/2)+1}`].filter(Boolean).join(" · ");
  writeFeedback("Find the move in your game", note+"\nНачни с проверки угроз соперника.");
  showTraining();
}

function retryTraining() {
  if (!exercise?.done) return;
  const {group, card, start} = exercise;
  if (card) startCard(card);
  else if (start) startLine(group,start.line,start.at);
  else return;
  $("next").focus({preventScroll:true});
}

function weighted(items, weight) {
  let ticket = Math.random()*sum(items.map(weight));
  for (const item of items) {
    ticket -= weight(item);
    if (ticket<=0) return item;
  }
  return items.at(-1);
}

const trainingCycleKey=(group,mode)=>"vamachess-training-cycle/"+group+"/"+mode;
const trainingLineKey=line=>(line.drillAt===undefined?"":line.drillAt+"/")+line.u.join(" ");
const trainingMasteryWeights={inProgress:5,new:3,mastered:1};

function trainingLineMastery(group,line) {
  let hasNew=false;
  for (let at=line.drillAt ?? data.starts[group]; at<line.u.length; at++) {
    if ((at%2===0)!==papers[group].side) continue;
    const position=progress[reviewKey(group,line,at)];
    if (position?.streak>=2) continue;
    if (position?.attempts) return "inProgress";
    hasNew=true;
  }
  return hasNew?"new":"mastered";
}

function newExercise() {
  const group = $("module").value;
  const mode = $("mode").value;
  const now=Date.now();
  $("card-filter").hidden=group!=="errors";
  if (group==="errors") {
    const all=selectedGameCards();
    if (!all.length) {
      noReview(group);
      writeFeedback("No positions yet","Открой Analysis, импортируй PGN и добавь позицию на повтор.");
      return;
    }
    const candidates=mode==="review"?all.filter(card=>cardDue(card,now)):all;
    if (!candidates.length) return noReview(group);
    const previous=exercise?.card && cardProgressKey(exercise.card);
    const others=candidates.filter(card=>cardProgressKey(card)!==previous);
    const card=weighted(others.length?others:candidates, item=>{
      const state=progress[cardProgressKey(item)];
      return state ? (state.due<=now?7:2) : 6;
    });
    return startCard(card);
  }
  const lines=data.lines[group];
  if (mode==="review") {
    const candidates = dueOpeningPositions(group,now);
    if (!candidates.size) return noReview(group);
    const choice=weighted([...candidates.values()], c => 1+c.item.misses);
    return startLine(group,choice.line,choice.at);
  }
  const cycleKey=trainingCycleKey(group,mode);
  const completed=loadState(cycleKey,[]);
  const covered=new Set(Array.isArray(completed)?completed:[]);
  const pool=lines.filter(line=>!line.alternative && (mode==="wide" || line.source==="course"));
  if (pool.includes(exercise?.line)) covered.add(trainingLineKey(exercise.line));
  const previous=exercise?.line?trainingLineKey(exercise.line):null;
  const different=pool.filter(line=>trainingLineKey(line)!==previous);
  const byMastery={inProgress:[],new:[],mastered:[]};
  for (const line of different.length?different:pool) {
    byMastery[trainingLineMastery(group,line)].push(line);
  }
  const mastery=weighted(Object.keys(byMastery).filter(state=>byMastery[state].length),
    state=>trainingMasteryWeights[state]);
  const rotation=byMastery[mastery];
  let eligible=rotation.filter(line=>!covered.has(trainingLineKey(line)));
  if (!eligible.length) {
    for (const line of rotation) covered.delete(trainingLineKey(line));
    eligible=rotation;
  }
  if (mode==="wide") {
    const rare=eligible.filter(line=>line.source==="engine");
    if (rare.length && Math.random()<.57) eligible=rare;
  }
  const line=weighted(eligible,item=>item.weight*(item.source==="course"?1:.6));
  covered.add(trainingLineKey(line));
  storeState(cycleKey,[...covered]);
  startLine(group,line);
}

function noReview(group) {
  clearTimer(); selected=hinted="";
  cancelPremove();
  exercise={group,line:{p:[0],s:[],u:[]},at:0,white:papers[group].side,done:true};
  writeFeedback("Nothing due for review","После пропуска или ошибки позиция появится здесь. Для новой ветки выбери Main lines.");
  showTraining();
}

function scheduleOpponent() {
  const expected=version;
  const owner=exercise;
  exercise.wait=true;
  showTraining();
  timer=window.setTimeout(() => {
    if (expected!==version || tab!=="train") return;
    exercise.at++;
    exercise.wait=false;
    moveSound(exercise.line.s[exercise.at-1],exercise.white?"b":"w");
    if (exercise.at<exercise.line.u.length) {
      writeFeedback(`Opponent played ${exercise.line.s[exercise.at-1]}`,"Выбери свой ответ.");
    }
    stepTraining();
    if (inputBoard?.active) runPremove(owner);
  },420);
}

function stepTraining() {
  if (exercise.at>=exercise.line.u.length) {
    exercise.done=true;
    cancelPremove();
    playSound("done");
    writeFeedback(exercise.line.title, exercise.line.note || "Именованная линия из базы Lichess.", "good");
    showTraining();
    scheduleAutoNext();
  } else if ((exercise.at%2===0)!==exercise.white) scheduleOpponent();
  else showTraining();
}

function allowed() {
  if (exercise.card) return Object.keys(exercise.card.answers);
  const {group,line,at}=exercise;
  const base=line.u[at];
  if (line.eco) return [base];
  const from=data.choices[group]?.[line.p[at]] || {};
  return [base,...Object.keys(from).filter(uci=>uci!==base)];
}

function clickSquare(coord) {
  if (!exercise || exercise.wait || exercise.done) return;
  const id=statePosition();
  if (coord===selected) { selected=""; renderBoard(); return; }
  const piece=boardMap(data.p[id])[coord];
  if (piece && (piece===piece.toUpperCase())===exercise.white) {
    selected=coord;
    renderBoard();
    return;
  }
  if (!selected) return;
  const move=(Object.keys(data.legal[id]||{}).filter(m=>m.startsWith(selected+coord)).sort((a,b) => Number(b.endsWith("q"))-Number(a.endsWith("q"))))[0];
  selected=hinted="";
  if (!move) {
    playSound("wrong");
    writeFeedback("Illegal move","Выбери клетку, отмеченную на доске.");
    showTraining();
    return;
  }
  attempt(move,false);
}

function attempt(move, revealed) {
  const id=statePosition();
  const checked=allowed().filter(Boolean);
  const actual=data.legal[id]?.[move];
  if (!checked.includes(move)) {
    playSound("wrong");
    recordAttempt("miss");
    exercise.wrong=true;
    writeFeedback(`${actual} is outside this exercise`, "Попробуй ещё раз или воспользуйся подсказкой.", "bad");
    showTraining();
    return;
  }
  if (revealed) {
    if (!exercise.wrong) recordAttempt("miss");
    exercise.wrong=true;
  } else if (!exercise.wrong) recordAttempt("right");
  if (exercise.card) {
    const card=exercise.card;
    const answer=card.answers[move];
    exercise.done=true;
    exercise.finishPos=answer.to;
    exercise.last=move;
    exercise.solved=answer.san;
    moveSound(answer.san,exercise.white?"w":"b");
    playSound("done");
    const comment = card.note ? card.note+"\n" : "";
    const analysis = `В партии было ${card.actual}. Оценка с твоей стороны при лучшем ходе ${cp(card.best)}, после игрового хода ${cp(card.after)}.\n`+
      `После ${answer.san} возможна линия ${answer.pv.join(" ")}.\nПосле ${card.actual}: ${card.reply.join(" ")}.`;
    writeFeedback(revealed?`Move review · ${answer.san}`:`Accepted · ${answer.san}`, comment+analysis, "good",card.url);
    showTraining();
    scheduleAutoNext();
    return;
  }
  if (move!==exercise.line.u[exercise.at]) {
    const candidates=data.lines[exercise.group].map(line => ({
      line, at:line.p.findIndex((p,i)=>i>=(line.drillAt ?? data.starts[exercise.group]) && p===id && line.u[i]===move)
    })).filter(r=>r.at>=0).sort((a,b)=>b.line.weight-a.line.weight);
    if (candidates.length) {
      const {line,at}=candidates[0];
      // A transposition can reach the same board through a different move order.
      const join=field=>[...exercise.line[field].slice(0,exercise.at),...line[field].slice(at)];
      const samePrefix=exercise.at===at && line.u.slice(0,at).every((uci,i)=>uci===exercise.line.u[i]);
      exercise.line=samePrefix?line:{...line,s:join("s"),u:join("u"),p:join("p")};
    } else {
      const {line,group,at}=exercise;
      const to=data.choices[group][id][move][2];
      exercise.line={...line,title:`Accepted · ${actual}`,note:"Stockfish 19 рекомендует этот ход из текущей позиции.",
        s:[...line.s.slice(0,at),actual],u:[...line.u.slice(0,at),move],p:[...line.p.slice(0,at+1),to]};
    }
  }
  exercise.at++;
  moveSound(actual,exercise.white?"w":"b");
  exercise.wrong=false;
  writeFeedback(revealed?`Answer · ${actual}`:`Accepted · ${actual}`,"Продолжай вариант.","good");
  stepTraining();
}

function hint() {
  const move=allowed()[0];
  if (!move) return;
  if (!exercise.wrong) recordAttempt("miss");
  exercise.wrong=true;
  hinted=move.slice(0,2);
  writeFeedback("Hint",`Посмотри на фигуру с поля ${hinted}.`,"hint");
  showTraining();
}

let visibleLines=[];

function refreshTheory() {
  const group=$("theory-module").value;
  const source=$("theory-source").value;
  const query=$("line-query").value.trim().toLowerCase();
  const list=source==="named" ? data.theory.filter(line=>line.group===group) : data.lines[group].filter(line=>line.source===source);
  visibleLines=list.filter(l => !query || [l.title,seq(l.s),l.eco,l.note].join(" ").toLowerCase().includes(query));
  fillSelect($("line-list"),visibleLines.map((l,i)=>[String(i),(l.eco?l.eco+" · ":"")+l.title]),false);
  if (!visibleLines.length) fillSelect($("line-list"),[["","No lines"]]);
  chooseTheory();
}

function chooseTheory() {
  const found=visibleLines[Number($("line-list").value)];
  theory=found ? {line:found,step:found.s.length} : null;
  updateTheory();
}

function updateTheory() {
  const line=theory?.line;
  const step=theory?.step ?? 0;
  const group=$("theory-module").value;
  renderBoard();
  moveText($("theory-moves"),line?.s||[],step,(i)=>{theory.step=i;updateTheory();});
  $("theory-title").textContent=line?.title || "No matches";
  const occurrences=line ? line.actual+imported.games.filter(game=>game.white===papers[$("theory-module").value].side &&
    line.s.every((san,i)=>san===game.s[i])).length:0;
  $("theory-note").textContent=line ? [line.note||"Именованная линия из базы Lichess.", line.extended?"Последний ход взят из учебного репертуара.":"",
    line.referenceOnly?"В этой линии есть ходы, которые уступили альтернативам при проверке Stockfish 19.":"",
    occurrences ? `This move order: ${occurrences} games.` : ""].filter(Boolean).join("\n") :
    "Попробуй другой запрос или выбери другой набор линий.";
  $("first").disabled=$("back").disabled=!line || step===0;
  $("forward").disabled=!line || step>=line.s.length;
  $("practice-line").disabled=!line || line.referenceOnly || !line.u.some((_,i)=>i>=data.starts[group] && (i%2===0)===papers[group].side);
  $("practice-line").textContent=line?.referenceOnly?"Reference only":line?.eco?"Replay line":"Train";
  setHeader(group);
}

function setHeader(group) {
  const module=papers[group];
  $("page-title").textContent=module.title;
  $("page-detail").textContent=module.detail;
  $("advice").replaceChildren(node("p",module.focus));
}

function changeTab(next, keep=false) {
  if (tab==="practice" && next!=="practice") leavePractice();
  clearTimer(); selected=hinted=""; flipped=false; tab=next;
  cancelPremove();
  document.querySelectorAll("nav button").forEach(button => {
    if (button.dataset.tab===tab) button.setAttribute("aria-current","page");
    else button.removeAttribute("aria-current");
  });
  $("workspace").hidden=tab==="report"||tab==="map"||tab==="progress";
  $("report").hidden=tab!=="report";
  $("repertoire-map").hidden=tab!=="map";
  $("progress-page").hidden=tab!=="progress";
  $("training-controls").hidden=tab!=="train";
  $("mobile-training-navigation").hidden=tab!=="train";
  $("theory-controls").hidden=tab!=="theory";
  $("practice-controls").hidden=tab!=="practice";
  $("advice").hidden=tab==="practice";
  if (tab==="train") {
    setHeader($("module").value);
    if (!keep) newExercise();
  } else if (tab==="theory") refreshTheory();
  else if (tab==="practice") renderPractice();
  else if (tab==="map") renderMap();
  else if (tab==="progress") renderCourseProgress();
  else renderReport();
}


fillSelect($("module"),groups.map(key=>[key,papers[key].title]));
fillSelect($("theory-module"),groups.filter(key=>key!=="errors").map(key=>[key,papers[key].title]));
fillSelect($("error-family"),[["","All positions"],...Object.keys(data.errors).map(key=>[key,families[key]])]);
document.querySelectorAll("nav button").forEach(button=>button.addEventListener("click",()=>changeTab(button.dataset.tab)));
$("module").addEventListener("change",()=>{ flipped=false;setHeader($("module").value);newExercise(); });
$("mode").addEventListener("change",newExercise);
$("training-review").addEventListener("click",()=>{
  $("mode").value="review";
  $("mode").focus({preventScroll:true});
  newExercise();
});
$("error-family").addEventListener("change",newExercise);
$("hint").addEventListener("click",hint);
$("retry-training").addEventListener("click",retryTraining);
$("reveal").addEventListener("click",()=>{const move=allowed()[0];if(move){selected=hinted="";attempt(move,true);}});
$("flip").addEventListener("click",()=>{flipped=!flipped;renderBoard();});
$("theory-module").addEventListener("change",()=>{
  flipped=false;
  if ($("theory-source").value==="named" && !data.theory.some(l=>l.group===$("theory-module").value)) $("theory-source").value="course";
  refreshTheory();
});
$("theory-source").addEventListener("change",refreshTheory);
$("line-query").addEventListener("input",refreshTheory);
$("line-list").addEventListener("change",chooseTheory);
$("first").addEventListener("click",()=>{theory.step=0;updateTheory();});
$("back").addEventListener("click",()=>{theory.step--;updateTheory();});
$("forward").addEventListener("click",()=>{theory.step++;updateTheory();});
$("practice-line").addEventListener("click",()=>{
  const group=$("theory-module").value;
  const line=theory?.line;
  if (!line || line.referenceOnly) return;
  $("module").value=group;
  $("mode").value=line.source==="engine"?"wide":"main";
  $("card-filter").hidden=true;
  changeTab("train",true);
  startLine(group,line);
});

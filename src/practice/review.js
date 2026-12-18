const qualityNames={
  brilliant:"Brilliant",great:"Great",best:"Best",excellent:"Excellent",good:"Good",
  inaccuracy:"Inaccuracy",miss:"Miss",mistake:"Mistake",blunder:"Blunder",forced:"Forced",book:"Book"
};
const qualitySymbols={
  brilliant:"!!",great:"!",best:"★",excellent:"✓+",good:"✓",inaccuracy:"?!",
  miss:"×",mistake:"?",blunder:"??",forced:"›",book:"▤"
};
const materialValue={p:1,n:3,b:3,r:5,q:9,k:0};
const analysisMemo=new Map();
let barRequest=0;
let barPosition="";
let barScore=null;
let historyReviewTimer=0;

function practiceSearch(fen) {
  const cached=analysisMemo.get(fen);
  if (cached) return cached;
  const task=evaluateFen(fen,{nodes:95000,multipv:2}).then(result=>{
    const first=result.candidates[0];
    return first?.move ? {...result,...first} : result;
  }).catch(error=>{analysisMemo.delete(fen);throw error;});
  analysisMemo.set(fen,task);
  if (analysisMemo.size>160) analysisMemo.delete(analysisMemo.keys().next().value);
  return task;
}

function relativeMaterial(game,color) {
  return game.board().flat().reduce((total,piece)=>piece?
    total+(piece.color===color?1:-1)*materialValue[piece.type]:total,0);
}

function deliberateSacrifice(board,move,pv) {
  if (pv.length<3 || pv[0]!==uciOf(move) || board.isCheck()) return false;
  const position=new Chess(board.fen());
  const initial=relativeMaterial(position,move.color);
  try {
    position.move(asMove(pv[0]));
    const response=position.move(asMove(pv[1]));
    if (!response.captured || materialValue[response.captured]<3 ||
        relativeMaterial(position,move.color)>initial-2) return false;
    for (const step of pv.slice(2,5)) position.move(asMove(step));
    return relativeMaterial(position,move.color)<=initial-2;
  } catch {return false;}
}

function classifyPracticeMove(board,move,best,played,legalCount) {
  const loss=Math.max(0,best.cp-played.cp);
  const expectedLoss=best.expected!=null&&played.expected!=null ?
    Math.max(0,best.expected-played.expected):null;
  if (legalCount===1) return "forced";
  if (loss<=15 && played.cp>=-25 && best.cp<=360 && deliberateSacrifice(board,move,played.pv)) return "brilliant";
  const next=best.candidates[1];
  if (loss<=15 && next && best.move===uciOf(move) && best.cp>=-105 && best.cp<=290 &&
      best.cp-next.cp>=110 && (best.expected==null||next.expected==null||best.expected-next.expected>=.09)) return "great";
  if (best.move===uciOf(move)||loss<=12) return "best";
  if (loss<=35||loss<=65&&expectedLoss!=null&&expectedLoss<=.017) return "excellent";
  if (loss<=75||loss<=110&&expectedLoss!=null&&expectedLoss<=.045) return "good";
  if (played.mate!=null && played.mate<=0 && (best.mate==null || best.mate>0)) return "blunder";
  if (best.cp>=170 && played.cp>=-65 && played.cp<=65 && loss>=105) return "miss";
  if (loss<=135) return "inaccuracy";
  if (loss<=255 && (expectedLoss==null||expectedLoss<.2)) return "mistake";
  return "blunder";
}

async function reviewPracticeMove(move) {
  const uci=uciOf(move);
  const board=new Chess(move.before);
  const legalCount=board.moves().length;
  const best=await practiceSearch(move.before);
  const known=best.candidates.find(line=>line.move===uci);
  const played=known||await evaluateFen(move.before,{nodes:70000,root:uci});
  const key=classifyPracticeMove(board,move,best,played,legalCount);
  return {key,move,best,played,loss:Math.max(0,best.cp-played.cp)};
}

function reviewForPlay(P,at,move,review=null) {
  P.grades ||= new Map();
  if (P.grades.has(at)) return P.grades.get(at);
  const task=review ? Promise.resolve(review) : reviewPracticeMove(move);
  const result={review,task};
  P.grades.set(at,result);
  task.then(checked=>{
    result.review=checked;
    if (P===livePractice && P.grades.get(at)===result && tab==="practice") refreshPracticeGrades(P);
  },()=>{
    result.failed=true;
    if (P===livePractice && P.grades.get(at)===result && tab==="practice") refreshPracticeGrades(P);
  });
  return result;
}

function practiceMarker(P) {
  if (!P || !["play","position"].includes(P.kind) || (P.tentative && P.view==null)) return null;
  if (P.attemptGrade && P.view==null) return {square:P.attemptGrade.move.from,key:P.attemptGrade.key};
  const history=practiceHistory(P);
  const at=(P.view??history.length)-1;
  const move=history[at];
  if (!move) return null;
  const result=P.grades?.get(at)?.review;
  if (result) return {square:move.to,key:result.key};
  if (P.kind==="play" && P.line.s && history.slice(0,at+1).every((entry,i)=>entry.san===P.line.s[i])) {
    return {square:move.to,key:"book"};
  }
  return null;
}

function moveMarkerBadge(key,className) {
  const badge=node("span",qualitySymbols[key],className);
  badge.dataset.grade=key;
  badge.setAttribute("role","img");
  badge.setAttribute("aria-label",qualityNames[key]);
  return badge;
}

function paintPracticeMarker(P) {
  const marker=tab==="practice"?practiceMarker(P):null;
  const board=$("board");
  const existing=board.querySelector(".move-marker");
  const square=marker?board.querySelector(`[data-square="${marker.square}"].occupied`):null;
  if (existing && existing.parentElement===square && existing.dataset.grade===marker?.key) return;
  if (existing) {
    existing.parentElement.removeAttribute("aria-describedby");
    existing.parentElement.removeAttribute("title");
    existing.remove();
  }
  if (!square) return;
  const badge=moveMarkerBadge(marker.key,"move-marker");
  badge.id="current-move-marker";
  square.title=qualityNames[marker.key];
  square.setAttribute("aria-describedby",badge.id);
  square.append(badge);
}

function paintHistoryMarkers(P) {
  if (!P || !["play","position"].includes(P.kind)) return;
  const history=practiceHistory(P);
  const course=P.kind==="play"?P.line.s:null;
  let bookLength=0;
  while (course && bookLength<history.length && history[bookLength].san===course[bookLength]) bookLength++;
  for (const move of $("practice-moves").querySelectorAll("[data-move-index]")) {
    const at=Number(move.dataset.moveIndex);
    const key=P.grades?.get(at)?.review?.key || (at<bookLength?"book":null);
    const current=move.querySelector(".history-marker");
    if (current?.dataset.grade===key) continue;
    current?.remove();
    if (key) {
      const badge=moveMarkerBadge(key,"move-marker history-marker");
      badge.title=qualityNames[key];
      move.append(badge);
    }
  }
}

function refreshPracticeGrades(P) {
  paintPracticeMarker(P);
  paintHistoryMarkers(P);
  const panel=$("move-quality");
  const at=(P.view ?? practiceHistory(P).length)-1;
  const result=P.done||P.view!=null?P.grades?.get(at)?.review:null;
  panel.hidden=!result;
  if (!result) return;
  const by=position=>scoreLabel(position.cp,position.mate);
  const comparison=node("p",`Оценка за сторону хода: ${by(result.best)} при лучшем продолжении, ${by(result.played)} после ${result.move.san}.`,"muted");
  const details=node("details");
  details.open=Boolean(panel.querySelector("details[open]"));
  const best=result.best.pv.length?pvSan(result.move.before,result.best.pv).join(" "):"—";
  const played=result.played.pv.length?pvSan(result.move.before,result.played.pv).join(" "):result.move.san;
  details.append(node("summary","Engine comparison"),node("p",`Engine line · ${best}`),node("p",`Played line · ${played}`));
  panel.replaceChildren(comparison,details);
}

function scoreLabel(cp,mate) {
  if (mate!=null && mate!==0) return (mate<0?"−":"+")+"M"+Math.abs(mate);
  if (mate===0 && Math.abs(cp)>=1450) return cp<0?"−M":"+M";
  return (cp===0?"":cp<0?"−":"+")+(Math.abs(cp)/100).toFixed(1);
}

function updateEvalBar(whiteAtBottom,fen) {
  const P=livePractice;
  const visible=tab==="practice" && (P?.kind==="position" || P?.kind==="play" || !P&&practiceMode==="play");
  $("eval-strip").hidden=!visible;
  $("board-stage").classList.toggle("with-eval",visible);
  clearTimeout(historyReviewTimer);
  if (!visible) {barPosition="";barRequest++;return;}
  $("eval-white").parentNode.classList.toggle("black-bottom",!whiteAtBottom);
  if (P?.view!=null) {
    // Let rapid history navigation settle before queueing two Stockfish searches.
    historyReviewTimer=setTimeout(()=>{
      if (P.view>0) reviewForPlay(P,P.view-1,practiceHistory(P)[P.view-1]);
      evaluateBarPosition(P,fen);
    },140);
    if (fen!==barPosition) {
      barRequest++;
      barPosition="";
      $("eval-score").textContent="…";
    }
    return;
  }
  evaluateBarPosition(P,fen);
}

function evaluateBarPosition(P,fen) {
  if (fen===barPosition) {
    if (barScore) paintEval(barScore);
    return;
  }
  barPosition=fen;
  barScore=null;
  const request=++barRequest;
  $("eval-score").textContent="…";
  const board=P && fen===P.game.fen()?P.game:new Chess(fen);
  const white=board.turn()==="w";
  if (board.isGameOver()) {
    const cp=board.isCheckmate()?(white?-1500:1500):0;
    barScore={cp,mate:board.isCheckmate()?0:null};
    paintEval(barScore);
    return;
  }
  practiceSearch(board.fen()).then(score=>{
    if (request!==barRequest) return;
    barScore={cp:score.white?score.cp:-score.cp,mate:score.mate==null?null:score.white?score.mate:-score.mate};
    paintEval(barScore);
  },()=>{
    if (request!==barRequest) return;
    barPosition="";
    $("eval-score").textContent="–";
  });
}

function paintEval(result) {
  const fraction=result.mate!=null ? (result.cp>0?98:2) : 50+46*Math.tanh(result.cp/520);
  $("eval-white").style.height=fraction+"%";
  $("eval-score").textContent=scoreLabel(result.cp,result.mate);
  $("eval-strip").setAttribute("aria-label",`Position evaluation ${scoreLabel(result.cp,result.mate)}, from White’s perspective`);
}

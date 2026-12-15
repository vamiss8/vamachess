let livePractice=null;
let practiceMode="play";
const opponentStrengthKey="vamachess-opponent-strength";

function viewFen(game,at) {
  const history=game.history({verbose:true});
  return at===history.length?game.fen():history[at]?.before || game.fen();
}

function practiceBoard() {
  const P=livePractice;
  if (!P) return {fen:previewPracticeFen(),white:practiceMode==="play"?papers[$("play-module").value].side:true,active:false,label:""};
  const source=P.kind==="exam" ? P.items[P.i] : P;
  const game=P.game;
  const white=P.kind==="exam" ? papers[source.group].side : P.white;
  const preview=P.view!=null;
  const fen=preview ? viewFen(game,P.view) : P.tentative?.after || game.fen();
  const active=!preview && !P.done && !P.wait && !P.promo && (P.kind==="play" || P.step==="move") && game.turn()===(white?"w":"b");
  const legal=active ? Object.fromEntries(game.moves({verbose:true}).map(move=>[uciOf(move),move.san])) : {};
  const histories=game.history({verbose:true});
  const last=histories[(preview?P.view:histories.length)-1];
  const premove=P.kind==="play"&&!preview&&!P.done&&P.wait&&!P.tentative&&game.turn()!==(white?"w":"b");
  const label=P.wait?"Stockfish is thinking":P.done?"Review":active?"Your move":P.kind==="exam"?"Exam":"";
  return {fen,white,active,premove,legal,last:last?uciOf(last):null,label};
}

function playLine() {
  const group=$("play-module").value;
  return data.lines[group]?.filter(line=>line.source==="course")[Number($("play-line").value||0)];
}

function previewPracticeFen() {
  return practiceMode==="play" && playLine() ? data.p[playLine().p.at(-1)] : data.p[0];
}

function refreshPlayLines(prefer) {
  const group=$("play-module").value;
  const lines=data.lines[group].filter(line=>line.source==="course");
  fillSelect($("play-line"),lines.map((line,i)=>[String(i),line.title]));
  const index=lines.indexOf(prefer);
  if (index>=0) $("play-line").value=String(index);
}

function practiceFeedback(title,body="") {
  $("practice-feedback").replaceChildren(node("strong",title),...(body?[node("p",body)]:[]));
}

function renderPractice() {
  const P=livePractice;
  $("practice-type").value=practiceMode;
  $("page-title").textContent=P?.kind==="position" ? "Game position" : practiceMode==="play"?"Play from here":"Mixed exam";
  $("page-detail").textContent=practiceMode==="play"?engineDescription():"";
  const setup=!P || P.done;
  $("play-setup").hidden=!setup || practiceMode!=="play";
  $("exam-setup").hidden=!setup || practiceMode!=="exam";
  $("practice-next").hidden=!(P?.kind==="exam" && P.step==="next" && !P.done);
  const playing=P?.kind==="play";
  $("play-undo").hidden=!(playing && (P.own.length || P.tentative));
  $("play-to-end").hidden=!(playing && Number.isFinite(P.limit) && !P.game.isGameOver());
  $("play-stop").hidden=!(playing && !P.done && P.own.length>0);
  $("practice-quiz").hidden=true;
  $("practice-quiz").replaceChildren();
  $("practice-results").replaceChildren();
  $("practice-moves").replaceChildren();
  $("move-quality").hidden=true;
  refreshExamCalendar();
  if (!P) {
    if (practiceMode==="play") practiceFeedback("Start from a course position","Выбери лимит ходов или сыграй партию против Stockfish до конца.");
    else practiceFeedback("10 positions without hints","В части позиций после хода нужно выбрать план. Результат появится после всего экзамена.");
  } else if (P.kind==="play") renderPlay(P);
  else if (P.kind==="exam") renderExam(P);
  else renderImportedPosition(P);
  if (P?.promo) renderPromotions(P);
  renderBoard();
}

function startPlay() {
  const line=playLine();
  if (!line) return;
  const game=gameFrom(line.s);
  const group=$("play-module").value;
  enterPlay(game,line,group,papers[group].side,$("play-guidance").value==="coach");
}

function enterPlay(game,line,group,white,coach,limit,skill=Number($("play-strength").value)) {
  const length=$("play-length").value;
  livePractice={kind:"play",group,white,coach,line,game,own:[],
    limit:limit ?? (length==="game"?Infinity:Number(length)),skill,
    done:false,wait:false,view:null,grades:new Map(),attempted:0,revision:0};
  cancelPremove();
  selected=hinted="";
  flipped=false;
  renderPractice();
  if (game.isGameOver()) finishPlay(livePractice,"The game has already ended.");
  else if (game.turn()!==(livePractice.white?"w":"b")) replyPlay(livePractice);
}

function resetPlayTurn(P) {
  P.revision++;
  Object.assign(P,{done:false,wait:false,view:null,promo:null,tentative:null,coachFeedback:null,
    attemptGrade:null,reviewing:false,review:null,error:"",message:""});
  selected=hinted="";
  cancelPremove();
}

function undoPlayMove(P) {
  if (P?.kind!=="play") return;
  const beforeUndo=P.game.history().length;
  const at=P.tentative ? beforeUndo : P.own.pop()?.at;
  if (at==null) return;
  resetPlayTurn(P);
  for (let ply=beforeUndo;ply>at;ply--) P.game.undo();
  for (const ply of P.grades.keys()) {
    if (ply>=at) P.grades.delete(ply);
  }
  renderPractice();
}

function playToGameEnd(P) {
  if (P?.kind!=="play" || P.game.isGameOver()) return;
  P.limit=Infinity;
  if (P.done) {
    resetPlayTurn(P);
    if (P.game.turn()!==(P.white?"w":"b")) return replyPlay(P);
  }
  renderPractice();
}

function renderPlay(P) {
  const ready=P.done && !P.reviewing;
  const count=Number.isFinite(P.limit)?`${P.own.length} of ${P.limit}`:`${P.own.length} played`;
  const title=P.error?"Engine paused":P.reviewing?"Reviewing your moves":P.done?"Practice complete":
    P.tentative?"Checking your move":P.wait?"Stockfish to move":P.coachFeedback?"Try again":`Your move · ${count}`;
  practiceFeedback(title,P.error || P.coachFeedback?.text || P.message || (P.own.length?P.line.title:P.line.note));
  if (P.coachFeedback && !P.done && !P.wait) {
    const tip=node("button",P.coachFeedback.shown?"Hide engine line":"Show engine line","small-button");
    tip.addEventListener("click",()=>{P.coachFeedback.shown=!P.coachFeedback.shown;renderPractice();});
    const row=node("div","","actions");
    const playBest=node("button","Play best move","small-button");
    playBest.addEventListener("click",()=>void coachMove(P,P.coachFeedback.best,true));
    row.append(tip,playBest);
    if (P.coachFeedback.shown) {
      const pv=pvSan(P.game.fen(),P.coachFeedback.pv);
      practiceFeedback("Engine line",pv.join(" ")+"\n"+P.coachFeedback.text);
    }
    $("practice-results").append(row);
  }
  const history=P.game.history();
  moveText($("practice-moves"),history,P.view ?? history.length,P.done?step=>{P.view=step;renderPractice();}:null);
  if (P.done && P.view>0) reviewForPlay(P,P.view-1,P.game.history({verbose:true})[P.view-1]);
  refreshPracticeGrades(P);
  if (ready && P.review) {
    const a=P.review;
    const review=box("Biggest missed opportunity",[
      `${a.played} · оценка ${cp(a.playedCp)}. ${a.best} · оценка ${cp(a.bestCp)}.`,
      a.line.length?"Линия движка: "+a.line.join(" "):""
    ]);
    const show=node("button","View position","small-button");
    show.addEventListener("click",()=>{P.view=a.at;renderPractice();});
    const retry=node("button","Retry from here","small-button");
    retry.addEventListener("click",()=>enterPlay(gameFrom(P.game.history().slice(0,a.at)),P.line,P.group,P.white,true,P.limit,P.skill));
    const actions=node("div","","actions");
    actions.append(show,retry);
    review.append(actions);$("practice-results").append(review);
  }
  if (P.error && !P.done) {
    const retry=node("button","Retry engine");
    retry.addEventListener("click",()=>{P.error="";if(P.game.turn()===(P.white?"w":"b"))renderPractice();else void replyPlay(P);});
    $("practice-results").append(retry);
  }
}

async function replyPlay(P) {
  if (P!==livePractice || P.done || P.wait) return;
  const revision=P.revision;
  P.wait=true;
  const started=performance.now();
  if (tab==="practice") renderPractice();
  try {
    const nodes=P.skill===20?110000:P.skill===14?45000:16000;
    const answer=await evaluateFen(P.game.fen(),{nodes,skill:P.skill,opponent:true});
    const remaining=450-(performance.now()-started);
    if (remaining>0 && tab==="practice") await new Promise(resolve=>setTimeout(resolve,remaining));
    if (P!==livePractice || P.done || P.revision!==revision) return;
    P.wait=false;
    if (!answer.move) return finishPlay(P,"Game over.");
    const at=P.game.history().length;
    const response=P.game.move(asMove(answer.move));
    moveSound(response.san,response.color);
    reviewForPlay(P,at,response);
    if (P.game.isGameOver() || P.own.length>=P.limit) return finishPlay(P,
      P.game.isCheckmate()?"Checkmate.":P.game.isDraw()?"Draw.":"Move target reached.");
  } catch(error) {
    if (P!==livePractice || P.done || P.revision!==revision) return;
    P.wait=false;P.error=error.message;
  }
  if (P===livePractice && tab==="practice") {
    renderPractice();
    if (!P.error) runPremove(P);
  }
}

async function finishPlay(P,message) {
  if (P.done) return;
  const revision=P.revision;
  P.done=true;P.wait=false;P.error="";P.message=message;P.reviewing=Boolean(P.own.length);
  P.tentative=null;P.attemptGrade=null;
  cancelPremove();
  playSound("done");
  if (tab==="practice") renderPractice();
  try {
    for (const step of P.own) {
      if (P!==livePractice || P.revision!==revision) return;
      const report=await reviewForPlay(P,step.at,step.move).task;
      if (P!==livePractice || P.revision!==revision) return;
      if (report.loss>=55 && (!P.review || report.loss>P.review.loss)) {
        P.review={at:step.at,loss:report.loss,played:step.move.san,playedCp:report.played.cp,
          best:pvSan(step.move.before,report.best.pv.slice(0,1))[0],bestCp:report.best.cp,
          line:pvSan(step.move.before,report.best.pv)};
      }
    }
    if (P.own.length && !P.review) P.message+=" На проверенной глубине крупной ошибки в сыгранных ходах не нашёл.";
    if (P.coach&&P.attempted) P.message+=` Принято ${P.own.length} из ${P.attempted} попыток.`;
  } catch(error) {
    if (P===livePractice && P.revision===revision) P.error=error.message;
  } finally {
    if (P===livePractice && P.revision===revision) {
      P.reviewing=false;
      if (tab==="practice") renderPractice();
    }
  }
}

function clickPractice(square) {
  const P=livePractice;
  const active=practiceBoard();
  if (!P || !active.active) return;
  if (square===selected) {selected="";renderBoard();return;}
  const piece=P.game.get(square);
  if (piece?.color===P.game.turn()) {selected=square;renderBoard();return;}
  if (!selected) return;
  const valid=Object.keys(active.legal).filter(move=>move.startsWith(selected+square));
  selected="";
  if (valid.length===1) return makePracticeMove(P,valid[0]);
  if (valid.length>1) {P.promo=valid;renderPractice();}
  else renderBoard();
}

function renderPromotions(P) {
  $("practice-quiz").hidden=false;
  for (const uci of P.promo) {
    const button=node("button","Promote to "+({q:"queen",r:"rook",b:"bishop",n:"knight"})[uci.at(-1)]);
    button.addEventListener("click",()=>{P.promo=null;makePracticeMove(P,uci);});
    $("practice-quiz").append(button);
  }
}

function makePracticeMove(P,uci) {
  if (P.kind==="play" && P.coach) return coachMove(P,uci);
  const at=P.game.history().length;
  const move=P.game.move(asMove(uci));
  moveSound(move.san,move.color);
  if (P.kind==="exam") return examMove(P,move);
  P.own.push({move,at});
  reviewForPlay(P,at,move);
  if (P.game.isGameOver()) return finishPlay(P,P.game.isCheckmate()?"Checkmate.":"Draw.");
  replyPlay(P);
}

function coachExplanation(game,played,best,reply) {
  const pieces={p:"пешку",n:"коня",b:"слона",r:"ладью",q:"ферзя"};
  const route=reply.pv.slice(0,4);
  const continuation=new Chess(game.fen());
  const moves=route.map(uci=>continuation.move(asMove(uci)));
  const opponent=moves[1];
  const counter=opponent?.san || "";
  const consequence=counter.endsWith("#")?" Соперник ставит мат.":
    opponent?.captured?` Соперник забирает ${pieces[opponent.captured]} на ${opponent.to}.`:
      counter.endsWith("+")?" Соперник даёт шах.":"";
  const first=`После ${played.san} оценка падает с ${cp(best.cp)} до ${cp(reply.cp)}.`;
  return first+(counter?` У соперника есть ${counter}.`:"")+consequence+
    " Позиция возвращена. Проверь угрозу и попробуй другой ход.";
}

async function coachMove(P,uci,show=false) {
  if(P!==livePractice||P.wait||P.done) return;
  const revision=P.revision;
  const fen=P.game.fen();
  const candidate=new Chess(fen).move(asMove(uci));
  P.wait=true;P.error="";P.coachFeedback=null;P.attemptGrade=null;P.tentative=candidate;
  P.attempted++;
  renderPractice();
  try {
    const review=await reviewPracticeMove(candidate);
    const {best,played}=review;
    if (P!==livePractice || P.done || P.revision!==revision) return;
    P.wait=false;P.tentative=null;
    if(!show && best.move!==uci && review.loss>85) {
      P.coachFeedback={best:best.move,pv:best.pv,text:coachExplanation(P.game,candidate,best,played),shown:false};
      P.attemptGrade=review;
      playSound("wrong");
      if(tab==="practice") renderPractice();
      return;
    }
    const at=P.game.history().length;
    const move=P.game.move(asMove(uci));
    P.own.push({move,at});
    reviewForPlay(P,at,move,review);
    moveSound(move.san,move.color);
    if (P.game.isGameOver()) return finishPlay(P,P.game.isCheckmate()?"Checkmate.":"Draw.");
    await replyPlay(P);
  } catch(error) {
    if (P!==livePractice || P.done || P.revision!==revision) return;
    P.wait=false;P.tentative=null;P.error=error.message;
    if(tab==="practice") renderPractice();
  }
}

function leavePractice() { selected=hinted=""; }

function initializePractice() {
  fillSelect($("play-module"),groups.filter(g=>g!=="errors").map(g=>[g,papers[g].title]));
  refreshPlayLines();
  $("practice-type").addEventListener("change",()=>{
    practiceMode=$("practice-type").value;livePractice=null;selected=hinted="";flipped=false;renderPractice();
  });
  $("play-module").addEventListener("change",()=>{livePractice=null;flipped=false;refreshPlayLines();renderPractice();});
  $("play-line").addEventListener("change",()=>{livePractice=null;renderPractice();});
  const strength=$("play-strength");
  const saved=loadState(opponentStrengthKey,"8");
  if (["8","14","20"].includes(saved)) strength.value=saved;
  strength.addEventListener("change",()=>storeState(opponentStrengthKey,strength.value));
  $("play-start").addEventListener("click",startPlay);
  $("continue-line").addEventListener("click",()=>{
    if (!exercise?.done || exercise.line.source!=="course") return;
    practiceMode="play";livePractice=null;
    $("play-module").value=exercise.group;refreshPlayLines(exercise.line);
    changeTab("practice");startPlay();
  });
  $("play-undo").addEventListener("click",()=>undoPlayMove(livePractice));
  $("play-to-end").addEventListener("click",()=>void playToGameEnd(livePractice));
  $("play-stop").addEventListener("click",()=>{if(livePractice)finishPlay(livePractice,"Practice stopped.");});
  $("exam-start").addEventListener("click",()=>startExam());
  $("exam-review").addEventListener("click",()=>startExam(true));
  $("practice-next").addEventListener("click",()=>{
    const P=livePractice;
    if (!P||P.kind!=="exam"||P.step!=="next") return;
    if (P.i+1===P.items.length) finishExam(P);
    else {P.i++;openExamItem(P);}
  });
}

const examStorage="vamiss8-mixed-exam-v1";
const sevenDays=7*24*3600000;
const quizBank=[
  ["vienna","e4 e5 Nc3 Nf6 f4 exf4","What does advancing the e-pawn achieve?","Attack the f6 knight with tempo and prepare d4","Recover the f4 pawn immediately","Prepare to bring the c3 knight to g5"],
  ["vienna","e4 e5 Nc3 Nf6 f4 d5","How do you develop after the exchange on e5?","Play Nf3 and support the center with d4","Close the center with d3 and bring the queen to h5","Attack f7 with the queen before developing"],
  ["vienna","e4 e5 Nc3 Nf6 f4 Nc6","What is the plan after the exchange on e5?","Attack the knight with d4 and play e5 if possible","Play d3 and hold the f4 pawn","Develop the rook to b1 first"],
  ["vienna","e4 e5 Nc3 Nc6","Which setup do you use against the c6 knight?","Bc4, d3, Nf3, and castling","Fianchetto both bishops before contesting the center","Bring out the queen and play f4 against every reply"],
  ["vienna","e4 e5 Nc3 Nf6 f4 exf4 e5 Ng8","How do you use the tempo after the knight retreats?","Develop Nf3 and support the center with d4","Send the queen after the f4 pawn immediately","Close the c1 bishop with b3"],
  ["french","e4 e6 d4 d5 e5","Which pawn is the base of White's chain?","d4, targeted by …c5, …Nc6, and often …Qb6","e5, so play …f6 against every move order","c2, so bring the queen to a5 immediately"],
  ["french","e4 e6 d4 d5 e5 c5 c3","What does developing the knight to c6 achieve?","It increases pressure on d4 and supports central play","It prepares short castling without moving the g8 knight","It takes a piece away from the fight over d4"],
  ["french","e4 e6 d4 d5 e5 c5 Nf3 Nc6 c3","Why is …Qb6 useful here?","The queen adds pressure to the center and b2","The queen clears d8 for short castling","The queen prepares to capture e5 immediately"],
  ["french","e4 e6 d4 d5 exd5","What changes after the pawn exchange?","The light-squared bishop is freed and the e-file opens","The e6 pawn remains and blocks the c8 bishop","Black gains a permanent target on e5"],
  ["french","e4 e6 Nf3 d5 exd5","What is the plan after recapturing?","Develop with …Nf6 and …Bd6, then castle","Close the center with …e5 and reroute the knight to d7","Prepare …f6 in a closed center"],
  ["french","e4 e6 d4 d5 Nc3","What is the usual Classical Variation plan?","Answer e5 with …Nfd7, then attack d4 with …c5","Play …Nh5 whatever White does","Give up d5 and delay kingside development"],
  ["french","e4 e6 d4 d5 Nd2","What does this central reply achieve?","Immediate pressure on d4 with …c5","Holding the e4 pawn after …dxe4","Clearing c5 for the f8 bishop"],
  ["scandi","e4 d5 exd5 Qxd5","Why develop the knight to c3?","Develop with tempo against the queen and prepare d4","Force a queen exchange","Defend the d5 pawn against …Nf6"],
  ["white","e4 c5","What is the purpose of the Alapin Variation?","c3 prepares to occupy the center with d4","c3 clears a square for the b1 knight","c3 prepares castling in two moves"],
  ["dutch","d4 f5 c4","Which pawn break does the Classical Dutch aim for?","Prepare …e5 after developing and castling","Immediately open a file toward your king with the g-pawn","Answer every White move with …d5"],
  ["black","c4 e5 Nc3","How do you contest the center in this English Opening?","Develop the knight and look for an opportunity to play …d5","Give up the center and move the rook to b8","Close the queen's bishop diagonal with …b6"],
  ["black","Nf3 d5 c4","Why is …e6 useful here?","Support d5 and prepare for a Queen's Gambit structure","Develop the light-squared bishop along the c8–h3 diagonal","Prepare to castle long on the next move"],
  ["gambits","e4 e5 Nf3 Nc6 Bc4 Bc5","What does White gain by offering the b4 pawn?","Tempi for c3 and d4 with quick development","A forced knight exchange","An immediate capture on f7 with check"],
  ["defenses","e4 c6 d4 d5 e5","What does an early …Bf5 achieve?","The bishop develops outside the pawn chain before …e6","The bishop defends both c6 and d5","It opens the h4–e1 diagonal for Black's queen"]
];
let exams=loadState(examStorage,{last:null,queue:[],retired:[]});

function chooseRandom(items) {
  return items[Math.floor(Math.random()*items.length)];
}

function shuffled(items) {
  const draw=[...items];
  for (let i=draw.length-1;i>0;i--) {
    const j=Math.floor(Math.random()*(i+1));
    [draw[i],draw[j]]=[draw[j],draw[i]];
  }
  return draw;
}

function refreshExamCalendar() {
  const due=exams.queue.find(entry=>entry.due<=Date.now());
  const soon=exams.queue[0];
  $("exam-review").disabled=!due;
  $("exam-calendar").textContent=due?"Retake available.":soon?
    "Retake on "+new Intl.DateTimeFormat("en",{dateStyle:"medium"}).format(soon.due)+".":
    "Retake unlocks seven days after the exam.";
}

function examItems(scope) {
  const bank=allExamItems();
  const core=shuffled(bank.filter(item=>item.group==="vienna"||item.group==="french"));
  if (scope==="all") {
    const supplementary=groups.filter(group=>!["vienna","french","errors"].includes(group))
      .map(group=>chooseRandom(bank.filter(item=>item.group===group))).filter(Boolean);
    return shuffled([...supplementary,...core.slice(0,10-supplementary.length)]);
  }
  const groupsCore=["vienna","french"];
  return shuffled(groupsCore.flatMap(group=>core.filter(item=>item.group===group).slice(0,5)));
}

function startExam(review=false) {
  const due=review?exams.queue.find(item=>item.due<=Date.now()):null;
  if (review && !due) return;
  const scope=due?.scope || $("exam-scope").value;
  const available=allExamItems();
  const items=due ? due.items.map(entry=>available.find(item=>item.group===entry.group && item.pos===entry.pos)).filter(Boolean) : examItems(scope);
  if (!items.length) return;
  livePractice={kind:"exam",items,i:0,scope,due:due?.id,answers:[],done:false};
  openExamItem(livePractice);
}

function allExamItems() {
  return quizBank.flatMap(([group,before,prompt,...options])=>{
    const at=before.split(" ").length;
    const route=data.lines[group].find(line=>line.source==="course" && line.s.length>at && line.s.slice(0,at).join(" ")===before);
    return route?[{group,at,pos:route.p[at],route,prompt,options}]:[];
  });
}

function openExamItem(P) {
  const item=P.items[P.i];
  const alternate=data.lines[item.group].find(candidate=>
    candidate.source==="course" && candidate.p[item.at]===item.pos &&
    candidate.s.slice(0,item.at).join(" ")!==item.route.s.slice(0,item.at).join(" "));
  const useAlternate=alternate && (P.due || Math.random()<.5);
  P.game=gameFrom((useAlternate?alternate:item.route).s.slice(0,item.at));
  P.step="move";P.view=null;P.promo=null;
  P.choices=shuffled(item.options.map((label,i)=>({label,correct:i===0})));
  selected=hinted="";flipped=false;
  renderPractice();
}

function renderExam(P) {
  const item=P.items[P.i];
  if (P.done) {
    const moves=P.answers.filter(result=>result.right).length;
    const plans=P.answers.filter(result=>result.plan).length;
    practiceFeedback(`Moves ${moves}/${P.items.length} · Plans ${plans}/${P.items.length}`,
      "За ход засчитаны допустимые ответы текущего репертуара. Ошибки в ходах доступны в повторении.");
    const result=$("practice-results");
    for (const answer of P.answers) {
      const row=node("div","","card compact flow");
      row.append(node("strong",papers[answer.item.group].title+" · "+seq(answer.item.route.s.slice(0,answer.item.at))),
        node("p",`Твой ход ${answer.played}. Ответы курса: ${answer.expected.join(", ")}.`),
        node("p",`План: ${answer.item.options[0]}.`));
      const forward=node("button","View position","small-button");
      forward.addEventListener("click",()=>{
        const i=P.answers.indexOf(answer);
        P.i=i;P.game=gameFrom(answer.item.route.s.slice(0,answer.item.at));flipped=false;renderPractice();
      });
      row.append(forward);result.append(row);
    }
    return;
  }
  practiceFeedback(`Position ${P.i+1} of ${P.items.length}`,
    P.step==="move"?"Сделай ход на доске.":P.step==="plan"?item.prompt:"Answer recorded.");
  if (P.step==="plan") {
    $("practice-quiz").hidden=false;
    for (const choice of P.choices) {
      const button=node("button",choice.label,"quiz-option");
      button.addEventListener("click",()=>{
        P.answers.at(-1).plan=choice.correct;
        P.step="next";renderPractice();
      });
      $("practice-quiz").append(button);
    }
  }
}

function examMove(P,move) {
  const item=P.items[P.i];
  const responses=data.choices[item.group]?.[item.pos] || {};
  const right=Boolean(responses[uciOf(move)]) || item.route.u[item.at]===uciOf(move);
  const expected=[...new Set([item.route.s[item.at],...Object.values(responses).map(entry=>entry[0])])];
  P.answers.push({item,played:move.san,right,expected,plan:false});
  savePositionAttempt(reviewKey(item.group,item.route,item.at),right?"right":"miss");
  P.step="plan";
  renderPractice();
}

function finishExam(P) {
  P.done=true;
  if (P.due) {
    exams.queue=exams.queue.filter(item=>item.id!==P.due);
    exams.retired=[...(exams.retired||[]),P.due];
  }
  const now=Date.now();
  const plan={id:now,due:now+sevenDays,scope:P.scope,items:P.items.map(({group,pos})=>({group,pos}))};
  exams.queue.push(plan);
  exams.queue.sort((a,b)=>a.due-b.due);
  exams.last={at:now,scope:P.scope,moves:P.answers.filter(row=>row.right).length,plans:P.answers.filter(row=>row.plan).length};
  storeState(examStorage,exams);
  queueBackup();
  playSound("done");
  renderPractice();
}

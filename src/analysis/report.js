function box(title, lines) {
  const card=node("section","","card");
  card.append(node("h2",title),...lines.map(line=>node("p",line)));
  return card;
}

function chart(title, source) {
  const card=box(title,[]);
  const rows=Object.entries(source).sort((a,b)=>b[1]-a[1]).slice(0,8);
  const list=node("div","","mini-chart");
  for (const [label,total] of rows) {
    const bar=node("div","","bar-row");
    const track=node("div","","bar-track");
    const fill=node("div","","bar-fill");
    fill.style.width=pct(total/rows[0][1]);
    track.append(fill); track.setAttribute("aria-hidden","true");
    bar.append(node("span",label.split(" ").at(-1)),track,node("span",String(total)));
    list.append(bar);
  }
  card.append(list);
  return card;
}

function table(headers, rows) {
  const wrap=node("div","","table-wrap");
  const t=node("table");
  const head=node("thead");
  const tr=node("tr");
  headers.forEach(value=>tr.append(node("th",value)));
  head.append(tr);
  const body=node("tbody");
  for (const values of rows) {
    const row=node("tr");
    values.forEach(value=>{
      const td=node("td");
      if (value instanceof Node) td.append(value);
      else td.textContent=value;
      row.append(td);
    });
    body.append(row);
  }
  t.append(head,body); wrap.append(t);
  return wrap;
}

function fmtControl(value) {
  if (!value || value==="-") return "—";
  if (value.includes("/")) return "Daily";
  const [seconds,inc]=value.split("+");
  return `${Number(seconds)/60}+${inc||0}`;
}

function showGameLog(card) {
  const side=card.querySelector("[data-log-side]").value;
  const keyword=card.querySelector("[data-log-query]").value.toLowerCase().trim();
  const entries=[...imported.games,...data.games].sort((a,b)=>b.date.localeCompare(a.date)).filter(g =>
    (!side || g.white===(side==="w")) &&
    (!keyword || [g.date, g.eco,seq(g.s),g.url].join(" ").toLowerCase().includes(keyword)));
  const last = Math.max(0,Math.ceil(entries.length/20)-1);
  logPage=Math.min(logPage,last);
  const rows=entries.slice(logPage*20,logPage*20+20).map(g=>{
    const date=node("a",dateLabel(g.date));
    if (g.url) { date.href=g.url; date.target="_blank"; date.rel="noopener"; }
    return [date,g.white?"White":"Black",fmtControl(g.time),
      g.score===1?"Win":g.score===.5?"Draw":"Loss", g.rating??"—", seq(g.s.slice(0,8))];
  });
  const target=card.querySelector("[data-log-table]");
  target.replaceChildren(rows.length ? table(["Game","Color","Time control","Result","Rating","Moves"],rows) :
    node("p","No matching games."));
  card.querySelector("[data-log-status]").textContent=`${entries.length} games · page ${logPage+1} of ${last+1}`;
  card.querySelector("[data-log-prev]").disabled=logPage===0;
  card.querySelector("[data-log-next]").disabled=logPage>=last;
}

function fullArchiveStats() {
  const s=structuredClone(data.stats);
  const datePattern=/^\d{4}-\d{2}-\d{2}$/;
  for (const game of imported.games) {
    const index=game.score===1?0:game.score===.5?1:2;
    s.count++;s.results[index]++;
    if (game.timeout && index===2) s.timeout++;
    if (datePattern.test(game.date)) {
      if (game.date<s.date[0]) s.date[0]=game.date;
      if (game.date>s.date[1]) s.date[1]=game.date;
    }
    if (game.white && game.s[0]==="e4" && game.s[1]) {
      const key=game.s.slice(0,2).join(" ");
      s.starts.whiteFirst[key]=(s.starts.whiteFirst[key]||0)+1;
    }
    if (!game.white && game.s[0]) {
      s.starts.blackFirst[game.s[0]]=(s.starts.blackFirst[game.s[0]]||0)+1;
    }
    for (const line of s.filters) {
      const prefix=line.prefix.split(" ");
      if (game.white===line.white && prefix.every((san,i)=>san===game.s[i])) line.result[index]++;
    }
  }
  return s;
}

function renderReport(preserveInputs=false) {
  const s=fullArchiveStats();
  const report=$("report");
  report.dataset.importedCount=String(imported.games.length);
  const top=node("div","","report-top");
  const heading=node("div");
  heading.append(node("p","VAMISS8 GAMES","eyebrow"),node("h1","Analysis and study plan"));
  top.append(heading);
  const metrics=node("div","","report-grid");
  const metricsData=[
    [`${s.count} games`,`${formatDate(s.date[0])} — ${formatDate(s.date[1])}`],
    [s.results.join(" / "),"Wins / draws / losses"],
    [`${s.timeout} of ${s.results[2]}`,"Losses on time"]
  ];
  for (const [value,label] of metricsData) {
    const metric=node("div","","card metric");metric.append(node("strong",value),node("p",label));metrics.append(metric);
  }
  const starter=node("div","","report-cols");
  starter.append(chart("Replies to your 1.e4",s.starts.whiteFirst),
    chart("Opponents’ first moves as White",s.starts.blackFirst));
  const findings=node("div","","report-cols");
  const resultFor=name=>s.filters.find(line=>line.name===name).result;
  const whiteTotal=sum(resultFor("White · 1.e4"));
  const e5=s.starts.whiteFirst["e4 e5"]||0;
  const frenchAdvance=resultFor("French Defense · 2.d4 d5 3.e5").join("–");
  const frenchExchange=resultFor("French Defense · 2.Nf3 d5 3.exd5").join("–");
  findings.append(box("Priorities as White",[
    `Соперники ответили 1…e5 в ${e5} из ${whiteTotal} партий с 1.e4. В Vienna Gambit тренируй и принятие 3…exf4, и контрудар 3…d5. Для редкого контрудара полезно отдельно выбрать нужную ветку в Theory.`,
    "Для расширения репертуара за белых начни со Scandinavian Defense, Caro–Kann Defense, French Defense и Sicilian Defense. Частота ответов в твоих партиях показана ниже."
  ]),box("Priorities as Black",[
    `В French Defense после 2.d4 d5 3.e5 счёт ${frenchAdvance}. Отрабатывай продолжение после …c5 и решение, когда разменивать на d4. После 2.Nf3 d5 3.exd5 счёт ${frenchExchange}. Для этой структуры полезно освоить вывод слона c8 и игру по открытой линии e.`,
    "Для 1.d4 сравни стоящие в курсе схемы Dutch Defense и ответы через 1…Nf6. В English Opening и Réti Opening сначала закрепи ответы на первые ходы."
  ]));
  const stats=node("section","","card report-block");
  stats.append(node("h2","Results by line"),node("p","Варианты в таблице пересекаются. Счёт (%) даёт пол-очка за ничью."),
    table(["Position","Games","Wins","Draws","Losses","Score"],s.filters.map(({name,result})=>{
      const n=sum(result);
      return [name,n,...result,n?pct((result[0]+result[1]*.5)/n):"—"];
    })));
  const daily=node("section","","card report-block");
  const plan=[
    ["Week 1. Vienna Game and Scandinavian Defense."," 10 минут на доске и 5 минут на позиции из своих партий в день. В Vienna Gambit чередуй 3…exf4, 3…d5 и 3…Nc6. В Scandinavian Defense чередуй 2…Qxd5 и 2…Nf6."],
    ["Week 2. French Defense."," Начни с 3.e5 и 3.exd5, затем чередуй 3.Nc3 и 3.Nd2. После каждой линии назови одну цель: давление на d4, готовность к …f6 или вывод слона c8."],
    ["Week 3. Other 1.e4 replies and Dutch Defense."," За белых добавь Caro–Kann Defense, French Defense и Alapin Variation. За чёрных разыграй Classical Dutch и London System и ранние 2.e4 / 2.Bg5."],
    ["Week 4. English, Réti, Polish, and mixed review."," Сначала выучи первые 2–3 решения за чёрных, затем перемешивай модули. В десяти упражнениях подряд цель — минимум восемь ответов с первой попытки. После каждой партии помечай первый момент, когда перестал понимать план."]
  ];
  const ordered=node("ol");
  for (const [label,body] of plan) {
    const li=node("li");li.append(node("strong",label),document.createTextNode(body));ordered.append(li);
  }
  daily.append(node("h2","Four-week plan"),ordered);
  const losses=s.firstDrop;
  const counts=s.phaseMoves;
  const engine=box("First major evaluation drop",[
    `Stockfish 19 проверил ${sum(Object.values(counts)).toLocaleString("ru")} твоих решений в ${s.evalGames} партиях. Среди поражений, где обнаружен первый переход из играбельной позиции в заметно худшую, он произошёл в дебюте ${losses.opening||0} раз, в миттельшпиле ${losses.middle||0} и в эндшпиле ${losses.end||0}.`,
    "Это быстрый просмотр позиций после первых четырёх полуходов. Критерий первого провала: оценка с твоей стороны была −1,00 или выше, опустилась до −1,45 или ниже и потеряла минимум 1,20. Дебютом здесь считаются первые десять ходов. Эндшпиль выделен по количеству и типу оставшихся фигур. Отобранные упражнения перепроверены более глубоким поиском.",
    "Этот быстрый просмотр относится к исходному архиву. Новые партии учтены в общих результатах и получают отдельный разбор выше. В выборку входят завершённые стандартные партии всех контролей времени."
  ]);
  engine.classList.add("report-block");
  const oldLog=preserveInputs?$("game-log"):null;
  const gameLog=oldLog||node("section","","card report-block");
  if (!oldLog) {
    gameLog.id="game-log";
    gameLog.innerHTML='<h2>Games · all time controls</h2><p>Дата открывает завершённую партию. Поиск работает по дебюту, дате и первым ходам.</p><div class="fields"><label>Your color<select data-log-side><option value="">Both colors</option><option value="w">White</option><option value="b">Black</option></select></label><label>Search<input data-log-query type="search" placeholder="e.g. Vienna"></label></div><div data-log-table></div><div class="listing"><span data-log-status aria-live="polite"></span><div class="actions"><button type="button" data-log-prev>Previous</button><button type="button" data-log-next>Next</button></div></div>';
    for (const input of gameLog.querySelectorAll("input,select")) input.addEventListener("input",()=>{ logPage=0;showGameLog(gameLog); });
    gameLog.querySelector("[data-log-prev]").addEventListener("click",()=>{ logPage--;showGameLog(gameLog); });
    gameLog.querySelector("[data-log-next]").addEventListener("click",()=>{ logPage++;showGameLog(gameLog); });
  }
  const imports=preserveInputs&&$("pgn-panel")||archivePanel();
  report.replaceChildren(top,imports,metrics,findings,daily,starter,stats,engine,gameLog);
  showGameLog(gameLog);
}

let mapGroup="vienna";
let mapReport=null;

function graphFor(group) {
  if (studyGraphs[group]) return studyGraphs[group];
  const graph=new Map();
  for (const route of data.lines[group].filter(line=>line.source==="course")) {
    for (let i=0;i<route.u.length;i++) {
      const position=data.p[route.p[i]];
      if (!graph.has(position)) graph.set(position,{id:route.p[i],route,at:i,replies:new Map()});
      const item=graph.get(position);
      item.replies.set(route.u[i],route.s[i]);
      if (i>=(route.drillAt ?? data.starts[group]) && (i%2===0)===papers[group].side) {
        for (const [uci,[san]] of Object.entries(data.choices[group]?.[route.p[i]] || {})) item.replies.set(uci,san);
      }
    }
  }
  studyGraphs[group]=graph;
  return graph;
}

function repertoireGroup(white,s,includeAlternatives=false) {
  if (!s.length) return null;
  if (white) {
    if (s[0]!=="e4") return null;
    if (includeAlternatives && s[1]==="e5" && s[2] && s[2]!=="Nc3") return "gambits";
    if (includeAlternatives && s[1]==="c5" && s[2]==="d4") return "gambits";
    return s[1]==="e5"?"vienna":s[1]==="d5"?"scandi":"white";
  }
  if (includeAlternatives && ((s[0]==="e4" && ["c6","c5"].includes(s[1])) ||
    (s[0]==="d4" && (s[1]==="d5" || s[1]==="Nf6" && s[2]==="c4")))) return "defenses";
  return s[0]==="e4"?"french":s[0]==="d4"?"dutch":"black";
}

function coverageFor(group) {
  if (mapReport?.[group]) return mapReport[group];
  const board=graphFor(group);
  const candidates=[...data.games,...imported.games]
    .filter(g=>repertoireGroup(g.white,g.s,true)===group);
  const visits=new Map();
  for (const g of candidates) {
    const position=new Chess();
    const seen=new Set();
    for (const [ply,san] of g.s.slice(0,22).entries()) {
      const key=fenKey(position.fen());
      const step=board.get(key);
      if (step && ply>=data.starts[group] && (ply%2===0)===g.white && !seen.has(key)) {
        seen.add(key);
        const total=visits.get(step.id)||{games:0,matched:0};
        total.games++;
        if ([...step.replies.values()].includes(san)) total.matched++;
        visits.set(step.id,total);
      }
      try { position.move(san); } catch { break; }
    }
  }
  const positions=[...board.values()].filter(item=>item.at>=data.starts[group] && (item.at%2===0)===papers[group].side)
    .map(item=>({...item,...(visits.get(item.id)||{games:0,matched:0})}));
  const result={total:candidates.length,positions,visits};
  mapReport=mapReport||{};
  mapReport[group]=result;
  return result;
}

function renderMap() {
  const root=$("repertoire-map");
  const top=node("div","","report-top");
  top.append(node("h1","Repertoire map"));
  const filter=node("label","Module");
  const select=node("select");
  fillSelect(select,groups.filter(g=>data.lines[g]).map(g=>[g,papers[g].title]));
  select.value=mapGroup;
  select.addEventListener("change",()=>{mapGroup=select.value;renderMap();$("map-module").focus();});
  select.id="map-module";filter.append(select);top.append(filter);
  const info=coverageFor(mapGroup);
  const practiced=key=>progress[mapGroup+"/"+key];
  const ready=item=>practiced(item.id)?.streak>=2;
  const known=info.positions.filter(ready).length;
  const allVisits=sum(info.positions.map(item=>item.games));
  const knownVisits=sum(info.positions.filter(ready).map(item=>item.games));
  const metrics=node("section","","report-grid");
  for (const [stat,lab] of [
    [`${known} / ${info.positions.length}`,"Mastered positions"],
    [allVisits?pct(knownVisits/allVisits):"—","Coverage of positions you’ve faced"],
    [String(info.total),"Games across all time controls"]
  ]) {
    const el=node("div","","card metric");el.append(node("strong",stat),node("p",lab));metrics.append(el);
  }
  const card=node("section","","card report-block");
  card.append(node("h2","Positions and replies"),node("p","Сверху позиции, которые чаще встречались в первых 11 ходах твоих партий. Course move показывает, сколько раз ты играл один из предусмотренных ходов. Повторы и экзамен обновляют уровень освоения."));
  const ordered=[...info.positions].sort((a,b)=>b.games-a.games || Number(ready(a))-Number(ready(b)));
  const rows=ordered.map(item=>{
    const exercise=node("button","Train","small-button");
    exercise.addEventListener("click",()=>{
      $("module").value=mapGroup;$("mode").value="main";$("card-filter").hidden=true;
      changeTab("train",true);startLine(mapGroup,item.route,item.at);
    });
    const status=practiced(item.id);
    return [seq(item.route.s.slice(0,item.at))||"Starting position",
      [...item.replies.values()].join(", "),item.games,item.matched,
      ready(item)?"Mastered":status?.attempts?"In progress":"New",exercise];
  });
  card.append(table(["After","Course replies","Seen","Course move","Mastery",""],rows));
  root.replaceChildren(top,metrics,card);
}

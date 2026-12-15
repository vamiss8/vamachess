let engineWorker=null;
let engineReady=null;
let engineQueue=Promise.resolve();
const engineData=$("engine-files");
let useNativeEngine=document.querySelector('meta[name="trainer-runtime"]')?.dataset.engine==="native";

function engineDescription() {
  return useNativeEngine?"Stockfish 19 · Native":"Stockfish 19 · Browser Lite";
}

function uciTask(worker,commands,done) {
  return new Promise((resolve,reject)=>{
    const responses=[];
    const timeout=setTimeout(()=>complete(Error("Stockfish did not respond.")),16000);
    function complete(error) {
      clearTimeout(timeout);
      worker.removeEventListener("message",read);
      worker.removeEventListener("error",failed);
      if (error) reject(error);
      else resolve(responses);
    }
    function failed(event) { complete(Error(event.message||"Could not start Stockfish in this browser.")); }
    function read(event) {
      if (typeof event.data!=="string") return;
      responses.push(event.data);
      if (done.test(event.data)) complete();
    }
    worker.addEventListener("message",read);
    worker.addEventListener("error",failed);
    commands.forEach(cmd=>worker.postMessage(cmd));
  });
}

function getEngine() {
  if (engineReady) return engineReady;
  const {js,wasm}=JSON.parse(engineData.textContent);
  const wasmResource="embedded:stockfish.wasm";
  const preamble=`
    const fetchResource=self.fetch.bind(self);
    self.fetch=(url,options)=>{
      if (url!==${JSON.stringify(wasmResource)}) return fetchResource(url,options);
      const binary=atob(${JSON.stringify(wasm)});
      const bytes=Uint8Array.from(binary,char=>char.charCodeAt(0));
      return Promise.resolve(new Response(bytes,{headers:{"Content-Type":"application/wasm"}}));
    };\n`;
  const workerUrl=URL.createObjectURL(new Blob([preamble,js],{type:"application/javascript"}));
  try { engineWorker=new Worker(workerUrl+"#"+encodeURIComponent(wasmResource)); }
  catch(error) {
    URL.revokeObjectURL(workerUrl);throw error;
  }
  const worker=engineWorker;
  engineReady=uciTask(worker,["uci","isready"],/^readyok$/).then(()=>worker).finally(()=>{
    URL.revokeObjectURL(workerUrl);
  });
  return engineReady;
}

function searchLines(output) {
  const ranks=new Map();
  for (const line of output) {
    const score=line.match(/\bscore (cp|mate) (-?\d+)/);
    if (!score) continue;
    const n=Number(score[2]);
    const mate=score[1]==="mate"?n:null;
    const cp=mate===null ? Math.max(-1500,Math.min(1500,n)) : mate>0?1500:-1500;
    const wdl=line.match(/\bwdl (\d+) (\d+) (\d+)/);
    const expected=wdl?(Number(wdl[1])+Number(wdl[2])/2)/1000:null;
    const depth=Number(line.match(/\bdepth (\d+)/)?.[1]||0);
    const rank=Number(line.match(/\bmultipv (\d+)/)?.[1]||1);
    const pv=line.match(/\bpv ((?:[a-h][1-8][a-h][1-8][qrbn]?\s*)+)/)?.[1]?.trim().split(/\s+/)||[];
    let depths=ranks.get(rank);
    if (!depths) ranks.set(rank,depths=new Map());
    depths.set(depth,{cp,mate,expected,depth,pv,move:pv[0]});
  }
  const first=ranks.get(1);
  if (!first?.size) return [];
  const second=ranks.get(2);
  const depth=second?.size ? [...first.keys()].filter(value=>second.has(value)).at(-1) : undefined;
  return depth==null ? [[...first.values()].at(-1)] : [first.get(depth),second.get(depth)];
}

function evaluateFen(fen,{nodes=20000,skill=20,root="",multipv=1,opponent=false}={}) {
  const load=async()=>{
    if (useNativeEngine) {
      try {
        const response=await fetch("/api/engine",{
          method:"POST",headers:{"X-Trainer-Request":"1","Content-Type":"application/json"},
          body:JSON.stringify({fen,nodes,skill,root,multipv,opponent})
        });
        if (response.ok) return await response.json();
        if (response.status!==400) useNativeEngine=false;
      } catch {
        useNativeEngine=false;
      }
    }
    try {
      const worker=await getEngine();
      const side=fen.split(" ")[1];
      const output=await uciTask(worker,[
        "setoption name Skill Level value "+skill,
        "setoption name MultiPV value "+multipv,
        "setoption name UCI_ShowWDL value true",
        "position fen "+fen,
        "go nodes "+nodes+(root?" searchmoves "+root:"")
      ],/^bestmove /);
      const move=output.at(-1).match(/^bestmove ([a-h][1-8][a-h][1-8][qrbn]?)/)?.[1];
      const candidates=searchLines(output);
      const best=candidates[0]||{cp:0,mate:null,expected:null,pv:[],depth:0};
      return {...best,move,white:side==="w",candidates};
    } catch(error) {
      engineWorker?.terminate();engineWorker=null;engineReady=null;
      throw error;
    }
  };
  const task=engineQueue.then(load);
  engineQueue=task.catch(()=>{});
  return task;
}

const uciOf=move=>move.from+move.to+(move.promotion||"");
const fenKey=fen=>fen.split(" ").slice(0,4).join(" ");
const gameFrom=moves=>{
  const game=new Chess();
  for (const move of moves) game.move(move);
  return game;
};
const asMove=uci=>({from:uci.slice(0,2),to:uci.slice(2,4),...(uci.length===5?{promotion:uci[4]}:{})});

function pvSan(fen,pv) {
  const game=new Chess(fen);
  return pv.slice(0,5).map(next=>game.move(asMove(next)).san);
}

async function assessMove(move,quick=15000) {
  const uci=uciOf(move);
  const best=await evaluateFen(move.before,{nodes:quick});
  if (!best.move || best.move===uci || best.cp < -900) return null;
  const played=await evaluateFen(move.before,{nodes:quick,root:uci});
  return {fen:move.before, played:move.san, bestUci:best.move, best:pvSan(move.before,[best.move])[0],
    line:pvSan(move.before,best.pv),playedLine:pvSan(move.before,played.pv),
    bestCp:best.cp,playedCp:played.cp,loss:best.cp-played.cp};
}

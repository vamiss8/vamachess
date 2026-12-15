const boardCanvas=document.createElement("canvas");
boardCanvas.className="board-arrows";
boardCanvas.setAttribute("aria-hidden","true");
let arrowWhite=true;
let arrowFen="";
let arrowDrag=null;
let boardArrows=[];

function syncBoardArrows(fen,white) {
  if (fen!==arrowFen) { boardArrows=[];arrowDrag=null; }
  arrowFen=fen;
  arrowWhite=white;
  $("board").append(boardCanvas);
  drawArrows();
}

function arrowPoints(from,to,white) {
  const index=square=>{
    const file="abcdefgh".indexOf(square[0]), rank=Number(square[1])-1;
    return white ? [file+.5,7-rank+.5] : [7-file+.5,rank+.5];
  };
  const [x,y]=index(from), [a,b]=index(to);
  const dx=Math.abs(a-x),dy=Math.abs(b-y);
  if ((dx===2&&dy===1)||(dx===1&&dy===2)) return [[x,y],dx===2?[a,y]:[x,b],[a,b]];
  return [[x,y],[a,b]];
}

function drawArrows() {
  if (!boardCanvas.isConnected) return;
  const size=$("board").clientWidth;
  if (!size) return;
  const resolution=Math.round(size*devicePixelRatio);
  if (boardCanvas.width!==resolution) boardCanvas.width=boardCanvas.height=resolution;
  const ctx=boardCanvas.getContext("2d");
  ctx.setTransform(resolution/8,0,0,resolution/8,0,0);
  ctx.clearRect(0,0,8,8);
  const draft=arrowDrag?.to && arrowDrag.from!==arrowDrag.to ? arrowDrag : null;
  for (const arrow of [...boardArrows,...(draft?[draft]:[])]) {
    const pts=arrowPoints(arrow.from,arrow.to,arrowWhite);
    const [ex,ey]=pts.at(-1), [px,py]=pts.at(-2);
    const angle=Math.atan2(ey-py,ex-px), ux=Math.cos(angle),uy=Math.sin(angle);
    const base=[ex-ux*.33,ey-uy*.33];
    ctx.save();
    ctx.globalAlpha=arrow===draft ? .65 : .9;
    ctx.strokeStyle=ctx.fillStyle="#ffab31";
    ctx.lineWidth=.15;ctx.lineCap="round";ctx.lineJoin="round";
    ctx.beginPath();ctx.moveTo(...pts[0]);
    for (const turn of pts.slice(1,-1)) ctx.lineTo(...turn);
    ctx.lineTo(...base);ctx.stroke();
    ctx.beginPath();ctx.moveTo(ex,ey);
    ctx.lineTo(base[0]+uy*.23,base[1]-ux*.23);
    ctx.lineTo(base[0]-uy*.23,base[1]+ux*.23);
    ctx.closePath();ctx.fill();
    ctx.restore();
  }
  boardCanvas.dataset.count=String(boardArrows.length);
}

function pointSquare(event) {
  const box=$("board").getBoundingClientRect();
  const x=Math.floor((event.clientX-box.left)*8/box.width);
  const y=Math.floor((event.clientY-box.top)*8/box.height);
  if (x<0 || y<0 || x>7 || y>7) return "";
  return arrowWhite ? "abcdefgh"[x]+(8-y) : "hgfedcba"[x]+(y+1);
}

function clearArrows() { boardArrows=[];arrowDrag=null;drawArrows(); }

$("board").addEventListener("contextmenu",event=>event.preventDefault());
$("board").addEventListener("pointerdown",event=>{
  if (event.button===0) {
    if (boardArrows.length || arrowDrag) clearArrows();
    return;
  }
  if (event.button!==2 || event.pointerType==="touch") return;
  const from=pointSquare(event);
  if (!from) return;
  event.preventDefault();
  $("board").setPointerCapture(event.pointerId);
  arrowDrag={from,to:from};
});
$("board").addEventListener("pointermove",event=>{
  if (!arrowDrag) return;
  arrowDrag.to=pointSquare(event);
  drawArrows();
});
$("board").addEventListener("pointerup",event=>{
  if (!arrowDrag || event.button!==2) return;
  const current={...arrowDrag,to:pointSquare(event)};
  arrowDrag=null;
  if (current.to && current.from!==current.to) {
    const found=boardArrows.findIndex(a=>a.from===current.from && a.to===current.to);
    if (found>=0) boardArrows.splice(found,1);
    else boardArrows.push(current);
  }
  drawArrows();
});
$("board").addEventListener("pointercancel",()=>{arrowDrag=null;drawArrows();});
document.addEventListener("keydown",event=>{if(event.key==="Escape" && !$("workspace").hidden) clearArrows();});
new ResizeObserver(drawArrows).observe($("board"));

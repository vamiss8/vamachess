let inputBoard=null;
let pieceDrag=null;
let ignoreBoardClick=false;
let premoveFrom="";
let pendingPremove=null;
const boardElement=$("board");

function dragStop() {
  if (!pieceDrag) return;
  pieceDrag.ghost?.remove();
  pieceDrag.source.classList.remove("drag-source");
  boardElement.classList.remove("dragging");
  pieceDrag=null;
}

function dragPosition(ghost,x,y) {
  ghost.style.left=x+"px";
  ghost.style.top=y+"px";
}

function cancelPremove() {
  premoveFrom="";
  pendingPremove=null;
}

function clickPremove(square) {
  const isOwned=coord=>{
    const piece=inputBoard.pieces[coord];
    return piece && (piece===piece.toUpperCase())===inputBoard.white;
  };
  if (square===premoveFrom) premoveFrom="";
  else if (isOwned(square)) {
    pendingPremove=null;
    premoveFrom=square;
  } else if (premoveFrom) {
    pendingPremove={owner:inputBoard.owner,from:premoveFrom,to:square};
    premoveFrom="";
  }
  renderBoard();
}

function runPremove(owner) {
  const queued=pendingPremove;
  const hadSelection=Boolean(premoveFrom);
  cancelPremove();
  if (!queued && !hadSelection) return;
  if (!queued||queued.owner!==owner||!inputBoard?.active||
      !Object.keys(inputBoard.legal).some(uci=>uci.startsWith(queued.from+queued.to))) {
    renderBoard();
    return;
  }
  selected=queued.from;
  if (tab==="practice") clickPractice(queued.to);
  else clickSquare(queued.to);
}

boardElement.addEventListener("pointerdown",event=>{
  if (event.button!==0||(!inputBoard?.active&&!inputBoard?.premove)) return;
  const square=event.target.closest("[data-square]");
  const from=square?.dataset.square;
  const piece=inputBoard.pieces[from];
  if (!piece || (piece===piece.toUpperCase())!==inputBoard.white) return;
  pieceDrag={pointerId:event.pointerId,from,source:square,x:event.clientX,y:event.clientY,ghost:null};
});

boardElement.addEventListener("pointermove",event=>{
  const drag=pieceDrag;
  if (!drag||drag.pointerId!==event.pointerId) return;
  if (!drag.ghost) {
    if (Math.hypot(event.clientX-drag.x,event.clientY-drag.y)<5) return;
    if (!drag.source.isConnected || (!inputBoard?.active&&!inputBoard?.premove)) return dragStop();
    const ghost=drag.source.querySelector("img").cloneNode();
    ghost.className="drag-piece";
    ghost.style.width=drag.source.getBoundingClientRect().width*1.05+"px";
    document.body.append(ghost);
    drag.ghost=ghost;
    drag.source.classList.add("drag-source");
    boardElement.classList.add("dragging");
    boardElement.setPointerCapture(event.pointerId);
  }
  event.preventDefault();
  dragPosition(drag.ghost,event.clientX,event.clientY);
});

addEventListener("pointerup",event=>{
  const drag=pieceDrag;
  if (!drag||drag.pointerId!==event.pointerId) return;
  const dragged=Boolean(drag.ghost);
  const dest=pointSquare(event);
  dragStop();
  if (!dragged) return;
  ignoreBoardClick=true;
  setTimeout(()=>{ignoreBoardClick=false;},0);
  if (!dest||dest===drag.from) return;
  if (inputBoard?.premove) {
    pendingPremove={owner:inputBoard.owner,from:drag.from,to:dest};
    premoveFrom="";
    renderBoard();
    return;
  }
  if (!inputBoard?.active) return;
  selected=drag.from;
  if (tab==="practice") clickPractice(dest);
  else clickSquare(dest);
});
boardElement.addEventListener("pointercancel",dragStop);
addEventListener("keydown",event=>{
  if (event.key==="Escape" && (premoveFrom||pendingPremove)) {cancelPremove();renderBoard();}
});
boardElement.addEventListener("click",event=>{
  if (ignoreBoardClick) {event.preventDefault();event.stopImmediatePropagation();}
},true);

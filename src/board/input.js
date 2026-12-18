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

function syncPieceDrag() {
  const drag=pieceDrag;
  if (!drag) return;
  if (!drag.premove || drag.owner!==inputBoard.owner || (!inputBoard.active && !inputBoard.premove) ||
      inputBoard.pieces[drag.from]!==drag.piece) return dragStop();
  // The board keeps pointer capture, but rendering replaces its square buttons.
  drag.source=boardElement.querySelector(`[data-square="${drag.from}"]`);
  if (drag.ghost) drag.source.classList.add("drag-source");
}

function dragPosition(ghost,x,y) {
  ghost.style.left=x+"px";
  ghost.style.top=y+"px";
}

function cancelPremove() {
  dragStop();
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
  const from=premoveFrom;
  premoveFrom="";
  pendingPremove=null;
  if (pieceDrag?.premove || (!queued && !from)) return;
  if (from && inputBoard.owner===owner && Object.keys(inputBoard.legal).some(uci=>uci.startsWith(from))) {
    selected=from;
  }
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
  if (pieceDrag || event.button!==0||(!inputBoard?.active&&!inputBoard?.premove)) return;
  const square=event.target.closest("[data-square]");
  const from=square?.dataset.square;
  const piece=inputBoard.pieces[from];
  if (!piece || (piece===piece.toUpperCase())!==inputBoard.white) return;
  const {premove,owner}=inputBoard;
  pieceDrag={pointerId:event.pointerId,from,piece,premove,owner,source:square,x:event.clientX,y:event.clientY,ghost:null};
  if (premove) {
    boardElement.setPointerCapture(event.pointerId);
    if (pendingPremove) {
      pendingPremove=null;
      renderBoard();
    }
  }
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
    if (!drag.premove) boardElement.setPointerCapture(event.pointerId);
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
  if (!dragged && !drag.premove) return;
  ignoreBoardClick=true;
  setTimeout(()=>{ignoreBoardClick=false;},0);
  if (!dragged && dest===drag.from) {
    if (inputBoard.premove) clickPremove(dest);
    else if (tab==="practice") clickPractice(dest);
    else clickSquare(dest);
    return;
  }
  if (!dest||dest===drag.from) return;
  if (inputBoard?.premove) {
    pendingPremove={owner:inputBoard.owner,from:drag.from,to:dest};
    premoveFrom="";
    renderBoard();
    return;
  }
  if (!inputBoard?.active) return;
  if (drag.premove && !Object.keys(inputBoard.legal).some(uci=>uci.startsWith(drag.from+dest))) return;
  selected=drag.from;
  if (tab==="practice") clickPractice(dest);
  else clickSquare(dest);
});
function cancelPiecePointer(event) {
  if (pieceDrag?.pointerId===event.pointerId) dragStop();
}
boardElement.addEventListener("pointercancel",cancelPiecePointer);
boardElement.addEventListener("lostpointercapture",event=>{
  // Touch capture moves from the original square to the board when dragging starts.
  if (event.target===boardElement) cancelPiecePointer(event);
});
addEventListener("blur",dragStop);
addEventListener("keydown",event=>{
  if (event.key==="Escape" && (pieceDrag||premoveFrom||pendingPremove)) {cancelPremove();renderBoard();}
});
boardElement.addEventListener("click",event=>{
  if (ignoreBoardClick) {event.preventDefault();event.stopImmediatePropagation();}
},true);

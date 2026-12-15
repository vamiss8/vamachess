function loadState(key,fallback) {
  try { return JSON.parse(localStorage.getItem(key)) || fallback; }
  catch { return fallback; }
}

function storeState(key,state) {
  try { localStorage.setItem(key,JSON.stringify(state));return true; }
  catch { return false; }
}

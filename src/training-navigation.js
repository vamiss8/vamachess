const autoNextKey = "vamachess-auto-next";
const compactTraining = matchMedia("(max-width: 700px)");
let autoNext = loadState(autoNextKey, false) === true;
let autoNextTimer = 0;
let autoNextIndicator = null;

function cancelAutoNext() {
  clearTimeout(autoNextTimer);
  autoNextIndicator?.cancel();
  autoNextIndicator = null;
}

function scheduleAutoNext() {
  cancelAutoNext();
  if (!autoNext || document.hidden || tab !== "train" || !exercise?.done) return;
  if (!exercise.card && !exercise.line.u.length) return;
  const delay = exercise.card ? 7000 : 3000;
  autoNextTimer = window.setTimeout(newExercise, delay);
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
    autoNextIndicator = $("next").animate({backgroundSize:["100% 4px", "0% 4px"]}, delay);
  }
}

function placeTrainingNavigation() {
  const navigation = $("training-navigation");
  const destination = $(compactTraining.matches ? "mobile-training-navigation" : "training-actions");
  if (navigation.parentElement !== destination) {
    const focused = document.activeElement;
    destination.append(navigation);
    if (navigation.contains(focused)) focused.focus({preventScroll:true});
  }
}

function initTrainingNavigation() {
  const toggle = $("auto-next");
  toggle.setAttribute("aria-pressed", autoNext);
  toggle.addEventListener("click", () => {
    autoNext = !autoNext;
    toggle.setAttribute("aria-pressed", autoNext);
    storeState(autoNextKey, autoNext);
    scheduleAutoNext();
  });
  $("next").addEventListener("click", newExercise);
  document.addEventListener("visibilitychange", scheduleAutoNext);
  compactTraining.addEventListener("change", placeTrainingNavigation);
  placeTrainingNavigation();
}

const autoNextKey = "vamachess-auto-next";
const compactTraining = matchMedia("(max-width: 700px)");
let autoNext = loadState(autoNextKey, false) === true;
let autoNextTimer = 0;

function cancelAutoNext() {
  clearTimeout(autoNextTimer);
}

function scheduleAutoNext() {
  cancelAutoNext();
  if (!autoNext || document.hidden || tab !== "train" || !exercise?.done) return;
  if (!exercise.card && !exercise.line.u.length) return;
  autoNextTimer = window.setTimeout(newExercise, exercise.card ? 7000 : 3000);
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

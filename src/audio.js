const soundKey="vamiss8-sound-v1";
let audioSettings={volume:0.42,muted:false,changedAt:0,...loadState(soundKey,{})};
let audio=null;
let gain=null;
let moveSoundEndsAt=0;

const soundSources=JSON.parse($("board-sounds").textContent);
let soundBuffers=null;
let resumeAudio=null;

function enableAudio() {
  if (audioSettings.muted || audioSettings.volume<=0) return;
  const Context=window.AudioContext||window.webkitAudioContext;
  if (!Context) return;

  try {
    if (!audio) {
      audio=new Context();
      gain=audio.createGain();
      gain.gain.value=audioSettings.volume;
      gain.connect(audio.destination);
      soundBuffers=Promise.all(Object.entries(soundSources).map(async ([kind,encoded])=>{
        const bytes=Uint8Array.from(atob(encoded),character=>character.charCodeAt(0));
        try {
          return [kind,await audio.decodeAudioData(bytes.buffer)];
        } catch {
          return [kind,null];
        }
      })).then(entries=>new Map(entries));
    }
    if (audio.state!=="running") resumeAudio=audio.resume().catch(()=>{});
  } catch {}
}

async function playSound(kind) {
  if (!audio || !soundSources[kind] || audioSettings.muted || audioSettings.volume<=0) return;
  const [buffers]=await Promise.all([soundBuffers,resumeAudio]);
  const buffer=buffers.get(kind);
  if (!buffer || audio.state!=="running" || audioSettings.muted || audioSettings.volume<=0) return;

  const start=kind==="done"?Math.max(audio.currentTime,moveSoundEndsAt):audio.currentTime;
  const source=audio.createBufferSource();
  source.buffer=buffer;
  source.connect(gain);
  source.onended=()=>source.disconnect();
  source.start(start);
  if (kind==="white" || kind==="black" || kind==="check") moveSoundEndsAt=start+buffer.duration;
}

function moveSound(san="",color="w") {
  return playSound(/[+#]$/.test(san)?"check":color==="b"?"black":"white");
}

function mergeAudioSettings(saved) {
  if (!isRecord(saved)||!isCount(saved.changedAt)||saved.changedAt<=audioSettings.changedAt||
      !checkedNumber(saved.volume,0,1)||typeof saved.muted!=="boolean") return;
  audioSettings={volume:saved.volume,muted:saved.muted,changedAt:saved.changedAt};
  storeState(soundKey,audioSettings);
  renderAudioControls();
}

function renderAudioControls() {
  $("volume").value=Math.round(audioSettings.volume*100);
  $("volume-value").textContent=$("volume").value+"%";
  $("mute-sounds").checked=audioSettings.muted;
  if (gain) gain.gain.setTargetAtTime(audioSettings.muted?0:audioSettings.volume,audio.currentTime,.015);
}

function changeAudio() {
  audioSettings={volume:Number($("volume").value)/100,muted:$("mute-sounds").checked,changedAt:Date.now()};
  storeState(soundKey,audioSettings);
  enableAudio();
  renderAudioControls();
  queueBackup();
}

function initAudio() {
  renderAudioControls();
  addEventListener("pointerdown",enableAudio,{once:true,capture:true});
  addEventListener("keydown",enableAudio,{once:true,capture:true});
  $("volume").addEventListener("input",changeAudio);
  $("mute-sounds").addEventListener("change",changeAudio);
  $("test-sound").addEventListener("click",()=>{
    enableAudio();
    void playSound($("sound-event").value);
  });
}

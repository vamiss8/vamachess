const soundKey="vamiss8-sound-v1";
let audioSettings={volume:0.42,muted:false,changedAt:0,...loadState(soundKey,{})};
let audio=null;
let gain=null;

const marbleSamples=JSON.parse($("marble-sounds").textContent);
const marbleBuffers=new Map();
const movementTakes=["move1","move2","move3"];
let movementTake=0;

function marbleBuffer(take) {
  if (marbleBuffers.has(take)) return marbleBuffers.get(take);
  const sample=atob(marbleSamples.takes[take]);
  const buffer=audio.createBuffer(1,sample.length/2,marbleSamples.rate);
  const samples=buffer.getChannelData(0);
  for (let i=0;i<samples.length;i++) {
    const word=sample.charCodeAt(2*i) | (sample.charCodeAt(2*i+1)<<8);
    samples[i]=(word>=32768?word-65536:word)/32768;
  }
  marbleBuffers.set(take,buffer);
  return buffer;
}

function playImpact(take,start,level,rate=1) {
  const source=audio.createBufferSource(), levelNode=audio.createGain();
  source.buffer=marbleBuffer(take);
  source.playbackRate.value=rate;
  levelNode.gain.value=level;
  source.connect(levelNode);levelNode.connect(gain);source.start(start);
  source.onended=()=>{source.disconnect();levelNode.disconnect();};
}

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
    }
    if (audio.state==="suspended") void audio.resume().catch(()=>{});
  } catch {}
}

function playSound(kind) {
  if (!audio||audio.state!=="running"||audioSettings.muted||audioSettings.volume<=0) return;
  const now=audio.currentTime;
  if (kind==="wrong") {
    playImpact("move2",now,.75,.77);
    playImpact("move2",now+.075,.52,.70);
  } else if (kind==="done") {
    playImpact("move3",now,.54,.91);
    playImpact("move1",now+.064,.72,1.05);
    playImpact("move3",now+.135,.66,1.17);
  } else {
    const capture=kind.startsWith("capture");
    const take=capture?"capture":movementTakes[movementTake++%movementTakes.length];
    playImpact(take,now,capture ? .92 : .84);
    if (kind.endsWith("check")) playImpact("move3",now+.05,.42,1.12);
  }
}

function moveSound(san) {
  const kind=san?.includes("x")?"capture":"move";
  playSound(/[+#]$/.test(san||"")?kind+"-check":kind);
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
  $("test-sound").addEventListener("click",async()=>{
    enableAudio();
    if (audio?.state==="suspended") await audio.resume().catch(()=>{});
    moveSound("Nf3");
  });
}

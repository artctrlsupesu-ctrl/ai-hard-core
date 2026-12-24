/* ASTERION dark-fantasy original score: ancient drones, mournful choir, bowed strings, bells and restrained war drums. */
(()=>{'use strict';
const AudioCtx=window.AudioContext||window.webkitAudioContext;
const MODES={
 menu:{root:36,chord:[0,7,10,14],level:.62,pace:1.0},
 build:{root:34,chord:[0,3,7,10],level:.82,pace:.82},
 countdown:{root:34,chord:[0,3,7,10],level:.9,pace:.7},
 drop:{root:36,chord:[0,3,7,10,14],level:1,pace:.92}
};
let ctx=null,master=null,limiter=null,musicGain=null,enabled=true,volume=1,phase='menu',unlocked=false,phaseStartedAt=0;
let motionTempo=1,targetMotionTempo=1;
let bedNodes=[],bedGain=null,ambienceTimer=null,beatTimer=null,nextBeat=0,beat=0,noiseBuffer=null,activeChord=-1;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function boot(){
 if(ctx)return true;if(!AudioCtx)return false;
 ctx=new AudioCtx();master=ctx.createGain();limiter=ctx.createDynamicsCompressor();musicGain=ctx.createGain();bedGain=ctx.createGain();
 master.gain.value=1;musicGain.gain.value=0;bedGain.gain.value=0;
 limiter.threshold.value=-9;limiter.knee.value=18;limiter.ratio.value=10;limiter.attack.value=.004;limiter.release.value=.18;
 musicGain.connect(master);bedGain.connect(master);master.connect(limiter);limiter.connect(ctx.destination);
 const length=ctx.sampleRate;noiseBuffer=ctx.createBuffer(1,length,ctx.sampleRate);
 const data=noiseBuffer.getChannelData(0);for(let i=0;i<length;i++)data[i]=Math.random()*2-1;
 return true;
}
function envelope(g,at,peak,attack,hold,release){
 g.gain.cancelScheduledValues(at);g.gain.setValueAtTime(.0001,at);
 g.gain.exponentialRampToValueAtTime(Math.max(.0002,peak),at+attack);
 g.gain.setValueAtTime(Math.max(.0002,peak),at+attack+hold);
 g.gain.exponentialRampToValueAtTime(.0001,at+attack+hold+release);
}
function makePad(){
 if(!ctx||bedNodes.length)return;
 const now=ctx.currentTime;
 const filter=ctx.createBiquadFilter();filter.type='lowpass';filter.frequency.value=720;filter.Q.value=.7;
 const amp=ctx.createGain();amp.gain.value=.0001;filter.connect(amp);amp.connect(bedGain);
 const lfo=ctx.createOscillator(),lfoGain=ctx.createGain();lfo.frequency.value=.045;lfoGain.gain.value=62;lfo.connect(lfoGain);lfoGain.connect(filter.frequency);lfo.start(now);
 bedNodes.push(lfo,lfoGain,filter,amp);
 setChord(0,true);
 const drone=ctx.createOscillator(),drone2=ctx.createOscillator(),droneGain=ctx.createGain(),droneFilter=ctx.createBiquadFilter();
 drone.type='sine';drone2.type='triangle';drone.frequency.value=36.71;drone2.frequency.value=55.0;drone2.detune.value=-4;
 droneFilter.type='lowpass';droneFilter.frequency.value=150;droneGain.gain.value=.0001;
 drone.connect(droneFilter);drone2.connect(droneFilter);droneFilter.connect(droneGain);droneGain.connect(bedGain);
 drone.start(now);drone2.start(now);bedNodes.push(drone,drone2,droneGain,droneFilter);
}
function setChord(index,immediate=false){
 if(!ctx)return;const mode=MODES[phase],chord=mode.chord;if(!immediate&&activeChord===index)return;activeChord=index;
 const now=ctx.currentTime,base=mode.root;
 const filter=bedNodes.find(n=>n&&n.type==='lowpass'&&n.frequency);
 if(filter){filter.frequency.cancelScheduledValues(now);filter.frequency.setTargetAtTime(phase==='build'?1250:phase==='drop'?980:620,now,2.2);}
 // Rebuild a quiet, sustained chord; no looped EDM bass or four-on-the-floor beat.
 for(const node of bedNodes.slice(4)){if(node&&node.__chord){try{node.stop(now+.08)}catch{};}}
 bedNodes=bedNodes.filter(n=>!n?.__chord);
 for(let i=0;i<chord.length;i++){
  const osc=ctx.createOscillator(),gain=ctx.createGain();
  const freq=55*Math.pow(2,(base-36+chord[i])/12);
  osc.type=i===0?'triangle':'sawtooth';osc.frequency.value=freq;osc.detune.value=(i%2?5:-5);
  gain.gain.value=.0001;osc.connect(gain);gain.connect(bedGain);osc.start(now);
  gain.gain.setTargetAtTime((i===0?.014:.005)*(phase==='menu'?.75:1),now,2.2);
  osc.__chord=true;gain.__chord=true;bedNodes.push(osc,gain);
 }
}
function bell(freq,at,level=.035,duration=5){
 if(!ctx)return;
 for(const [ratio,amp] of [[1,1],[2.01,.28],[2.72,.12]]){
  const o=ctx.createOscillator(),g=ctx.createGain(),f=ctx.createBiquadFilter();
  o.type='sine';o.frequency.setValueAtTime(freq*ratio,at);f.type='lowpass';f.frequency.value=5200;
  envelope(g,at,level*amp,.012,0,duration);o.connect(f);f.connect(g);g.connect(musicGain);o.start(at);o.stop(at+duration+.1);
 }
}
function warDrum(at,level=.18){
 if(!ctx)return;
 const o=ctx.createOscillator(),g=ctx.createGain(),f=ctx.createBiquadFilter();
 o.type='sine';o.frequency.setValueAtTime(92,at);o.frequency.exponentialRampToValueAtTime(38,at+.62);
 f.type='lowpass';f.frequency.value=190;envelope(g,at,level,.025,0,.9);
 o.connect(f);f.connect(g);g.connect(musicGain);o.start(at);o.stop(at+1);
 const src=ctx.createBufferSource(),nf=ctx.createBiquadFilter(),ng=ctx.createGain();
 src.buffer=noiseBuffer;nf.type='lowpass';nf.frequency.value=430;envelope(ng,at,.012,.008,0,.22);
 src.connect(nf);nf.connect(ng);ng.connect(musicGain);src.start(at);src.stop(at+.3);
}
function whoosh(at,duration=3,level=.025){
 if(!ctx)return;const src=ctx.createBufferSource(),f=ctx.createBiquadFilter(),g=ctx.createGain();
 src.buffer=noiseBuffer;f.type='bandpass';f.Q.value=.45;
 f.frequency.setValueAtTime(180,at);f.frequency.exponentialRampToValueAtTime(2800,at+duration);
 g.gain.setValueAtTime(.0001,at);g.gain.linearRampToValueAtTime(level,at+duration*.82);g.gain.exponentialRampToValueAtTime(.0001,at+duration);
 src.connect(f);f.connect(g);g.connect(musicGain);src.start(at);src.stop(at+duration+.02);
}
function choir(at,level=.012,duration=7){
 if(!ctx)return;
 const notes=[55,82.41,110,164.81];
 for(let i=0;i<notes.length;i++){
  const o=ctx.createOscillator(),f=ctx.createBiquadFilter(),g=ctx.createGain();
  o.type=i===0?'sine':'sawtooth';o.frequency.value=notes[i];o.detune.value=(i%2?7:-6);
  f.type='lowpass';f.frequency.value=360+i*100;envelope(g,at,level/(i+1),1.5,Math.max(.2,duration-2),2.5);
  o.connect(f);f.connect(g);g.connect(musicGain);o.start(at);o.stop(at+duration+.1);
 }
}
function pluck(freq,at,level=.012){
 if(!ctx)return;
 const o=ctx.createOscillator(),o2=ctx.createOscillator(),g=ctx.createGain(),f=ctx.createBiquadFilter();
 o.type='triangle';o2.type='sine';o.frequency.setValueAtTime(freq,at);o2.frequency.setValueAtTime(freq*2.003,at);o2.detune.value=3;
 f.type='lowpass';f.frequency.value=2600;g.gain.setValueAtTime(.0001,at);g.gain.exponentialRampToValueAtTime(level,at+.018);g.gain.exponentialRampToValueAtTime(.0001,at+1.7);
 o.connect(f);o2.connect(f);f.connect(g);g.connect(musicGain);o.start(at);o2.start(at);o.stop(at+1.8);o2.stop(at+1.8);
}
function bowedAccent(freq,at,level=.006,duration=4){
 if(!ctx)return;
 const o=ctx.createOscillator(),v=ctx.createOscillator(),vg=ctx.createGain(),f=ctx.createBiquadFilter(),g=ctx.createGain();
 o.type='sawtooth';o.frequency.value=freq;o.detune.value=-5;v.frequency.value=4.1;vg.gain.value=3;v.connect(vg);vg.connect(o.detune);
 f.type='lowpass';f.frequency.value=920;f.Q.value=.8;
 envelope(g,at,level,.8,Math.max(.2,duration-1.5),1.1);o.connect(f);f.connect(g);g.connect(musicGain);o.start(at);v.start(at);o.stop(at+duration+.1);v.stop(at+duration+.1);
}
function setMotion(mass=10,speed=0,boosted=false){
 const m=clamp(Number(mass)||10,10,5000),move=clamp(Number(speed)||0,0,1);
 const massFactor=clamp(Math.pow(10/m,.22),.36,1.08);
 const movementFactor=.58+move*.42;
 targetMotionTempo=clamp(massFactor*movementFactor*(boosted?1.14:1),.28,1.18);
}
function crossfade(target=volume,duration=2.5){
 if(!ctx||!musicGain)return;const now=ctx.currentTime;
 musicGain.gain.cancelScheduledValues(now);musicGain.gain.setValueAtTime(musicGain.gain.value,now);
 musicGain.gain.linearRampToValueAtTime(enabled?target:0,now+duration);
}
function setPhase(next){
 if(!Object.prototype.hasOwnProperty.call(MODES,next))return;
 phase=next;phaseStartedAt=performance.now();beat=0;activeChord=-1;
 if(ctx&&enabled){
  makePad();setChord(0,true);
  const mode=MODES[next],now=ctx.currentTime;
  bedGain.gain.cancelScheduledValues(now);bedGain.gain.setTargetAtTime(mode.level*.44,now,next==='countdown'?.25:2.8);
  crossfade(volume,next==='countdown'?.35:3.5);
  nextBeat=now+.08;if(!beatTimer)beatTimer=setInterval(tick,50);
  if(next==='build'){choir(now+.4,.009,8);bowedAccent(82.41,now+.65,.007,7);whoosh(now+1.5,5,.012);}
  if(next==='countdown'){warDrum(now,.2);whoosh(now,.75,.028);}
  if(next==='drop'){choir(now,.015,10);bowedAccent(73.42,now+.25,.009,8);warDrum(now+.1,.27);bell(293.66,now+.45,.04,6);}
 }
}
function tick(){
 if(!ctx||!enabled||ctx.state!=='running')return;
 const now=ctx.currentTime,lookAhead=.18;
 motionTempo+=(targetMotionTempo-motionTempo)*.045;
 while(nextBeat<now+lookAhead){
  const at=nextBeat,mode=MODES[phase],bar=Math.floor(beat/4),within=beat%4;
  if(phase==='menu'){
   if(beat%8===0)bell([146.83,174.61,196,130.81][Math.floor(beat/8)%4],at,.018,6);
   if(beat%16===0){choir(at,.006,8);bowedAccent(73.42,at+.18,.004,5);}
  }else if(phase==='build'){
   if(within===0&&bar%2===0)warDrum(at,.08+Math.min(.13,bar*.012));
   if(beat%4===2)bell([146.83,164.81,196,220][bar%4],at,.018+Math.min(.018,bar*.002),5);
   if(beat%8===7)whoosh(at,.9,.018+Math.min(.02,bar*.003));
   if(beat%8===0){choir(at,.009+Math.min(.009,bar*.001),7);bowedAccent([73.42,82.41,65.41,98][bar%4],at+.22,.007,4.8);}
  }else if(phase==='countdown'){
   if(within===0)warDrum(at,.24);
   if(within===2)bell(130.81,at,.03,2.2);
  }else{
   if(within===0&&bar%2===0)warDrum(at,.16);
   if(beat%8===4){bell([146.83,130.81,164.81,110][bar%4],at,.022,5.5);pluck([293.66,261.63,329.63,220][bar%4],at+.12,.009);}
   if(beat%16===8)bowedAccent([98,110,82.41,123.47][bar%4],at,.008,5);
   if(beat%16===0)choir(at,.014,9);
  }
  beat++;nextBeat+=.72/(MODES[phase].pace*motionTempo);
 }
}
function unlock(){
 if(!boot())return false;
 if(ctx.state==='suspended')ctx.resume().catch(()=>{});
 unlocked=true;if(enabled){makePad();if(!beatTimer)beatTimer=setInterval(tick,50);if(!ambienceTimer){setPhase(phase);ambienceTimer=true;}}
 return true;
}
function setEnabled(value){
 enabled=!!value;
 if(enabled){unlock();crossfade(volume,1.2);if(ctx&&bedGain)bedGain.gain.setTargetAtTime(MODES[phase].level*.44,ctx.currentTime,1.5);}
 else if(ctx){crossfade(0,.3);if(bedGain)bedGain.gain.setTargetAtTime(0,ctx.currentTime,.25);if(beatTimer){clearInterval(beatTimer);beatTimer=null;}}
 try{localStorage.setItem('asterion_music_enabled',enabled?'1':'0');}catch{}
}
function setVolume(value){volume=clamp(Number(value)/100,0,3);if(ctx&&enabled)crossfade(volume,.4);try{localStorage.setItem('asterion_music_volume',String(Math.round(volume*100)));}catch{}}
function setMode(mode){setPhase(mode==='menu'?'menu':mode==='game'?'drop':'menu');}
function status(){return {phase,track:'THE FORGOTTEN KINGDOM',genre:'DARK FANTASY / CINEMATIC',bpm:0,enabled,volume:Math.round(volume*100),unlocked,phaseElapsed:Math.max(0,performance.now()-phaseStartedAt)};}
try{enabled=localStorage.getItem('asterion_music_enabled')!=='0';const saved=Number(localStorage.getItem('asterion_music_volume'));if(Number.isFinite(saved)&&saved>=0&&saved<=300){volume=(saved===32?100:saved)/100;if(saved===32)localStorage.setItem('asterion_music_volume','100');}}catch{}
window.AsterionMusic={unlock,setMode,setPhase,setEnabled,setVolume,setMotion,status};
document.addEventListener('pointerdown',unlock,{passive:true});document.addEventListener('keydown',unlock);
document.addEventListener('visibilitychange',()=>{if(document.hidden){if(ctx&&ctx.state==='running')ctx.suspend().catch(()=>{});}else if(enabled&&unlocked){ctx?.resume().catch(()=>{});nextBeat=(ctx?.currentTime||0)+.08;if(!beatTimer)beatTimer=setInterval(tick,50);}});
})();
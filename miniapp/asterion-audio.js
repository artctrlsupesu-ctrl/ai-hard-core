/* ASTERION original 8/16-bit arcade soundtrack: bright pulse leads, square-wave arpeggios and punchy chip drums. */
(()=>{'use strict';
const AudioCtx=window.AudioContext||window.webkitAudioContext;
const MODES={
 menu:{root:48,scale:[0,7,10,12,15,12,10,7],bpm:112,level:.82},
 build:{root:50,scale:[0,3,7,10,12,10,7,3],bpm:124,level:.92},
 countdown:{root:50,scale:[0,3,7,10,12,15,12,10],bpm:136,level:1},
 drop:{root:48,scale:[0,7,12,15,12,10,7,3],bpm:128,level:1}
};
const THEME_PROFILES={standard:{root:0,bpm:0,wave:'sine',scale:[0,7,10,12,15,12,10,7]},neon:{root:3,bpm:12,wave:'sawtooth',scale:[0,3,7,10,14,17,14,10]},cosmos:{root:0,bpm:0,wave:'sine',scale:[0,7,10,12,15,12,10,7]},warhammer:{root:-5,bpm:-8,wave:'triangle',scale:[0,3,5,7,10,12,10,7]},hearthstone:{root:2,bpm:4,wave:'sine',scale:[0,4,7,9,12,16,14,9]},dota:{root:-2,bpm:2,wave:'triangle',scale:[0,3,7,8,12,15,12,8]},cs:{root:-7,bpm:-4,wave:'square',scale:[0,5,7,10,12,15,17,12]},mlbb:{root:4,bpm:8,wave:'sine',scale:[0,4,7,11,12,16,19,16]},void:{root:-9,bpm:-10,wave:'sawtooth',scale:[0,1,5,6,8,12,13,8]},ancient:{root:-2,bpm:-5,wave:'triangle',scale:[0,2,7,9,12,14,19,14]},biomech:{root:-4,bpm:6,wave:'sawtooth',scale:[0,2,5,7,9,12,14,9]},frost:{root:5,bpm:-2,wave:'sine',scale:[0,2,7,9,14,12,9,7]}};
let theme='standard';
let ctx=null,master=null,limiter=null,musicGain=null,enabled=true,volume=1,phase='menu',unlocked=false,phaseStartedAt=0;
let motionTempo=1,targetMotionTempo=1,beatTimer=null,nextStep=0,step=0,noiseBuffer=null;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function boot(){
 if(ctx)return true;if(!AudioCtx)return false;
 ctx=new AudioCtx();master=ctx.createGain();limiter=ctx.createDynamicsCompressor();musicGain=ctx.createGain();
 master.gain.value=1;musicGain.gain.value=0;limiter.threshold.value=-6;limiter.knee.value=12;limiter.ratio.value=8;limiter.attack.value=.003;limiter.release.value=.14;
 musicGain.connect(master);master.connect(limiter);limiter.connect(ctx.destination);
 noiseBuffer=ctx.createBuffer(1,ctx.sampleRate,ctx.sampleRate);const d=noiseBuffer.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;
 return true;
}
function tone(freq,at,duration,wave='square',peak=.045,decay=.08){
 if(!ctx)return;const o=ctx.createOscillator(),g=ctx.createGain(),f=ctx.createBiquadFilter();
 o.type=wave;o.frequency.setValueAtTime(freq,at);f.type='lowpass';f.frequency.value=wave==='square'?5200:2600;
 g.gain.setValueAtTime(.0001,at);g.gain.linearRampToValueAtTime(peak,at+.004);g.gain.exponentialRampToValueAtTime(.0001,at+Math.max(.025,duration));
 o.connect(f);f.connect(g);g.connect(musicGain);o.start(at);o.stop(at+duration+.015);
}
function chipBass(freq,at,duration=.19,peak=.12){
 if(!ctx)return;const o=ctx.createOscillator(),g=ctx.createGain();o.type='triangle';o.frequency.setValueAtTime(freq*1.8,at);o.frequency.exponentialRampToValueAtTime(freq,at+.045);
 g.gain.setValueAtTime(.0001,at);g.gain.linearRampToValueAtTime(peak,at+.006);g.gain.exponentialRampToValueAtTime(.0001,at+duration);
 o.connect(g);g.connect(musicGain);o.start(at);o.stop(at+duration+.02);
}
function noiseHit(at,duration=.075,peak=.035,highpass=1500){
 if(!ctx)return;const s=ctx.createBufferSource(),f=ctx.createBiquadFilter(),g=ctx.createGain();s.buffer=noiseBuffer;f.type='highpass';f.frequency.value=highpass;
 g.gain.setValueAtTime(peak,at);g.gain.exponentialRampToValueAtTime(.0001,at+duration);s.connect(f);f.connect(g);g.connect(musicGain);s.start(at);s.stop(at+duration+.01);
}
function kick(at,level=.17){
 if(!ctx)return;const o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.setValueAtTime(145,at);o.frequency.exponentialRampToValueAtTime(42,at+.13);
 g.gain.setValueAtTime(level,at);g.gain.exponentialRampToValueAtTime(.0001,at+.19);o.connect(g);g.connect(musicGain);o.start(at);o.stop(at+.2);
}
function snare(at){noiseHit(at,.105,.065,850);tone(185,at,.075,'triangle',.035);}
function crossfade(target=volume,duration=.6){
 if(!ctx||!musicGain)return;const now=ctx.currentTime;musicGain.gain.cancelScheduledValues(now);musicGain.gain.setValueAtTime(musicGain.gain.value,now);musicGain.gain.linearRampToValueAtTime(enabled?target:0,now+duration);
}
function setMotion(mass=10,speed=0,boosted=false){
 const m=clamp(Number(mass)||10,10,5000),move=clamp(Number(speed)||0,0,1);
 targetMotionTempo=clamp((.94+move*.12)*Math.pow(10/m,.055)*(boosted?1.08:1),.82,1.16);
}
function setPhase(next){
 if(!Object.prototype.hasOwnProperty.call(MODES,next))return;phase=next;phaseStartedAt=performance.now();step=0;
 if(ctx&&enabled){crossfade(volume,next==='countdown'?.2:.8);nextStep=ctx.currentTime+.04;if(!beatTimer)beatTimer=setInterval(tick,25);}
}
function tick(){
 if(!ctx||!enabled||ctx.state!=='running')return;
 const now=ctx.currentTime,mode=MODES[phase],profile=THEME_PROFILES[theme]||THEME_PROFILES.standard;motionTempo+=(targetMotionTempo-motionTempo)*.04;
 const sixteenth=60/((mode.bpm+profile.bpm)*motionTempo)/4;
 while(nextStep<now+.12){
  const at=nextStep,s=step%16,bar=Math.floor(step/16),note=profile.scale[(step+(bar%2?2:0))%8],root=mode.root+profile.root;
  // Four-on-the-floor kick with syncopated 8-bit snare and bright hi-hats.
  if(s===0||s===8)kick(at,phase==='countdown'?.21:.15);
  if(s===4||s===12)snare(at);
  if(s%2===0)noiseHit(at,.025,s%4===0?.018:.009,phase==='menu'?5200:3900);
  // Bouncy square-wave bassline.
  if(s===0||s===6||s===8||s===14)chipBass(55*Math.pow(2,(root-36+(s===6?7:s===14?10:0))/12),at,.16,phase==='drop'?.13:.095);
  // Catchy arpeggio and a memorable 8-step lead motif.
  if(s===2||s===6||s===10||s===14){
   const arp=[0,7,12,15][(s/2)%4],freq=55*Math.pow(2,(root-36+arp)/12);
   tone(freq,at,.095,'square',phase==='menu'?.026:.038);
  }
  if(s===0||s===3||s===7||s===10||s===12){
   const melody=55*Math.pow(2,(root-36+note)/12);
   tone(melody,at,.14,'square',phase==='menu'?.033:.052);
   if(s===12)tone(melody*2,at,.075,'square',.018);
  }
  if(s===15&&phase!=='menu')tone(55*Math.pow(2,(root-24+12)/12),at,.08,'square',.025);
  if(phase==='countdown'&&s===12)noiseHit(at,.12,.08,600);
  step++;nextStep+=sixteenth;
 }
}
function unlock(){
 if(!boot())return false;if(ctx.state==='suspended')ctx.resume().catch(()=>{});unlocked=true;
 if(enabled){if(!beatTimer)beatTimer=setInterval(tick,25);if(nextStep===0)nextStep=ctx.currentTime+.04;}
 return true;
}
function setEnabled(value){
 enabled=!!value;if(enabled){unlock();crossfade(volume,.35);}else if(ctx){crossfade(0,.2);if(beatTimer){clearInterval(beatTimer);beatTimer=null;}}
 try{localStorage.setItem('asterion_music_enabled',enabled?'1':'0');}catch{}
}
function setVolume(value){volume=clamp(Number(value)/100,0,3);if(ctx&&enabled)crossfade(volume,.25);try{localStorage.setItem('asterion_music_volume',String(Math.round(volume*100)));}catch{}}
function setMode(mode){setPhase(mode==='menu'?'menu':mode==='game'?'drop':'menu');}
function setTheme(next){if(!Object.prototype.hasOwnProperty.call(THEME_PROFILES,next))return;theme=next;if(ctx&&enabled){crossfade(volume,.25);nextStep=ctx.currentTime+.04;}}
let sfxEnabled=true;
function playUiSound(kind='tap'){
 if(!sfxEnabled||!boot())return;
 if(ctx.state==='suspended')ctx.resume().catch(()=>{});
 const at=ctx.currentTime+.006;
 const soundGain=ctx.createGain();soundGain.gain.value=.72;soundGain.connect(master);
 const osc=(freq,endFreq,duration,wave,peak,offset=0)=>{
  const o=ctx.createOscillator(),g=ctx.createGain();o.type=wave==='sine'?(THEME_PROFILES[theme]||THEME_PROFILES.standard).wave:wave;o.frequency.setValueAtTime(freq,at+offset);
  if(endFreq!==freq)o.frequency.exponentialRampToValueAtTime(Math.max(1,endFreq),at+offset+duration);
  g.gain.setValueAtTime(.0001,at+offset);g.gain.linearRampToValueAtTime(peak,at+offset+.012);g.gain.exponentialRampToValueAtTime(.0001,at+offset+duration);
  o.connect(g);g.connect(soundGain);o.start(at+offset);o.stop(at+offset+duration+.02);
 };
 if(kind==='play'){
  // A soft, rising water-like pluck and airy shimmer.
  osc(420,980,.42,'sine',.11);osc(630,1240,.34,'sine',.055,.045);osc(180,420,.48,'triangle',.07,.015);
  noiseHit(at+.015,.19,.018,1800);
 }else if(kind==='open'){
  osc(360,720,.24,'sine',.075);osc(540,920,.22,'sine',.035,.055);
 }else if(kind==='confirm'){
  osc(520,780,.16,'sine',.07);osc(780,1040,.2,'sine',.055,.09);
 }else if(kind==='purchase'){
  osc(430,860,.18,'triangle',.07);osc(650,1300,.3,'sine',.07,.1);osc(980,1480,.24,'sine',.035,.18);
 }else if(kind==='touch'){
  // Quiet, glassy star-sigil chime on touch-down; intentionally softer than UI clicks.
  osc(1180,1680,.095,'sine',.018);osc(1760,2240,.12,'sine',.009,.018);
 }else{
  osc(560,720,.105,'sine',.045);
 }
 setTimeout(()=>{try{soundGain.disconnect();}catch{}},900);
}
function setSfxEnabled(value){sfxEnabled=!!value;try{localStorage.setItem('asterion_sfx_enabled',sfxEnabled?'1':'0');}catch{}}
const sfxCooldowns={food:110,boost:180,collision:350,reward:500,booster:240,eject:100,split:140};
const lastSfxAt=Object.create(null);
function playGameSound(kind='food'){
 if(!sfxEnabled||!boot())return;
 const cooldown=sfxCooldowns[kind]??180,stamp=performance.now();
 if(stamp-(lastSfxAt[kind]||0)<cooldown)return;
 lastSfxAt[kind]=stamp;
 if(ctx.state==='suspended')ctx.resume().catch(()=>{});
 const at=ctx.currentTime+.004,bus=ctx.createGain();bus.gain.value=.72;bus.connect(master);
 const voice=(freq,endFreq,duration,wave='sine',peak=.07,offset=0)=>{
  const o=ctx.createOscillator(),g=ctx.createGain();o.type=wave;o.frequency.setValueAtTime(freq,at+offset);
  if(endFreq!==freq)o.frequency.exponentialRampToValueAtTime(Math.max(1,endFreq),at+offset+duration);
  g.gain.setValueAtTime(.0001,at+offset);g.gain.linearRampToValueAtTime(peak,at+offset+.008);
  g.gain.exponentialRampToValueAtTime(.0001,at+offset+duration);o.connect(g);g.connect(bus);
  o.start(at+offset);o.stop(at+offset+duration+.015);
 };
 const hiss=(duration=.08,peak=.025,highpass=1200,offset=0)=>{
  const source=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),gain=ctx.createGain();
  source.buffer=noiseBuffer;filter.type='highpass';filter.frequency.value=highpass;
  gain.gain.setValueAtTime(peak,at+offset);gain.gain.exponentialRampToValueAtTime(.0001,at+offset+duration);
  source.connect(filter);filter.connect(gain);gain.connect(bus);source.start(at+offset);source.stop(at+offset+duration+.01);
 };
 if(kind==='food'){
  voice(520,920,.105,'sine',.075);voice(840,1260,.12,'sine',.045,.045);
 }else if(kind==='boost'){
  voice(150,520,.24,'sawtooth',.065);hiss(.16,.025,1350);
 }else if(kind==='collision'){
  voice(118,42,.24,'triangle',.13);hiss(.14,.045,220);
 }else if(kind==='reward'){
  [523,659,784,1046].forEach((freq,index)=>voice(freq,freq*1.08,.2,'sine',.075,index*.075));
 }else if(kind==='booster'){
  [440,660,880].forEach((freq,index)=>voice(freq,freq*1.12,.16,'square',.055,index*.065));hiss(.12,.018,2200);
 }else if(kind==='eject'){
  voice(300,125,.105,'triangle',.06);hiss(.07,.018,1800);
 }else if(kind==='split'){
  voice(260,620,.13,'square',.055);voice(620,300,.15,'triangle',.045,.065);
 }
 setTimeout(()=>{try{bus.disconnect();}catch{}},900);
}
function status(){return {phase,track:'PIXEL COSMOS',genre:'8/16-BIT ARCADE CHIPTUNE',bpm:Math.round(MODES[phase].bpm*motionTempo),enabled,volume:Math.round(volume*100),unlocked,phaseElapsed:Math.max(0,performance.now()-phaseStartedAt)};}
try{enabled=localStorage.getItem('asterion_music_enabled')!=='0';const saved=Number(localStorage.getItem('asterion_music_volume'));if(Number.isFinite(saved)&&saved>=0&&saved<=300){volume=(saved===32?100:saved)/100;if(saved===32)localStorage.setItem('asterion_music_volume','100');}}catch{}
try{sfxEnabled=localStorage.getItem('asterion_sfx_enabled')!=='0';}catch{}
window.AsterionMusic={unlock,setMode,setPhase,setEnabled,setVolume,setMotion,setSfxEnabled,setTheme,playUiSound,playGameSound,status};
document.addEventListener('pointerdown',unlock,{passive:true});document.addEventListener('keydown',unlock);
document.addEventListener('visibilitychange',()=>{if(document.hidden){if(ctx&&ctx.state==='running')ctx.suspend().catch(()=>{});}else if(enabled&&unlocked){ctx?.resume().catch(()=>{});nextStep=(ctx?.currentTime||0)+.04;if(!beatTimer)beatTimer=setInterval(tick,25);}});
})();
/* ASTERION original neurofunk / jump-up soundtrack. One continuous composition with menu intro, build-up, countdown and drop. */
(()=>{'use strict';
const AudioCtx=window.AudioContext||window.webkitAudioContext;
const MENU=[
 {name:'BLACK ORBIT',bpm:174,root:36,scale:[0,3,5,7,10],bass:[0,0,3,0,5,3,0,7,0,10,7,5,3,0,2,0]},
 {name:'ION PRESSURE',bpm:174,root:34,scale:[0,2,5,7,9],bass:[0,0,5,2,0,7,5,2,9,7,5,2,0,5,2,0]},
 {name:'VOID SIGNAL',bpm:174,root:38,scale:[0,3,5,8,10],bass:[0,3,0,5,8,5,3,0,10,8,5,3,0,5,3,0]}
];
const ARENA=[
 {name:'BLACK ORBIT',bpm:174,root:36,scale:[0,3,5,7,10],bass:[0,0,3,0,5,3,0,7,0,10,7,5,3,0,2,0]},
 {name:'ION PRESSURE',bpm:174,root:34,scale:[0,2,5,7,9],bass:[0,0,5,2,0,7,5,2,9,7,5,2,0,5,2,0]},
 {name:'VOID SIGNAL',bpm:174,root:38,scale:[0,3,5,8,10],bass:[0,3,0,5,8,5,3,0,10,8,5,3,0,5,3,0]}
];
let ctx=null,master=null,musicGain=null,enabled=true,volume=.34,phase='menu',trackIndex=-1,step=0,nextAt=0,timer=null,barCount=0,unlocked=false,noiseBuffer=null,distortion=null,phaseStartedAt=0;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function boot(){
 if(ctx)return true;if(!AudioCtx)return false;
 ctx=new AudioCtx();master=ctx.createGain();musicGain=ctx.createGain();distortion=ctx.createWaveShaper();
 const curve=new Float32Array(2048);for(let i=0;i<curve.length;i++){const x=i*2/curve.length-1;curve[i]=Math.tanh(x*2.2);}
 distortion.curve=curve;distortion.oversample='2x';
 musicGain.gain.value=0;master.gain.value=.82;musicGain.connect(distortion);distortion.connect(master);master.connect(ctx.destination);
 const length=ctx.sampleRate;noiseBuffer=ctx.createBuffer(1,length,ctx.sampleRate);const data=noiseBuffer.getChannelData(0);for(let i=0;i<length;i++)data[i]=Math.random()*2-1;
 return true;
}
function tone(freq,at,duration,wave='sine',gain=.04,cutoff=1200){
 if(!ctx)return;const osc=ctx.createOscillator(),filter=ctx.createBiquadFilter(),amp=ctx.createGain();
 osc.type=wave;osc.frequency.setValueAtTime(Math.max(20,freq),at);filter.type='lowpass';filter.frequency.setValueAtTime(cutoff,at);
 amp.gain.setValueAtTime(.0001,at);amp.gain.exponentialRampToValueAtTime(Math.max(.0002,gain),at+.008);amp.gain.exponentialRampToValueAtTime(.0001,at+duration);
 osc.connect(filter);filter.connect(amp);amp.connect(musicGain);osc.start(at);osc.stop(at+duration+.02);
}
function kick(at,level=1){
 const o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.setValueAtTime(145,at);o.frequency.exponentialRampToValueAtTime(43,at+.16);
 g.gain.setValueAtTime(.0001,at);g.gain.exponentialRampToValueAtTime(.5*level,at+.004);g.gain.exponentialRampToValueAtTime(.0001,at+.2);o.connect(g);g.connect(musicGain);o.start(at);o.stop(at+.22);
}
function noise(at,duration,level,highpass=5000,decay=true){
 const src=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),g=ctx.createGain();src.buffer=noiseBuffer;filter.type='highpass';filter.frequency.setValueAtTime(highpass,at);
 g.gain.setValueAtTime(level,at);if(decay)g.gain.exponentialRampToValueAtTime(.0001,at+duration);
 src.connect(filter);filter.connect(g);g.connect(musicGain);src.start(at);src.stop(at+duration);
}
function snare(at,level=1){noise(at,.16,.2*level,1150);tone(185,at,.105,'triangle',.045*level,650);}
function bass(at,n,energy=1){
 const t=current(),degree=t.bass[n%16],freq=34*Math.pow(2,(t.root-36+degree)/12);
 const o=ctx.createOscillator(),sub=ctx.createOscillator(),filter=ctx.createBiquadFilter(),amp=ctx.createGain(),subAmp=ctx.createGain();
 o.type='sawtooth';o.frequency.setValueAtTime(freq,at);o.detune.setValueAtTime(-7,at);
 filter.type='lowpass';filter.Q.setValueAtTime(8+energy*5,at);filter.frequency.setValueAtTime(180+energy*100,at);filter.frequency.exponentialRampToValueAtTime(900+energy*1500,at+.045);filter.frequency.exponentialRampToValueAtTime(130+energy*130,at+.19);
 amp.gain.setValueAtTime(.0001,at);amp.gain.exponentialRampToValueAtTime(.19*energy,at+.008);amp.gain.exponentialRampToValueAtTime(.0001,at+.23);
 sub.type='sine';sub.frequency.setValueAtTime(freq*.5,at);subAmp.gain.setValueAtTime(.0001,at);subAmp.gain.exponentialRampToValueAtTime(.18*energy,at+.012);subAmp.gain.exponentialRampToValueAtTime(.0001,at+.24);
 o.connect(filter);filter.connect(amp);amp.connect(musicGain);sub.connect(subAmp);subAmp.connect(musicGain);o.start(at);sub.start(at);o.stop(at+.25);sub.stop(at+.26);
}
function riser(at,n){
 const src=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),g=ctx.createGain(),duration=60/current().bpm/4;
 src.buffer=noiseBuffer;filter.type='bandpass';filter.frequency.setValueAtTime(500+n*240,at);filter.frequency.exponentialRampToValueAtTime(9000,at+duration);filter.Q.value=.7;
 g.gain.setValueAtTime(.0001,at);g.gain.linearRampToValueAtTime(.035+n*.002,at+duration*.8);g.gain.exponentialRampToValueAtTime(.0001,at+duration);
 src.connect(filter);filter.connect(g);g.connect(musicGain);src.start(at);src.stop(at+duration+.01);
}
function current(){return (phase==='menu'?MENU:ARENA)[Math.max(0,trackIndex)]||MENU[0];}
function crossfade(target=volume,duration=1.4){if(!ctx||!musicGain)return;const now=ctx.currentTime;musicGain.gain.cancelScheduledValues(now);musicGain.gain.setValueAtTime(musicGain.gain.value,now);musicGain.gain.linearRampToValueAtTime(enabled?target:0,now+duration);}
function setPhase(next){
 if(!['menu','build','countdown','drop'].includes(next))return;
 const wasMenu=phase==='menu';phase=next;phaseStartedAt=performance.now();
 if(trackIndex<0||(!wasMenu&&next==='menu'))trackIndex=Math.floor(Math.random()*MENU.length);
 step=0;barCount=0;
 if(ctx&&enabled){crossfade(next==='menu'?volume:Math.min(1,volume*1.12),next==='countdown'?.35:next==='drop'?.22:1.1);nextAt=ctx.currentTime+.045;if(!timer)timer=setInterval(tick,20);}
}
function setMode(mode){setPhase(mode==='menu'?'menu':mode==='game'?'drop':'menu');}
function nextTheme(){trackIndex=(trackIndex+1)%MENU.length;step=0;barCount=0;}
function schedule(at){
 const t=current(),n=step%16,bar=barCount;
 if(phase==='menu'){
  if(n===0||n===8)kick(at,.42);
  if(n===4||n===12)snare(at,.24);
  if(n===2||n===6||n===10||n===14)noise(at,.035,.018,7600);
  if(n===0||n===8)tone(55*Math.pow(2,(t.root-36)/12),at,.8,'sine',.035,190);
  if(n===3||n===11)tone(220*Math.pow(2,t.scale[(bar+n)%t.scale.length]/12),at,.24,'triangle',.012,1200);
  if(n===6||n===14)bass(at,n,.25);
 }else if(phase==='build'){
  // Long-form preparation: the groove gains layers over successive bars.
  const intensity=Math.min(1,0.28+bar*.085);
  if(n===0||n===8)kick(at,.34+intensity*.42);
  if(n===4||n===12)snare(at,.22+intensity*.42);
  if(n%2===0)noise(at,.035,.012+intensity*.025,7200);
  if(bar>=1&&n%4===0)bass(at,n,.22+intensity*.48);
  if(bar>=2&&(n===2||n===6||n===10||n===14))noise(at,.045,.018+intensity*.025,5200);
  if(bar>=3&&(n===7||n===15))snare(at,.25+intensity*.42);
  if(bar>=4&&(n===0||n===8))tone(110*Math.pow(2,t.scale[(Math.floor(bar/2)+trackIndex)%t.scale.length]/12),at,.48,'triangle',.018+intensity*.018,900);
  if(bar>=5&&n%4===2)riser(at,n);
  if(bar>=6&&n%2===1)noise(at,.025,.018+intensity*.025,8500);
  if(n===15)riser(at,n);
 }else if(phase==='countdown'){
  if(n===0||n===8)kick(at,.9);
  if(n===4||n===12)snare(at,.72);
  if(n%2===0)noise(at,.026,.035,7200);
  if(n%4===0)bass(at,n,.7);
  if(n>=8)snare(at,.28+n*.018);
  if(n>=4)riser(at,n);
  if(n===15)noise(at,.18,.12,2500,false);
 }else{
  const kicks=[0,3,7,10,14],snares=[4,12];
  if(kicks.includes(n))kick(at,n===0?1:.82);
  if(snares.includes(n))snare(at,1);
  if(n%2===0)noise(at,.035,n%4===0?.055:.032,6400);
  if(n===3||n===11||n===15)noise(at,.022,.035,8800);
  if([0,3,6,7,10,13,14].includes(n))bass(at,n,n===0?1:.9);
  if(n===2||n===10)tone(110*Math.pow(2,t.scale[(Math.floor(step/8)+trackIndex)%t.scale.length]/12),at,.1,'square',.025,1700);
  if(n===15&&bar%4===3)riser(at,n);
 }
 step++;if(step%16===0){barCount++;if(phase==='menu'&&barCount>=16){nextTheme();}else if(phase==='drop'&&barCount>=32){nextTheme();}}
}
function tick(){
 if(!ctx||!enabled||ctx.state!=='running')return;
 const lookAhead=.12;while(nextAt<ctx.currentTime+lookAhead){schedule(nextAt);nextAt+=60/current().bpm/4;}
}
function unlock(){
 if(!boot())return false;
 if(ctx.state==='suspended')ctx.resume().catch(()=>{});
 unlocked=true;
 if(enabled){if(trackIndex<0)trackIndex=Math.floor(Math.random()*MENU.length);crossfade();nextAt=Math.max(nextAt,ctx.currentTime+.05);if(!timer)timer=setInterval(tick,20);}
 return true;
}
function setEnabled(value){
 enabled=!!value;if(enabled){unlock();crossfade();if(!timer)timer=setInterval(tick,20);}else if(ctx){crossfade(0,.18);if(timer){clearInterval(timer);timer=null;}}
 try{localStorage.setItem('asterion_music_enabled',enabled?'1':'0');}catch{}
}
function setVolume(value){volume=clamp(Number(value)/100,0,1);if(ctx&&enabled)crossfade(volume,.2);try{localStorage.setItem('asterion_music_volume',String(Math.round(volume*100)));}catch{}}
function status(){return {phase,track:trackIndex<0?'—':current().name,genre:'NEUROFUNK / JUMP UP',bpm:174,enabled,volume:Math.round(volume*100),unlocked,phaseElapsed:Math.max(0,performance.now()-phaseStartedAt)};}
try{enabled=localStorage.getItem('asterion_music_enabled')!=='0';const saved=Number(localStorage.getItem('asterion_music_volume'));if(Number.isFinite(saved)&&saved>=0&&saved<=100)volume=saved/100;}catch{}
window.AsterionMusic={unlock,setMode,setPhase,setEnabled,setVolume,status};
document.addEventListener('pointerdown',unlock,{passive:true});document.addEventListener('keydown',unlock);
document.addEventListener('visibilitychange',()=>{if(document.hidden){if(ctx&&ctx.state==='running')ctx.suspend().catch(()=>{});}else if(enabled&&unlocked){ctx?.resume().catch(()=>{});nextAt=(ctx?.currentTime||0)+.06;if(!timer)timer=setInterval(tick,20);}});
})();
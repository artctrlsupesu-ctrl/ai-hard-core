/* ASTERION original procedural soundtrack: 3 ambient menu themes + 6 DnB arena sets. */
(()=>{'use strict';
const AudioCtx=window.AudioContext||window.webkitAudioContext;
const MENU=[
 {name:'Nebula Drift',bpm:88,root:43,scale:[0,3,7,10],kind:'ambient'},
 {name:'Quiet Orbit',bpm:92,root:46,scale:[0,2,7,9],kind:'ambient'},
 {name:'Starlight',bpm:96,root:41,scale:[0,4,7,11],kind:'ambient'}
];
const ARENA=[
 {name:'Ion Rush',bpm:174,root:38,scale:[0,3,5,7,10],kick:[0,7,10],snare:[4,12],hat:2},
 {name:'Neon Velocity',bpm:172,root:41,scale:[0,2,5,7,9],kick:[0,6,10,14],snare:[4,12],hat:1},
 {name:'Void Runner',bpm:176,root:36,scale:[0,3,5,8,10],kick:[0,5,10],snare:[4,12],hat:2},
 {name:'Gravity Break',bpm:170,root:43,scale:[0,2,3,7,9],kick:[0,7,10,14],snare:[4,12],hat:1},
 {name:'Hyperdrive',bpm:178,root:39,scale:[0,3,5,7,10],kick:[0,6,10],snare:[4,12],hat:2},
 {name:'Supernova',bpm:174,root:34,scale:[0,2,5,7,10],kick:[0,5,10,13],snare:[4,12],hat:1}
];
let ctx=null,master=null,musicGain=null,enabled=true,volume=.32,mode='menu',trackIndex=-1,step=0,nextAt=0,timer=null,barCount=0,fadeTimer=null,unlocked=false;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function boot(){
 if(ctx)return true;if(!AudioCtx)return false;
 ctx=new AudioCtx();master=ctx.createGain();musicGain=ctx.createGain();
 musicGain.gain.value=0;master.gain.value=1;musicGain.connect(master);master.connect(ctx.destination);
 return true;
}
function tone(freq,at,duration,wave='sine',gain=.05,filter=900){
 if(!ctx||!musicGain)return;
 const osc=ctx.createOscillator(),amp=ctx.createGain(),lp=ctx.createBiquadFilter();
 osc.type=wave;osc.frequency.setValueAtTime(Math.max(20,freq),at);
 lp.type='lowpass';lp.frequency.setValueAtTime(filter,at);
 amp.gain.setValueAtTime(.0001,at);amp.gain.exponentialRampToValueAtTime(Math.max(.0002,gain),at+.012);
 amp.gain.exponentialRampToValueAtTime(.0001,at+duration);
 osc.connect(lp);lp.connect(amp);amp.connect(musicGain);osc.start(at);osc.stop(at+duration+.025);
}
function kick(at,level=1){
 if(!ctx)return;const o=ctx.createOscillator(),g=ctx.createGain();
 o.type='sine';o.frequency.setValueAtTime(120,at);o.frequency.exponentialRampToValueAtTime(42,at+.14);
 g.gain.setValueAtTime(.0001,at);g.gain.exponentialRampToValueAtTime(.42*level,at+.006);g.gain.exponentialRampToValueAtTime(.0001,at+.19);
 o.connect(g);g.connect(musicGain);o.start(at);o.stop(at+.21);
}
function noise(at,duration,level,highpass){
 if(!ctx)return;const size=Math.max(1,Math.floor(ctx.sampleRate*duration)),buffer=ctx.createBuffer(1,size,ctx.sampleRate),data=buffer.getChannelData(0);
 for(let i=0;i<size;i++)data[i]=(Math.random()*2-1)*(1-i/size);
 const src=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),g=ctx.createGain();
 src.buffer=buffer;filter.type='highpass';filter.frequency.value=highpass;
 g.gain.setValueAtTime(level,at);g.gain.exponentialRampToValueAtTime(.0001,at+duration);
 src.connect(filter);filter.connect(g);g.connect(musicGain);src.start(at);src.stop(at+duration);
}
function current(){return (mode==='menu'?MENU:ARENA)[trackIndex]||MENU[0];}
function setMode(next){
 if(next!=='menu'&&next!=='game')return;
 if(mode===next&&trackIndex>=0)return;
 mode=next;trackIndex=Math.floor(Math.random()*(mode==='menu'?MENU:ARENA).length);step=0;barCount=0;
 if(ctx&&enabled){crossfade();nextAt=ctx.currentTime+.08;}
}
function crossfade(){
 if(!ctx||!musicGain)return;
 const now=ctx.currentTime;musicGain.gain.cancelScheduledValues(now);musicGain.gain.setValueAtTime(musicGain.gain.value,now);
 musicGain.gain.linearRampToValueAtTime(enabled?volume:0,now+2.8);
}
function chooseNextTrack(){
 const list=mode==='menu'?MENU:ARENA;let next=Math.floor(Math.random()*list.length);
 if(list.length>1&&next===trackIndex)next=(next+1+Math.floor(Math.random()*(list.length-1)))%list.length;
 trackIndex=next;step=0;barCount=0;crossfade();
}
function schedule(at){
 const t=current(),n=step%16;
 if(mode==='game'){
  if(t.kick.includes(n))kick(at,n===0?1:.78);
  if(t.snare.includes(n)){noise(at,.19,.19,1100);tone(175,at,.1,'triangle',.055,500);}
  if(n%t.hat===0)noise(at,.035,n%4===0?.045:.023,6500);
  if(n===3||n===11)noise(at,.025,.025,8500);
  if(n%2===0){const ix=(Math.floor(step/2)+Math.floor(step/16))%t.scale.length;const note=t.root+t.scale[ix];tone(55*Math.pow(2,(note-36)/12),at,.16,'sawtooth',.045,240);}
  if(n===0||n===8){const ix=(Math.floor(step/8)+trackIndex)%t.scale.length;tone(110*Math.pow(2,t.scale[ix]/12),at,.22,'triangle',.025,650);}
 }else{
  if(n===0||n===8){const chord=[0,2,4].map(i=>t.root+12+t.scale[(i+Math.floor(step/32))%t.scale.length]);for(const note of chord)tone(55*Math.pow(2,(note-36)/12),at,1.65,'sine',.018,420);}
  if(n===4||n===12)tone(220*Math.pow(2,t.scale[(Math.floor(step/4)+1)%t.scale.length]/12),at,.65,'triangle',.018,850);
  if(n===2||n===6||n===10||n===14)tone(880*Math.pow(2,t.scale[(Math.floor(step/2)+trackIndex)%t.scale.length]/12),at,.12,'sine',.009,2400);
 }
 step++;if(step%16===0){barCount++;if(barCount>=(mode==='menu'?12:16))chooseNextTrack();}
}
function tick(){
 if(!ctx||!enabled||ctx.state!=='running')return;
 const lookAhead=.14;
 while(nextAt<ctx.currentTime+lookAhead){schedule(nextAt);nextAt+=60/current().bpm/4;}
}
function unlock(){
 if(!boot())return false;
 if(ctx.state==='suspended')ctx.resume().catch(()=>{});
 unlocked=true;
 if(enabled){if(trackIndex<0)setMode(mode);crossfade();nextAt=Math.max(nextAt,ctx.currentTime+.05);if(!timer)timer=setInterval(tick,25);}
 return true;
}
function setEnabled(value){
 enabled=!!value;
 if(enabled){unlock();crossfade();if(!timer)timer=setInterval(tick,25);}
 else if(ctx){crossfade();if(timer){clearInterval(timer);timer=null;}}
 try{localStorage.setItem('asterion_music_enabled',enabled?'1':'0');}catch{}
}
function setVolume(value){
 volume=clamp(Number(value)/100,0,1);
 if(ctx&&enabled)crossfade();
 try{localStorage.setItem('asterion_music_volume',String(Math.round(volume*100)));}catch{}
}
function status(){return {mode,track:trackIndex<0?'—':current().name,enabled,volume:Math.round(volume*100),unlocked};}
try{enabled=localStorage.getItem('asterion_music_enabled')!=='0';const saved=Number(localStorage.getItem('asterion_music_volume'));if(Number.isFinite(saved)&&saved>=0&&saved<=100)volume=saved/100;}catch{}
window.AsterionMusic={unlock,setMode,setEnabled,setVolume,status};
document.addEventListener('pointerdown',unlock,{passive:true});
document.addEventListener('keydown',unlock);
document.addEventListener('visibilitychange',()=>{if(document.hidden){if(ctx&&ctx.state==='running')ctx.suspend().catch(()=>{});}else if(enabled&&unlocked){ctx?.resume().catch(()=>{});nextAt=(ctx?.currentTime||0)+.06;if(!timer)timer=setInterval(tick,25);}});
})();

(function(root){
'use strict';
const BASE_MASS=32;
const PELLET_MASS=1.2;
const MIN_SPLIT_MASS=24;
const MAX_CELLS=16;
const MERGE_DELAY_MS=9000;
function massDecayRate(mass){
 const value=Math.max(BASE_MASS,Number(mass)||BASE_MASS);
 if(value<=BASE_MASS)return 0;
 if(value<500)return Math.pow(value/500,1.3);
 if(value<1000)return Math.pow(value/500,2);
 if(value<10000)return 4*Math.pow(value/1000,Math.log(12.5)/Math.log(10));
 return 50*Math.pow(value/10000,1.1);
}
function decayMass(mass,seconds){
 const value=Math.max(BASE_MASS,Number(mass)||BASE_MASS);
 const elapsed=Math.max(0,Number(seconds)||0);
 return Math.max(BASE_MASS,value-massDecayRate(value)*elapsed);
}
function radiusForMass(mass){return Math.max(8,Math.sqrt(Math.max(1,Number(mass)||1))*5.2);}
function pelletGain(multiplier=1){return PELLET_MASS*Math.max(1,Number(multiplier)||1);}
function splitMass(mass,count=2){
 const n=Math.max(2,Math.min(MAX_CELLS,Math.floor(count)||2));
 const value=Math.max(0,Number(mass)||0);
 if(value<MIN_SPLIT_MASS)return null;
 return Array(n).fill(value/n);
}
function burstMass(mass,pieces=4){
 const value=Math.max(0,Number(mass)||0);
 const n=Math.max(2,Math.min(4,Math.floor(pieces)||4));
 if(value/n<8)return null;
 return Array(n).fill(value/n);
}
function canEat(attackerMass,victimMass){return Number(attackerMass)>=Number(victimMass)*1.18;}
function speedForMass(mass,boost=false){
 const base=2.8/(1+Math.sqrt(Math.max(1,mass))/26);
 return base*(boost?1.45:1);
}
function mergeReady(a,b,now){return (a.mergeAt||0)<=now&&(b.mergeAt||0)<=now;}
root.VoidMechanics=Object.freeze({BASE_MASS,PELLET_MASS,MIN_SPLIT_MASS,MAX_CELLS,MERGE_DELAY_MS,radiusForMass,pelletGain,massDecayRate,decayMass,splitMass,burstMass,canEat,speedForMass,mergeReady});
})(typeof globalThis!=='undefined'?globalThis:window);

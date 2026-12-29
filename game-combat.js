import { getMassResonanceProfile } from "./game-heroes.js";
// ASTERION elemental combat: server-authoritative, capped status effects.
export const COMBAT_CONFIG = Object.freeze({
  physical:{cooldownMs:4200,range:118,damage:0.035,knockback:210},
  sword:{cooldownMs:900,range:104,damage:0.026,knockback:92,guardMultiplier:0.22},
  arcane:{cooldownMs:5600,range:158,damage:0.045,knockback:70},
  poison:{cooldownMs:9000,range:142,durationMs:4200,tickMs:700,tickDamage:0.006},
  fire:{cooldownMs:8500,range:132,durationMs:3000,tickMs:600,tickDamage:0.009},
  frost:{cooldownMs:9500,range:138,durationMs:2600,slowMultiplier:0.58},
  warp:{cooldownMs:18000,range:124,windupMs:1200,damage:0.085,slowMultiplier:0.35}
});
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
export const HERO_COMBAT_TUNING=Object.freeze({
  colossus:{physical:1.12,arcane:.88,receivedStatus:.88,receivedDamage:.88},
  lightning:{physical:.94,arcane:1.1,receivedStatus:.96,receivedDamage:1.04},
  devourer:{poison:1.16,fire:.92,receivedStatus:1,receivedDamage:.98},
  catastrophe:{physical:1.04,fire:1.16,receivedStatus:.96,receivedDamage:1.03},
  chronomancer:{physical:.9,frost:1.16,warp:1.08,receivedStatus:.92,receivedDamage:.96}
});
export function applyCombatAttack(attacker,target,type,now=Date.now(),direction={x:1,y:0}) {
  const baseConfig=COMBAT_CONFIG[type];
  if(!baseConfig||!attacker||!target||attacker.id===target.id||target.eliminated===true||Number(target.shield_until)>now)return null;
  const requiredHero={poison:"devourer",fire:"catastrophe",frost:"chronomancer"}[type];
  if(requiredHero&&String(attacker.hero_id||"colossus")!==requiredHero)return null;
  const attackerTuning=HERO_COMBAT_TUNING[String(attacker.hero_id||"colossus")]||{};
  const targetTuning=HERO_COMBAT_TUNING[String(target.hero_id||"colossus")]||{};
  const config={...baseConfig};
  const power=clamp(Number(attackerTuning[type])||1,.85,1.18);
  if(Number.isFinite(config.damage))config.damage*=power;
  if(Number.isFinite(config.tickDamage))config.tickDamage*=power;
  if(Number.isFinite(config.durationMs))config.durationMs=Math.round(config.durationMs*clamp(Number(targetTuning.receivedStatus)||1,.85,1.05));
  const cooldowns=attacker.combat_cooldowns&&typeof attacker.combat_cooldowns==="object"?{...attacker.combat_cooldowns}:{};
  if(Number(cooldowns[type])>now)return null;
  const dx=Number(target.x)-Number(attacker.x),dy=Number(target.y)-Number(attacker.y),distance=Math.hypot(dx,dy);
  if(!Number.isFinite(distance)||distance>config.range||distance<1)return null;
  const nx=dx/distance,ny=dy/distance,aimX=Number(direction.x)||0,aimY=Number(direction.y)||0;
  const aimLength=Math.hypot(aimX,aimY)||1;
  if((nx*aimX/aimLength+ny*aimY/aimLength)<0.05)return null;
  const cell=Array.isArray(target.cells)?target.cells.reduce((a,b)=>!a||Number(b.mass)>Number(a.mass)?b:a,null):null;
  if(type==="physical"||type==="arcane"||type==="sword"){
    if(cell){const massResonance=getMassResonanceProfile(target.mass,target.hero_id);const guardActive=Number(target.mass_guard_until)>now;const facingX=Number(target.combat_guard_x)||0,facingY=Number(target.combat_guard_y)||0,guardLength=Math.hypot(facingX,facingY)||1;const guarding=Number(target.combat_guard_until)>now&&(nx*facingX/guardLength+ny*facingY/guardLength)<-.15;const guardFactor=guarding?(type==="sword"?.16:.42):1;const receivedDamage=clamp((Number(targetTuning.receivedDamage)||1)*massResonance.damageMultiplier*(guardActive?.78:1)*guardFactor,.08,1.2);const loss=Math.min(Math.max(.25,Number(cell.mass)*config.damage*receivedDamage),Math.max(0,Number(cell.mass)-2));cell.mass-=loss;for(const c of target.cells){c.vx=(Number(c.vx)||0)+nx*config.knockback*(guarding?.22:1);c.vy=(Number(c.vy)||0)+ny*config.knockback*(guarding?.22:1);}target.mass=Math.max(2,(Number(target.mass)||2)-loss);if(guarding)target.last_guard_block_at=now;}
  }else{
    const statuses=target.combat_statuses&&typeof target.combat_statuses==="object"?{...target.combat_statuses}:{};
    if((type==="poison"&&statuses.burn)||(type==="fire"&&statuses.poison)||
      (type==="frost"&&statuses.warp)||(type==="warp"&&statuses.chill))return null;
    if(type==="poison")statuses.poison={until:now+config.durationMs,nextTick:now+config.tickMs,damage:config.tickDamage};
    if(type==="fire")statuses.burn={until:now+config.durationMs,nextTick:now+config.tickMs,damage:config.tickDamage};
    if(type==="frost")statuses.chill={until:now+config.durationMs,slow:config.slowMultiplier};
    if(type==="warp")statuses.warp={until:now+config.windupMs,damage:config.damage,slow:config.slowMultiplier,started:now,startX:Number(target.x)||0,startY:Number(target.y)||0};
    target.combat_statuses=statuses;
  }
  cooldowns[type]=now+config.cooldownMs;attacker.combat_cooldowns=cooldowns;
  return {type,attacker_id:attacker.id,target_id:target.id,x:Number(target.x),y:Number(target.y),status:type==="poison"?"poison":type==="fire"?"burn":type==="frost"?"chill":type==="warp"?"warp":null};
}
export function tickCombatStatuses(player,deltaSeconds,now=Date.now()) {
  const statuses=player?.combat_statuses&&typeof player.combat_statuses==="object"?{...player.combat_statuses}:null;
  if(!statuses)return {changed:false,events:[],slowMultiplier:1};
  let changed=false,events=[],slowMultiplier=1;
  for(const key of ["poison","burn"]){const effect=statuses[key];if(!effect)continue;
    if(now>=Number(effect.until)){delete statuses[key];changed=true;continue;}
    if(now>=Number(effect.nextTick)){const cell=Array.isArray(player.cells)?player.cells.reduce((a,b)=>!a||Number(b.mass)>Number(a.mass)?b:a,null):null;
      if(cell){const resilience=getMassResonanceProfile(player.mass,player.hero_id).damageMultiplier*(Number(player.mass_guard_until)>now ? .78 : 1);const loss=Math.min(Math.max(0.25,Number(cell.mass)*Number(effect.damage||0)*resilience),Math.max(0,Number(cell.mass)-2));cell.mass-=loss;player.mass=Math.max(2,(Number(player.mass)||2)-loss);events.push({type:key,loss});}
      effect.nextTick=now+ (key==="poison"?COMBAT_CONFIG.poison.tickMs:COMBAT_CONFIG.fire.tickMs);changed=true;
    }
  }
  for(const key of ["chill","warp"]){const effect=statuses[key];if(!effect)continue;
    if(key==="warp"&&Math.hypot((Number(player.x)||0)-(Number(effect.startX)||0),(Number(player.y)||0)-(Number(effect.startY)||0))>42){
      delete statuses.warp;changed=true;events.push({type:"warp_escape"});continue;
    }
    if(now>=Number(effect.until)){
      if(key==="warp"){const cell=Array.isArray(player.cells)?player.cells.reduce((a,b)=>!a||Number(b.mass)>Number(a.mass)?b:a,null):null;
        if(cell){const resilience=getMassResonanceProfile(player.mass,player.hero_id).damageMultiplier*(Number(player.mass_guard_until)>now ? .78 : 1);const loss=Math.min(Number(cell.mass)*Number(effect.damage||0)*resilience,Math.max(0,Number(cell.mass)-2));cell.mass-=loss;player.mass=Math.max(2,(Number(player.mass)||2)-loss);events.push({type:"warp_consume",loss});}}
      delete statuses[key];changed=true;
    }else slowMultiplier=Math.min(slowMultiplier,clamp(Number(effect.slow)||1,.3,1));
  }
  player.combat_statuses=statuses;
  return {changed,events,slowMultiplier};
}

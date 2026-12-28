// ASTERION cosmic hybrid heroes. Server-safe, deterministic and capped.
export const HERO_ATTRIBUTES = Object.freeze(["core", "flow", "synapse"]);
const freeze = value => Object.freeze(value);
export const HEROES = freeze({
  colossus: freeze({id:"colossus",name:"КОЛОС",role:"Танк / захисник",primary:"core",secondary:"synapse",attributes:freeze({core:90,flow:35,synapse:65}),passive:"Незламність",visual:freeze({aura:"#ffb347",trail:"#ff6548"}),mods:freeze({health:1.8,shield:1.2,speed:.85,dashDuration:.85,impulse:1.08,cooldown:1})}),
  lightning: freeze({id:"lightning",name:"БЛИСКАВКА",role:"Мобільний боєць",primary:"flow",secondary:"synapse",attributes:freeze({core:45,flow:95,synapse:70}),passive:"Фазовий слід",visual:freeze({aura:"#63eaff",trail:"#c8ffff"}),mods:freeze({health:.85,shield:.9,speed:1.18,dashDuration:1.3,impulse:1,cooldown:.96})}),
  devourer: freeze({id:"devourer",name:"ПОЖИРАЧ",role:"Збирач / поглинач",primary:"core",secondary:"flow",attributes:freeze({core:80,flow:75,synapse:40}),passive:"Голод",visual:freeze({aura:"#8cff83",trail:"#d7ff72"}),mods:freeze({health:1.1,shield:.9,speed:1.04,absorbRadius:1.25,absorb:1.25,cooldown:1})}),
  catastrophe: freeze({id:"catastrophe",name:"КАТАСТРОФА",role:"Агресивний боєць",primary:"flow",secondary:"core",attributes:freeze({core:75,flow:80,synapse:45}),passive:"Резонанс",visual:freeze({aura:"#ff654d",trail:"#ffc06b"}),mods:freeze({health:1.05,shield:.8,speed:1,impulse:1.25,recoilRadius:1.2,cooldown:1.04})}),
  chronomancer: freeze({id:"chronomancer",name:"ХРОНОМАНТ",role:"Контролер здібностей",primary:"synapse",secondary:"flow",attributes:freeze({core:50,flow:75,synapse:95}),passive:"Часова петля",visual:freeze({aura:"#bd8cff",trail:"#78aaff"}),mods:freeze({health:.95,shield:1,speed:1.02,cooldown:.82,effectDuration:1.15,maxMass:.85})})
});
export const HERO_DEFAULT = "colossus";
export const HERO_LIMITS = freeze({cooldownMin:.75,cooldownMax:1.15,effectMin:.8,effectMax:1.25,speedMin:.85,speedMax:1.18});
export function getHero(heroId) { return HEROES[String(heroId||"")] || HEROES[HERO_DEFAULT]; }
export function getHeroModifiers(heroId) { return getHero(heroId).mods; }
export function getHeroAbilityTuning(heroId, ability, base) {
  const m=getHeroModifiers(heroId), result={...base};
  const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
  result.cooldownMs=Math.round(base.cooldownMs*clamp(m.cooldown||1,HERO_LIMITS.cooldownMin,HERO_LIMITS.cooldownMax));
  if (Number.isFinite(base.durationMs)) result.durationMs=Math.round(base.durationMs*clamp((m.effectDuration||1)*(ability==="dash"?(m.dashDuration||1):1)*(ability==="shield"?(m.shield||1):1),HERO_LIMITS.effectMin,HERO_LIMITS.effectMax));
  if (Number.isFinite(base.impulseSpeed)) result.impulseSpeed=Math.round(base.impulseSpeed*clamp(m.impulse||1,.85,1.25));
  return result;
}

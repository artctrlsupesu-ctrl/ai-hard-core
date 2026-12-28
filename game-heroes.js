// ASTERION cosmic hybrid heroes. Server-safe, deterministic and capped.
export const HERO_ATTRIBUTES = Object.freeze(["core", "flow", "synapse"]);
const freeze = value => Object.freeze(value);
export const HEROES = freeze({
  colossus: freeze({id:"colossus",name:"КОЛОС",role:"Танк / захисник",primary:"core",secondary:"synapse",attributes:freeze({core:90,flow:35,synapse:65}),passive:"Незламність · щит триває на 20% довше",visual:freeze({aura:"#ffb347",trail:"#ff6548"}),mods:freeze({health:1.8,shield:1.2,speed:.85,dashDuration:.85,impulse:1.08,cooldown:1})}),
  lightning: freeze({id:"lightning",name:"БЛИСКАВКА",role:"Мобільний боєць",primary:"flow",secondary:"synapse",attributes:freeze({core:45,flow:95,synapse:70}),passive:"Фазовий слід · швидкість +18%, ривок +30%",visual:freeze({aura:"#63eaff",trail:"#c8ffff"}),mods:freeze({health:.85,shield:.9,speed:1.18,dashDuration:1.3,impulse:1,cooldown:.96})}),
  devourer: freeze({id:"devourer",name:"ПОЖИРАЧ",role:"Збирач / поглинач",primary:"core",secondary:"flow",attributes:freeze({core:80,flow:75,synapse:40}),passive:"Голод · радіус поглинання +25%",visual:freeze({aura:"#8cff83",trail:"#d7ff72"}),mods:freeze({health:1.1,shield:.9,speed:1.04,absorbRadius:1.25,absorb:1.25,cooldown:1})}),
  catastrophe: freeze({id:"catastrophe",name:"КАТАСТРОФА",role:"Агресивний боєць",primary:"flow",secondary:"core",attributes:freeze({core:75,flow:80,synapse:45}),passive:"Резонанс · після успішного відштовхування наступний імпульс +18% протягом 8 с",visual:freeze({aura:"#ff654d",trail:"#ffc06b"}),mods:freeze({health:1.05,shield:.8,speed:1,impulse:1.25,recoilRadius:1.2,cooldown:1.04})}),
  chronomancer: freeze({id:"chronomancer",name:"ХРОНОМАНТ",role:"Контролер здібностей",primary:"synapse",secondary:"flow",attributes:freeze({core:50,flow:75,synapse:95}),passive:"Часова петля · чергування різних здібностей скорочує інші відновлення на 0,9 с (раз на 4,5 с)",visual:freeze({aura:"#bd8cff",trail:"#78aaff"}),mods:freeze({health:.95,shield:1,speed:1.02,cooldown:.82,effectDuration:1.15,maxMass:.85})})
});
export const HERO_DEFAULT = "colossus";
export const HERO_LIMITS = freeze({cooldownMin:.75,cooldownMax:1.15,effectMin:.8,effectMax:1.25,speedMin:.85,speedMax:1.18});
export function getHero(heroId) { return HEROES[String(heroId||"")] || HEROES[HERO_DEFAULT]; }
export function getHeroModifiers(heroId) { return getHero(heroId).mods; }
export const HERO_ABILITY_PROFILES = freeze({
 colossus:freeze({
  dash:freeze({label:"НЕЗЛАМНИЙ РИВОК",glyph:"⚡",color:"#ffb35c",duration:1.12,speed:1.14,guardMs:900}),
  shield:freeze({label:"БАСТІОН",glyph:"🛡",color:"#ffb35c",duration:1.3,guardMs:2400}),
  impulse:freeze({label:"ТАРАН",glyph:"💥",color:"#ffb35c",impulse:1.28,pulse:"knockback"}),
  absorb:freeze({label:"ГРАВІТАЦІЯ",glyph:"◉",color:"#ffb35c",duration:1.18,radius:1.34})
  eject:freeze({label:"ЯДЕРНИЙ ПОСТРІЛ",glyph:"✦",color:"#ffb35c",cooldown:.94,impulse:1.18}),
  split:freeze({label:"СИЛОВИЙ РОЗЛОМ",glyph:"⫶",color:"#ffb35c",cooldown:1.02}),
  ultimate:freeze({label:"ТИТАНІЧНИЙ УДАР",glyph:"♜",color:"#ffb35c",cooldown:1.08,guardMs:4200})
 }),
 lightning:freeze({
  dash:freeze({label:"ФАЗОВИЙ СТРИБОК",glyph:"ϟ",color:"#5fe8ff",duration:1.38,speed:1.28}),
  shield:freeze({label:"ІОННИЙ ЩИТ",glyph:"◈",color:"#5fe8ff",duration:.82,guardMs:650}),
  impulse:freeze({label:"ГРОМОВИЙ ІМПУЛЬС",glyph:"⚡",color:"#5fe8ff",impulse:1.42,pulse:"knockback"}),
  absorb:freeze({label:"ПЕРЕЗАРЯД",glyph:"✧",color:"#5fe8ff",duration:.9,radius:1.08,speed:1.16})
  eject:freeze({label:"ФАЗОВИЙ СНАРЯД",glyph:"ϟ",color:"#5fe8ff",cooldown:.88,impulse:1.22}),
  split:freeze({label:"ПОДВІЙНИЙ РОЗРИВ",glyph:"⫶",color:"#5fe8ff",cooldown:.92}),
  ultimate:freeze({label:"ГРОМОВИЙ ПРОРИВ",glyph:"⚡",color:"#5fe8ff",cooldown:.94})
 }),
 devourer:freeze({
  dash:freeze({label:"ГОЛОДНИЙ РИВОК",glyph:"➶",color:"#9bf078",duration:1.12,speed:1.1,radius:1.08}),
  shield:freeze({label:"ХІТИНОВИЙ ПАНЦИР",glyph:"⬡",color:"#9bf078",duration:1.02,guardMs:900}),
  impulse:freeze({label:"СПОРОВИЙ ВИБУХ",glyph:"☣",color:"#9bf078",impulse:1.08,pulse:"poison"}),
  absorb:freeze({label:"ПОЖИРАННЯ",glyph:"◉",color:"#9bf078",duration:1.35,radius:1.55})
  eject:freeze({label:"СПОРОВИЙ ЗАРЯД",glyph:"☣",color:"#9bf078",cooldown:1.02,impulse:1.08}),
  split:freeze({label:"ПОЖИРАЛЬНИЙ ПОДІЛ",glyph:"⫶",color:"#9bf078",cooldown:.96}),
  ultimate:freeze({label:"БЕЗОДНЯ",glyph:"◉",color:"#9bf078",cooldown:1.04})
 }),
 catastrophe:freeze({
  dash:freeze({label:"МЕТЕОРИТНИЙ РИВОК",glyph:"☄",color:"#ff765f",duration:1.08,speed:1.18}),
  shield:freeze({label:"МАГМОВА БРОНЯ",glyph:"♨",color:"#ff765f",duration:1.08,guardMs:1100}),
  impulse:freeze({label:"ВИВЕРЖЕННЯ",glyph:"🌋",color:"#ff765f",impulse:1.18,pulse:"burn"}),
  absorb:freeze({label:"ПЛАЗМОВЕ ЯДРО",glyph:"✹",color:"#ff765f",duration:1.16,radius:1.3})
  eject:freeze({label:"МАГМОВИЙ СНАРЯД",glyph:"♨",color:"#ff765f",cooldown:1.02,impulse:1.18}),
  split:freeze({label:"РОЗЛОМ МАГМИ",glyph:"⫶",color:"#ff765f",cooldown:1.04}),
  ultimate:freeze({label:"СУПЕРНОВА",glyph:"☄",color:"#ff765f",cooldown:1.02})
 }),
 chronomancer:freeze({
  dash:freeze({label:"ЧАСОВИЙ ЗСУВ",glyph:"⌛",color:"#bd9aff",duration:1.2,speed:1.12}),
  shield:freeze({label:"СТАЗИСНИЙ КУПОЛ",glyph:"◌",color:"#bd9aff",duration:1.18,guardMs:1300}),
  impulse:freeze({label:"ЧАСОВА ХВИЛЯ",glyph:"❄",color:"#bd9aff",impulse:1.02,pulse:"chill"}),
  absorb:freeze({label:"ПЕТЛЯ МАСИ",glyph:"⟳",color:"#bd9aff",duration:1.2,radius:1.2})
  eject:freeze({label:"ХРОНОЗАРЯД",glyph:"⌛",color:"#bd9aff",cooldown:.9,impulse:1.12}),
  split:freeze({label:"ПЕТЛЯ ПОДІЛУ",glyph:"⫶",color:"#bd9aff",cooldown:.86}),
  ultimate:freeze({label:"ЗУПИНКА ЧАСУ",glyph:"◌",color:"#bd9aff",cooldown:1.12})
 })
});
export function getHeroAbilityProfile(heroId, ability) {
  return HERO_ABILITY_PROFILES[String(heroId||HERO_DEFAULT)]?.[String(ability||"")] ||
    HERO_ABILITY_PROFILES[HERO_DEFAULT][String(ability||"")] || freeze({label:String(ability||"").toUpperCase(),glyph:"✦",color:"#7ceaff"});
}
export function getMassResonanceProfile(mass, heroId=HERO_DEFAULT) {
  const value=Math.max(0,Number(mass)||0),hero=getHero(heroId),attributes=hero.attributes||{};
  const base=value<100?{tier:0,name:"ПОТІК",color:"#62eaff",flowMultiplier:1.06,damageMultiplier:1.04,cooldownMultiplier:.96}:
    value<500?{tier:1,name:"БАЛАНС",color:"#78baff",flowMultiplier:1,damageMultiplier:1,cooldownMultiplier:1}:
    value<2000?{tier:2,name:"ЯДРО",color:"#ffc36b",flowMultiplier:.96,damageMultiplier:.93,cooldownMultiplier:1.02}:
    {tier:3,name:"СИНГУЛЯРНІСТЬ",color:"#ff6c87",flowMultiplier:.9,damageMultiplier:.86,cooldownMultiplier:1.06};
  const affinity=key=>(Number(attributes[key])||60)-60,clamp=(number,min,max)=>Math.max(min,Math.min(max,number));
  return freeze({...base,
    flowMultiplier:clamp(base.flowMultiplier+affinity("flow")*.0004,.86,1.12),
    damageMultiplier:clamp(base.damageMultiplier-affinity("core")*.0004,.8,1.1),
    cooldownMultiplier:clamp(base.cooldownMultiplier-affinity("synapse")*.0004,.9,1.15)
  });
}
export function getHeroAbilityTuning(heroId, ability, base, mass=100) {
  const m=getHeroModifiers(heroId), profile=getHeroAbilityProfile(heroId,ability), resonance=getMassResonanceProfile(mass,heroId), result={...base};
  const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
  result.cooldownMs=Math.round(base.cooldownMs*clamp((m.cooldown||1)*(profile.cooldown||1)*resonance.cooldownMultiplier,HERO_LIMITS.cooldownMin,1.25));
  if(Number.isFinite(base.durationMs))result.durationMs=Math.round(base.durationMs*clamp((m.effectDuration||1)*(ability==="dash"?(m.dashDuration||1):1)*(ability==="shield"?(m.shield||1):1)*(profile.duration||1),HERO_LIMITS.effectMin,1.6));
  if(Number.isFinite(base.impulseSpeed))result.impulseSpeed=Math.round(base.impulseSpeed*clamp((m.impulse||1)*(profile.impulse||1),.85,1.6));
  result.speedMultiplier=clamp(Number(profile.speed)||1,.9,1.4);
  result.absorbRadiusMultiplier=clamp(Number(profile.radius)||1,.8,1.65);
  result.guardMs=Math.max(0,Math.round(Number(profile.guardMs)||0));
  result.pulse=String(profile.pulse||"");
  result.profile=profile;
  return result;
}


const PASSIVE_LIMITS = Object.freeze({ chronomancerRefundMs: 900, chronomancerLockMs: 4500, chronomancerWindowMs: 7000, catastropheResonanceMs: 8000, catastropheImpulseMultiplier: 1.18 });
export function applyChronomancerCycle(player, ability, now = Date.now()) {
  if (!player || player.hero_id !== "chronomancer" || !["eject", "split", "ultimate", "dash", "shield", "impulse", "absorb"].includes(ability)) return false;
  const previous = String(player.passive_last_ability || "");
  const previousAt = Number(player.passive_last_ability_at) || 0;
  const readyAt = Number(player.passive_cycle_ready_at) || 0;
  player.passive_last_ability = ability;
  player.passive_last_ability_at = now;
  if (!previous || previous === ability || now - previousAt > PASSIVE_LIMITS.chronomancerWindowMs || now < readyAt) return false;
  const cooldowns = player.ability_cooldowns && typeof player.ability_cooldowns === "object"
    ? { ...player.ability_cooldowns } : {};
  for (const key of ["eject", "split", "ultimate", "dash", "shield", "impulse", "absorb"]) {
    if (key === ability) continue;
    const until = Number(cooldowns[key]) || 0;
    if (until > now) cooldowns[key] = Math.max(now, until - PASSIVE_LIMITS.chronomancerRefundMs);
  }
  player.ability_cooldowns = cooldowns;
  player.passive_cycle_ready_at = now + PASSIVE_LIMITS.chronomancerLockMs;
  return true;
}

export function armCatastropheResonance(player, now = Date.now()) {
  if (!player || player.hero_id !== "catastrophe") return false;
  player.passive_resonance_until = now + PASSIVE_LIMITS.catastropheResonanceMs;
  return true;
}

export function getPassiveImpulseSpeed(player, ability, baseSpeed, now = Date.now()) {
  const base = Math.max(0, Number(baseSpeed) || 0);
  if (!player || player.hero_id !== "catastrophe" || ability !== "impulse" ||
      Number(player.passive_resonance_until) <= now) return base;
  player.passive_resonance_until = 0;
  return Math.round(base * PASSIVE_LIMITS.catastropheImpulseMultiplier);
}

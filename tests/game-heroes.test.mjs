import assert from "node:assert/strict";
import test from "node:test";
import { HEROES, HERO_ATTRIBUTES, getHero, getHeroAbilityTuning, getHeroAbilityProfile, getMassResonanceProfile, applyChronomancerCycle, armCatastropheResonance, getPassiveImpulseSpeed } from "../game-heroes.js";
test("five hybrid heroes expose three numeric cosmic attributes and unique passives",()=>{
 assert.equal(Object.keys(HEROES).length,5);
 for(const hero of Object.values(HEROES)){
  assert.ok(HERO_ATTRIBUTES.includes(hero.primary));
  assert.ok(HERO_ATTRIBUTES.includes(hero.secondary));
  assert.notEqual(hero.primary,hero.secondary);
  for(const key of HERO_ATTRIBUTES) assert.ok(Number.isFinite(hero.attributes[key])&&hero.attributes[key]>=0);
  assert.ok(hero.passive.length>0);
 }
});
test("unknown and legacy profiles safely resolve to Colossus",()=>assert.equal(getHero("legacy").id,"colossus"));
test("Chronomancer cooldown tuning is bounded and server-calculated",()=>{
 const tuned=getHeroAbilityTuning("chronomancer","shield",{cooldownMs:14000,durationMs:1800});
 assert.equal(tuned.cooldownMs,11319);
 assert.ok(tuned.durationMs<=2600);
});
test("hero tuning does not mutate shared base ability config",()=>{
 const base={cooldownMs:7000,durationMs:1400};
 getHeroAbilityTuning("lightning","dash",base);
 assert.deepEqual(base,{cooldownMs:7000,durationMs:1400});
});

test("Chronomancer refunds other ability cooldowns only when cycling distinct abilities",()=>{
 const p={hero_id:"chronomancer",ability_cooldowns:{dash:9000,shield:12000,impulse:0,absorb:15000}};
 assert.equal(applyChronomancerCycle(p,"dash",1000),false);
 assert.equal(applyChronomancerCycle(p,"shield",2000),true);
 assert.equal(p.ability_cooldowns.dash,8100);
 assert.equal(p.ability_cooldowns.absorb,14100);
 assert.equal(p.ability_cooldowns.shield,12000);
 assert.equal(applyChronomancerCycle(p,"impulse",2500),false,"passive lock prevents rapid repeated refunds");
});
test("Catastrophe arms one empowered impulse after a successful recoil",()=>{
 const p={hero_id:"catastrophe"};
 assert.equal(armCatastropheResonance(p,5000),true);
 assert.equal(getPassiveImpulseSpeed(p,"dash",480,6000),480);
 assert.equal(getPassiveImpulseSpeed(p,"impulse",480,6000),566);
 assert.equal(getPassiveImpulseSpeed(p,"impulse",480,6001),480,"resonance is consumed once");
});
test("other heroes cannot trigger Chronomancer or Catastrophe passives",()=>{
 const p={hero_id:"colossus",ability_cooldowns:{dash:9000}};
 assert.equal(applyChronomancerCycle(p,"dash",1000),false);
 assert.equal(armCatastropheResonance(p,1000),false);
 assert.equal(getPassiveImpulseSpeed(p,"impulse",480,2000),480);
});

test("each hero has four named and mechanically distinct signature skills",()=>{
 for(const hero of Object.values(HEROES)){
  for(const ability of ["dash","shield","impulse","absorb"]){
   const profile=getHeroAbilityProfile(hero.id,ability);
   assert.ok(profile.label.length>3);
   assert.ok(profile.glyph.length>0);
   assert.ok(profile.color.startsWith("#"));
  }
 }
 assert.equal(getHeroAbilityProfile("devourer","impulse").pulse,"poison");
 assert.equal(getHeroAbilityProfile("catastrophe","impulse").pulse,"burn");
 assert.equal(getHeroAbilityProfile("chronomancer","impulse").pulse,"chill");
 assert.equal(getHeroAbilityProfile("colossus","impulse").pulse,"knockback");
 assert.notEqual(getHeroAbilityProfile("lightning","dash").speed,getHeroAbilityProfile("colossus","dash").speed);
 assert.equal(getHeroAbilityProfile("lightning","shield").guardMs,650);
 assert.ok(getHeroAbilityProfile("devourer","shield").guardMs>0);
});
test("mass resonance links Flow movement, Core resistance, Synapse cooldown and arena color",()=>{
 const light=getMassResonanceProfile(50),balanced=getMassResonanceProfile(250),heavy=getMassResonanceProfile(1000),singularity=getMassResonanceProfile(5000);
 assert.equal(light.name,"ПОТІК");assert.ok(light.flowMultiplier>balanced.flowMultiplier);assert.ok(light.cooldownMultiplier<1);assert.ok(light.damageMultiplier>1);
 assert.equal(balanced.name,"БАЛАНС");
 assert.equal(heavy.name,"ЯДРО");assert.ok(heavy.damageMultiplier<1);assert.ok(heavy.flowMultiplier<1);
 assert.equal(singularity.name,"СИНГУЛЯРНІСТЬ");assert.ok(singularity.damageMultiplier<heavy.damageMultiplier);assert.ok(singularity.flowMultiplier<heavy.flowMultiplier);
 assert.notEqual(light.color,singularity.color);
 const lightningFlow=getMassResonanceProfile(50,"lightning"),colossusFlow=getMassResonanceProfile(50,"colossus");
 const colossusCore=getMassResonanceProfile(1000,"colossus"),lightningCore=getMassResonanceProfile(1000,"lightning");
 const chronoSynapse=getMassResonanceProfile(1000,"chronomancer"),lightningSynapse=getMassResonanceProfile(1000,"lightning");
 assert.ok(lightningFlow.flowMultiplier>colossusFlow.flowMultiplier,"Flow affinity changes the mass movement bonus");
 assert.ok(colossusCore.damageMultiplier<lightningCore.damageMultiplier,"Core affinity changes mass resistance");
 assert.ok(chronoSynapse.cooldownMultiplier<lightningSynapse.cooldownMultiplier,"Synapse affinity changes mass cooldown scaling");
 const low=getHeroAbilityTuning("colossus","dash",{cooldownMs:7000,durationMs:1400},50);
 const high=getHeroAbilityTuning("colossus","dash",{cooldownMs:7000,durationMs:1400},5000);
 assert.ok(low.cooldownMs<high.cooldownMs);
});

test("all five heroes expose mass eject, split and unique ultimate profiles",()=>{
 for(const heroId of Object.keys(HEROES)){
  for(const ability of ["eject","split","ultimate"]){
   const profile=getHeroAbilityProfile(heroId,ability);
   assert.ok(profile.label.length>0,heroId+" "+ability+" label");
   assert.ok(profile.glyph.length>0,heroId+" "+ability+" glyph");
  }
  const eject=getHeroAbilityTuning(heroId,"eject",{cooldownMs:5600,impulseSpeed:360},700);
  const split=getHeroAbilityTuning(heroId,"split",{cooldownMs:9000},700);
  const ultimate=getHeroAbilityTuning(heroId,"ultimate",{cooldownMs:30000},700);
  assert.ok(eject.impulseSpeed>0);
  assert.ok(split.cooldownMs>0);
  assert.ok(ultimate.cooldownMs>0);
 }
});
test("Chronomancer passive cycle supports the new eject, split and ultimate skills",()=>{
 const player={hero_id:"chronomancer",ability_cooldowns:{ultimate:30000}};
 assert.equal(applyChronomancerCycle(player,"eject",1000),false);
 assert.equal(applyChronomancerCycle(player,"split",2000),true);
 assert.ok(player.ability_cooldowns.ultimate<30000);
});

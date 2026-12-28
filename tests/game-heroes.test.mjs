import assert from "node:assert/strict";
import test from "node:test";
import { HEROES, HERO_ATTRIBUTES, getHero, getHeroAbilityTuning, applyChronomancerCycle, armCatastropheResonance, getPassiveImpulseSpeed } from "../game-heroes.js";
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
 assert.equal(tuned.cooldownMs,11480);
 assert.ok(tuned.durationMs<=2250);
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

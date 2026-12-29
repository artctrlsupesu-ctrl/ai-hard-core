import test from "node:test";
import assert from "node:assert/strict";
import { applyCombatAttack, tickCombatStatuses, COMBAT_CONFIG } from "../game-combat.js";
const pilot=(id,x,y,mass=100)=>({id,x,y,mass,cells:[{id:id+"-cell",x,y,mass,vx:0,vy:0}],eliminated:false});
test("physical and arcane attacks have separate cooldowns and bounded direct damage",()=>{
 const a=pilot("a",100,100),b=pilot("b",150,100);
 const physical=applyCombatAttack(a,b,"physical",1000,{x:1,y:0});
 assert.equal(physical.type,"physical");assert.ok(b.mass<100&&b.mass>90);
 assert.equal(applyCombatAttack(a,b,"physical",1100,{x:1,y:0}),null);
 assert.ok(applyCombatAttack(a,b,"arcane",1100,{x:1,y:0}));
});
test("poison and fire apply timed damage ticks, then expire",()=>{
 for(const kind of ["poison","fire"]){
  const a=pilot("a",0,0),b=pilot("b",50,0);a.hero_id=kind==="poison"?"devourer":"catastrophe";
  assert.ok(applyCombatAttack(a,b,kind,1000,{x:1,y:0}));
  const first=tickCombatStatuses(b,.05,1800);
  assert.ok(first.events.length);assert.ok(b.mass<100);
  tickCombatStatuses(b,.05,10000);assert.equal(b.combat_statuses[kind==="fire"?"burn":"poison"],undefined);
 }
});
test("frost slows without direct mass damage and warp consumes mass after a visible windup",()=>{
 const a=pilot("a",0,0),frost=pilot("frost",50,0),warp=pilot("warp",50,0);a.hero_id="chronomancer";
 applyCombatAttack(a,frost,"frost",1000,{x:1,y:0});
 const slowed=tickCombatStatuses(frost,.05,1500);assert.equal(slowed.slowMultiplier,.58);assert.equal(frost.mass,100);
 applyCombatAttack(a,warp,"warp",1000,{x:1,y:0});
 assert.equal(warp.mass,100);
 const consumed=tickCombatStatuses(warp,.05,2300);assert.ok(consumed.events.some(e=>e.type==="warp_consume"));assert.ok(warp.mass<100);
});
test("hero profiles trade attack power for survivability",()=>{
 const a=pilot("colossus",0,0),b=pilot("target",50,0);
 a.hero_id="colossus";b.hero_id="lightning";
 applyCombatAttack(a,b,"physical",1000,{x:1,y:0});
 assert.ok(b.mass<100&&b.mass>95,"Colossus physical strike is strong but capped");
 const c=pilot("lightning",0,0),d=pilot("tank",50,0);c.hero_id="lightning";d.hero_id="colossus";
 applyCombatAttack(c,d,"arcane",1000,{x:1,y:0});
 assert.ok(d.mass<100&&d.mass>95,"Colossus resists incoming direct damage");
});
test("elemental signatures cannot be spoofed by another hero and status effects do not stack",()=>{
 const a=pilot("a",0,0),b=pilot("b",50,0);
 assert.equal(applyCombatAttack(a,b,"poison",1000,{x:1,y:0}),null,"Colossus cannot cast Devourer poison");
 a.hero_id="devourer";
 assert.ok(applyCombatAttack(a,b,"poison",1000,{x:1,y:0}));
 a.combat_cooldowns={fire:0};a.hero_id="catastrophe";
 assert.equal(applyCombatAttack(a,b,"fire",1100,{x:1,y:0}),null,"burn and poison cannot be stacked");
});
test("a trapped pilot can escape the warp before the demon consume resolves",()=>{
 const a=pilot("a",0,0),b=pilot("b",50,0);
 applyCombatAttack(a,b,"warp",1000,{x:1,y:0});
 b.x=100;
 const result=tickCombatStatuses(b,.05,1500);
 assert.ok(result.events.some(event=>event.type==="warp_escape"));
 assert.equal(b.mass,100);
 assert.equal(b.combat_statuses.warp,undefined);
});
test("combat respects range, facing, shields, and attack cooldown caps",()=>{
 const a=pilot("a",0,0),far=pilot("far",500,0),behind=pilot("behind",-40,0),shielded=pilot("shield",40,0);
 shielded.shield_until=5000;
 assert.equal(applyCombatAttack(a,far,"physical",1000,{x:1,y:0}),null);
 assert.equal(applyCombatAttack(a,behind,"physical",1000,{x:1,y:0}),null);
 assert.equal(applyCombatAttack(a,shielded,"physical",1000,{x:1,y:0}),null);
 assert.ok(COMBAT_CONFIG.warp.cooldownMs>=15000);
});

test("mass resonance and temporary Bastion guard reduce incoming combat damage",()=>{
 const lightAttacker=pilot("light-attacker",0,0,100),heavyAttacker=pilot("heavy-attacker",0,0,100),guardAttacker=pilot("guard-attacker",0,0,100);
 const light=pilot("light",50,0,50);
 const heavy=pilot("heavy",50,0,3000);
 const guarded=pilot("guarded",50,0,3000);guarded.mass_guard_until=5000;
 applyCombatAttack(lightAttacker,light,"physical",1000,{x:1,y:0});
 applyCombatAttack(heavyAttacker,heavy,"physical",1000,{x:1,y:0});
 applyCombatAttack(guardAttacker,guarded,"physical",1000,{x:1,y:0});
 const lightLoss=50-light.mass,heavyLoss=3000-heavy.mass,guardedLoss=3000-guarded.mass;
 assert.ok(heavyLoss/3000<lightLoss/50,"high Core resonance mitigates proportional damage");
 assert.ok(guardedLoss<heavyLoss,"Bastion guard further reduces damage");
});

test("sword is a fast short-range melee strike and directional shield sharply reduces frontal damage",()=>{
 const sword=pilot("sword",0,0),unguarded=pilot("unguarded",70,0),guarded=pilot("guarded",70,0);
 assert.ok(applyCombatAttack(sword,unguarded,"sword",1000,{x:1,y:0}));
 guarded.combat_guard_until=5000;guarded.combat_guard_x=-1;guarded.combat_guard_y=0;
 const sword2=pilot("sword2",0,0);assert.ok(applyCombatAttack(sword2,guarded,"sword",1000,{x:1,y:0}));
 assert.ok(guarded.mass>unguarded.mass,"a correctly faced shield blocks most sword damage");
 const sword3=pilot("sword3",0,0);assert.equal(applyCombatAttack(sword3,pilot("far",140,0),"sword",1000,{x:1,y:0}),null,"sword cannot hit outside melee range");
});

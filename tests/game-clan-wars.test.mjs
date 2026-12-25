import test from "node:test";
import assert from "node:assert/strict";
import {
  CLAN_WAR_CONFIG, createClanWarState, joinClanWar,
  beginSectorCapture, tickSectorCapture, pickClanWarEnergy,
  deliverClanWarEnergy, setClanWarReactorControl,
  scoreClanWarReactor, finishClanWar
} from "../game-clan-wars.js";

test("clan war is a ten-minute match with balanced five-player teams", () => {
  const state = createClanWarState({matchId:"war-1",alphaClanId:"A",betaClanId:"B",startedAt:1000});
  assert.equal(CLAN_WAR_CONFIG.teamSize,5);
  assert.equal(state.ends_at,601000);
  for(let i=0;i<5;i++) assert.equal(joinClanWar(state,"alpha","a"+i,2000).ok,true);
  assert.equal(joinClanWar(state,"alpha","a6",2000).reason,"team_full");
  assert.equal(joinClanWar(state,"beta","a0",2000).reason,"already_on_other_team");
});

test("sectors change owner only after the full capture channel", () => {
  const state=createClanWarState({matchId:"war-2",alphaClanId:"A",betaClanId:"B",startedAt:0});
  assert.equal(beginSectorCapture(state,"sector-1","alpha",1000),true);
  assert.equal(tickSectorCapture(state,"sector-1",1000+CLAN_WAR_CONFIG.captureMs-1),false);
  assert.equal(tickSectorCapture(state,"sector-1",1000+CLAN_WAR_CONFIG.captureMs),true);
  assert.equal(state.sectors[0].owner,"alpha");
});

test("energy must be carried by a registered team member and delivered in batches", () => {
  const state=createClanWarState({matchId:"war-3",alphaClanId:"A",betaClanId:"B",startedAt:0});
  joinClanWar(state,"alpha","pilot",0);
  assert.equal(pickClanWarEnergy(state,"beta","pilot"),false);
  for(let i=0;i<3;i++) assert.equal(pickClanWarEnergy(state,"alpha","pilot"),true);
  assert.equal(deliverClanWarEnergy(state,"alpha"),true);
  assert.equal(state.score.alpha,10);
  assert.equal(state.energy.alpha,0);
});

test("reactor control scores server-side and contested core stops scoring", () => {
  const state=createClanWarState({matchId:"war-4",alphaClanId:"A",betaClanId:"B",startedAt:0});
  setClanWarReactorControl(state,"alpha",false,1000);
  assert.equal(scoreClanWarReactor(state,6000),10);
  setClanWarReactorControl(state,null,true,6000);
  assert.equal(scoreClanWarReactor(state,11000),0);
});

test("results cannot be claimed before time and can only be finalized once", () => {
  const state=createClanWarState({matchId:"war-5",alphaClanId:"A",betaClanId:"B",startedAt:0});
  state.score.alpha=20; state.score.beta=10;
  assert.equal(finishClanWar(state,599999).reason,"match_in_progress");
  const result=finishClanWar(state,600000);
  assert.equal(result.winner,"alpha");
  assert.equal(result.rating_delta.alpha,24);
  assert.equal(result.rating_delta.beta,-12);
  assert.equal(finishClanWar(state,700000).reason,"already_finished");
});

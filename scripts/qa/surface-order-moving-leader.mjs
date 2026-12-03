// One deterministic two-ship sea trial, not the 7v7 combat balance fixture.
// From a Git checkout with Node 24: node scripts/qa/surface-order-moving-leader.mjs
// Stdout: replay evidence, including failures. Exit code 0 only when all gates pass.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
const head = git('rev-parse', 'HEAD');
const source = new Map(), digest = createHash('sha256');
for (const name of git('ls-files', '--cached', '--others', '--exclude-standard', 'src').split('\n').filter(n => n.endsWith('.ts')).sort()) {
  const code = readFileSync(join(root,name), 'utf8');
  source.set(join(root,name),code);
  digest.update(name).update('\0').update(code).update('\0');
}
const srcSha256 = digest.digest('hex');
registerHooks({
  resolve(id,ctx,next) {
    try { return next(id,ctx); } catch (error) {
      if (!id.startsWith('.') || error.code !== 'ERR_MODULE_NOT_FOUND') throw error;
      return next(id + '.ts',ctx);
    }
  },
  load(url,ctx,next) {
    const loaded = next(url,ctx), code = url.startsWith('file:') ? source.get(fileURLToPath(url)) : undefined;
    return code === undefined ? loaded : { ...loaded, source:code };
  }
});

const { createInitialState, createDeveloperShipState } = await import('../../src/sim/simulation.ts');
const { FIXED_STEP } = await import('../../src/sim/config.ts');
const { shipTerrainFootprintContact } = await import('../../src/sim/shipFootprint.ts');
const { firstNavigationHazard, shipDraftMeters } = await import('../../src/maps/atollMap.ts');
const { LocalBattleSession } = await import('../../src/session/localBattleSession.ts');
const { surfaceFormationStation, surfaceStationRadius } = await import('../../src/controllers/surfaceFormation.ts');
assert.equal(FIXED_STEP, 1/60);
const mapId = 'atoll-prototype', seed = 123, holdSeconds = 5, duration = 1050;
const state = createInitialState(seed,'sea-trials');
state.mapId = mapId; state.airSupport = 'none'; state.airSquadrons = [];
const spawn = (id,shipClassId,x,z) => createDeveloperShipState({
  id, team:'player', shipClassId, aiControlled:id !== 'player',
  position:{ x,y:0,z }, heading:Math.PI/2, mainGunMounts:0,torpedoLauncherMounts:0,secondaryGunIds:[]
});
const leader = spawn('player','richelieu',-650,-120), wing = spawn('wing','edinburgh',0,0);
const spec = { kind:'cover',targetId:leader.id,slot:0,issuedAt:0 };
const home = surfaceFormationStation(wing,leader,spec), radius = surfaceStationRadius(wing), draft = shipDraftMeters(wing.shipClassId);
// Initial formation only. After constructing the session the helm below is the only external input.
wing.position = { ...home }; wing.previousPosition = { ...home };
state.ships = [leader,wing];
const session = new LocalBattleSession(state);
let orderCalls = 0;
const issue = () => { orderCalls++; return session.setSurfaceOrder(wing.id,spec.kind,leader.id); };
assert.ok(issue());
const receipt = wing.surfaceOrder, original = { ...receipt };
assert.equal(receipt.slot,0);
const round = n => Math.round(n*100)/100;
const pos = p => [round(p.x),round(p.z)];
const dist = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
const markers = {}, hull = { player:{ ticks:0 }, wing:{ ticks:0 } };
const initial = { leader:pos(leader.position), wing:pos(wing.position), heading:leader.heading, zeroSpeed:[leader.speedKnots,wing.speedKnots] };
assert.deepEqual(initial.zeroSpeed,[0,0]);
let intact = true, alive = true, maxCrossTrack = 0, maxStationGap = 0;
let avoidingBlockedSeconds = 0, wasInOriginalSince = 0, brakeAt = null;
let current = null;
const lastTrace = [];
const isSame = (a,b) => a === b && a.kind === original.kind && a.targetId === original.targetId && a.slot === original.slot && a.issuedAt === original.issuedAt;
for (let frame = 1; frame <= Math.round(duration/FIXED_STEP); frame++) {
  const before = (frame-1)*FIXED_STEP, t = frame*FIXED_STEP;
  if (leader.position.x >= 1800 && brakeAt === null) brakeAt = before;
  const throttle = before >= 12 && brakeAt === null ? .57 : 0;
  session.step(new Map([[leader.id,{ throttle, rudder:0, aimPoint:{x:1000,y:0,z:-120}, fire:false }]]),FIXED_STEP);
  intact &&= isSame(wing.surfaceOrder,receipt);
  alive &&= leader.hull > 0 && wing.hull > 0 && state.status === 'running';
  if (!alive || !intact) break;
  // Test both actual integrated poses every physics tick, not just center points or requested paths.
  for (const ship of state.ships) {
    const contact = shipTerrainFootprintContact(mapId,ship.shipClassId,ship);
    if (contact.blocked) {
      const s = hull[ship.id]; s.ticks++;
      s.first ??= { t:round(t), position:pos(ship.position), zoneIds:contact.zoneIds, boundary:contact.boundary };
    }
  }
  if (frame % 15 !== 0) continue;
  // Always the ORIGINAL mathematical station, never an AI-reported substitute.
  const station = surfaceFormationStation(wing,leader,original), gap = dist(wing.position,station);
  const hazard = firstNavigationHazard(mapId,wing.position,station,draft,0);
  const near = gap <= radius && !hazard;
  wasInOriginalSince = near ? (wasInOriginalSince ?? t) : null;
  const telemetry = wing.aiDecision?.surfaceOrder;
  current = { t:round(t), leader:pos(leader.position), wing:pos(wing.position), station:pos(station),
    gap:round(gap), phase:telemetry?.phase ?? null, blockingZone:hazard?.zone.id ?? null };
  if (!markers.initialHold && near && t-wasInOriginalSince >= holdSeconds) markers.initialHold = current;
  if (markers.initialHold && !markers.blocked && hazard) markers.blocked = current;
  if (markers.initialHold && hazard && telemetry?.phase === 'avoiding') avoidingBlockedSeconds += .25;
  if (markers.initialHold && !markers.left && gap > radius*1.2) markers.left = current;
  if (markers.blocked && markers.left && !markers.returned) {
    // Leader sails due east: perpendicular displacement from the wing's unobstructed eastward lane.
    maxCrossTrack = Math.max(maxCrossTrack,Math.abs(wing.position.z-home.z));
    if (near && wasInOriginalSince > Math.max(markers.left.t,markers.blocked.t) && t-wasInOriginalSince >= holdSeconds) {
      markers.returned = { ...current,enteredAt:round(wasInOriginalSince),dwell:round(t-wasInOriginalSince) };
    }
  }
  maxStationGap = Math.max(maxStationGap,gap);
  if (frame % (30/FIXED_STEP) === 0) lastTrace.push(current);
}
const endpointBlock = firstNavigationHazard(mapId,home,wing.position,draft,0)?.zone.id ?? null;
const gates = {
  aliveAndRunning:alive, originalOrderThroughout:intact && orderCalls===1,
  establishedBeforeLeaderMoved:markers.initialHold?.t < 12,
  leaderSailedThenStopped:brakeAt!==null && dist(leader.position,{x:-650,z:-120})>2000 && Math.abs(leader.speedKnots)<1,
  pathToStationActuallyBlocked:markers.blocked?.blockingZone==='central-shoal-se' && avoidingBlockedSeconds>=1,
  departedAfterEstablishment:!!markers.left && markers.left.t>markers.initialHold?.t,
  traveledAroundShoal:endpointBlock==='central-shoal-se' && maxCrossTrack>=35,
  returnedToNominalForFiveSeconds:!!markers.returned && markers.returned.dwell>=holdSeconds,
  bothHullFootprintsClearEveryTick:hull.player.ticks===0 && hull.wing.ticks===0
};
console.log(JSON.stringify({ fixture:'moving-leader-cover',head,srcSha256,seed,mapId,duration,fixedStep:FIXED_STEP,
  orderCalls,original,initial,radius:round(radius),brakeAt:brakeAt===null?null:round(brakeAt),markers,
  maxStationGap:round(maxStationGap),maxCrossTrack:round(maxCrossTrack),avoidingBlockedSeconds,
  endpointBlock,hull,final:current,lastTrace,gates },null,2));
assert.ok(Object.values(gates).every(Boolean), 'Failed gates: '+Object.keys(gates).filter(k=>!gates[k]).join(', '));

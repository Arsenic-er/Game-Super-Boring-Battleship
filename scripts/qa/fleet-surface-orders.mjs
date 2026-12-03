// Opt-in Richelieu 20-minute fleet fixture. The two watched ships each get one order only.
// node scripts/qa/fleet-surface-orders.mjs --experimental-terrain-maneuvers=true [--scenario=opening|rendezvous|column|helm]
// Use =false for ordinary navigation. In column the lead AI gets a follow order; in helm only the lead ship has scripted player inputs.
// Orders can change the outcome. Every scenario uses the same seed, initial roster and poses.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
if (!args.length || args.length > 2 || !/^--experimental-terrain-maneuvers=(true|false)$/.test(args[0])) {
  console.error("Specify --experimental-terrain-maneuvers=true|false and optional --scenario=opening|rendezvous|column|helm"); process.exit(2);
}
const experimental = args[0].endsWith("=true");
if (args[1] && !args[1].startsWith("--scenario=")) throw Error("Expected --scenario");
const scenario = args[1]?.slice("--scenario=".length) ?? "opening";
assert.ok(["opening","rendezvous","column","helm"].includes(scenario));
const root = fileURLToPath(new URL("../../", import.meta.url));
const dir = join(root, ".qa", "fleet-surface-orders",scenario);
const git = (...cmd) => execFileSync("git", cmd, { cwd: root, encoding: "utf8" }).trim();
const digest = createHash("sha256"), sources = new Map(), revision = git("rev-parse","HEAD");
for(const file of git("ls-files","--cached","--others","--exclude-standard","src","tests/helpers").split("\n").filter(p=>p.endsWith(".ts")).sort()){
  const s=readFileSync(join(root,file),"utf8");sources.set(join(root,file),s);digest.update(file).update("\0").update(s).update("\0");
}
const sourceHash=digest.digest("hex");
registerHooks({
  resolve(id,ctx,next){try{return next(id,ctx)}catch(e){if(!id.startsWith(".")||e.code!=="ERR_MODULE_NOT_FOUND")throw e;return next(id+".ts",ctx)}},
  load(url,ctx,next){const out=next(url,ctx),s=url.startsWith("file:")?sources.get(fileURLToPath(url)):undefined;return s===undefined?out:{...out,source:s}}
});
const {createFleetCalibration,fleetCalibrationStateHash}=await import("../../tests/helpers/fleetCalibration.ts");
const {LocalBattleSession}=await import("../../src/session/localBattleSession.ts");
const {FIXED_STEP,BATTLE_DURATION_SECONDS}=await import("../../src/sim/config.ts");
const {firstNavigationHazard,shipDraftMeters}=await import("../../src/maps/atollMap.ts");
const {forwardStoppingDistance}=await import("../../src/sim/navigationKinematics.ts");
const {getShipClass}=await import("../../src/ships/classes.ts");
const {SurfaceFormationNavigator,surfaceFormationStation,surfaceStationRadius}=await import("../../src/controllers/surfaceFormation.ts");
const spec={teamSize:7,seed:464852,weather:"clear",aviation:"fleet-support",side:"default",rosterOrder:"a-then-b",swapTeamLabels:false};
const state=createFleetCalibration(spec), startHash=fleetCalibrationStateHash(state);
const session=new LocalBattleSession(state,{experimentalTerrainManeuvers:experimental}), human=new Map();
const richelieu="calibration-a-5", leader=state.ships.find(s=>s.id===richelieu);
assert.equal(leader?.shipClassId,"richelieu");assert.equal(state.ships.length,14);assert.equal(FIXED_STEP,1/60);assert.equal(BATTLE_DURATION_SECONDS,1200);
const settings=scenario==="rendezvous"?[{id:"calibration-a-2",kind:"follow"},{id:"calibration-a-4",kind:"cover"}]:scenario==="helm"?[{id:"calibration-a-1",kind:"follow"},{id:"calibration-a-4",kind:"cover"}]:[{id:"calibration-a-1",kind:"follow"},{id:"calibration-a-3",kind:"cover"}];
const issueTick=scenario==="rendezvous"?310*60:0;
const sent=[];
const period=30, dwell=5, lateralRequired=35, courseTravelRequired=75;
const round=n=>Math.round(n*100)/100, pos=p=>({x:p.x,y:0,z:p.z}), dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const initialize=()=>settings.map(({id,kind})=>{
  const s=state.ships.find(t=>t.id===id);
  assert.ok(s&&s.team===leader.team&&s.aiControlled);assert.notEqual(s.id,leader.id);
  // Just like confirming one role / target choice on the large map. Never resend it.
  assert.equal(session.setSurfaceOrder(id,kind,richelieu),true,"setSurfaceOrder("+id+","+kind+") rejected");
  sent.push({time:state.time,ship:id,kind,target:richelieu});
  assert.equal(s.surfaceOrder?.targetId,richelieu);
  return {s,kind,receipt:{...s.surfaceOrder},radius:surfaceStationRadius(s),draft:shipDraftMeters(s.shipClassId),
    lost:0,deadAt:null,secondsAlive:0,phases:{},inSlotSince:null,lastEstablishedAt:null,firstEstablishedAt:null,
    blockedSeconds:0,blockedAvoidingSeconds:0,active:{},prev:pos(s.position),early:[],witnesses:[],
    minRange:Infinity,maxRange:0,travel:0,groundingSamples:0,summaryTrace:[],maxDisplacement:0};
});
// Observe the formation pilot's original waypoint order before the terrain/traffic layers.
const requests=new Map(), command=SurfaceFormationNavigator.prototype.command;
SurfaceFormationNavigator.prototype.command=function(o){
  const res=command.call(this,o);
  if(res&&settings.some(w=>w.id===o.self.id))requests.set(o.self.id,{heading:res.heading,time:o.time,horizon:res.waypointDistance==null?1000:Math.max(120,Math.min(1000,Math.max(res.waypointDistance,forwardStoppingDistance(o.self))+getShipClass(o.self.shipClassId).length*.6))});
  return res;
};
const ray=(point,bearing,length)=>({x:point.x+length*Math.sin(bearing),y:0,z:point.z+length*Math.cos(bearing)});
function observe(m){
  const t=state.time,h=m.s,here=pos(h.position),step=dist(here,m.prev);
  if(!Number.isFinite(step)) throw Error("non-finite physical movement");
  m.travel+=step;m.secondsAlive=t;
  const station=surfaceFormationStation(h,leader,m.receipt), range=dist(here,station), r=m.radius;
  m.minRange=Math.min(m.minRange,range);m.maxRange=Math.max(m.maxRange,range);
  const dt=period*FIXED_STEP, inSlot=range<=r, phase=h.aiDecision?.surfaceOrder?.phase??"none";
  m.phases[phase]=(m.phases[phase]??0)+dt;
  const direct=firstNavigationHazard(state.mapId,here,station,m.draft,0);
  // Production terrain steering checks up to 1 km of course; it uses shorter waypoint horizons.
  // A changed label alone does not qualify: the raw course within its real navigation horizon must hit a hazard,
  // and the chosen course must avoid it. Exclude simultaneous combat or traffic overrides.
  const raw=requests.get(h.id), decision=h.aiDecision, final=decision?.desiredHeading;
  let foreHazard;
  if (phase==="avoiding" && raw && t-raw.time<=FIXED_STEP+.000001 && Number.isFinite(final)
      && decision.phase!=="evading" && decision.phase!=="withdrawing"
      && Math.abs(Math.atan2(Math.sin(raw.heading-final),Math.cos(raw.heading-final)))>.35) {
    const hit=firstNavigationHazard(state.mapId,here,ray(here,raw.heading,raw.horizon),m.draft,0);
    if(hit && !firstNavigationHazard(state.mapId,here,ray(here,final,raw.horizon),m.draft,0))foreHazard=hit;
  }
  const obstacle=direct??foreHazard;
  if(obstacle)m.blockedSeconds+=dt;
  if(obstacle&&phase==="avoiding")m.blockedAvoidingSeconds+=dt;
  const crossed=firstNavigationHazard(state.mapId,m.prev,here,m.draft,0);
  if(crossed)m.groundingSamples++;
  for (const [kind,hazard] of [["direct-to-slot",direct],["avoided-course-ahead",foreHazard]]) {
    if(!m.active[kind] && range>r*1.2 && hazard){
      const v=kind==="direct-to-slot"?{x:station.x-here.x,z:station.z-here.z}:{x:Math.sin(raw.heading),z:Math.cos(raw.heading)},n=Math.hypot(v.x,v.z)||1;
      m.active[kind]={time:round(t),zone:hazard.zone.id,kind,departedAfterFormation:m.lastEstablishedAt!=null,
        x:here.x,z:here.z,dx:v.x/n,dz:v.z/n,travel:0,maxSide:0,maxMove:0,range:round(range),
        obstructedSeconds:0,avoidingWhileObstructed:0,formationConfirmedAt:m.lastEstablishedAt,firstClear:null,crossings:0,heldFor:0,slotStart:null};
      if(m.early.length<5)m.early.push({t:round(t),kind,zone:hazard.zone.id,range:round(range),prior:m.lastEstablishedAt});
    }
    const a=m.active[kind];
    if(a){
      if(t>a.time+.01){a.travel+=step;if(crossed)a.crossings++;}
      const offset={x:here.x-a.x,z:here.z-a.z};
      a.maxSide=Math.max(a.maxSide,Math.abs(offset.x*a.dz-offset.z*a.dx));
      a.maxMove=Math.max(a.maxMove,Math.hypot(offset.x,offset.z));m.maxDisplacement=Math.max(m.maxDisplacement,a.maxMove);
      if(hazard){a.obstructedSeconds+=dt;if(phase==="avoiding")a.avoidingWhileObstructed+=dt;}else a.firstClear??=round(t);
      if(inSlot&&!direct&&!hazard){a.slotStart??=round(t);a.heldFor=t-a.slotStart;}else{a.slotStart=null;a.heldFor=0;}
      if(a.heldFor>=dwell-.00001){
        const w={...a,arrivedAt:a.slotStart,confirmedAt:round(t),finalRange:round(range),maxSide:round(a.maxSide),
          travel:round(a.travel),maxMove:round(a.maxMove),ok:a.maxSide>=lateralRequired&&a.maxMove>=courseTravelRequired&&a.avoidingWhileObstructed>=1&&a.crossings===0};
        delete w.dx;delete w.dz;m.witnesses.push(w);delete m.active[kind];
      }else if(a.crossings){delete m.active[kind];}
    }
  }
  if(inSlot&&!direct){m.inSlotSince??=t;
    if(t-m.inSlotSince>=dwell-.000001){m.lastEstablishedAt=round(t);m.firstEstablishedAt??=round(t);}
  }else m.inSlotSince=null;
  if(Math.round(t*2)%40===0)m.summaryTrace.push([round(t),round(here.x),round(here.z),round(station.x),round(station.z),round(range),phase,obstacle?.zone.id??null]);
  m.prev=here;
}
// A straight passage whose centerline is clear for the leader but crosses shoal water for its starboard escort.
const helmBearing=30*Math.PI/180, helmOrigin={...leader.position}, helmRun=3650;
const helmRoute=[{x:helmOrigin.x+Math.sin(helmBearing)*helmRun,z:helmOrigin.z+Math.cos(helmBearing)*helmRun}], helmLog=[];
let helmStarted=false,helmDone=false;
let ticks=0,monitors=[];const cap=Math.round(BATTLE_DURATION_SECONDS/FIXED_STEP);
while(state.status==="running"&&ticks<cap){
  if(ticks===issueTick)monitors=initialize();
  if(scenario==="column" && ticks===310*60){
    // Only the leader gets a new instruction; its followers never do.
    assert.equal(session.setSurfaceOrder(richelieu,"follow","calibration-a-2"),true);
    sent.push({time:state.time,ship:richelieu,kind:"follow",target:"calibration-a-2"});
  }
  if(scenario==="helm"){
    // A player may steer the lead ship. Only throttle/rudder inputs are supplied,
    // never world poses. All thirteen other ships and all aircraft remain under normal AI.
    const error=Math.atan2(Math.sin(helmBearing-leader.heading),Math.cos(helmBearing-leader.heading));
    if(!helmStarted && state.time>=175 && Math.abs(error)<.035){helmStarted=true;helmLog.push({time:round(state.time),event:"under-way"});}
    const along=(leader.position.x-helmOrigin.x)*Math.sin(helmBearing)+(leader.position.z-helmOrigin.z)*Math.cos(helmBearing);
    if(!helmDone && along>=helmRun){helmDone=true;helmLog.push({time:round(state.time),event:"stop",along:round(along)});}
    const rudder=Math.max(-1,Math.min(1,3*error));
    human.set(richelieu,{throttle:helmStarted&&!helmDone ? .62 : 0,rudder,aimPoint:{...leader.position},fire:false});
  }
  session.step(human,FIXED_STEP);ticks++;
  for(const m of monitors){
    if(m.s.hull<=0||leader.hull<=0){m.deadAt??=round(state.time);continue;}
    const o=m.s.surfaceOrder;if(!o||o.kind!==m.kind||o.targetId!==richelieu||o.issuedAt!==m.receipt.issuedAt||o.slot!==m.receipt.slot)m.lost++;
    if(ticks%period===0)observe(m);
  }
}
SurfaceFormationNavigator.prototype.command=command;
const results=monitors.map(({s,receipt,radius,lost,deadAt,travel,firstEstablishedAt,blockedSeconds,blockedAvoidingSeconds,
    phases,groundingSamples,early,witnesses,active,summaryTrace,minRange,maxRange})=>({
  ship:s.id,type:s.shipClassId,receipt,radius,lostTicks:lost,deadAt,travel:round(travel),firstEstablishedAt,
  blockedSeconds,blockedAvoidingSeconds,phases,groundingSamples,early,witnesses,lastOpenDetour:active,
  minRange:round(minRange),maxRange:round(maxRange),trace20s:summaryTrace}));
const failed=[];
if(ticks!==cap||state.endReason!=="time")failed.push("not-complete-20min");
for(const r of results){
  if(r.lostTicks)failed.push(r.ship+":lost-order");
  if(r.firstEstablishedAt==null)failed.push(r.ship+":never-held-actual-station");
}
const evidence={directAfterFormation:results.some(r=>r.witnesses.some(w=>w.ok&&w.kind==="direct-to-slot"&&w.departedAfterFormation)),directRendezvous:results.some(r=>r.witnesses.some(w=>w.ok&&w.kind==="direct-to-slot")),aheadAfterFormation:results.some(r=>r.witnesses.some(w=>w.ok&&w.kind==="avoided-course-ahead"&&w.departedAfterFormation))};
if(!evidence.directAfterFormation)failed.push("no-already-formed-ship-detoured-and-returned-across-directly-obstructed-slot");
const report={evidence,scenario,...(scenario==="helm"?{helmLog,helmRoute}:{}),issueTick,sent,spec,ticks,time:round(state.time),endReason:state.endReason,startHash,finalHash:fleetCalibrationStateHash(state),
  version:revision,sourceHash,experimental,orderCalls:sent.length,leader:richelieu,
  witnessDefinition:{sampleSeconds:period*FIXED_STEP,dwellSeconds:dwell,minimumSidewaysTravelMeters:lateralRequired,minimumDisplacementMeters:courseTravelRequired,
    requires:"Strict gate: after an initial sustained station, terrain blocks the direct segment to the ORIGINAL station. Only a physical detour with >=1 s of avoidance, no sampled center segment crossing and a sustained return counts. Ahead-only and first rendezvous are reported separately."},
  results,failed};
const outputDir=join(dir,sourceHash.slice(0,12));
mkdirSync(outputDir,{recursive:true});
writeFileSync(join(outputDir,experimental?"experimental.json":"default.json"),JSON.stringify(report,null,2)+"\n");
console.log(JSON.stringify({experimental,evidence,ticks,failed,ships:results.map(r=>({ship:r.ship,order:r.receipt.kind,
  first:r.firstEstablishedAt,deadAt:r.deadAt,blocked:r.blockedSeconds,lost:r.lostTicks,
  witnesses:r.witnesses.filter(w=>w.ok).map(w=>[w.time,w.confirmedAt,w.departedAfterFormation,round(w.travel),round(w.maxSide)])}))}));
if(failed.length)process.exitCode=1;

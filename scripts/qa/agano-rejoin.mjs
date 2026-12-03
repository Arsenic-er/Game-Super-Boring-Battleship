// Replay the unchanged fleet-surface-orders opening; only Agano may earn a rejoin.
// Node 24: node scripts/qa/agano-rejoin.mjs --ref=<baseline-sha>|--working [--label=name]
// An unmet gameplay gate is exit 1. Reports are immutable, content-addressed server artifacts.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const args=process.argv.slice(2), arg=args[0], label=args[1]?.slice(8)??'replay',overlay=args[2]?.slice(12);
assert.ok(args.length<=3 && (!args[2]||/^--formation=\.qa\/agano-fix\/[A-Za-z0-9_/-]+\.ts$/.test(args[2])) && (!args[1]||/^--label=[A-Za-z0-9_-]+$/.test(args[1])) && (arg==='--working'||/^--ref=[A-Fa-f0-9]{7,40}$/.test(arg??'')),'Use --working or --ref=<sha> and optional --label=name');
const root=fileURLToPath(new URL('../../',import.meta.url));
const git=(...a)=>execFileSync('git',a,{cwd:root,encoding:'utf8',maxBuffer:50_000_000});
const fromGit=arg!=='--working', revision=git('rev-parse',fromGit?arg.slice(6):'HEAD').trim(), source=new Map(), hash=createHash('sha256');
const files=(fromGit?git('ls-tree','-r','--name-only',revision,'src','tests/helpers'):git('ls-files','--cached','--others','--exclude-standard','src','tests/helpers')).trim().split('\n').filter(n=>n.endsWith('.ts')).sort();
for(const f of files){const s=overlay&&f==='src/controllers/surfaceFormation.ts'?readFileSync(join(root,overlay),'utf8'):fromGit?git('show',revision+':'+f):readFileSync(join(root,f),'utf8');source.set(join(root,f),s);hash.update(f).update('\0').update(s).update('\0');}
const srcSha256=hash.digest('hex'), harnessSha256=createHash('sha256').update(readFileSync(fileURLToPath(import.meta.url))).digest('hex');
registerHooks({
  resolve(id,ctx,next){try{return next(id,ctx);}catch(e){if(!id.startsWith('.')||e.code!=='ERR_MODULE_NOT_FOUND')throw e;return next(id+'.ts',ctx);}},
  load(url,ctx,next){const r=next(url,ctx);if(!url.startsWith('file:'))return r;const path=fileURLToPath(url),s=source.get(path);
    if(path.startsWith(join(root,'src')+'/') && path.endsWith('.ts'))assert.ok(s!=null,'Unpinned source: '+path);
    return s===undefined?r:{...r,source:s};}
});
const {createFleetCalibration,fleetCalibrationStateHash}=await import('../../tests/helpers/fleetCalibration.ts');
const {LocalBattleSession}=await import('../../src/session/localBattleSession.ts');
const {FIXED_STEP:dt,BATTLE_DURATION_SECONDS}=await import('../../src/sim/config.ts');
const {shipTerrainFootprintContact}=await import('../../src/sim/shipFootprint.ts');
const {firstNavigationHazard,shipDraftMeters}=await import('../../src/maps/atollMap.ts');
const {forwardStoppingDistance}=await import('../../src/sim/navigationKinematics.ts');
const {getShipClass}=await import('../../src/ships/classes.ts');
const {SurfaceFormationNavigator}=await import('../../src/controllers/surfaceFormation.ts');
const spec={teamSize:7,seed:464852,weather:'clear',aviation:'fleet-support',side:'default',rosterOrder:'a-then-b',swapTeamLabels:false};
const state=createFleetCalibration(spec), startHash=fleetCalibrationStateHash(state);
assert.equal(startHash,'89c1cf90b74c4eb3b7d9f64507eed39fdd79e57bc357a6b6ef068baaf684ba3b','Changed original 7v7 canonical state');
assert.equal(dt,1/60);assert.equal(BATTLE_DURATION_SECONDS,1200);
assert.ok(state.ships.length===14&&state.ships.every(s=>s.aiControlled&&!s.isTestTarget&&!s.developer?.enabled)&&state.airSquadrons.length>0);
const session=new LocalBattleSession(state), human=new Map(), find=id=>state.ships.find(s=>s.id===id);
const a=find('calibration-a-3'), leader=find('calibration-a-5'), other=find('calibration-a-1');
assert.equal(a.shipClassId,'agano');assert.equal(leader.shipClassId,'richelieu');
const calls=[], send=session.setSurfaceOrder.bind(session);
session.setSurfaceOrder=(...args)=>{calls.push({t:state.time,args});return send(...args);};
assert.ok(session.setSurfaceOrder(other.id,'follow',leader.id));assert.ok(session.setSurfaceOrder(a.id,'cover',leader.id));
const orderRef=a.surfaceOrder, order={...orderRef};assert.deepEqual(order,{kind:'cover',targetId:leader.id,slot:0,issuedAt:0});
const r=n=>Math.round(n*1000)/1000, p=v=>({x:v.x,z:v.z}), small=v=>[r(v.x),r(v.z)], dist=(x,y)=>Math.hypot(x.x-y.x,x.z-y.z);
const ray=(o,h,n)=>({x:o.x+Math.sin(h)*n,y:0,z:o.z+Math.cos(h)*n});
const draft=shipDraftMeters('agano'),aHull=getShipClass('agano'),lHull=getShipClass('richelieu');
const clearance=Math.max(290,(aHull.length+lHull.length)*.94),radius=Math.max(120,aHull.length*.85);
// Original unmodified cover slot zero formula; no telemetry, alternates, clamped/relay stations or tunable radius.
assert.ok(Math.abs(radius-147.985)<1e-8);
const nominal=()=>{const sn=Math.sin(leader.heading),cs=Math.cos(leader.heading);return {x:leader.position.x+clearance*(.55*sn+1.25*cs),y:leader.position.y,z:leader.position.z+clearance*(.55*cs-1.25*sn)};};
const pos=(v)=>({x:v.x,y:0,z:v.z});
const terrain=(u,v)=>firstNavigationHazard(state.mapId,u,v,draft,0)?.zone.id??null;
const foot=s=>shipTerrainFootprintContact(state.mapId,s.shipClassId,s);
const rawFn=SurfaceFormationNavigator.prototype.command;
let raw,frame=0,orderLost=0,holdStart=null,firstHold=null,lastHold=null,tailHold=null,final=null;
const trace=[],names=['direct','ahead'],events=[],active={},witnesses=[],stats={},contact={},blocked={direct:0,ahead:0};
// Count off-station stops separately: a stationary leader may legitimately hold position.
const maxOffStationStopSeconds=120; let stopAwayFrames=0, longestStopAwayFrames=0;
const observed=[a,leader];
const watchWindow={from:600,to:820,aganoMeters:0,stoppedFrames:0,peakMps:0};
for(const s of observed){
  stats[s.id]={travel:0,last300:0,last60:0,peak:0,stoppedFrames:0,longestStop:0,longestStopEnd:null,run:0,aliveFrames:0,firstDead:null};
  contact[s.id]={checked:0,blocked:0,first:null};
}
const prev=new Map(observed.map(s=>[s.id,p(s.position)]));
SurfaceFormationNavigator.prototype.command=function(o){
  const res=rawFn.call(this,o);
  if(o.self.id===a.id&&res){raw={origin:pos(o.self.position),at:o.time,heading:res.heading,horizon:res.waypointDistance==null?1000:Math.max(120,Math.min(1000,Math.max(res.waypointDistance,forwardStoppingDistance(o.self))+aHull.length*.6))};}
  return res;
};
function note(k,e){if(events.length<60)events.push({event:k,...e});}
const tNow=()=>frame/60;
function snapshot(gap,station,direct,speed){
  return {t:r(tNow()),agano:small(a.position),leader:small(leader.position),station:small(station),gap:r(gap),
    actualMps:r(speed),indicatedKnots:r(a.speedKnots),leaderKnots:r(leader.speedKnots),direct,mode:a.aiDecision?.surfaceOrder?.phase??null};
}
try{
  while(state.status==='running'&&frame<72000){
    raw=null;session.step(human,dt);frame++;const t=tNow();
    let speed=0,delta=0;
    for(const s of observed){
      const st=stats[s.id],c=contact[s.id],here=s.position,meters=dist(prev.get(s.id),here);assert.ok(Number.isFinite(meters));prev.set(s.id,p(here));
      if(s.hull<=0){st.firstDead??=r(t);continue;}
      const result=foot(s);c.checked++;if(result.blocked){c.blocked++;c.first??={t:r(t),position:small(here),zones:result.zoneIds,boundary:result.boundary};}
      st.aliveFrames++;st.travel+=meters;if(frame>54000)st.last300+=meters;if(frame>68400)st.last60+=meters;
      const mps=meters/dt;st.peak=Math.max(st.peak,mps);st.finalMps=r(mps);
      if(mps<=.05){st.stoppedFrames++;if(st.run===0)st.runStart={from:r(t-dt),position:small(here),phase:s.aiDecision?.surfaceOrder?.phase??null};st.run++;if(st.run>st.longestStop){st.longestStop=st.run;st.longestStopEnd=r(t);st.longestStopStart=st.runStart;}}else st.run=0;
      if(s===a&&frame>36000&&frame<=49200){watchWindow.aganoMeters+=meters;watchWindow.peakMps=Math.max(watchWindow.peakMps,mps);if(mps<=.05)watchWindow.stoppedFrames++;}
      if(s===a){speed=mps;delta=meters;}
    }
    if(a.surfaceOrder!==orderRef||!a.surfaceOrder||a.surfaceOrder.kind!==order.kind||a.surfaceOrder.slot!==order.slot||a.surfaceOrder.issuedAt!==order.issuedAt||a.surfaceOrder.targetId!==order.targetId)orderLost++;
    if(a.hull<=0||leader.hull<=0){tailHold=null;continue;}
    const station=nominal(),gap=dist(a.position,station),direct=terrain(a.position,station);
    const near=gap<=radius&&!direct, phase=a.aiDecision?.surfaceOrder?.phase,heading=a.aiDecision?.desiredHeading;
    stopAwayFrames=!near && speed<=.05 ? stopAwayFrames+1 : 0;
    longestStopAwayFrames=Math.max(longestStopAwayFrames,stopAwayFrames);
    let ahead=null;
    if(raw&&Math.abs((frame-1)*dt-raw.at)<.00001&&phase==='avoiding'&&a.aiDecision.phase!=='evading'&&a.aiDecision.phase!=='withdrawing'
      &&Number.isFinite(heading)&&Math.abs(Math.atan2(Math.sin(raw.heading-heading),Math.cos(raw.heading-heading)))>.35){
      const rawZone=terrain(raw.origin,ray(raw.origin,raw.heading,raw.horizon));
      if(rawZone&&!terrain(raw.origin,ray(raw.origin,heading,raw.horizon)))ahead=rawZone;
    }
    const eye=()=>snapshot(gap,station,direct,speed);
    if(near){
      holdStart??=frame;
      if(frame-holdStart>=300){lastHold=frame;if(!firstHold){firstHold={...eye(),entered:r(holdStart/60)};note('initial-five-second-hold',firstHold);}}
    }else holdStart=null;
    tailHold=holdStart;
    for(const [kind,zone] of [['direct',direct],['ahead',ahead]]){
      if(zone)blocked[kind]++;
      if(!active[kind]&&zone&&lastHold!=null&&gap>radius*1.2){
        const start=kind==='direct'?pos(a.position):raw.origin;
        const dx=kind==='direct'?station.x-start.x:Math.sin(raw.heading),dz=kind==='direct'?station.z-start.z:Math.cos(raw.heading);
        const len=Math.hypot(dx,dz);active[kind]={kind,zone,start,heading:Math.atan2(dx,dz),dx:dx/len,dz:dz/len,t0:frame,
          lastPriorHold:r(lastHold/60),begin:eye(),distance:0,side:0,move:0,avoidingFrames:0,blockedFrames:0,bestAt:null,nearSide:0,nearMove:0,nearAt:null};
        if(kind==='ahead')active[kind].originalRay={origin:small(raw.origin),heading:raw.heading,horizon:r(raw.horizon),finalHeading:heading};
        note('blocked-'+kind,{zone,...eye()});
      }
      const e=active[kind];if(!e)continue;
      if(frame>e.t0)e.distance+=delta;
      if(zone===e.zone){e.blockedFrames++;if(phase==='avoiding')e.avoidingFrames++;}
      const x=a.position.x-e.start.x,z=a.position.z-e.start.z,side=Math.abs(x*e.dz-z*e.dx);e.move=Math.max(e.move,Math.hypot(x,z));
      // Far-later travel chasing a moving leader cannot count as physical island avoidance.
      // Require sideways displacement near onset while this same hazard is still present.
      if(zone===e.zone && phase==='avoiding' && frame-e.t0<=120*60 && Math.hypot(x,z)<=1500){
        e.nearMove=Math.max(e.nearMove,Math.hypot(x,z));
        if(side>e.nearSide){e.nearSide=side;e.nearAt=eye();}
      }
      if(side>e.side){e.side=side;e.bestAt={t:r(t),position:small(a.position)};}
      if(holdStart!=null&&holdStart>e.t0&&frame-holdStart>=300){
        const w={kind:e.kind,zone:e.zone,lastPriorHold:e.lastPriorHold,blockedAt:e.begin,originalRay:e.originalRay,
          priorBearing:r(e.heading),lateral:r(e.nearSide),lateralAt:e.nearAt,displacedWhileObstructed:r(e.nearMove),totalLateralBeforeReturn:r(e.side),totalDisplacement:r(e.move),traveled:r(e.distance),
          blockedSeconds:r(e.blockedFrames/60),avoidingBlockedSeconds:r(e.avoidingFrames/60),returnedAt:r(holdStart/60),confirmed:eye(),
          heldSeconds:r((frame-holdStart)/60),chordFromBlockedPoseToReturnedPose:terrain(e.start,a.position),
          qualifies:e.nearSide>=35&&e.nearMove>=75&&e.avoidingFrames>=60};
        witnesses.push(w);note('rejoined-'+kind,{zone:e.zone,qualified:w.qualifies,...eye()});delete active[kind];
      }
    }
    if(frame%1200===0||frame===72000)trace.push(eye());final=eye();
  }
}finally{SurfaceFormationNavigator.prototype.command=rawFn;}
for(const s of observed){const st=stats[s.id];st.hull=r(s.hull);st.finalKnots=r(s.speedKnots);st.meanMps=r(st.travel/(st.aliveFrames*dt));st.longestStopSeconds=r(st.longestStop/60);st.stopSeconds=r(st.stoppedFrames/60);
  for(const key of ['travel','last300','last60','peak'])st[key]=r(st[key]);delete st.run;delete st.runStart;}
const validEnd=frame===72000&&state.endReason==='time', finalInSlot=validEnd&&a.hull>0&&leader.hull>0&&tailHold!=null;
const gates={completed:validEnd,noExtendedOffStationStop:longestStopAwayFrames<=maxOffStationStopSeconds/dt,unchangedOrder:calls.length===2&&orderLost===0,bothSurvived:observed.every(s=>s.hull>0),
  aganoHullClearEveryTick:contact[a.id].blocked===0&&contact[a.id].checked===72000,
  firstHold:!!firstHold,aganoRejoin:witnesses.some(w=>w.qualifies),endInOriginalSlotForFiveSeconds:finalInSlot && frame-tailHold>=300};
const failed=Object.keys(gates).filter(k=>!gates[k]);
const hullDiagnostics={aganoClear:gates.aganoHullClearEveryTick,flagshipClear:contact[leader.id].blocked===0&&contact[leader.id].checked===72000,allWatchedClear:observed.every(s=>contact[s.id].blocked===0&&contact[s.id].checked===72000)};
watchWindow.aganoMeters=r(watchWindow.aganoMeters);watchWindow.peakMps=r(watchWindow.peakMps);watchWindow.stoppedSeconds=r(watchWindow.stoppedFrames/60);
const report={format:1,maxOffStationStopSeconds,longestOffStationStopSeconds:r(longestStopAwayFrames*dt),missionVerdict:failed.length?'fail':'pass',hullDiagnostics,watchWindow,label,revision,srcSha256,harnessSha256,fromGit,overlay,spec,startHash,finalHash:fleetCalibrationStateHash(state),
  frames:frame,end:state.endReason,orders:calls,original:order,orderLost,radius:r(radius),
  definitions:{hold:'Unmodified nominal slot geometry, zero-margin draft-clear center segment, >=5 consecutive seconds at 60 Hz. No alternate or telemetry slot.',
    ahead:'Immediate pre-step live formation request hits terrain; geometrically clear final course differs by >0.35 rad inside the same actual limited horizon; excludes evading/withdrawal.',
    lateral:'Physical perpendicular departure from obstructed ray >=35 m and displacement >=75 m while still avoiding that same hazard, within 120 s / 1500 m from encounter; >=1 s avoiding when blocked. Distant motion cannot count.',
    stationary:'Actual post-physics movement <=0.05 m/s irrespective of AI phase; no inactivity filter. Hull footprints checked in each actual integrated pose of both observed ships while alive.'},
  primaryWitness:(witnesses.find(w=>w.qualifies&&w.kind==='direct')??witnesses.find(w=>w.qualifies))?.kind??null,firstHold,blockedSeconds:Object.fromEntries(names.map(k=>[k,r(blocked[k]/60)])),witnesses,events,
  unfinished:Object.fromEntries(Object.entries(active).map(([k,e])=>[k,{zone:e.zone,from:e.t0/60,blockedAt:e.begin,lateralWhileObstructed:r(e.nearSide),displacedWhileObstructed:r(e.nearMove),traveled:r(e.distance),avoidingBlockedSeconds:r(e.avoidingFrames/60)}])),
  final:final&&{...final,inSlotAtBattleEnd:finalInSlot,unbrokenFinalHoldSeconds:finalInSlot?r((frame-tailHold)/60):0},stats,contact,trace20s:trace,gates,failed};
const dir=join(root,'.qa','agano-fix','verify',harnessSha256.slice(0,12),srcSha256.slice(0,12),revision.slice(0,12),fromGit?'git':'working');mkdirSync(dir,{recursive:true});
const out=join(dir,label+'.json'), saved=JSON.stringify(report,null,2)+'\n';
try{writeFileSync(out,saved,{flag:'wx'});}catch(e){if(e.code!=='EEXIST'||readFileSync(out,'utf8')!==saved)throw e;}
console.log(JSON.stringify({out,srcSha256,mission:report.missionVerdict,hullDiagnostics,watchWindow,firstHold:firstHold?.t,frames:frame,end:state.endReason,final:report.final,agano:stats[a.id],contacts:contact,witnesses:witnesses.filter(w=>w.qualifies).map(w=>[w.kind,w.blockedAt.t,w.confirmed.t,w.lateral]),failed}));
if(failed.length)process.exitCode=1;

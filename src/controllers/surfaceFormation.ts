import { battleMapDefinition, canExitNavigationContact, firstNavigationHazard, shipDraftMeters, type BattleMapId } from "../maps/atollMap";
import { constrainShipTerrainMotion, shipTerrainFootprintContact } from "../sim/shipFootprint";
import { getShipClass } from "../ships/classes";
import { forwardStoppingDistance } from "../sim/navigationKinematics";
import { shipSpeedMetersPerSecond } from "../sim/config";
import type { FriendlyShipObservation, Observation, ShipState, SurfaceOrder, SurfaceOrderTelemetry, Vec3 } from "../sim/types";
import { ObjectiveCaptureNavigator, type ObjectiveCapturePlan } from "./objectiveCaptureNavigation";

type Own = Pick<ShipState, "shipClassId">;
type Leader = Pick<FriendlyShipObservation, "position" | "heading" | "shipClassId">;
const distance = (a: Vec3, b: Vec3): number => Math.hypot(a.x - b.x, a.z - b.z);
export function surfaceStationRadius(ship: Own): number { return Math.max(120, getShipClass(ship.shipClassId).length * .85); }

/** Follow astern; cover the moving leader's forward flank. Stable slots prevent stacking. */
export function surfaceFormationStation(ship: Own, leader: Leader, order: SurfaceOrder, alternate = 0): Vec3 {
  const clearance = Math.max(290, (getShipClass(ship.shipClassId).length + getShipClass(leader.shipClassId).length) * .94);
  const slot = order.slot, row = Math.floor(slot / 2);
  let fore = order.kind === "follow" ? -clearance * (1 + Math.ceil(slot / 2) * .85) : clearance * (.55 - row * .8);
  let side = (slot % 2 === 0 ? 1 : -1) * clearance * (order.kind === "follow" ? (slot === 0 ? 0 : .6) : 1.25);
  if (alternate === 1) { fore -= clearance * .65; side *= .75; }
  if (alternate === 2) { side = side === 0 ? clearance : -side; }
  if (alternate === 3) { fore -= clearance * .75; side = side === 0 ? -clearance : -side * .75; }
  if (alternate === 4) { fore = -clearance * (1 + slot * .75); side = 0; }
  const sin = Math.sin(leader.heading), cos = Math.cos(leader.heading);
  return { x: leader.position.x + fore * sin + side * cos, y: leader.position.y,
    z: leader.position.z + fore * cos - side * sin };
}

/** Bridge a conservative graph start buffer using real hull geometry. No
 * displacement is applied here. Check the turn and short translation sweep;
 * the simulation still integrates and checks every actual step. */
function bufferExit(mapId: BattleMapId, self: Readonly<ShipState>, braked = false) {
  const hull=getShipClass(self.shipClassId), pad=Math.max(hull.beam*.6+12,hull.length*.18), draft=shipDraftMeters(self.shipClassId)+1;
  if ((!braked && !firstNavigationHazard(mapId,self.position,self.position,draft,pad))
    || shipTerrainFootprintContact(mapId,self.shipClassId,self).blocked) return;
  const headings = [0,1,-1,2,-2,3,-3,4,-4,5,-5,6,-6,7,-7,8].map(n=>self.heading+n*Math.PI/8);
  for(const run of [48,96,150,230]) for(const heading of headings) {
    const end={x:self.position.x+Math.sin(heading)*run,y:self.position.y,z:self.position.z+Math.cos(heading)*run};
    if(firstNavigationHazard(mapId,end,end,draft,braked ? Math.hypot(hull.beam,hull.length)*.5+55 : pad+12)) continue;
    const sweptClear=(from:{position:Vec3;heading:number},to:{position:Vec3;heading:number})=>{
      const r=constrainShipTerrainMotion(mapId,self.shipClassId,from,to);
      return !r.blocked&&!r.rotationBlocked&&!r.budgetExhausted&&!r.contact.blocked;
    };
    let clear=true, pose={position:self.position,heading:self.heading};
    const turns=Math.ceil(Math.abs(heading-self.heading)/.13);
    for(let i=1;i<=turns&&clear;i++) {
      const next={position:self.position,heading:self.heading+(heading-self.heading)*i/turns};
      clear=sweptClear(pose,next);pose=next;
    }
    const steps=Math.ceil(run/24);
    for(let i=1;i<=steps&&clear;i++){
      const next={position:{x:self.position.x+(end.x-self.position.x)*i/steps,y:self.position.y,
        z:self.position.z+(end.z-self.position.z)*i/steps},heading};
      clear=sweptClear(pose,next);pose=next;
    }
    if(clear) return end;
  }
}

export interface FormationSteering { bufferExit?: boolean; waypointDistance?: number; heading: number; throttle: number; telemetry: SurfaceOrderTelemetry }
export class SurfaceFormationNavigator {
  private readonly route = new ObjectiveCaptureNavigator();
  private order?: SurfaceOrder;
  private plan?: ObjectiveCapturePlan;
  private nextPlan = 0;
  private alternate = 0;
  private localExit = false;
  private relay?: Vec3;
  private nextCoastCheck = 0;
  private coastBrake = false;
  private lastSample?: { station: Vec3; time: number; vx: number; vz: number };

  command(o: Observation): FormationSteering | undefined {
    const order = o.self.surfaceOrder;
    if (order !== this.order) {
      this.order = order; this.route.reset(); this.plan = undefined; this.nextPlan = 0; this.alternate = 0; this.relay = undefined; this.coastBrake = false; this.lastSample = undefined;
    }
    if (!order) return;
    const leader = o.friendlies.find(s => s.id === order.targetId && s.hullRatio > 0);
    if (!leader) return;
    const radius = surfaceStationRadius(o.self);
    const hull = getShipClass(o.self.shipClassId);
    const extent = battleMapDefinition(o.mapId).halfExtentMeters - Math.hypot(hull.length, hull.beam) * .5 - 15;
    const stationFor = (candidate: number) => {
      const p = surfaceFormationStation(o.self, leader, order, candidate);
      return { x: Math.max(-extent, Math.min(extent, p.x)), y: p.y, z: Math.max(-extent, Math.min(extent, p.z)) };
    };
    // A moving nominal slot can cross a reef. Prefer a reachable slot on the
    // same flank, then the other flank, then the wake. Reconsider the original
    // every two seconds without replacing the player's order or stacking slots.
    if (!this.plan || o.time >= this.nextPlan) {
      const old = this.alternate; this.localExit = false;
      this.plan = { mode: "recovery", arrivalRadiusMeters: radius };
      let fallback: { candidate: number; plan: ObjectiveCapturePlan } | undefined;
      for (let candidate = 0; candidate < 5; candidate++) {
        const goal = stationFor(candidate);
        if (shipTerrainFootprintContact(o.mapId, o.self.shipClassId, {position: goal, heading: leader.heading}).blocked
          || distance(goal, leader.position) < (hull.length + getShipClass(leader.shipClassId).length) * .55) continue;
        // Consider the leader's near-future station too. A rapidly moving
        // flank must not drag the follower into a shoal before the next turn.
        const anticipation = Math.max(0, shipSpeedMetersPerSecond(leader.speedKnots)) * 18;
        const future = { x: goal.x+Math.sin(leader.heading)*anticipation, y: goal.y, z: goal.z+Math.cos(leader.heading)*anticipation };
        if (anticipation > 5 && firstNavigationHazard(o.mapId,goal,future,shipDraftMeters(o.self.shipClassId)+1,
          Math.max(hull.beam*.6+12,hull.length*.35))) continue;
        // A station on the other side of an island cannot screen the leader.
        if (firstNavigationHazard(o.mapId, leader.position, goal, shipDraftMeters(o.self.shipClassId), 0)) continue;
        // Compensate the graph's 0.3-radius station offset to request this exact goal.
        const plan = this.route.plan(o.mapId, o.self, { center: { ...goal, x: goal.x + .3 }, radius: 1 }, 0, o.time);
        if (plan.mode === "recovery") continue;
        const routed = plan.mode === "waypoint" ? this.route.visibleContinuation(o.mapId, o.self) ?? plan : plan;
        if (routed.mode === "waypoint") {
          // Prefer an immediately reachable slot; keep the first safe detour
          // if all available positions require sailing around an obstacle.
          fallback ??= { candidate, plan: routed };
          continue;
        }
        this.alternate = candidate;
        this.plan = routed;
        break;
      }
      if (this.plan.mode === "recovery" && fallback) {
        this.alternate = fallback.candidate;
        this.plan = fallback.plan;
      }
      if (this.relay && distance(this.relay, o.self.position) < 12) this.relay=undefined;
      if (!this.relay && (this.plan.mode==="recovery" || (this.coastBrake && Math.abs(o.self.speedKnots)<1.5))) {
        this.relay=bufferExit(o.mapId,o.self,this.coastBrake);
      }
      if (this.relay) { this.localExit = true; this.plan={mode:"waypoint",point:this.relay,arrivalRadiusMeters:12}; }
      if (old !== this.alternate) this.lastSample = undefined;
      this.nextPlan = o.time + 2;
    }
    const station = stationFor(this.alternate), gap = distance(o.self.position, station);
    const detour = this.plan.mode === "waypoint" || this.plan.mode === "recovery";
    const maxSpeed = Math.max(1, shipSpeedMetersPerSecond(hull.maxSpeedKnots * o.self.performance.maxSpeedMultiplier));
    const last = this.lastSample, dt = last ? o.time - last.time : 0;
    let vx = Math.sin(leader.heading) * shipSpeedMetersPerSecond(leader.speedKnots);
    let vz = Math.cos(leader.heading) * shipSpeedMetersPerSecond(leader.speedKnots);
    if (last && dt > 0 && dt <= .25) {
      const alpha = dt / (1 + dt);
      vx = last.vx + alpha * ((station.x - last.station.x) / dt - last.vx);
      vz = last.vz + alpha * ((station.z - last.station.z) / dt - last.vz);
    }
    this.lastSample = { station, time: o.time, vx, vz };
    const point = detour ? this.plan.point : station;
    // Match the velocity of the slot (including a rotating leader), then
    // correct the position error. A ship ahead of the slot must slow down,
    // not add the leader's speed to its return speed.
    let dx = point ? point.x - o.self.position.x : 0, dz = point ? point.z - o.self.position.z : 0;
    if (!detour) {
      const settling = Math.hypot(vx, vz) < .3 && gap < radius * .45;
      dx = settling ? 0 : vx + dx / 18;
      dz = settling ? 0 : vz + dz / 18;
    }
    const magnitude = Math.hypot(dx, dz);
    const heading = magnitude < .1 ? o.self.heading : Math.atan2(dx, dz);
    const error = Math.abs(Math.atan2(Math.sin(heading - o.self.heading), Math.cos(heading - o.self.heading)));
    // Do not orbit compact slots at cruising speed while the helm is still
    // turning to face them. This is a throttle order, never a pose adjustment.
    const closeCorner = detour && point && distance(point, o.self.position) < 400;
    const nearStoppedSlot = !detour && Math.hypot(vx,vz) < 1 && gap < radius * 3;
    const alignmentCap = nearStoppedSlot ? Math.max(0, Math.cos(error)) ** 2
      : closeCorner ? .015 + .985 * Math.max(0, Math.cos(error)) ** 2
      : .07 + .93 * Math.max(0, Math.cos(error));
    const target = !point ? 0 : detour ? Math.min(.86, Math.max(.1, distance(point, o.self.position) / 500))
      : Math.min(1, magnitude / maxSpeed);
    // The target bearing can already be safe while the hull is still turning
    // toward a shoal. Leave stopping room along the actual bow, with clearance
    // for the whole rotating ship. Only the explicitly ordered follower pays
    // for this bounded local check.
    if (o.time >= this.nextCoastCheck) {
      this.nextCoastCheck = o.time + .25;
      const draft = shipDraftMeters(o.self.shipClassId), pad = Math.hypot(hull.length,hull.beam)*.5 + 8;
      const length = Math.min(1000, forwardStoppingDistance(o.self) + Math.max(30,shipSpeedMetersPerSecond(o.self.speedKnots)*3));
      const at = (len:number) => ({x:o.self.position.x+Math.sin(o.self.heading)*len,y:o.self.position.y,z:o.self.position.z+Math.cos(o.self.heading)*len});
      const risk=firstNavigationHazard(o.mapId,o.self.position,at(length),draft,pad);
      this.coastBrake=!!risk && !(risk.distanceFraction === 0 && canExitNavigationContact(o.mapId,o.self.position,at(2),draft,pad));
    }
    const throttle = this.localExit ? (error > .22 ? 0 : .2) : this.coastBrake ? 0 : Math.min(target, alignmentCap);
    return { heading, throttle, bufferExit:this.localExit, waypointDistance: point ? distance(o.self.position, point) : undefined, telemetry: { station, distanceMeters: gap,
      phase: detour || this.coastBrake ? "avoiding" : gap <= radius ? "on-station" : "rejoining" } };
  }
}

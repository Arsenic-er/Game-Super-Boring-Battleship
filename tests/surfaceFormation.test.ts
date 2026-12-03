import { describe, expect, it } from "vitest";
import { createDeveloperShipState, createInitialState, observe } from "../src/sim/simulation";
import { LocalBattleSession } from "../src/session/localBattleSession";
import { SurfaceFormationNavigator, surfaceFormationStation, surfaceStationRadius } from "../src/controllers/surfaceFormation";
import { shipTerrainFootprintContact } from "../src/sim/shipFootprint";
import { firstNavigationHazard, shipDraftMeters } from "../src/maps/atollMap";
import { FIXED_STEP } from "../src/sim/config";
import type { Team } from "../src/sim/types";

function setup() {
  const state = createInitialState(123, "sea-trials");
  const make = (id: string, team: Team, x: number, z: number) => createDeveloperShipState({
    id, team, shipClassId: id === "player" ? "richelieu" : "fletcher", position: { x, y: 0, z },
    heading: Math.PI / 2, aiControlled: id !== "player", mainGunMounts: 0, torpedoLauncherMounts: 0, secondaryGunIds: [],
  });
  const leader = make("player", "player", 780, 1640);
  const follower = make("wing", "player", 3120, 1640);
  const second = make("ally", "player", 4100, -1000);
  const red = make("opponent", "enemy", -4000, 4100);
  state.ships = [leader, follower, second, red]; state.mapId = "atoll-prototype";
  return { state, leader, follower, second, red, session: new LocalBattleSession(state) };
}
describe("persistent local surface orders", () => {
  it("rejects hostile, human, cyclic, dead and dummy orders; validates a replacement before deleting the old one", () => {
    const { session:s, follower:f, second:a, red, leader, state } = setup();
    expect(s.setSurfaceOrder(red.id, "follow",a.id)).toBe(false);
    expect(s.setSurfaceOrder(leader.id, "cover",f.id)).toBe(false);
    expect(s.setSurfaceOrder(f.id,"cover",a.id)).toBe(true);
    const order = f.surfaceOrder;
    expect(s.setSurfaceOrder(f.id,"cover",a.id)).toBe(true);
    expect(f.surfaceOrder).toBe(order);
    expect(s.setSurfaceOrder(a.id,"follow",f.id)).toBe(false);
    expect(s.setSurfaceOrder(f.id,"follow",f.id)).toBe(false);
    expect(s.setSurfaceOrder(f.id,"follow",red.id)).toBe(false);
    a.isTestTarget=true; expect(s.setSurfaceOrder(f.id,"follow",a.id)).toBe(false);
    expect(f.surfaceOrder).toBe(order);
    a.isTestTarget=false; a.hull=0; s.step(new Map(), FIXED_STEP);
    expect(f.surfaceOrder).toBeUndefined();
    expect(s.setSurfaceOrder(f.id,"follow",a.id)).toBe(false);
    expect(s.setSurfaceOrder(f.id,"follow",leader.id)).toBe(true);
    expect(s.setSurfaceOrder(f.id,"cancel")).toBe(true);
    expect(f.surfaceOrder).toBeUndefined();
    expect(s.setSurfaceOrder(f.id,"follow",leader.id)).toBe(true);
    s.step(new Map([[f.id,{throttle:0,rudder:0,aimPoint:{x:0,y:0,z:100},fire:false}]]),FIXED_STEP);
    expect(f.surfaceOrder).toBeUndefined();
    state.status="draw"; expect(s.setSurfaceOrder(f.id,"follow",leader.id)).toBe(false);
  });
  it("distinguishes following from forward-flank cover, deconflicts extra slots and accepts a replacement", () => {
    const { session:s, follower:f, second:a, leader:l } = setup();
    expect(s.setSurfaceOrder(f.id,"follow",l.id)).toBe(true);
    expect(s.setSurfaceOrder(a.id,"follow",l.id)).toBe(true);
    const fStation = surfaceFormationStation(f,l,f.surfaceOrder!), aStation = surfaceFormationStation(a,l,a.surfaceOrder!);
    expect(fStation.x).toBeLessThan(l.position.x);
    expect(Math.hypot(fStation.x-aStation.x,fStation.z-aStation.z)).toBeGreaterThan(150);
    expect(s.setSurfaceOrder(f.id,"cover",l.id)).toBe(true);
    const guard = surfaceFormationStation(f,l,f.surfaceOrder!);
    expect(guard.x).toBeGreaterThan(l.position.x);
    expect(Math.abs(guard.z-l.position.z)).toBeGreaterThan(250);
  });
  it("uses a reachable whole-hull-clear station when its flank falls on land, then restores the original slot", () => {
    const {state,leader,session}=setup();
    const escort=createDeveloperShipState({id:"escort",team:"player",shipClassId:"edinburgh",
      position:{x:0,y:0,z:0},heading:0,aiControlled:true,mainGunMounts:0,torpedoLauncherMounts:0,secondaryGunIds:[]});
    state.ships=[leader,escort];leader.position={x:-1450,y:0,z:400};leader.heading=0;
    expect(session.setSurfaceOrder(escort.id,"cover",leader.id)).toBe(true);
    const order=escort.surfaceOrder!, nav=new SurfaceFormationNavigator();
    const nominal=surfaceFormationStation(escort,leader,order);
    expect(shipTerrainFootprintContact(state.mapId,escort.shipClassId,{position:nominal,heading:0}).blocked).toBe(true);
    const selected=nav.command(observe(state,escort.id))!;
    expect(selected.telemetry.station).not.toEqual(nominal);
    expect(shipTerrainFootprintContact(state.mapId,escort.shipClassId,{position:selected.telemetry.station,heading:0}).blocked).toBe(false);
    expect(selected.throttle).toBeGreaterThan(0);
    leader.position={x:-3000,y:0,z:0};state.time=3;
    expect(nav.command(observe(state,escort.id))!.telemetry.station).toEqual(surfaceFormationStation(escort,leader,order));
    expect(escort.surfaceOrder).toBe(order);
  });

  it("uses the reachable flank while a shoal cuts the direct leg to the preferred station", () => {
    const { state, leader, session } = setup();
    leader.position = { x: 300, y: 0, z: -1400 }; leader.heading = 0;
    const escort = createDeveloperShipState({ id: "escort", team: "player", shipClassId: "agano",
      position: { x: 300, y: 0, z: -700 }, heading: 0, aiControlled: true });
    state.ships = [leader, escort];
    expect(session.setSurfaceOrder(escort.id, "cover", leader.id)).toBe(true);
    const order = escort.surfaceOrder!;
    const preferred = surfaceFormationStation(escort, leader, order);
    const hazardTo = (to: typeof preferred) =>
      firstNavigationHazard(state.mapId, escort.position, to, shipDraftMeters(escort.shipClassId), 0);
    expect(shipTerrainFootprintContact(state.mapId, escort.shipClassId, { position: preferred, heading: 0 }).blocked).toBe(false);
    expect(hazardTo(preferred)?.zone.id).toBe("central-shoal-se");
    const nav = new SurfaceFormationNavigator();
    const temporary = nav.command(observe(state, escort.id))!.telemetry.station;
    expect(temporary.x).toBeLessThan(leader.position.x);
    expect(hazardTo(temporary)).toBeUndefined();
    expect(escort.surfaceOrder).toBe(order);
  });

  it("does not turn away from a reachable moving station because the mountain lies beyond it", () => {
    const { state, leader, session } = setup();
    leader.position = { x: 450, y: 0, z: -2700 }; leader.heading = 0; leader.speedKnots = 7;
    const escort = createDeveloperShipState({ id: "escort", team: "player", shipClassId: "agano",
      position: { x: 0, y: 0, z: 0 }, heading: 0, aiControlled: true });
    state.ships = [leader, escort];
    expect(session.setSurfaceOrder(escort.id, "cover", leader.id)).toBe(true);
    const slot = surfaceFormationStation(escort, leader, escort.surfaceOrder!);
    escort.position = { ...slot, z: slot.z - 180 };
    const draft = shipDraftMeters(escort.shipClassId);
    expect(firstNavigationHazard(state.mapId, escort.position, slot, draft, 30)).toBeUndefined();
    expect(firstNavigationHazard(state.mapId, escort.position, { ...escort.position, z: escort.position.z + 1000 }, draft, 30)?.zone.id).toBe("mountain-se");
    session.step(new Map(), FIXED_STEP);
    expect(escort.aiDecision?.desiredHeading).toBeCloseTo(0, 4);
  });

  it("retains one order through a physical island detour and arrives at a stopped leader without another click", () => {
    const { state, leader, follower, session } = setup();
    state.ships = [leader, follower]; follower.heading = -Math.PI / 2;
    expect(session.setSurfaceOrder(follower.id,"follow",leader.id)).toBe(true);
    const order=follower.surfaceOrder!;
    let avoided=false, reached=false, stayed=0, blocked=false, maxLateral=0;
    for(let i=0;i<60*560;i++){
      session.step(new Map(), FIXED_STEP);
      const movement=follower.aiDecision?.surfaceOrder;
      avoided ||= movement?.phase === "avoiding";
      maxLateral=Math.max(maxLateral,Math.abs(follower.position.z-1640));
      if(i%30===0)blocked ||= shipTerrainFootprintContact(state.mapId,follower.shipClassId,follower).blocked;
      if(avoided && movement?.phase==="on-station" && movement.distanceMeters <= surfaceStationRadius(follower)) {
        if(++stayed>=300){reached=true;break;}
      } else stayed=0;
    }
    expect(follower.surfaceOrder).toBe(order);
    expect({avoided,blocked,maxLateral,reached},JSON.stringify({time:state.time,pos:follower.position,status:follower.aiDecision?.surfaceOrder})).toMatchObject({avoided:true,blocked:false,reached:true});
    expect(maxLateral).toBeGreaterThan(350);
  },20000);
});

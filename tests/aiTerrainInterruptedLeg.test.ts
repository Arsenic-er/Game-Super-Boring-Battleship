import { describe, expect, it } from "vitest";
import { AiTerrainRecovery } from "../src/controllers/aiTerrainRecovery";
import { AiManeuverScheduler } from "../src/sim/aiManeuverScheduler";
import { FIXED_STEP } from "../src/sim/config";
import { shipDraftMeters, terrainNavigationAt } from "../src/maps/atollMap";
import { advanceShipKinematics, createShipKinematicSnapshot, shipKinematicParameters } from "../src/sim/navigationKinematics";
import { constrainShipTerrainMotion, shipTerrainFootprintContact } from "../src/sim/shipFootprint";
import { createDeveloperShipState } from "../src/sim/simulation";
import type { Observation } from "../src/sim/types";

const mapId = "atoll-prototype" as const;
type Controls = { throttle: number; rudder: number };

// Start where the real 7v7 battleship had stopped, then vary
// only the navigation order. The larger fleet regression exercises the real pilot.
function shorelineFixture() {
  const ship = createDeveloperShipState({
    id: "interrupted-leg", team: "player", shipClassId: "richelieu", aiControlled: true,
    position: { x: 230.852390254635, y: 0, z: -1554.0022520962857 }, heading: 1.6799022386453752,
    mainGunMounts: 0, torpedoLauncherMounts: 0, secondaryGunIds: [],
  });
  ship.speedKnots = 0; ship.rudder = 0;
  const observation = (time: number): Observation => ({
    self: ship, time, mapId, friendlies: [], contacts: [], incomingTorpedoes: [],
    objective: { center: { x: 0, y: 0, z: 0 }, radius: 500, captureProgress: 0,
      contested: false, scores: { player: 0, enemy: 0 } },
  });
  const scheduler = new AiManeuverScheduler();
  const ordinary = { throttle: 1, rudder: .82 };
  let heading = 3.482;
  const control = new AiTerrainRecovery(observation(0), ordinary, 0, heading);
  const successes: Controls[] = [];
  const confirm = scheduler.confirm.bind(scheduler);
  scheduler.confirm = (...args) => {
    const result = confirm(...args);
    const [owner, map, source, plan] = args, leg = plan.segments[0];
    if (source === ship && owner === ship.id && map === mapId && result.status === "clear"
      && !plan.brakeToStop && plan.segments.length === 1 && leg?.durationSeconds === FIXED_STEP) successes.push(leg);
    return result;
  };
  let frame = 0;
  function step(nextHeading = heading, allowBackground = true) {
    heading = nextHeading;
    const time = frame++ * FIXED_STEP;
    successes.length = 0;
    scheduler.beginFrame(time, [ship.id], FIXED_STEP);
    const { controls, done } = control.command(observation(time), ordinary, scheduler, heading);
    const phase = control.getTelemetry().phase;
    if (allowBackground) scheduler.runBackground();
    if (scheduler.work.motionSteps > 1024 || scheduler.work.terrainQueries > 64) throw new Error("Exceeded shared frame budget");
    if (!successes.some(p => p.throttle === controls.throttle && p.rudder === controls.rudder)) {
      throw new Error("Missing current-frame receipt for " + phase + " at " + time);
    }
    const from = createShipKinematicSnapshot(ship), next = createShipKinematicSnapshot(ship);
    const water = terrainNavigationAt(mapId, ship.position.x, ship.position.z, shipDraftMeters(ship.shipClassId));
    advanceShipKinematics(next, shipKinematicParameters(ship), controls, water.speedMultiplier, FIXED_STEP);
    const swept = constrainShipTerrainMotion(mapId, ship.shipClassId, from, next);
    if (swept.blocked || swept.rotationBlocked || swept.contact.blocked || swept.budgetExhausted
      || shipTerrainFootprintContact(mapId, ship.shipClassId, next).blocked) throw new Error("Blocked real hull motion at " + time);
    Object.assign(ship, next);
    return { phase, reason: control.getTelemetry().reason, done, controls, time };
  }
  return { ship, step };
}

describe("experimental escape after a changed navigation order", () => {
  it("can safely get underway after the second astern leg was cut short at 0.45 seconds", () => {
    const { ship, step } = shorelineFixture();
    const neutral = { throttle: 0, rudder: 0 };
    let heading = 3.482, leg = 0, asternTicks = 0, waitingForCancellation = false;
    let cancelPosition: { x: number; z: number } | undefined;
    let stoppedAfterSecond = false, verifiedPower = false, distance = 0;
    for (let frame = 0; frame < 90 / FIXED_STEP; frame++) {
      // Do not force the hull or a phase. Flip the bearing while actually backing.
      const { controls, done } = step(heading);
      if (waitingForCancellation) {
        expect(controls).toEqual(neutral);
        waitingForCancellation = false;
        if (leg === 2) cancelPosition = { ...ship.position };
      } else if (leg < 2 && controls.throttle < 0) {
        asternTicks++;
        if (asternTicks === (leg === 0 ? 900 : 27)) {
          leg++; asternTicks = 0; heading = leg === 1 ? -.38 : 3.07; waitingForCancellation = true;
        }
      } else if (leg < 2) asternTicks = 0;
      else if (cancelPosition) {
        if (ship.speedKnots === 0 && ship.rudder === 0) stoppedAfterSecond = true;
        if (controls.throttle !== 0 && stoppedAfterSecond) verifiedPower = true;
        distance = Math.hypot(ship.position.x - cancelPosition.x, ship.position.z - cancelPosition.z);
        if (verifiedPower && distance > 5) break;
      }
      if (done) break;
    }
    expect(leg).toBe(2);
    expect(stoppedAfterSecond).toBe(true);
    expect(verifiedPower, "a stopped ship must be able to replan after the short interrupted retreat").toBe(true);
    expect(distance).toBeGreaterThan(5);
  });

  it("does not restart a cancelled episode's 100-second deadline during repeated target reversals", () => {
    const { step } = shorelineFixture();
    const neutral = { throttle: 0, rudder: 0 };
    let heading = 3.482, astern = 0, cancelled = false, expired = false, doneBeforeDeadline = false;
    let afterExpiry = 0;
    for (let frame = 0; frame < 108 / FIXED_STEP; frame++) {
      if (astern >= 27 && !cancelled) heading = -.38;
      // A rapidly changing order while stationary is not a fresh episode.
      // Let it settle again after expiry, so an incorrectly reset clock can actually issue power.
      if (cancelled && frame < 102 / FIXED_STEP) heading = frame % 4 < 2 ? -.38 : 3.482;
      // Under contention this ship may receive background work only intermittently.
      // Every live command still executes its real scheduler confirmation.
      const churning = cancelled && frame < 102 / FIXED_STEP;
      const { controls, done, phase, time, reason } = step(heading, !churning || frame % 24 === 0);
      if (done) {
        expect(phase).toBe("rejoined");
        expect(time).toBeLessThanOrEqual(100);
        doneBeforeDeadline = true;
        break;
      }
      if (!cancelled && astern >= 27) {
        expect(controls).toEqual(neutral);
        cancelled = true;
      } else if (controls.throttle < 0) astern++;
      if (reason === "recovery-deadline") expired = true;
      if (time > 100 + FIXED_STEP) {
        expect(controls).toEqual(neutral); afterExpiry++;
      }
    }
    expect(cancelled).toBe(true);
    // A controller is allowed to rejoin safely before the deadline as well.
    expect(doneBeforeDeadline || (expired && afterExpiry > 300)).toBe(true);
  });
});

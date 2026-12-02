import { afterEach, describe, expect, it, vi } from "vitest";
import { AiTerrainManeuverGuard } from "../src/controllers/aiTerrainManeuverGuard";
import { AiTerrainRecovery } from "../src/controllers/aiTerrainRecovery";
import { LocalBattleSession } from "../src/session/localBattleSession";
import { AiNavigationRecovery } from "../src/sim/aiNavigation";
import { AiManeuverScheduler } from "../src/sim/aiManeuverScheduler";
import { FIXED_STEP } from "../src/sim/config";
import { createDeveloperShipState, createInitialState } from "../src/sim/simulation";

function coastalSession() {
  const state = createInitialState(123, "sea-trials");
  state.mapId = "atoll-prototype";
  state.airSupport = "none";
  state.airSquadrons = [];
  const player = state.ships.find(ship => ship.id === "player")!;
  player.position = { x: -5000, y: 0, z: -5000 };
  const cruiser = createDeveloperShipState({
    id: "audit", team: "player", shipClassId: "edinburgh", aiControlled: true,
    position: { x: 1695, y: 0, z: 1282 }, heading: -.5,
    mainGunMounts: 0, torpedoLauncherMounts: 0, secondaryGunIds: [],
  });
  cruiser.speedKnots = .3;
  cruiser.rudder = -.82;
  state.ships = [player, cruiser];
  return { cruiser, session: new LocalBattleSession(state, { experimentalTerrainManeuvers: true }) };
}

afterEach(() => vi.restoreAllMocks());

describe("experimental coastal escape heading", () => {
  it("passes the navigator's absolute bearing through a saturated helm to active recovery", () => {
    const { cruiser, session } = coastalSession();
    const navigation = vi.spyOn(AiNavigationRecovery.prototype, "command");
    const guard = vi.spyOn(AiTerrainManeuverGuard.prototype, "command");
    const recovery = vi.spyOn(AiTerrainRecovery.prototype, "command");
    let saturatedRecoveryTicks = 0;

    for (let frame = 0; frame < 90; frame++) {
      const priorCalls = recovery.mock.calls.length;
      session.step(new Map(), FIXED_STEP);
      const desired = navigation.mock.results.at(-1)!.value.desiredHeading;
      expect(Number.isFinite(desired)).toBe(true);
      expect(cruiser.aiDecision?.desiredHeading).toBe(desired);
      expect(guard.mock.lastCall![4]).toBe(desired);
      if (recovery.mock.calls.length > priorCalls) {
        const [, order, , exitHeading] = recovery.mock.lastCall!;
        expect(exitHeading).toBe(desired);
        if (Math.abs(order.rudder) >= .8 && Math.abs(order.rudder - desired) > 1) saturatedRecoveryTicks++;
      }
    }

    expect(saturatedRecoveryTicks).toBeGreaterThan(0);
  });

  it("cancels an already executing astern leg when its requested exit bearing reverses", () => {
    const { cruiser, session } = coastalSession();
    cruiser.position = { x: 1716.718394917268, y: 0, z: 1259.1558367375565 };
    cruiser.heading = -.37734690229167844; cruiser.speedKnots = 4.954934015343935;
    cruiser.modules.engine.health = 170.0268526021338; cruiser.modules.steering.health = 136.97632928536274;

    // Keep the actual pilot, safety guard, repairs and physics. Only inject a changed navigation target.
    const navigator = AiNavigationRecovery.prototype.command;
    let reversed: number | undefined;
    vi.spyOn(AiNavigationRecovery.prototype, "command").mockImplementation(function (this: AiNavigationRecovery, ...args) {
      const result = navigator.apply(this, args);
      return reversed === undefined ? result : { ...result, desiredHeading: reversed };
    });
    const guard = vi.spyOn(AiTerrainManeuverGuard.prototype, "command");
    const guardForCurrentFrame = () => {
      const instance = guard.mock.contexts.at(-1);
      if (!(instance instanceof AiTerrainManeuverGuard)) throw new Error("Missing terrain guard for the current frame");
      return instance;
    };
    const confirmations = vi.spyOn(AiManeuverScheduler.prototype, "confirm");
    let startingBearing: number | undefined, consecutiveAstern = 0;
    for (let frame = 0; frame < 1200 && consecutiveAstern < 10; frame++) {
      session.step(new Map(), FIXED_STEP);
      if (guard.mock.results.at(-1)!.value.throttle < 0) {
        if (consecutiveAstern === 0) startingBearing = guard.mock.lastCall![4];
        consecutiveAstern++;
      } else consecutiveAstern = 0;
    }
    expect(consecutiveAstern).toBe(10);
    expect(cruiser.speedKnots).toBeLessThan(0);
    expect(guardForCurrentFrame().getTelemetry().phase).toBe("retreating");
    expect(Number.isFinite(startingBearing)).toBe(true);

    reversed = Math.atan2(-Math.sin(startingBearing!), -Math.cos(startingBearing!));
    const count = confirmations.mock.calls.length;
    session.step(new Map(), FIXED_STEP);
    expect(guard.mock.lastCall![4]).toBe(reversed);
    expect(guard.mock.results.at(-1)!.value).toEqual({ throttle: 0, rudder: 0 });
    expect(guardForCurrentFrame().getTelemetry()).toMatchObject({ phase: "holding", reason: "recovery-heading-changed" });
    expect(confirmations.mock.calls.length).toBeGreaterThan(count);
    expect(confirmations.mock.lastCall![3]).toEqual({ segments: [{ durationSeconds: FIXED_STEP, throttle: 0, rudder: 0 }], brakeToStop: false });
    expect(confirmations.mock.results.at(-1)!.value.status).toBe("clear");
  });

  it("uses the bearing from grounded-contact recovery after it overrides the incoming route", () => {
    const { cruiser, session } = coastalSession();
    cruiser.navigationZone = "grounded";
    const navigation = vi.spyOn(AiNavigationRecovery.prototype, "command");
    const guard = vi.spyOn(AiTerrainManeuverGuard.prototype, "command");
    session.step(new Map(), FIXED_STEP);

    const result = navigation.mock.results.at(-1)!.value;
    expect(result.recovering).toBe(true);
    const original = navigation.mock.lastCall![2];
    expect(Math.abs(Math.sin((original - result.desiredHeading) / 2))).toBeGreaterThan(.01);
    expect(guard.mock.lastCall![4]).toBe(result.desiredHeading);
  });
});

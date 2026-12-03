import { AiManeuverScheduler } from "../sim/aiManeuverScheduler";
import { RuleBasedAi } from "../controllers/ruleBasedAi";
import { FleetObjectiveCoordinator } from "../controllers/fleetObjectiveCoordinator";
import { FleetTargetCoordinator } from "../controllers/fleetTargetCoordinator";
import { FleetRadioNetwork } from "../sim/fleetRadio";
import { FIXED_STEP } from "../sim/config";
import { observe, stepSimulation, takeLocalShipDestroyedEvents, takeLocalHullDamageEvents } from "../sim/simulation";
import type { BattleState, ControlCommand, ShipState, SurfaceOrderKind } from "../sim/types";
import type {
  AuthoritativeBattleSession,
  BattleStepOptions,
  BattleStepOutput,
} from "./battleSession";

const actorSeed = (id: string): number => {
  let seed = 2_166_136_261;
  for (let index = 0; index < id.length; index += 1) {
    seed ^= id.charCodeAt(index);
    seed = Math.imul(seed, 16_777_619);
  }
  return seed >>> 0;
};

export class LocalBattleSession implements AuthoritativeBattleSession {
  readonly role = "local" as const;
  private currentState: BattleState;
  private readonly defaultIncludeDeveloperAi: boolean;
  private readonly maneuverPlanning?: AiManeuverScheduler;
  private readonly aiShipIdentity = new Map<string, ShipState>();
  private shipAiById = new Map<string, RuleBasedAi>();
  private readonly fleetRadio = new FleetRadioNetwork();
  private readonly fleetTargets = new FleetTargetCoordinator();
  private readonly fleetObjectives = new FleetObjectiveCoordinator();

  constructor(state: BattleState, options?: { includeDeveloperAi?: boolean;
    /** Laboratory only: not exposed by the game UI; failed recovery gates remain. */
    experimentalTerrainManeuvers?: boolean }) {
    this.currentState = state;
    this.defaultIncludeDeveloperAi = options?.includeDeveloperAi ?? false;
    if (options?.experimentalTerrainManeuvers) this.maneuverPlanning = new AiManeuverScheduler();
  }

  get state(): BattleState {
    return this.currentState;
  }

  /** Local player's tactical-map authority. No network command or client-supplied team. */
  setSurfaceOrder(shipId: string, kind: SurfaceOrderKind | "cancel", targetId?: string): boolean {
    const state = this.currentState;
    if (state.status !== "running" || !["follow", "cover", "cancel"].includes(kind)) return false;
    const ship = state.ships.find(s => s.id === shipId);
    if (!ship || ship.id === "player" || ship.team !== "player" || !ship.aiControlled || ship.isTestTarget || !(ship.hull > 0)) return false;
    if (kind === "cancel") { delete ship.surfaceOrder; if (ship.aiDecision) delete ship.aiDecision.surfaceOrder; return true; }
    const target = state.ships.find(s => s.id === targetId);
    if (!target || target === ship || target.team !== ship.team || target.isTestTarget || !(target.hull > 0)) return false;
    if (ship.surfaceOrder?.kind === kind && ship.surfaceOrder.targetId === target.id) return true;
    const seen = new Set([ship.id]);
    let link: ShipState | undefined = target;
    while (link) {
      if (seen.has(link.id)) return false;
      seen.add(link.id);
      const nextId: string | undefined = link.surfaceOrder?.targetId;
      link = nextId === undefined ? undefined : state.ships.find(s => s.id === nextId);
    }
    const occupied = new Set(state.ships.filter(s => s !== ship && s.hull > 0
      && s.surfaceOrder?.kind === kind && s.surfaceOrder.targetId === target.id).map(s => s.surfaceOrder!.slot));
    let slot = 0; while (occupied.has(slot)) slot++;
    ship.surfaceOrder = { kind, targetId: target.id, issuedAt: state.time, slot };
    if (ship.aiDecision) delete ship.aiDecision.surfaceOrder;
    return true;
  }

  step(
    humanCommands: ReadonlyMap<string, ControlCommand>,
    dt = FIXED_STEP,
    options?: Readonly<BattleStepOptions>,
  ): BattleStepOutput {
    // The renderer may keep ticking after a result. Do not mutate observations,
    // restart AI planning or deliver the previous frame's effects again.
    if (this.currentState.status !== "running") {
      return { state: this.currentState, shots: [], impacts: [], airEvents: [],
        destroyedShips: [], hullDamage: [] };
    }
    const commands = new Map(humanCommands);
    for (const ship of this.currentState.ships) {
      const order = ship.surfaceOrder;
      if (!order) continue;
      const target = this.currentState.ships.find(s => s.id === order.targetId);
      if (!target || target.hull <= 0 || target.isTestTarget || target.team !== ship.team
        || ship.hull <= 0 || !ship.aiControlled || ship.isTestTarget || commands.has(ship.id)) {
        delete ship.surfaceOrder;
        if (ship.aiDecision) delete ship.aiDecision.surfaceOrder;
      }
    }
    const includeDeveloperAi = options?.includeDeveloperAi ?? this.defaultIncludeDeveloperAi;
    const aiShips = this.currentState.ships.filter((ship) =>
      ship.hull > 0
      && !ship.isTestTarget
      && !commands.has(ship.id)
      && (includeDeveloperAi || ship.id === "enemy" || ship.aiControlled));
    const activeAiIds = new Set(aiShips.map(({ id }) => id));
    this.maneuverPlanning?.beginFrame(this.currentState.time, activeAiIds, dt);
    for (const id of this.shipAiById.keys()) {
      if (!activeAiIds.has(id)) { this.shipAiById.delete(id); this.aiShipIdentity.delete(id); }
    }
    // Take a complete local-sensor batch before any controller runs. Human ships
    // can report sightings too; reports never alter the local sensor cache.
    const observations = new Map(this.currentState.ships
      .filter((ship) => ship.hull > 0 && !ship.isTestTarget)
      .map((ship) => [ship.id, observe(this.currentState, ship.id)] as const));
    this.fleetRadio.update([...observations.values()], this.currentState.time);
    // Only eligible AI participate. Human commands neither receive assignments
    // nor leave reservations that can redirect other ships after takeover.
    const assignments = this.fleetTargets.update(
      aiShips.map((ship) => observations.get(ship.id)!), this.currentState.time,
    );
    const objectiveAssignments = this.currentState.mode === "battle"
      ? this.fleetObjectives.update(aiShips.map((ship) => observations.get(ship.id)!), this.currentState.time)
      : undefined;
    if (!objectiveAssignments) this.fleetObjectives.reset();
    for (const aiShip of aiShips) {
      let controller = this.shipAiById.get(aiShip.id);
      if (this.aiShipIdentity.get(aiShip.id) !== aiShip) {
        this.maneuverPlanning?.cancel(aiShip.id); controller = undefined;
      }
      if (!controller) {
        controller = new RuleBasedAi(this.currentState.randomSeed ^ actorSeed(aiShip.id));
        this.shipAiById.set(aiShip.id, controller);
        this.aiShipIdentity.set(aiShip.id, aiShip);
      }
      const localObservation = observations.get(aiShip.id)!;
      commands.set(aiShip.id, controller.command({
        ...localObservation,
        sharedContacts: this.fleetRadio.contactsFor(aiShip, this.currentState.time),
        fleetTarget: assignments.get(aiShip.id),
        fleetObjective: objectiveAssignments?.get(aiShip.id),
      }, this.maneuverPlanning));
    }
    this.maneuverPlanning?.runBackground();
    stepSimulation(this.currentState, commands, dt, { automatedAirControllerIds: activeAiIds });
    return {
      state: this.currentState,
      shots: [...this.currentState.shots],
      impacts: [...this.currentState.impacts],
      airEvents: [...this.currentState.airEvents],
      destroyedShips: takeLocalShipDestroyedEvents(this.currentState),
      hullDamage: takeLocalHullDamageEvents(this.currentState),
    };
  }

  reset(state: BattleState): void {
    this.currentState = state;
    this.shipAiById.clear();
    this.aiShipIdentity.clear();
    this.maneuverPlanning?.reset();
    this.fleetRadio.reset();
    this.fleetTargets.reset();
    this.fleetObjectives.reset();
  }
}

// Run explicitly from a source checkout with Node 24:
// node scripts/qa/coastal-recovery-contention.mjs --experimental-terrain-maneuvers
// Fourteen isolated real sessions share ONE planner in fixed controller order.
// This exercises contention with identical coast/repair conditions, not collisions
// between fourteen ships on one map, whole-battle escape, or rendering performance.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

if (!process.argv.includes("--experimental-terrain-maneuvers")) {
  console.error("Pass --experimental-terrain-maneuvers to run the opt-in coastal contention check.");
  process.exit(2);
}

const root = fileURLToPath(new URL("../../", import.meta.url));
const output = join(root, ".qa", "coastal-recovery-contention", "report.json");
const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
const revision = git("rev-parse", "HEAD");
const files = git("ls-files", "--cached", "--others", "--exclude-standard", "src")
  .split("\n").filter(path => path.endsWith(".ts")).sort();
const sources = new Map();
const digest = createHash("sha256");
for (const path of files) {
  const source = readFileSync(join(root, path), "utf8");
  sources.set(join(root, path), source);
  digest.update(path).update("\0").update(source).update("\0");
}
const sourceSha256 = digest.digest("hex");
registerHooks({
  resolve(specifier, context, next) {
    try { return next(specifier, context); }
    catch (error) {
      if (error.code !== "ERR_MODULE_NOT_FOUND" || !specifier.startsWith(".")) throw error;
      return next(specifier + ".ts", context);
    }
  },
  load(url, context, next) {
    const result = next(url, context);
    const source = url.startsWith("file:") ? sources.get(fileURLToPath(url)) : undefined;
    return source === undefined ? result : { ...result, source };
  },
});

const { LocalBattleSession } = await import("../../src/session/localBattleSession.ts");
const { RuleBasedAi } = await import("../../src/controllers/ruleBasedAi.ts");
const { AiManeuverScheduler } = await import("../../src/sim/aiManeuverScheduler.ts");
const { createInitialState, createDeveloperShipState } = await import("../../src/sim/simulation.ts");
const { FIXED_STEP } = await import("../../src/sim/config.ts");
const { advanceShipKinematics, createShipKinematicSnapshot, shipKinematicParameters }
  = await import("../../src/sim/navigationKinematics.ts");
const { terrainNavigationAt, shipDraftMeters } = await import("../../src/maps/atollMap.ts");
const { constrainShipTerrainMotion, shipTerrainFootprintContact } = await import("../../src/sim/shipFootprint.ts");

const FRAME_COUNT = 2700, DEFAULT_FRAMES = 10, SHIPS = 14;
const MAP_ID = "atoll-prototype", MOTION_LIMIT = 1024, QUERY_LIMIT = 64;
const guarded = new Set(["braking", "recovery-planning", "holding", "retreating", "turning", "settling", "rejoined"]);
const ids = Array.from({ length: SHIPS }, (_, i) => "stress-" + i);
const humanControls = new Map();
const command = RuleBasedAi.prototype.command;

function makeSession(id) {
  const state = createInitialState(123, "sea-trials");
  state.mapId = MAP_ID;
  state.airSupport = "none";
  state.airSquadrons = [];
  const human = state.ships.find(ship => ship.id === "player");
  human.position = { x: -5000, y: 0, z: -5000 };
  const ship = createDeveloperShipState({
    id, team: "player", shipClassId: "edinburgh", aiControlled: true,
    position: { x: 1716.718394917268, y: 0, z: 1259.1558367375565 },
    heading: -.37734690229167844, mainGunMounts: 0, torpedoLauncherMounts: 0, secondaryGunIds: [],
  });
  ship.speedKnots = 4.954934015343935;
  ship.rudder = -.82;
  ship.modules.engine.health = 170.0268526021338;
  ship.modules.steering.health = 136.97632928536274;
  state.ships = [human, ship];
  return { ship, session: new LocalBattleSession(state) };
}

function checkDefault() {
  const counts = { calls: 0, planningArguments: 0, schedulerFrames: 0 };
  const begin = AiManeuverScheduler.prototype.beginFrame;
  AiManeuverScheduler.prototype.beginFrame = function (...args) {
    counts.schedulerFrames++;
    return begin.apply(this, args);
  };
  RuleBasedAi.prototype.command = function (...args) {
    counts.calls++;
    if (args[1] !== undefined) counts.planningArguments++;
    return command.apply(this, args);
  };
  try {
    const sessions = ids.map(makeSession);
    for (let i = 0; i < DEFAULT_FRAMES; i++) {
      for (const { session } of sessions) session.step(humanControls, FIXED_STEP);
    }
  } finally {
    AiManeuverScheduler.prototype.beginFrame = begin;
    RuleBasedAi.prototype.command = command;
  }
  return counts;
}

function unsafeIntent(o, controls) {
  const from = createShipKinematicSnapshot(o.self), next = createShipKinematicSnapshot(o.self);
  const water = terrainNavigationAt(o.mapId, from.position.x, from.position.z, shipDraftMeters(o.self.shipClassId));
  advanceShipKinematics(next, shipKinematicParameters(o.self), controls, water.speedMultiplier, FIXED_STEP);
  const sweep = constrainShipTerrainMotion(o.mapId, o.self.shipClassId, from, next);
  return sweep.blocked || sweep.rotationBlocked || sweep.budgetExhausted || sweep.contact.blocked;
}

function runStress() {
  const fleet = ids.map(makeSession);
  const owners = Object.fromEntries(fleet.map(({ ship }) => [ship.id, {
    initialEngine: ship.modules.engine.health, initialSteering: ship.modules.steering.health,
    ticks: 0, firstDriveSeconds: null, confirmedDrive: 0, verifiedRudderOnly: 0,
    unverifiedTicks: 0, unverifiedStreak: 0, maxUnverifiedStreak: 0,
  }]));
  const stats = {
    maxMotionSteps: 0, maxTerrainQueries: 0, framesAtLimit: 0, overBudgetFrames: 0,
    missingProof: 0, nonNeutralUnverified: 0, unsafeIntent: 0, blockedActual: 0, phases: {},
  };
  const scheduler = new AiManeuverScheduler(), confirm = scheduler.confirm.bind(scheduler);
  // Scope receipts to ONE controller invocation, not just one frame. A forecast
  // for a future pose, another ship, or a different rudder is never live authority.
  let receipt;
  scheduler.confirm = (ownerId, mapId, ship, plan) => {
    const result = confirm(ownerId, mapId, ship, plan);
    const leg = plan.segments[0];
    if (result.status === "clear" && plan.segments.length === 1
        && leg.durationSeconds === FIXED_STEP && plan.brakeToStop === false) {
      receipt = { ownerId, mapId, ship, throttle: leg.throttle, rudder: leg.rudder };
    }
    return result;
  };
  RuleBasedAi.prototype.command = function (o) {
    receipt = undefined;
    const out = command.call(this, o, scheduler);
    const { phase } = this.getManeuverTelemetry(), row = owners[o.self.id];
    const nonNeutral = out.throttle !== 0 || out.rudder !== 0;
    stats.phases[phase] = (stats.phases[phase] ?? 0) + 1;
    row.ticks++;
    if (phase === "unverified") {
      row.unverifiedTicks++;
      row.unverifiedStreak++;
      row.maxUnverifiedStreak = Math.max(row.maxUnverifiedStreak, row.unverifiedStreak);
      if (nonNeutral) stats.nonNeutralUnverified++;
    } else {
      row.unverifiedStreak = 0;
    }
    if (guarded.has(phase) && nonNeutral) {
      if (!receipt || receipt.ship !== o.self || receipt.ownerId !== o.self.id || receipt.mapId !== o.mapId
          || receipt.throttle !== out.throttle || receipt.rudder !== out.rudder) {
        stats.missingProof++;
      } else if (out.throttle !== 0) {
        row.confirmedDrive++;
        row.firstDriveSeconds ??= o.time;
      } else {
        row.verifiedRudderOnly++;
      }
    }
    if (unsafeIntent(o, out)) stats.unsafeIntent++;
    return out;
  };
  try {
    for (let frame = 0; frame < FRAME_COUNT; frame++) {
      scheduler.beginFrame(frame * FIXED_STEP, ids, FIXED_STEP);
      for (const { session, ship } of fleet) {
        session.step(humanControls, FIXED_STEP);
        if (shipTerrainFootprintContact(MAP_ID, ship.shipClassId, ship).blocked) stats.blockedActual++;
      }
      scheduler.runBackground();
      const { motionSteps, terrainQueries } = scheduler.work;
      stats.maxMotionSteps = Math.max(stats.maxMotionSteps, motionSteps);
      stats.maxTerrainQueries = Math.max(stats.maxTerrainQueries, terrainQueries);
      if (motionSteps >= MOTION_LIMIT || terrainQueries >= QUERY_LIMIT) stats.framesAtLimit++;
      if (motionSteps > MOTION_LIMIT || terrainQueries > QUERY_LIMIT) stats.overBudgetFrames++;
    }
  } finally {
    RuleBasedAi.prototype.command = command;
  }
  for (const { ship } of fleet) {
    const row = owners[ship.id];
    row.engineRepair = ship.modules.engine.health - row.initialEngine;
    row.steeringRepair = ship.modules.steering.health - row.initialSteering;
  }
  return { stats, owners };
}

const defaults = checkDefault();
const { stats, owners } = runStress();
const rows = Object.values(owners);
const checks = {
  defaultStayedOff: defaults.calls === SHIPS * DEFAULT_FRAMES && defaults.planningArguments === 0 && defaults.schedulerFrames === 0,
  allControllersRan: rows.every(r => r.ticks === FRAME_COUNT),
  allShipsRepaired: rows.every(r => r.engineRepair > 0 && r.steeringRepair > 0),
  allShipsPoweredUnderGuard: rows.every(r => r.confirmedDrive > 0),
  reachedContention: stats.framesAtLimit > 0,
  withinSharedBudgets: stats.overBudgetFrames === 0,
  noUnprovedNonNeutralControl: stats.missingProof === 0 && stats.nonNeutralUnverified === 0,
  noUnsafeIntendedSweepOrActualContact: stats.unsafeIntent === 0 && stats.blockedActual === 0,
};
const fairness = {
  minDriveTicks: Math.min(...rows.map(r => r.confirmedDrive)),
  maxDriveTicks: Math.max(...rows.map(r => r.confirmedDrive)),
  unverifiedTicks: rows.reduce((n, r) => n + r.unverifiedTicks, 0),
  longestUnverifiedWaitSeconds: Math.max(...rows.map(r => r.maxUnverifiedStreak)) * FIXED_STEP,
};
const report = {
  revision, sourceSha256, seed: 123, ships: SHIPS, frames: FRAME_COUNT, stepSeconds: FIXED_STEP,
  note: "Separate ship sessions, fixed owner order, one shared experimental scheduler. No ship-ship contact in this test. Wait distribution is observational.",
  defaults, stats, owners, fairness, checks,
};
mkdirSync(new URL("../../.qa/coastal-recovery-contention/", import.meta.url), { recursive: true });
writeFileSync(output, JSON.stringify(report, null, 2) + "\n");
console.log("COASTAL_RECOVERY_CONTENTION", JSON.stringify({ sourceSha256, defaults, stats, fairness, checks }));
if (!Object.values(checks).every(Boolean)) process.exitCode = 1;

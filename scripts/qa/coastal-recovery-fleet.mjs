// Opt-in 20-minute real 7v7 fixture; not part of Vitest.
// node scripts/qa/coastal-recovery-fleet.mjs --experimental-terrain-maneuvers=false  (or =true)
// Reports actual post-step hull movement, not a planned route, orders, or a speedometer proxy.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
if (args.length !== 1 || !/^--experimental-terrain-maneuvers=(true|false)$/.test(args[0])) {
  console.error("Usage: node scripts/qa/coastal-recovery-fleet.mjs --experimental-terrain-maneuvers=true|false");
  process.exit(2);
}
const experimental = args[0].endsWith("=true");
const root = fileURLToPath(new URL("../../", import.meta.url));
const dir = join(root, ".qa", "coastal-recovery-fleet"), mode = experimental ? "experimental" : "default";
const git = (...cmd) => execFileSync("git", cmd, { cwd: root, encoding: "utf8" }).trim();
const sha = createHash("sha256"), revision = git("rev-parse", "HEAD"), source = new Map();
for (const file of git("ls-files", "--cached", "--others", "--exclude-standard", "src", "tests/helpers")
  .split("\n").filter(p => p.endsWith(".ts")).sort()) {
  const contents = readFileSync(join(root, file), "utf8");
  source.set(join(root, file), contents); sha.update(file).update("\0").update(contents).update("\0");
}
const sourceSha256 = sha.digest("hex");
registerHooks({
  resolve(id, ctx, next) {
    try { return next(id, ctx); } catch (e) {
      if (!id.startsWith(".") || e.code !== "ERR_MODULE_NOT_FOUND") throw e;
      return next(id + ".ts", ctx);
    }
  },
  load(url, ctx, next) {
    const result = next(url, ctx), contents = url.startsWith("file:") ? source.get(fileURLToPath(url)) : undefined;
    return contents === undefined ? result : { ...result, source: contents };
  },
});

const { createFleetCalibration, fleetCalibrationStateHash } = await import("../../tests/helpers/fleetCalibration.ts");
const { LocalBattleSession } = await import("../../src/session/localBattleSession.ts");
const { RuleBasedAi } = await import("../../src/controllers/ruleBasedAi.ts");
const { BATTLE_DURATION_SECONDS, FIXED_STEP } = await import("../../src/sim/config.ts");
const spec = { teamSize: 7, seed: 0x71701 + 211, weather: "clear", aviation: "fleet-support",
  side: "default", rosterOrder: "a-then-b", swapTeamLabels: false };
const targetId = "calibration-a-5", windowSeconds = 300, minLateTravelMeters = 50;
const stationaryMetersPerSecond = .05, maxContinuousStationarySeconds = 300;
assert.equal(BATTLE_DURATION_SECONDS, 1200);
assert.equal(FIXED_STEP, 1 / 60);
const state = createFleetCalibration(spec), target = state.ships.find(s => s.id === targetId);
assert.equal(state.ships.length, 14); assert.equal(target?.shipClassId, "richelieu");
assert.equal(target.aiControlled, true); assert.ok(state.airSquadrons.length > 0);
assert.ok(state.ships.every(s => !s.developer?.enabled && !s.isTestTarget));
const session = new LocalBattleSession(state, { experimentalTerrainManeuvers: experimental });
const maxSteps = Math.round(BATTLE_DURATION_SECONDS / FIXED_STEP);
const lateStartStep = Math.round((BATTLE_DURATION_SECONDS - windowSeconds) / FIXED_STEP);
let decision, beforeFlip, calls = 0, planningCalls = 0, steps = 0, stationarySteps = 0, longestSteps = 0;
let lateSteps = 0, lateCruisingSteps = 0, lateMeters = 0, lateCruisingMeters = 0, cruiseSteps = 0;
let anyNonfinite = false, activeCancellation;
const flips = [], humanCommands = new Map(), rounded = n => Math.round(n * 1000) / 1000;
const originalCommand = RuleBasedAi.prototype.command;
try {
  // Read-only telemetry. Never substitute orders, health, speed, position or the shared planner.
  RuleBasedAi.prototype.command = function (o, scheduler) {
    const out = originalCommand.call(this, o, scheduler);
    if (o.self.id === targetId) {
      const guard = this.getManeuverTelemetry();
      calls++; if (scheduler) planningCalls++;
      decision = { time: rounded(o.time), desiredHeading: out.aiDecision?.desiredHeading ?? null,
        hullHeading: o.self.heading, navigation: out.aiDecision?.navigation?.phase ?? null,
        guard: guard.phase, reason: guard.reason ?? null, attempts: guard.attempts ?? 0, throttle: out.throttle, rudder: out.rudder };
      if (decision.reason === "recovery-heading-changed" && decision.guard === "holding"
          && !(beforeFlip?.reason === decision.reason && beforeFlip.guard === decision.guard)) {
        activeCancellation = { before: beforeFlip, after: decision, at: { x: o.self.position.x, z: o.self.position.z },
          firstResumedControl: null, firstMovedFiveMeters: null, verifiedRejoin: null };
        flips.push(activeCancellation);
      }
      beforeFlip = decision;
    }
    return out;
  };
  while (state.status === "running" && steps < maxSteps) {
    decision = undefined;
    const x = target.position.x, z = target.position.z, wasAlive = target.hull > 0;
    session.step(humanCommands, FIXED_STEP);
    if (wasAlive && target.hull > 0) {
      assert.ok(decision, "Watched live AI did not receive an order this tick");
      const meters = Math.hypot(target.position.x - x, target.position.z - z);
      if (!Number.isFinite(meters)) anyNonfinite = true;
      // Post-step evidence for this interruption only (until another cancellation).
      if (activeCancellation) {
        const c = activeCancellation;
        if (c.firstResumedControl == null && decision.throttle !== 0) c.firstResumedControl = decision.time;
        if (c.firstMovedFiveMeters == null && Math.hypot(target.position.x - c.at.x, target.position.z - c.at.z) >= 5)
          c.firstMovedFiveMeters = rounded(state.time);
        if (decision.guard === "rejoined") c.verifiedRejoin ??= decision.time;
      }
      const cruising = decision.navigation === "cruising";
      if (cruising) cruiseSteps++;
      stationarySteps = cruising && meters <= stationaryMetersPerSecond * FIXED_STEP ? stationarySteps + 1 : 0;
      longestSteps = Math.max(longestSteps, stationarySteps);
      if (steps >= lateStartStep) {
        lateSteps++; lateMeters += meters;
        if (cruising) { lateCruisingSteps++; lateCruisingMeters += meters; }
      }
    } else stationarySteps = 0;
    steps++;
  }
} finally { RuleBasedAi.prototype.command = originalCommand; }

const invalid = [], failures = [];
if (steps !== maxSteps || state.status === "running" || state.endReason !== "time") invalid.push("incomplete-natural-20-minute-battle");
if (anyNonfinite || !Number.isFinite(lateMeters)) invalid.push("non-finite-post-physics-position");
if (experimental ? (planningCalls === 0 || planningCalls !== calls) : planningCalls !== 0) invalid.push("unexpected-planner-exposure");
// Early sinking or a legitimate change to a non-cruising mission is not a deadlock, but cannot certify this seed.
if (target.hull <= 0 || lateSteps !== maxSteps - lateStartStep) invalid.push("watched-ship-did-not-survive-full-window");
if (lateCruisingSteps < (maxSteps - lateStartStep) / 2) invalid.push("insufficient-cruising-exposure");
if (!invalid.length) {
  if (!(lateCruisingMeters > minLateTravelMeters)) failures.push("insufficient-final-300s-cruising-travel");
  if (longestSteps * FIXED_STEP >= maxContinuousStationarySeconds) failures.push("continuous-cruising-standstill");
}
const report = { verdict: invalid.length ? "inconclusive" : failures.length ? "fail" : "pass",
  invalid, failures, revision, sourceSha256, experimentalTerrainManeuvers: experimental, spec, steps, time: rounded(state.time),
  endReason: state.endReason, canonicalStateSha256: fleetCalibrationStateHash(state), planningCalls, calls,
  thresholds: { minLateTravelMetersExclusive: minLateTravelMeters, windowSeconds, minimumWindowCruisingSeconds: windowSeconds / 2,
    stationaryMetersPerSecond, maxContinuousStationarySecondsExclusive: maxContinuousStationarySeconds },
  watch: { id: targetId, type: target.shipClassId, hull: rounded(target.hull), cruisingSeconds: rounded(cruiseSteps * FIXED_STEP),
    lateCruisingSeconds: rounded(lateCruisingSteps * FIXED_STEP), lateTravelMeters: rounded(lateMeters),
    lateCruisingTravelMeters: rounded(lateCruisingMeters), longestCruisingStandstillSeconds: rounded(longestSteps * FIXED_STEP) },
  headingCancellations: flips };
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, mode + ".json"), JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify({ mode, verdict: report.verdict, invalid, failures, watch: report.watch, headingCancellations: flips.length }));
if (report.verdict !== "pass") process.exitCode = 1;

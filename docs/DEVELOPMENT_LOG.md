## 2026-12-03 — Agano regains Richelieu's original cover station without a repeat order

The escort treated water past a moving station as part of its current steering leg. In a reproducible coastal approach, a reachable slot 180 m ahead produced an unnecessary 45° diversion. The formation pilot now ends that lookahead at the station while preserving stopping distance, hull clearance and the separate bow check. If the preferred slot needs a detour it first tries directly reachable positions on the leader’s side of the obstacle; the order itself is not replaced. During a verified near-stationary coastal turn, the ship uses its normal full rudder until it can get under way. Ship stats, collision geometry, seed, spawn, timing and station radius are unchanged.

Ordinary opening, clear atoll, 7v7, seed 464852, one Agano cover order at time zero, 72,000 physics frames in 20 minutes. Comparison against commit 47de377:

| Measurement | Before | After |
| --- | ---: | ---: |
| Return to original slot after mountain-se blocked the direct path | none | 905.950 s; held for five seconds by 910.950 s |
| End-of-match slot error (radius 147.985 m) | 3,520.024 m | 74.797 m |
| Unbroken time in the original slot at the end | 0 s | 294.050 s |
| Longest near-standstill (actual speed ≤0.05 m/s) | 211.717 s | 106.133 s |
| Distance traveled in the previous failure window, 600–820 s | 4.603 m | 1,596.676 m |

Agano had formed up before terrain blocked its direct path at 259.583 s. It moved 264.395 m sideways while the same hazard was still in the way. Both ships survived. Agano had zero hull-to-terrain contacts across the 72,000 frames. Richelieu still overlapped draft-restricted shallows on 4,393 frames, versus 8,995 before. This is not a claim of collision-free fleet navigation, and turning stops were shortened, not eliminated.

Reproduce with `node scripts/qa/agano-rejoin.mjs --ref=47de377` (fails) and `node scripts/qa/agano-rejoin.mjs --working` (current). The separate two-ship moving-leader fixture, `node scripts/qa/surface-order-moving-leader.mjs`, also passes, with both hulls clear and Edinburgh confirmed back in its original station at 547.75 s.

## 2026-12-03 — Persistent friendly ship orders on the tactical map

The single-player big map can assign or revoke Follow and Cover without pausing the simulation. A ship retains both its leader and its numbered station while enemy threats, traffic and coastlines temporarily change its steering. Added translated controls in the seven supported languages and desktop / touch browser coverage; the LAN protocol is unchanged.

The ordinary Richelieu fixture uses 7v7, the clear atoll, fleet aviation, seed 464852 and 72,000 fixed steps (20 minutes). At the opening Kagero first held its stern station, began avoiding the southeast mountain on its intended course at 740.5 s, traveled 852.50 m (268.42 m lateral), re-entered the original station at 890 s and held it through 895 s without a second order. This was a hazard ahead, not an island proven to lie between the two ships. With orders issued at 310 s in the same baseline, Edinburgh’s route straight to its original cover station was obstructed at 310.5 s. It went around the mountain, entered the station at 529.5 s and remained through 534.5 s. Cleveland confirmed its initial follow station at 816.5 s. Neither lost its order. These are two separate replays, not events from a single playthrough.

The separate moving-leader regression verifies the stricter sequence against the whole hull each physics tick. It starts the Edinburgh in position before a moving Richelieu draws the station across a shoal, issues one order, and holds the original station criterion throughout. Re-entry at 630.75 s; five seconds confirmed at 635.75 s. Both hulls remained clear across all 63,000 ticks. It tests one route, not every combat situation. Uncommanded fleet motion has its own regression.

Known limits of the fleet probes: in the ordinary opening, Agano retained its cover assignment but was still outside its preferred station at the time limit; its local clearance maneuver waited several minutes to align at low speed. In experimental late rendezvous Edinburgh returned to the cover station but Cleveland did not reach the original following station before the end. A living follower keeping its order is not counted as successful rendezvous. The production navigation default has not changed. Two off-tree alternatives were also tested: changing local waypoint selection did not improve the 7v7 result, and a verified short reverse reduced the Agano’s final gap from 3.52 to 1.98 km but delayed the Kagero’s return by 115 s. Neither was promoted. The uncommanded default fleet replay matched the archived final state (bdb02ff9d097). The release build and 139 targeted tests passed; the isolated browser run had no page errors for either desktop markers or touch/list selection.

Reproduce in a server checkout with the project Node runtime: `node scripts/qa/fleet-surface-orders.mjs --experimental-terrain-maneuvers=false --scenario=opening` or `--scenario=rendezvous`; use `node scripts/qa/surface-order-moving-leader.mjs` for the isolated strict case and `node scripts/qa/surface-orders-map.mjs` for actual browser input. The fleet probe records each missing witness explicitly, separately from command loss. Reports stay under ignored `.qa/`.

## 2026-12-03 — Richelieu recovers after an interrupted astern order

A short interrupted reverse no longer consumes the last opportunity to leave
the shore: the controller can verify one straight replacement from a measured
standstill. Contact checks, per-frame work limits and the 100-second episode
deadline are unchanged. A targeted regression fails against the old controller.

On the same 20-minute clear 7v7 the watched Richelieu's final five-minute
travel rises from 0 m to 556.055 m. Continuous cruising standstill falls from
897.233 s to 3.600 s. Ordinary navigation produces the original final-state
hash. Focused tests pass (54). The production web build passes. Default
single-player and LAN gameplay are unchanged. See DEVELOPMENT_STATUS.md.
The fixed 72,000-frame experimental replay was run twice with identical final
state hashes. In the regular validation groups, 2,290 tests passed and eleven
optional tests skipped. One unrelated clear-weather aircraft symmetry case
exceeded its normal 5 s timeout; its assertions passed in a diagnostic run in
6.49 s with a 15 s allowance. No test timeout or gameplay default was changed.

## 2026-12-03 — Experimental AI resumes navigation from two near-shore approaches

Pass the final navigation heading to the terrain planner. Check each reverse or
turn against its stopping tail. When steering or engine repairs change the ship's
motion, recompute before giving it power. Stop applying a leg when its target
bearing reverses. Standard single-player/LAN settings are unchanged.

Previously stalled low-speed and damaged Edinburgh cases both passed a four-minute
real-session regression, plus three nearby starts. A 14-ship stress check stays
within budget but shows up to 2.57 s of fixed-order waiting. A natural 20-minute
7v7 reveals a different failure: two cancelled retreats exhaust a Richelieu's
attempts; it stays still while the ordinary controller wants to cruise. Keep the
experiment disabled. See DEVELOPMENT_STATUS.md for reproduction and acceptance scope.

Validation: 52/52 focused unit/integration tests passed. In the regular suite
2,287 passed, 11 optional tests skipped and two timed out; rerunning their two
files in isolation passed all 24 with unchanged timeouts. TypeScript and the
production web build passed. None of these checks substitutes for the 7v7 gate.

## 2026-12-02 — Restore on the replacement CPU server

Clone current game main a4c8fcb and private assets 7c288be onto gen-827886.
Git integrity, 257 asset mirrors, the 1,216-file private archive and twelve
candidate objects verify. Backup-to-main changes are only GitHub issue forms.

Install project-local SHA-verified Node 24.21.0 and locked dependencies.
Fresh regular suite: 2,284 passes, eleven existing opt-in skips. TypeScript,
build, catalog validation and eleven-resource loopback HTTP smoke pass;
the temporary service closes after the check. Desktop/browser visual and
hardware acceptance are not claimed. The initial HTTP probe needed relative
asset URL resolution; no game fix was required.

Strict coastal acceptance still exits 1 on the unchanged progress/rejoin gates.
Resume on codex/cpu-restore-20261202 with the experimental control still off.
Update current host/handoff documentation, without changing production code,
main, backup tags, match duration or copying anything to Windows.
See SERVER_RECOVERY_2026-12-02.md.

## 2026-10-24 — Back up both repositories and pause for server expiry

Fast-forward main over all seven development commits through ed4e8ed. Keep
existing history and the experimental navigation flag unchanged. Synchronize
six changed asset-pipeline text files, verify all 257 mirror mappings, and
preserve original assets and licensing records.

Privately archive 1,216 non-cache QA files (923,438,465 decoded bytes, split
compressed archive 134,849,872 bytes) plus twelve unreachable candidate Git
blobs. All archived file hashes and recovered objects verify. Save manifests,
restore tooling and current handoff instructions; exclude dependencies, caches,
credentials and obsolete generated packages.

Both repositories receive backup-2026-10-24. This is a backup-only checkpoint,
not new gameplay, a version bump or acceptance of the still-failing navigation
experiment. Development pauses for the next server. No local download,
server deletion or permanent preview change. See SERVER_BACKUP_2026-10-24.md.

## 2026-10-23 — Retain control after repair and recovery exhaustion

Natural repair previously invalidated a fixed-physics recovery and restored
the original unsafe propulsion command. Cancel that stale suffix, keep neutral
throttle/helm and freshly check the current physics instead. Continuous repairs
do not erase measured settling; a short stability interval prevents repeated
full-plan churn. Deadline and attempt exhaustion now retain a holding state
with low-frequency forward rechecks, without restarting the recovery episode.

Budget/queue uncertainty is not proof of an impossible route. Retain retryable
control, label missing live proof unverified, and never count it as clear or
ordinary-navigation progress. Hard identity/order/motion-change handoffs remain
a separate limitation. Physical capabilities and exploration limits are unchanged.

Both four-minute real-session cases now have zero intended/actual whole-hull
contact and zero unverified ticks. Both still fail sustained travel and rejoin:
their final sixty seconds have zero path. Keep the experiment default-off and
the strict acceptance failing; no assertion was weakened or hidden.

Nine new continuation regressions and the existing guard/recovery cases pass.
The final regular suite passes 2,284 tests, with eleven existing opt-in skips
and the usual two balance-report entrypoint exclusions. TypeScript/build pass
with the existing chunk warning; the strict long-run gate remains failed.
No production/test changes occurred during the final suite.

A separate offline prescribed route confirms enough physical room exists to
escape and then run ordinary AI for sixty seconds. This is a future planner
target, not integrated automatic success; its work exceeds current task caps.
The next step is bounded heading-aware exit planning, not a longer timeout.
See acceptance/coastal-continuation-2026-10-23.md for evidence and limits.
No main/assets/version/tag change, local download or permanent preview.

## 2026-10-23 — Execute checked recovery stages; retain failing long-run gates

Replace indefinite refreshed braking with a finite executed sequence: arrest,
actual neutral-helm settle, checked straight astern or low-speed turn, and a
freshly checked explicit forward order before returning control to ordinary AI.
The guard retains its own astern controls, but yields to an external reverse
order or emergency. Queued plans cannot be starved by tiny ordinary tracking
changes. Every override still needs a current full-hull prefix check; physical
state/parameter changes and unsupported steps invalidate old execution.
Exhaustion is latched in the same area, not silently restarted as a fresh
successful episode.

The old neutral-lock sixty-second gate now passes, including stronger actual
position and full-hull checks in the new regression suite. This is partial
progress, not complete navigation acceptance: after 240 seconds the neutral
fixture contacts terrain following its recovery deadline, while natural repair
invalidations make the damaged approach contact after 8.05 seconds. Both
strict runs record zero successful rejoins. Preserve these as failing opt-in
acceptance, not skips, expected-fail tests or relaxed thresholds.

Final regular suite: 2,275 passing tests, including sixteen new regressions,
and eleven existing opt-in skips. Build passes with its existing chunk warning.
Independent recovery/lifecycle review passes 34 tests. Both strict long-run
failures are checked against the final source hashes and are not counted as
successful gameplay acceptance.

The experiment remains default-off. Next fix safe replanning during repair
and failure handoff before activating new navigation or full-hull collision.
No propulsion, rudder, weapons, sensors, match duration or artwork changes.
See acceptance/coastal-recovery-2026-10-23.md for scope and evidence.
No main/assets/version/tag change, local download or permanent preview.

## 2026-10-23 — Budget coastal prediction and withhold failed control integration

Add resumable physical prediction and a battle-local bounded scheduler.
Queries can pause before initial checks, batch checks or individual refinements;
the old synchronous API retains complete-result parity. Shared motion/geometry
budgets, background rotation, queue backpressure, snapshot isolation and entity
lifecycle resets are covered by regression tests.

The control experiment now checks final tactical orders, steering-stop and
neutral-stop candidates, then freshly checks each applied tick. Fourteen
copies of the archived natural approach start braking by .4667 simulated
seconds. However, long runs still cycle throttle, a real-controller Edinburgh
counterexample remains parked, and sustained near-coast work is too expensive
to approve for Surface/mobile targets. Do not enable this experiment by default.

Save a concise opt-in acceptance script in Git; it currently exits with failure
on the real sixty-second neutral lock rather than masking it as a passing or
skipped test. Normal controllers, LocalBattleSession and LAN host sessions do
not schedule the experiment. All twelve final ordinary fleet sessions match
bd508ef exactly in terminal state and navigation metrics; 144/144 ship
appearances still fire main guns, totalling 20,288 shells.

2,259 regular tests, including 87 new regressions, pass; build, six
explicit prototype checks and eleven browser checks pass.
Initial enabled integration had five test timeouts and a dead-owner laboratory
integration error; that integration is not the default shipped path. Known
centre-only collision and three previous rain stoppages are still unresolved.
Next require a checked escape/recovery handoff, stable throttle and sustained
cost acceptance before enabling live control. See
acceptance/incremental-coastal-planning-2026-10-23.md.

Main/assets/version/tag and the twenty-minute limit are unchanged. No local
download, permanent preview or new Windows/mobile/LAN performance claim.

## 2026-10-23 — Verify prospective physical turns and braking

Extract the original movement block into a shared kernel and prove exact
step-by-step parity with the previous formulas and real simulation. Add a
snapshot-only predictor for explicit final helm/throttle orders and an
optional neutral-control braking tail. It uses complete-hull swept geometry,
half-second conservative batches, per-step refinement and hard work limits.
No new planner or full-hull terrain response is enabled in live gameplay.

Replay of the rejected natural Edinburgh failure identifies a real window:
565 s can brake safely in 7.4667 s; the same pose's held order collides in
8 s, and by 570 s immediate braking is too late. At the later stalled pose,
neutral target rudder permits physical astern escape while the original
coast-facing rudder remains blocked. These frozen-damage counterfactuals
guide the next planner; they are not a complete battle improvement.

Sixty-three new regressions pass. All 2,172 regular tests, six prototype
checks, build and eleven actual-main browser checks pass. Twelve complete fleet terminal
hashes and navigation metrics are identical to 3e98d41. Four-ship old/new
simulation processes also match every complete state for 1,200 ticks.
Raw replays and performance data stay ignored on the server.

Fourteen ships with three synchronous candidate predictions take up to
122.42 ms in the measured server cases. Do not enable this work for every
ship in one render frame. Next use near-coast activation, staggered bounded
planning and final-control validation, then reconnect collision and recovery
only after the existing natural-session gates pass.
Details: acceptance/physical-maneuver-prediction-2026-10-23.md.
Main/assets/version/tag/local delivery and the twenty-minute limit unchanged.

## 2026-10-23 — Add shared hull geometry and reject unsafe integration

Add a conservative full-body terrain/motion query library using the existing
ship/ship collision dimensions; make ship/ship projection use those shared
dimensions with unchanged arithmetic. Thirty helper regressions include
side-edge contact, containment, intermediate rotation, bounded sweeps,
per-zone outward recovery, map edges and a reviewed sub-metre normalization
counterexample. The terrain/AI runtime does not use the new constraint yet.

The integration trial passed focused geometry/physics/controller checks but
failed broader acceptance: twenty assertions, two concurrent-run timeouts,
and grounding failures in three of twelve complete natural fleet cases.
The worst continuous grounding reached 768.78 s. Keep the exact candidate
patch and replay hashes on the server, restore the playable terrain/AI paths,
and do not lower existing test gates. This is a geometry foundation, not a
claim that hull penetration or old rain-case stoppages are fixed.

Final verification: 2,109 regular tests, six prototype checks, build and eleven
browser checks pass. Twelve full-session terminal hashes and navigation metrics
match ef52dcd exactly; no existing recovery assertion changed.

Next, check complete-hull turning and braking trajectories before selecting
AI routes, then integrate contact resolution and recovery as one change.
Details: acceptance/hull-geometry-foundation-2026-10-23.md.
No asset/version/tag/main/local-delivery change or persistent preview.

## 2026-10-22 — Preserve verified physical turn progress during recovery

At the existing blocked-bow candidate reversal, allow an earlier safe exit to
compete after at least twenty degrees of continuous physical progress toward
it. Do not lock normal slow or moving recovery. Reset the new history on
emergency, lifecycle and continuity failures; keep ordinary commitment rules.
Only history-derived commitments gain continued 1 km revalidation, including
after movement. Physics, sensors, guns and the twenty-minute limit are unchanged.

Fifteen new regressions cover the core selection and invalidation contract,
including a real atoll short-clear/long-blocked corridor. A bounded scripted
navigation/physics case releases at 286.33 s and continues for 30.02 s / 160 m.
In the exact historical rain Edinburgh replay, however, the wrong left turn
is removed but actual translation stays zero until the 1,200 s ending. Sampled
corner/edge overlap clears after 1058.58 s; this is not full-hull sweep proof.

Twelve final full sessions retain main-gun fire from all 144 ship appearances.
Ten complete terminal states match the previous checkpoint; two battles change.
The same three late-stationary rain survivors and six late-silent survivors
remain. A clear-weather Richelieu's late travel improves, but earlier recovery
and other ships also change. Do not infer fleet-wide navigation acceptance.

All 2,079 regular tests, six prototype checks, build and eleven browser checks
pass. The full-body audit separately confirms centre-only terrain checking,
position-only rollback after a turn, and unchecked post-terrain ship/ship
displacement. Unify those constraints with safe recovery paths next.
Details: acceptance/ai-recovery-turn-continuity-2026-10-22.md.
Server-only source/tests/condensed records; raw QA ignored, assets/main/tag/
version/local delivery unchanged, temporary browser service closed.

## 2026-10-21 — Synchronize main and correct withdrawal recovery interruptions

On the owner's request, fast-forward and push main from e5f6bd7 to 8ef5b84:
34 development commits, no merge conflict, branch deletion or history rewrite.
Continue subsequent changes on codex/v072-historical-models.

Treat continuous damaged withdrawal as state, not a fresh emergency every
frame. Invalidate recovery once when withdrawal starts or the known threat
identity changes, including true loss/acquisition. Retain continuity from
optical contact to bounded memory of that same threat. Real collision and
reacted-to torpedo danger still interrupt every frame. No physics, sensor,
damage, firing or match-duration changes.

Eight new public-controller regressions fail on the exact old controller and
pass on the candidate. Four navigation-cache cases establish that a one-frame
interruption clears a retained exit before the next replan without private
state injection. These controlled fixtures are not natural escape trajectories.
All 2,064 regular tests, six explicit prototype checks, build and eleven browser
checks pass; eleven regular opt-in cases remain skipped.

The twelve complete fleet replays retain identical canonical terminal states
and recorded navigation metrics against 8ef5b84. All 144 ship appearances fire
main guns, but the same three rain survivors still stop late. An exact passive
default-5v5 trace reduces interruptions from 18,000 to fifteen target switches
without changing any of the final 18,000 frames' physics/control outputs.
There is no demonstrated improvement to that ship's escape.

Independent mirrored-5v5 tracing identifies lost prior turn progress: a still
safe earlier exit needs another 56.56 degrees right, but the planner compares
only recent candidates and commits to 102.87 degrees left. Its bow corners
also enter shallow water missed by the centre-line resolver. Preserve these
as separate open navigation/geometry work, not completed fixes.

Scope, evidence and remaining acceptance boundaries:
acceptance/ai-withdrawal-recovery-2026-10-21.md.
Raw QA remains ignored on the server. Assets, version/tag and local delivery
are unchanged; no persistent test service or device-performance claim.

## 2026-10-21 — Match AI braking estimates to actual damaged propulsion

Fix duplicated stopping estimates in terrain navigation and objective-station
approach. Both now use a read-only helper matching the real positive-headway
zero-throttle branch, including engine health and acceleration equipment.
The controlled Yamato case changes from 56.12 m to 246.42 m. Invalid or
unbounded stopping estimates keep queries finite without requesting ahead
thrust; simulation inertia is never cleared by planning.

Twenty-two helper tests include four fixed-step physical braking experiments;
ten integration tests cover both teams, healthy comparison, planning cadence
and unbounded-distance safety. The original integration subset fails five
checks against exact old call sites and passes after wiring. All 2,052 regular
tests, six prototype checks, build and eleven browser checks pass.

Twelve real full fleet-support sessions pass basic battle gates, with 144/144
ship appearances firing. Five exact old-version scenario comparisons are
retained on the server. The previously motionless fog a5 travels 2,324.97 m
during its last five minutes, but three rain survivors still become stationary
in blocked reorientation. One is a new late-stop outcome against a same-length
surviving old comparator; the others have unequal survival/end windows.
These are navigation defects to investigate, not evidence of AI readiness.

Do not ship the isolated forward-creep or astern-turn probes: the former
thrashes its throttle and the latter is not the historical controller state.
The actual old a5 exits reverse at its 240 s cap, not an early-clearance
handoff. Propulsion, steering, damage, gun rules, perception and the twenty-
minute limit remain unchanged. The conservative full-hull probe also identifies
a geometry-validation gap beyond the existing centre-line terrain resolver.

Detailed scope and limitations:
acceptance/ai-braking-consistency-2026-10-21.md.
Source/tests/condensed records only; raw QA stays ignored on the server.
No main merge, stable release, assets, tag/version or local download.

## 2026-10-20 — Explain AI navigation and main-gun decisions in developer mode

The next two silent-ship traces do not establish another firing defect.
The fog Richelieu has no local contact and a blocked full-hull forward corridor;
the clear-weather Cleveland preserves concealment while badly damaged. After
recovering to its withdrawal threshold it has no remaining local track.
Both passive replays reproduce their pre-change complete-state hashes.

Add display-only navigation phase, corridor/exit status, main-gun restrictions,
ready/operational mount counts and earliest eligible reload to the selected
ship's developer panel. Seven keyed translations update when the language
changes; missing older fields remain unknown. The normal battle HUD is untouched.

The navigation getter returns the last real planning snapshot without new
queries or cache changes. Gunnery diagnostics explain existing decision facts
without changing intent or RNG. Simulation and diagnostic snapshots clone their
nested data; LAN replication still excludes AI policy. Readiness is not proof
of a shot, and the UI explicitly says so.

The 2,020 passing regular tests include 31 new targeted regressions. Six
prototype checks, build and 24 browser checks also pass. Two full old/new pairs compare
605,290 and 704,521 commands respectively: removing only the two new fields
leaves identical commands and terminal state. Raw hashes differ as expected.
Full evidence is recorded in
acceptance/ai-decision-diagnostics-2026-10-20.md. Raw traces, screenshots and
test-only instrumentation remain ignored on the server. This improves inspection,
not fleet-wide participation or slow-turn acceptance; no damage/physics/vision
rule, duration, asset, main branch, version or local delivery change.

## 2026-10-20 — Stabilize demonstrated blocked AI heading reversals

A passive original-session replay identifies a Richelieu switching full helm
32 times without moving in the final five minutes. A heading-relative capture
recovery request alternated discrete terrain exits instead of completing a turn.

AI now holds a verified exit only after adjacent low-speed, blocked-bow samples
show a large candidate direction reversal with little actual hull rotation.
Normal moving recovery and stable slow turns retain their previous behavior.
Terrain revalidation, boundary/new-reverse reset and explicit collision,
torpedo-threat and damage-withdrawal interruption preserve safety priority.
Propulsion, rudder, firing, sensors, damage, scoring and twenty-minute limit
remain unchanged.

Nineteen navigation and eight controller-priority regressions pass. The six
natural reconstructions finish recovery in 366–503 seconds, then sail normally
for thirty seconds; longest stop falls from 365–398 to 4–7 seconds with zero
grounding. Exact old navigation fails the same final 600-second cases. The
new fixture window changed from the discarded broad candidate's 390 seconds;
no existing regression threshold changed. It is bounded, not fast, recovery.

The real-session candidate trace matches the uninstrumented state hash:
the diagnosed ship travels 641 m rather than zero in the last five minutes and
fires sixteen shells with actual local tracking and legal arcs. It later
reverses again, so this does not establish complete coastal navigation.

Twelve paired battles retain main-gun participation for all 144 ship appearances
and shells change 18,825 to 19,005. Late silent survivors nevertheless rise
9 to 14: ten new, four retained, five removed; five new identities previously
sank. Eight new cases lack late local contacts, with disabled weapons/rudders
in some cases. Healthy slow-turn and damaged-withdrawal firing cases remain
open. This is not a fleet-wide participation acceptance.

Verification: 1,989 suite tests including eight balance-lab tests, six prototype
checks, twenty-two full sessions, build and eleven browser checks pass.
Six label-control hashes match; temporary preview closed. No local download,
asset changes, main merge, version or tag. See
acceptance/ai-recovery-heading-2026-10-20.md for old/new evidence, discarded
broad candidate and limitations. Next trace 7/default/fog a5 and
7/mirrored/clear b2 in the same frame before changing navigation or firing.

## 2026-10-20 — AI completes a useful ammunition change before reconsidering

Passive same-frame replay confirms 1,267 late Richelieu fire requests were
rejected because both mounts were reloading. A fresh AP load was replaced
only 1.15 seconds later, before the natural salvo window. Instrumentation
preserves the exact original complete-state hash.

AI now synchronizes with actual loaded/pending ammo and holds a change until
a real main-gun shot acknowledges it. Pending old-ammo partial volleys do not
acknowledge the new type. Original decision RNG cadence and fire permissions
remain; no reload shortening, accuracy boost or forced salvo is introduced.

Twelve new tests pass, while the exact old controller fails all twelve.
Four controlled public-contact cases go from zero to sixteen shells in
120 seconds; tracking and fire-intent durations are unchanged. Forty- and
48-second real reloads and external command/controller synchronization are
covered, not shop installation or full controller lifecycle acceptance.

Twelve paired full battles retain main-gun participation for all 144 ship
appearances. Late silent survivors decrease 16→9 and shells rise
17,716→18,825, but seven new silent cases include healthy navigation and
firing-arc gaps. Four of fourteen removed cases sink in the new battles;
the diagnosed Richelieu itself also sinks earlier, preventing a direct
candidate late-window comparison. Six label controls match exact hashes;
four independent fog cases pass. Twenty-minute score endings are normal.

Final verification: 1,954 regular tests, eight balance tests, six prototype
checks, twenty-two full sessions, production build and eleven browser checks
pass. Temporary preview closed; large-bundle warning unchanged. Source,
tests and concise records are published on the active development branch;
no assets, main merge, version/tag or local download.

See acceptance/ai-ammo-commitment-2026-10-20.md for causal evidence, paired
results and remaining per-mount/global-ammo limitation. Next isolate healthy
ships stopping in blocked firing arcs or radio-guided search without granting
hidden-target firing or bypassing terrain safety.

## 2026-10-20 — Bounded battleship shoal recovery

Battleships near a shoal may continue verified reverse steering before handing
back to normal navigation. Existing terrain, actual-stern stopping distance,
engine and boundary safeguards remain; no maneuverability buff, damage change
or scoring adjustment is used. The owner accepts twenty-minute time endings,
and the former non-timeout quota is superseded in current project decisions.

Four actual production-session regressions cover both team labels and two
headings without injecting recovery or sensor state. First recovery now
releases at 216/276 seconds rather than 418/not-by-480 seconds, with only
0.20 seconds of stationary turning instead of 339/387 seconds. Each then
completes sixty seconds and over 300 m of normal navigation without grounding.
The old source fails the same final assertions. Eleven new tests also cover
real engine loss during reverse, precise handoff bounds and smaller hulls.

The full 480-second observation still encounters another coastal segment
later, with a 0.05-second contact. Full-battle participation is not accepted:
twelve matched sessions retain zero never-fired ships, but late silent
survivors increase 13→16 and main-gun shells fall 19,631→17,716. Some changes
reflect survival/damage, others remain healthy-ship contact or firing gaps.
Six label controls match exact final hashes and four independent fog cases
pass. Twenty-minute score endings are normal, not a failure metric.

Final checks pass 1,942 regular tests, eight isolated balance tests, six
prototype checks, twenty-two full sessions, production build and eleven browser
checks. One initial balance fixture hit its existing ten-second wall-clock
limit; the unchanged complete retry passes. No assertion or timeout was
relaxed. Temporary preview is closed; the large-bundle warning remains.

See acceptance/shoal-recovery-2026-10-20.md for counterexamples, full paired
results, precise 45/240-second conditions and remaining limits. Next inspect
same-frame firing prerequisites in the rain Richelieu case and later coastal
navigation separately. A read-only fog/reload audit did not establish a
reload-reset defect, so neither firing nor reload rules were changed.

Source, tests and concise records stay on the server and are published on the
active development branch. Assets, package version, main and local storage
remain unchanged; raw logs and experimental red tests stay outside Git.

## 2026-10-15 — Capture duty progress and late battle diagnostics

Capture progress now requires genuinely new distance reduction and displacement
on a stable verified route. Revisiting old water or an old detour cannot renew
the stall clock. Navigation commands and existing no-substitute behavior remain;
bounded route history never evicts old baselines to create fresh grace.

Sixteen coordinator and seven route-identity tests cover both teams, real
open-water loops, island detours, route changes and bounded history. The old
coordinator fails all four isolated loop counterexamples by assertion.
Test-only late windows and three bounded snapshots distinguish contact,
readiness, tactical phases and actual main-gun fire without changing state.
All twelve telemetry baselines reproduce the preceding complete-state hashes.

The correction does not improve overall pacing in the paired sample:
final-300-second silent survivors rise from 9 to 13, with survival changes and
existing contact/navigation gaps contributing. All 144 ship appearances still
fire their main batteries, but eleven battles still time out and one ends at
743.38 seconds. Six label controls match exact hashes; four independent fog
cases pass. See acceptance/capture-progress-2026-10-15.md for the full table,
measurement limits and the low-visibility/recovery work still required.

Final checks: 1,931 regular tests, eight isolated balance tests, six prototype
checks, twenty-two complete sessions, production build and eleven browser
checks pass. A concurrent regular run hit one unchanged five-second test
timeout; its subsequent serial run passes. No limits or assertions were relaxed.
Temporary preview closed; existing bundle-size warning remains.

Only code, tests and concise development records are published. Work and build
outputs stay on the server; no assets, main merge, tag, version bump or local
delivery. Next isolate shoal recovery and weather-dependent re-engagement.

## 2026-10-15 — Weather-aware support ships and main-gun participation

Support ships now select useful weather-dependent stations, including the
arrival band, and may search bounded legitimate radio or memory reports.
Search does not cut through the capture disk, replace local optical acquisition
or override defensive/safety priorities. Live weather changes refresh optical
caches immediately. Weapons, scoring, match duration and art are unchanged.

Test-only telemetry now distinguishes main-gun fire, contact, estimated firing
opportunity and capture/support duty, with real 900/1,050-second milestones.
Thirty support regressions include actual firing in clear/rain/fog; exact old
controller source fails six. Sixteen weather and eleven telemetry tests pass.

In twelve paired full cases, zero-main-gun appearances fall from 11 to zero
out of 144, and final-300-second silent survivors fall from 25 to nine.
Manifests match exactly; six team-label controls match complete normalized
final states. Four independent fog cases also pass on final source.
Eleven primary cases still time out; one ends by destruction at 743.38 seconds.
The 15–20 minute/non-timeout pacing goal and geographic balance remain open.

All 1,889 regular tests, eight isolated balance tests, six prototype checks,
twenty-two final-source full sessions, build and eleven browser checks pass.
The initial concurrent balance run had three wall-clock timeouts; the unchanged
isolated retry passed. Temporary preview closed; known bundle warning remains.
See acceptance/weather-support-pacing-2026-10-15.md for the paired table,
measurement limits and reproduction paths. Next: explain late-game contact
and firing gaps before adjusting objective pressure.

All work stayed on the server. No assets, local delivery, main merge, tag,
version bump or material-B changes; physical device/LAN checks remain pending.

## 2026-10-14 — Aircraft command succession and LAN observation continuity

Surviving squadrons now transfer as a command group to the nearest eligible
same-team AI when their controller sinks, disappears or changes team. Live
human ownership is protected; tasks, fuel, weapons and map-edge recovery are
preserved. Calibration reports record controller history and credit aircraft
damage to the command owner at impact.

LAN aircraft now follow authoritative optical contacts, not controller
visibility or the old 1,200 m shortcut. Original observation timestamps and
stable IDs reach client presentation and interception selection. Lost tracks
retain only the observed state for up to five seconds. Enemy order messages
and hidden launch positions are private; friendly impact effects can remain
anonymous. Stable hidden-controller aliases preserve interpolation after
array reorder, and the LAN fingerprint rejects incompatible old builds.

Terrain blocks both continuous AA and flak from deck height to actual flight
altitude. Weapon ranges, weather art, scoring and damage values are unchanged.

Verification: 1,832 regular tests, eight balance tests, six prototype smokes,
eighteen complete aviation/weather sessions, production build and eleven
actual-main browser checks pass. Twelve geographic cases contain 57 squadron
handoffs; six team-label controls match exact normalized final hashes.
All complete battles still time out at twenty minutes, so pacing and map
fairness remain open. Physical two-PC LAN and Surface/mobile FPS are not
accepted by these server tests.

See acceptance/air-command-continuity-2026-10-14.md for rules, regression
counterexamples and evidence. Development and checks stayed on the server.
No assets, local delivery, main merge, tag, version bump or material-B changes.

## 2026-10-14 — Weather-aware aviation and terminal-session protection

AI-owned squadrons now dispatch for both fleets using authoritative session
control. Human takeover suppresses automatic commands, explicit squadron
orders win, and all aviation validation precedes ship movement. Weather affects
all three optical aviation paths; ship-air and air-air contacts respect terrain.
Aircraft still retain their own observations after losing a controller, but
sunk/deleted ships cannot supply vision and missing IDs no longer crash tracking.

Full-session label reversal found a second bias at 27.333 seconds: patrol and
search direction depended on player/enemy labels. Stable squadron ID handedness
replaces that rule without extra RNG draws. The actual-session symmetry test
now covers sixty seconds; direct patrol/search tests cover three aircraft roles.

Post-result local steps were still mutating sensors/AI and repeating frame
events. Local and host guards preserve the final state, send the true terminal
snapshot once and freeze subsequent network ticks/events. Reset resumes cleanly.
The LAN stale-publication test now blocks the actual transition snapshot while
retaining its disconnect/session-clear race assertions.

Seventy-four new focused tests cover ownership, weather, paired resources,
maneuver direction and terminal behavior. In isolated exact-old-source checks,
43 of 65 initial cases fail, all six direction cases fail, and two of three
host-terminal cases fail. Living-controller fighter/bomber tests complete two
physical sorties rather than merely resetting phase fields.

Twelve full 5v5/7v7 cases cover clear, rain and fog from both spawn sides; six
more label-only reversals match exact final-state hashes after 72,000 steps.
Both teams launch aircraft and release weapons, with a firing ship majority.
Maximum continuous grounding is 0.05 seconds. All cases reach the twenty-minute
limit and north wins eight of twelve geographic cases: map fairness and pacing
remain unaccepted, not fixed by label symmetry.

All 1,733 regular and eight balance tests pass, plus six original prototype
checks, production build and eleven actual-main browser checks. Thirteen opt-in
cases are skipped in the regular run; temporary preview closes. Reproduction,
case table and limitations: acceptance/weather-air-coordination-2026-10-14.md.

Next gaps are controller-loss aircraft succession, LAN aircraft visibility,
terrain-aware AA and broader map/pacing samples. Asset repository unchanged;
all development and evidence stay on GPU-821560. No local download, Windows
delivery, main merge, tag or version change; package remains 0.7.9.

## 2026-10-14 — Route-aware capture selection and sustained-progress handoff

Capture candidates are ranked by their full verified route to available
stations. The new distance API reuses the existing bounded capture planner and
does not change its control output. Four-second coarse sampling retains at most
64 observer entries; the sort comparator does not run navigation searches.

An off-zone capture duty may pass to a reachable replacement after sixty seconds
without sufficient progress. Renewal needs both real hull displacement and
remaining-route reduction of 20 m. A longer route can rebase the comparison but
not the grace clock. Replacement candidates must form a feasible station pair
with retained ships; valid current stations are preserved. Finite retry priority
prevents rapid take-back, while no-alternative recovery and legitimate in-zone
disabled participants remain supported.

Eighteen route-distance, twenty-three coordinator and four physical-session
regressions pass. Against exact old coordinator source, nineteen of the
twenty-three focused cases fail, as do all four physical-session cases. The
physical tests exclude capture by the wrong ship, and the sustained-slow-motion
case is explicitly a developer-speed fixture, not a production damage model.
Independent review caught and verified fixes for route-growth false stalls
and incompatible replacements. Original test thresholds were not loosened.

All sixteen final 5v5/7v7 surface cases passed across four seed offsets and both
spawn sides. Every ship fired; maximum continuous grounding was 0.05 seconds.
All reached twenty minutes. Two label-only controls match exact normalized
final states after 72,000 steps each. North won eleven of sixteen both before
and after the change: correct handoff behavior is not proof of map balance.
Weather/aviation calibration and further geographic analysis remain next.

All 1,667 regular/balance tests passed, plus six original prototype checks,
production build and eleven actual-main browser checks. Seven opt-in cases
were skipped in the regular run; temporary preview closed. Reproduction and
case results: acceptance/capture-route-progress-2026-10-14.md.

No art/assets, local downloads, Windows delivery, main merge or release tag.
Package stays 0.7.9. All code, generated evidence and build output remain on
GPU-821560.

## 2026-10-14 — Multi-ridge visibility and safe astern recovery

The geographic-side audit reproduced a one-way mountain visibility leak.
The old intersection code stopped after the first connected land interval,
missing a later high lobe of the same island. All intervals are now visited for
height intersections; navigation keeps the first-shore early exit. Twelve
geometry and eight actual-sensor regressions pass; four tests in each group
fail against exact 9f968e5 terrain code. A bounded 4,079-ray check found no
reciprocity mismatch, and 1,500 navigation queries preserve full old results.
This is still sampled geometry, not an analytic proof over every ray.

A fresh baseline 7v7 seed exposed 34.58 seconds of continuous Cleveland
grounding while reversing into another shoal lobe. Recovery now checks the
actual beam-scaled collision margin, bounded alternative reverse corridors
and the current stern's braking clearance. Zero-power inertia is preserved;
low-power braking distances no longer use an unsafe upward response floor.
Ten regressions pass against eight failures on exact old navigation. Four
short physical fixtures clear the recorded shoal contact without teleporting.
One old enclosed-mountain support test now verifies genuine recovery delegation
and safe zero throttle, not mandatory backing into land.

All eight final 5v5/7v7 clear-weather surface cases passed across offsets
211/503 and both spawn sides. Every ship fired, maximum continuous grounding
was 0.05 seconds, and every battle ended at twenty minutes. The two label-only
controls matched exact normalized full-state hashes after 72,000 steps each.
Northern fleets still won five of eight, unchanged from the baseline; these
paired deterministic cases do not establish general map balance.

All 1,614 regular tests and eight separate balance tests passed, with seven
opt-in skips in the regular invocation. Six original prototype smoke tests,
production build and eleven actual-main browser checks passed. The temporary
browser server closed. These checks do not substitute for real Surface/mobile
FPS measurements or physical two-PC LAN acceptance.

The audit also exposed a capture-selection limitation: straight-line ranking
does not account for routed distance or sustained lack of progress. Route-aware
assignment and handoff remain next; the frozen diagnostic does not establish
a long real-session stall. Complete propulsion/steering failure and human
takeover already release duties. Overall map fairness, broader weather/aircraft
balance and human difficulty are not accepted as complete.

Reproduction and limits: acceptance/terrain-visibility-recovery-2026-10-14.md.
No art/assets, local download, Windows package, version bump or release tag.
Package remains 0.7.9; all code, build output and evidence stay on GPU-821560.

## 2026-10-13 — Stable friendly navigation and fleet identity/order crossovers

Screens and escorts now select the nearest valid living friendly battleship,
with stable ID ties. Equal collision CPA prefers earlier arrival, then ID.
The input is not mutated and existing safety/tactical priorities are preserved.
Fourteen of the 28 new friendly-order tests fail against 35d1952; all pass now.
An independent read-only review found no blocker; dynamic near-equal anchor
switching remains a follow-up, not an untested hysteresis change.

Added orthogonal ID-only and array-only controls to the equal-equipment
benchmark. Thirty-four checks cover complete-state independence, combinations,
defaults, non-aliasing and real short-session determinism. Shared firing RNG
still redistributes scatter samples when simultaneous ships change array order;
this observation alone does not prove average strength bias.

All 32 final full surface cases passed. They cross two fresh seeds per size,
5v5/7v7, spawn sides, ID assignments and update orders. Every ship fired, maximum
grounding was 0.05 s, and all ended at twenty minutes. Two label-only controls
retain identical normalized full-state hashes after 72,000 steps each.
Player/enemy labels won 17/15, but north/south spawns won 23/9. These are
correlated deterministic variants, not independent win-rate samples. Broader
geographic-side route/objective analysis is next, followed by weather, aviation
and separate human difficulty; overall balance and pacing remain open.

All 1,592 regular/balance tests, six original prototype checks, production build
and eleven actual-main browser checks passed. Seven opt-in cases were skipped
in the regular invocation; temporary browser service closed. Reproduction,
all primary outcomes and limitations: acceptance/ai-fleet-crossovers-2026-10-13.md.
No art/assets, local download, Windows package, version bump or release tag.
All code and evidence remain on GPU-821560.

## 2026-10-10 — Symmetric fleet calibration and sensor timing

A team-label crossover exposed a real enemy-only sensor side effect:
automated aviation called observe before checking for ready squadrons, even
with no aircraft. It refreshed optical samples during the movement step rather
than the common pre-step session batch. Actual aiming points diverged after
about seventy seconds when only team labels changed.

The fix filters eligible squadrons before sampling and skips unnecessary
surface queries for fighter guard orders. Ready strike aircraft keep their
automatic sensed-target orders. Six focused checks fail against 122d8af;
all eight pass after the fix. Detection, accuracy and damage constants are unchanged.

Added a separate full-session surface benchmark with independent identical
equipment/state pairs, opposite formations and no human-command proxy.
Thirty-one fixture/hash checks verify equipment, safe starts, coordination,
determinism and unrounded state evidence. The original prototype remains separate.

Fourteen final full runs passed, including two label-reversed twenty-minute
controls with matching exact normalized final-state hashes. Every ship fired;
maximum grounding was 0.05 s. Enemy fleet B won nine of twelve primary cases.
This is not general balance acceptance; identity/update-order crossovers and
broader seeds are next, followed by weather, aviation and human difficulty.

All 1,530 regular/balance tests, six original prototype checks, production
build and eleven actual-main browser checks passed. The temporary service closed.
Details: acceptance/ai-symmetric-calibration-2026-10-10.md.
No art/assets, local downloads, Windows package, version bump or release tag.
Development and evidence remain on GPU-821560.

## 2026-10-10 — Capture routes and station firing maneuvers

Capture ships use bounded, cached terrain routes with hull/draft clearance.
Intermediate waypoints remain transit targets; invalid cached corridors hand
control to cautious terrain recovery until the two-second replan deadline.
Four real-motion island-barrier tests complete capture, and two more exercise
corridor departure and recovery handoff.

Near-coast reverse recovery now brakes, checks forward clearance and retains
a safe exit heading before resuming travel. A test reconstructed from a rounded
stall-log pose removes the old repeated reverse/forward loop. It is not a replay
of the original full battle. Boundary and heavy-ship turn regressions also pass.

Stationary cappers with forward-only guns can make a low-power turn to open a
firing arc while staying inside the objective. Aim noise, gun statistics,
perception and higher-priority safety rules are preserved. Richelieu tests
produce real shots at about 157.38 seconds.

All 1,491 regular/balance tests passed with five existing opt-in skips, plus
production build and eleven actual-main browser checks. Eight full fleet cases
passed runtime assertions; every ship fired and maximum grounding was 0.05 s.
Enemy wins nevertheless changed from three to seven of eight. Symmetric-control,
equivalent-loadout calibration is next; general balance is not certified.

Evidence and limitations: acceptance/ai-capture-maneuver-2026-10-10.md.
The temporary browser server closed. No art/assets, local downloads, Windows
package, version bump or release tag. All work remains on GPU-821560.

## 2026-10-10 — Weapon intent, navigable support and saved-build coverage

AI main guns now use their own range-bounded noisy aim solution rather than a
torpedo intercept. A preparing launcher selects the torpedo slot and waits for
real alignment. The complete main-gun solution reserves the movement step before
firing; weapon statistics and optical authority are unchanged. Nineteen of the
twenty-one new weapon checks fail against the old controller; all now pass.

Support stations now check static terrain, draft, route and the complete arrival
band, using a bounded two-second planner. A failed intermediate full battle
revealed a separate stationary braking dead zone: Yamato stopped 264.77 m from
a reachable station outside its 220 m arrival band. Removing the fixed support
braking allowance lets it reach the band and hold safely. Capture behavior and
the original movement-test threshold were preserved.

Real saved Cleveland and North Carolina magazine-refit fixtures exercise normal
profile, research, purchase, equipment and save APIs without free resources.
Eight final full battles across configurations and spawn sides passed; every
ship fired, and the longest grounding episode was 0.05 s. Seven reached twenty
minutes; one ended on score at 19:03. Outcomes do not establish general balance.

All 1,438 regular/slow tests passed with five existing opt-in skips; production
build and eleven actual-main browser checks passed with zero page errors.
The temporary test server closed. Details and remaining capture-routing and
forward-gun maneuvering limits: acceptance/ai-weapon-support-2026-10-10.md.

No art/asset change, local download, Windows package, version bump or release
tag. All development and evidence remain on GPU-821560.

## 2026-10-10 — Steering failure handoff and spawn calibration

An off-zone AI with destroyed steering now releases its capture reservation
immediately. In-zone disabled ships still count, and restored ships rejoin
without stealing valid held duties. Both-team real-session tests reproduce
the old failure and verify that a healthy replacement physically completes
capture while the disabled ship cannot turn.

Added an opt-in test-only 180-degree spawn-side swap that preserves team,
equipment, RNG and internal formations without moving terrain. Eight paired
5v5/7v7 cases passed with every ship firing, no sustained grounding and identical
reported simulation telemetry before/after the steering fix. All reached the
twenty-minute limit; broader balance and match-pacing acceptance remain open.

All 1,374 regular/slow tests passed with five existing opt-in skips, plus
production build and eleven actual-main browser checks with zero page errors.
The temporary test server closed. Details: acceptance/fleet-calibration-2026-10-10.md.
No art/assets, local downloads, Windows package, version bump or release tag.

## 2026-10-08 — Bounded fleet capture duties and late battle decisions

Added public-information objective coordination to the local/host session.
Normally one healthy AI captures, with at most two assigned during contest or
deadline pressure; others approach role-specific support positions. Human
takeover, death, severe damage and off-zone destroyed propulsion release duties.
Twelve-second task retention is separate from fresh per-update issue timestamps.

Assigned cappers now override stale search, distant chase and formation
following, slow inside the zone, and return to support after safe capture.
Torpedo/collision/terrain safety and damaged withdrawal remain higher priority.
Urgency uses travel, full neutralization/capture time, current scores and a
projected late defeat even when currently leading. Sea trials are excluded.

All 1,357 regular/slow tests passed with five existing opt-in skips; 23
coordinator, 18 navigation/session and 17 metric checks were added. Four paired
5v5/7v7 battles passed: every ship fired, no sustained grounding, and physical
contesting increased in these seeds. All still reached the twenty-minute cap,
so general balance and match pacing are not certified. Build and eleven
actual-main browser checks passed with zero page errors.

Corrected the old gun-bracketing test's attribution: its apparent accuracy
regression came from player automatic secondaries, not the enemy main gun.
Original sample-size and hit-rate limits remain unchanged. Details and paired
results: acceptance/fleet-objectives-2026-10-08.md. No art/asset mutation, local
download, package version/release tag or persistent preview.

## 2026-10-08 — Optical contact loss and identity-specific reacquisition

Fixed a same-scan loss/return path that could restore the old firing lock.
Loss now immediately clears acquisition and torpedo sample pairs. Known targets
retain only 24-second identity recognition: two fresh observations reacquire a
previously tracked ship; a new or expired identity needs four. Radio, cached
snapshots and hidden true positions cannot grant or prolong firing authority.
The history is bounded to 64 IDs and resets with the battle.

Added 22 controller, five real-sensor/session and six diagnostic regressions.
Three session regressions fail against the exact ca2d4ed baseline and pass with
the fix. All 1,299 regular/slow tests passed with five existing opt-in skips;
the slow batch passed in 22.463 s without a relaxed limit. Build and eleven
actual-main browser checks passed with zero page errors.

Both full 5v5/7v7 cases passed, every ship fired and neither had sustained
grounding. Both candidate battles reached the twenty-minute limit; 7v7 no longer
ended at the baseline's 17:31 score win. Target-switch totals did not uniformly
decrease, so objective/late-game behavior and broader paired-seed calibration
remain next. These two seeds are not a general balance acceptance.

Details: acceptance/ai-reacquisition-2026-10-08.md. All work and evidence stay on
the server; no artwork changes, asset mutation, local download, Windows package,
release tag or persistent preview.

## 2026-10-08 — Published checkpoints and main battery CPU reuse

Pushed the verified gameplay/dock/isolated-material checkpoint as game cda6837,
and refreshed the private asset source archive as 4e4d587. The latter validates
257 mappings, preserves 20 historical evidence files, and adds no binary artwork.
Existing GitHub credentials were used transiently over SSH; none were stored.

CPU profiling then identified repeated main-battery derivation in AI, movement
and firing. Reuse now stays within each synchronous call and installed-slot
derivation, preserving live equipment changes without a global cache. Twenty-two
regressions cover all fifteen hulls and mutable/sparse loadouts.

Four fixed-seed battles have exactly matching telemetry, terminal fingerprints
and aggregate results before/after. One profiled pair fell from 32.94 s to
27.62 s (16.1%). All 1,266 tests passed across regular and separate slow suites,
with five existing opt-in skips. The formerly timing-out batch passed twice,
25.522 s and 26.584 s, against the unchanged 30 s limit. Build and eleven
actual-main browser checks passed. This is server CPU evidence, not mobile FPS.

See acceptance/main-battery-performance-2026-10-08.md. No local downloads,
persistent preview, release tag or production material-preview integration.

## 2026-10-08 — Coordinated fleet target selection

Both teams now distribute AI fire over each ship's own optical contacts. The
allocator reuses hull roles and equipped main-battery range, preserves valid
claims during a ten-second acquisition window, and permits self-defense and
damaged-target focus. It cannot turn radio reports into visible/firing contacts.
Human takeover, death/removal and battle reset release reservations.

Progressive occupancy replaces a saturating penalty that could leave six ships
permanently split 5:1. Initial and late-arriving equal targets now pass stable
3:3 cases. Continuous range costs also avoid needless retargeting at the gun-range
boundary. State is bounded and normal planning is sensor-interval cached.

Validation: 1,236 regular tests passed (five existing opt-in skips), including
24 allocator and nine integration regressions. Build and 11 actual-main browser
checks passed. Full 5v5/7v7 production-session smoke passed: all ships fired,
peak assigned targets were 4/4 and 6/6; 7v7 ended on score at 17 min 31 s and
5v5 reached the twenty-minute limit. These are two seeds, not balance proof.

The separate legacy balance suite had seven passes and one 30-second timeout
(30.073 s). No limits or assertions were relaxed. Dynamic contact-loss target
churn and slow-batch profiling remain follow-ups. Details:
acceptance/fleet-targets-2026-10-08.md. All work remains on the server; no artwork
changes, asset changes, Git push, local download or persistent preview.


## 2026-10-08 — Independent enemy contacts and visibility

Local and LAN-host frames now keep one optical tracker per enemy and supply all
contacts to ship rendering and tactical maps. Contact acquisition, silhouettes,
dead reckoning and expiry no longer depend on the current HUD target. HUD
selection is stable, favors live confirmed targets and uses observer-relative
distance hysteresis. Radio-only reports remain outside player optical contacts.

Shells, muzzle effects and firing audio now match their own source ID. A visible
enemy no longer exposes the distant shots of hidden enemies. Nearby hazards use
the current observing ship, including a surviving ally after the original ship
sinks. Sea trials, developer omniscience and guest server filtering are preserved.

Validation: 1,203 regular tests plus eight separately run balance tests passed,
with five existing opt-in skips. Eleven actual-main browser checks and the
production build passed. The unchanged slow batch took 29.802 seconds against
30 seconds, so previous timing failures remain a performance risk.

Details and reproduction: acceptance/multi-contact-2026-10-08.md. All work and
evidence remain on the server. No art changes, asset changes, Git push, local
download, release tag or persistent preview. Next: AI target deconfliction and
the narrow slow-batch performance margin.


## 2026-10-08 — Fleet radio search and island withdrawal (working changes)

Continued the production AI line without changing the provisionally accepted
material-B preview or deploying it into normal battles.

- Both teams now exchange local ship sightings through a controller-owned radio
  network: three-second delivery delay, fifteen-second observation TTL, copied
  snapshots, receiving-ship ranges, source cleanup and bounded deterministic queues.
  Human-controlled scouts also contribute. Reports only guide AI search and do
  not enter local sensor contacts, secondary fire control, air target authority
  or LAN replication. Session reset clears the radio state.
- A target identity change resets optical acquisition even within one scan and
  with an identical observation timestamp. Both rule AI and player perception
  must reacquire a different target; AI also discards its old torpedo samples and
  fire-control solution.
- Damaged AI can choose reachable island cover from its observed target position.
  The planner evaluates at most 64 local candidates and is cached for two seconds.
  It checks draft, complete straight route, stopping clearance and conservative
  observer heights. Nearby arrival triggers slow approach; only verified cover
  at the current position permits holding. Navigation recovery and immediate
  torpedo/collision avoidance retain precedence.
- Independent review caught and corrected low-eye-height false cover; integration
  tests also prevent stopping before a hull actually crosses the protected edge.
  Actual fixed-step movement tests cover turning toward cover and braking without
  grounding. It is still a local single-threat planner, not all-threat or global
  tactical routing.

Validation: 1,137 regular tests passed (five existing opt-in skips), build passed,
and full 5v5/7v7 twenty-minute simulation smoke tests passed. Slow balanceLab had
seven passes and one repeated 30-second batch timeout; this is not an all-green
full-suite result. Details are recorded in acceptance/fleet-ai-2026-10-08.md. Package version stays 0.7.9; no release tag,
package download, Git push, asset replacement or persistent preview was made.

Next observed UI defect: local/host main.ts still supplies a single target tracker
to presentation, so multiple locally detected enemies can be omitted. Follow-up
should keep independent per-ID acquisition/memory, without making radio reports
live visible enemy models.

## 2026-10-07 — Explicit dock slots and low-quality pixel budget (working changes)

Resumed the production gameplay/UI line after the owner provisionally accepted
material-B static and sailing previews. Those remain under experiments/material-b;
the normal battle entry still uses its existing art. No additional local download,
asset replacement or Git push is part of this work.

Dock equipment can now target a physical mount instead of implicitly replacing
slot zero. Clicking an actual installed component carries its slot index into the
equipment drawer; the drawer also offers automatic placement and explicit slots,
including empty hardpoints. The shared pure resolver drives both the candidate
ghost and the inventory-checked transaction. Unchanged copies, saved blueprints,
credits and other mounts stay untouched. Sparse drafts remain drafts and do not
bypass the existing minimum departure requirements. Five new UI phrases have
all seven translations.

The production low-quality renderer now caps 3D pixel count near 1280x720 while
retaining its old minimum 1.35 scale. Medium stays CSS-native; DOM/HUD sizing is
unchanged. Construction, quality changes and window resizing share one policy;
DPR does not multiply the budget and hidden canvases do not feed scaled dimensions
back into the next resize. Actual server Chromium checks cover Surface-sized CSS
viewports, DPR3 phone-sized viewports and repeated resizing, not real device FPS.

Initial untouched full-suite baseline: 1,016 passed, five skipped, one 10-second
balance-lab timeout. That same file passed 8/8 independently, and the individual
case passed again in 9.06 seconds. No business assertion or timeout was weakened.
Final checks: 1,083 regular tests plus eight isolated balance tests passed, with
five existing skips. Fourteen dock and thirteen rendering-budget browser checks
passed with no page errors. TypeScript/build and whitespace validation passed;
all temporary QA services were closed. Full evidence and limitations are recorded
in acceptance/dock-slots-2026-10-07.md.
The package version remains 0.7.9 until a separately validated release is cut.

## 2026-10-04 — Hold-to-show aiming readout

The third-person green reticle, angle scale and bearing/range readout are now
hidden by default. Hold the middle mouse button to reveal them; release it to
hide them. R optical sights, wheel ranging, map zoom and ballistic guides retain
their existing behavior. The control hint lives only in the Tab help panel and
is translated into all seven supported languages.

The hold clears on suppression, reset, blur, hidden document, pointer cancellation
or pointer-lock loss. Pause, maps, developer UI and inactive battles also gate
visibility. Mouse button events preserve chorded clicks; pointer-lock recenter
movement can report zero buttons and must not be mistaken for an actual release.
Added 14 input regressions and one localization regression. Fifteen production
browser checks passed with no page errors, using an isolated server-side save.
Browser evidence remains in `.qa/aim-readout/`; no screenshots or packages were
downloaded to the owner machine for this change.

The full run passed 1,016 tests with five existing skips; the unchanged balance
batch alone hit its 30-second timeout. A serial rerun of that file and the five
input/localization suites passed all 38 tests without relaxing any timeout or
assertion.

## 2026-10-03 — Consistent dock installation, 0.7.9

Continued development entirely on GPU-821560 and updated the working agreement to
stop automatic local downloads and staging. A code audit found candidate ghosts
and install wording used the first empty slot while the transaction replaced slot
zero for new models. Extracted one shared target resolver without changing policy;
owned-copy exhaustion now disables the button. Existing seven-language strings,
saved blueprints, economy and combat behavior are preserved.

Added 14 focused regressions and an actual-browser install/preview harness. Final
suite: 1002 passed, five existing skips; 44 focused tests, six installation-flow
checks and 18 production-port checks passed. One unchanged balance-batch test hit
its 30-second timeout during the initial run with packaging in parallel; serial
rerun passed without changing assertions or timeouts. Windows output remains on
the server; no local EXE test/download. See `acceptance/0.7.9-dock-install.md`.

## 2026-10-01 — New-server recovery and component hover, 0.7.8

Recovered the game branch and private assets from `backup-2026-09-17` onto
GPU-821560, using the server details in the owner's “嘿嘿嘿” project. Verified
every tracked file and all 225 asset-mirror entries. Development now uses canonical
`~/battleship`, not the old nested worktree, with isolated project-local tools.

Finished the remaining dockyard hover-outline refinement with a bounded subagent:
only the actually hovered installed mount is outlined; internal compartments do not
gain misleading visible machinery. Restored prior mesh properties on cleanup and
covered 30 lifecycle repetitions. No combat, economy, save or imported-art change.
988 tests, 18 browser checks and 11 native Windows checks passed; the server-built
0.7.8 folder replaced the one local latest package after complete hash verification.
See `acceptance/0.7.8-dock-hover.md`. No remote push or main merge was performed.

## 2026-09-17 — Two-repository retirement backup

Prepared the 0.7.7 game branch and private asset repository for server retirement.
Refreshed the source-asset mirrors, condensed recovery instructions and final QA
evidence. Kept generated builds/caches out of Git. Both pushed checkpoints must pass
independent fresh-clone verification before the two project directories are removed;
the local Windows game and AppData saves remain untouched. See
`SERVER_RETIREMENT_2026-09-17.md`. No game logic changed.

## 2026-09-14 — Sunny dockyard, 0.7.7

Implemented approved concept 1 in the real game. Added on-demand drawers, seven-locale
port navigation, component hover picking, smooth cancellable transitions and stable
orbit-camera damping. Cached actual model vertices for perspective framing; all 15 hulls
remain inspectable across window sizes. Rendered transparent thumbnails from real models
and generated an original empty-harbor backdrop. Kept core equipment, saves, battle,
tutorial and LAN routes. See `acceptance/0.7.7-port.md`, `PORT_UI_ASSETS.md` and root
`design-qa.md`. No raw subagent transcript is needed to continue development.

# Condensed Development Log

Last updated: 2026-10-03

Historical archive baseline: `96fcd51` (`0.6.12`).
Historical model rebuild base: `6f1fbb2`; input-fix base: `d0dba77`; active version `0.7.9`.

This is a milestone log derived from the Git history and the long development
conversation. It is intentionally more compact than a commit-by-commit transcript.

## 2026-09-13 — Three-dimensional aircraft flight and attack guidance

- Revisited primary FlightSim, Yuka, OpenSteer and JSBSim references after the user
  identified that formations still moved mechanically on a horizontal plane.
  Independent lightweight TypeScript implementation; no copied source or assets.
- Replaced fixed-XZ-speed/separate-height movement with a bounded point-mass
  autopilot: bank-driven turns, pitch-derived vertical velocity, roll/pitch rates
  and speed/energy response. Stable cruise replaces artificial altitude wobble.
- Added role-specific approach, dive/low-level run and climbing egress. Release
  requires a physical window; bombs inherit aircraft velocity. Interception now
  checks a 3D firing cone. Launch/recovery no longer hover while their phase runs.
- Each visible wingman integrates its own flight state toward delayed formation
  stations. LAN interpolates optional authorized flight state without revealing
  hidden enemies or inventing identities for anonymous contacts.
- Continuous visual QA exposed full-wing overlap during pull-out. Wider stable-side
  formations and bounded look-ahead separation guidance fixed the demonstrated
  trajectories without pushing aircraft positions apart. Actual-SIM OBB and
  30/60 Hz regressions cover dive-bomber and torpedo-bomber sorties.
- Fixed an introduced recovery regression: fixed35s reserve could exhaust fuel
  during a physically flown approach. Route/turn/altitude-aware early recall keeps
  the original fuel quantity and 90m landing gate; far/near recovery and moving-target
  sorties are tested together to avoid excessively premature recalls.
- Conservative terrain look-ahead requests an early climb rather than teleporting
  aircraft above mountains. Recovery remains map-edge based; this is not 6-DOF
  aerodynamics, individual-plane combat AI or carrier landing physics.
- Model scope, primary references and verification are recorded in
  `AIR_FLIGHT_MODEL.md` and `acceptance/0.7.6-flight.md`.
- Final delivery:956 application tests passed,5 existing skipped; both real-SIM
  sortie videos passed full-wing separation and whole-group camera framing.
  Ten native Windows checks passed;0.7.6 replaced the single local latest directory,
  with117 post-install file hashes verified and real saves preserved. No Git push.

## 2026-09-13 — Training map contacts, independent aircraft and horizon

- User clarified missing test enemies meant map markers. Added a training-only map
  adapter for live enemies; normal sensor/AI information and 3D visibility unchanged.
- Replaced rigid group rotation with bounded per-aircraft flight history, delayed
  trajectories and physically oriented pitch/bank. A 30/60 fps regression exposed
  tangent jitter; exponential heading response fixed it without relaxing thresholds.
- Real UI launch inspection found six/five/five aircraft, not a general count=one
  bug. Distinct meshes, propellers, casualty counts and focused views are verified.
- Softened the ocean/sky seam with weather-colour sky blending and a water-only
  height-scaled fog band. No new rendering pass, external art or gameplay fog change.
- 851 tests passed, five skipped; real-render acceptance and Windows delivery are
  recorded in `acceptance/0.7.5-fleet-horizon.md`. Development/build remain on server.

## 2026-09-13 — Official Babylon WaterMaterial integration

- User selected Babylon's official WaterMaterial after comparing four references.
- Pinned materials to the existing 9.16.1 engine; replaced scrolling RGB ocean
  and thin box strips with refractive/reflective water and original seamless normals.
- Camera-centred graded mesh keeps both normal layers and displacement in world
  coordinates; simulation-time binding works at fixed dt and pauses with the game.
- Low/medium use bounded offscreen resolution, refresh rate and nearby ship lists.
  Sky, terrain and approved underwater entities have explicit render lists;
  ocean, hidden contacts, smoke and UI effects cannot recursively reflect themselves.
- Shallow terrain is an actual submerged seabed, not a translucent surface overlay.
  Ship/torpedo wakes and underwater transitions sample the rendered wave height.
- Full volumetric depth absorption and breaking-wave foam are not provided by the
  selected official material. Do not describe this as a finished submarine renderer.
- No simulation balance, saved-game format, LAN protocol or control bindings changed.
  Validation and delivery evidence is recorded in `acceptance/0.7.4-water.md`.
- Native acceptance exposed a pre-existing CSS hover/press transform that moved
  the capture-recovery button out from under its click. Its centred hit area is
  now stable; the pointer-lock controller did not need changes.
- 823 unit tests passed, five skipped; 11 water scenes plus an actual moving
  torpedo-wake check passed. Ten native Windows checks passed on Intel Iris Xe.
  The final 117-file directory was hash-verified and replaced local 0.7.3 with
  0.7.4. Real saves were preserved and all temporary test services were closed.

## 2026-09-13 — Combat mouse capture and aircraft patrol dragging

- Removed unlocked client-coordinate mouse-look. Battle start/resume requests
  actual Pointer Lock; loss/rejection has a localized trusted-click recovery.
  Map, pause and developer menus keep a free pointer and do not drive the camera.
- Patrol drags now use the two endpoints as a diameter. Preview and simulation
  share midpoint, radius limits and map projection; normal selection stays a
  rectangle. The C palette closes after choosing a mode without clearing it.
- Added behavior, real-browser and real-game input regression coverage. Detailed
  evidence and limitations are in `acceptance/0.7.3-input.md`.
- Kept binary transport tests separate from the Vitest application test runner.
- Final verification: 818 application tests passed, five skipped; eight transport
  tests passed. Nine native Windows EXE input checks passed, and all 117 local
  files match the server manifest. The one latest local release is now 0.7.3;
  actual saves were untouched. No remote push was performed for this batch.

## 2026-09-12 — Historical model rebuild

- Rebuilt fifteen hull silhouettes with continuous deck/bridge structures,
  class-specific bows/sterns, funnels/masts and supported main-gun hardpoints.
- Rebuilt six WWII aircraft families with differentiated wings, cockpits, gear
  and three-blade propellers; projected wing markings onto the wing surfaces.
- Added historical equipment profiles, separate internal inspection machinery
  and metre-space rotating mounts. Shared visual/simulation muzzle geometry
  prevents distorted traverse and offset shell origins.
- Added topology, dimensions, mixed-loadout, disposal and muzzle-alignment tests
  plus a filtered actual-WebGL model inspection script.
- Kept Windows directory distribution, separate unpacked assets and all seven
  language guides. No paid assets or extracted commercial game models added.
- Detailed acceptance is kept in `acceptance/0.7.2-historical-models.md`,
  not in raw sub-agent transcripts.
- Final verification: 794 application tests passed, five skipped; eight binary
  transport tests passed. TypeScript, archive/dependency validation and actual
  native Windows dock/sea-trials checks passed. All 117 local release files match
  the server build by SHA-256; the single latest local directory is now 0.7.2.
- No actual AppData save was changed. No new third-party binary asset was added,
  and no remote Git push was requested or performed for this batch.

## Phase 1 — Minimum viable naval prototype

- Selected a lightweight browser-first TypeScript/Babylon.js architecture with a later
  Electron Windows target.
- Implemented one World War II destroyer, basic propulsion/rudder handling, one main-gun
  type, visible ballistic arcs, player-versus-AI battle and unlimited sea trials.
- Established `R` toggle scope, `Space` firing, mouse-look, progressive reload and slower,
  ship-like movement.
- Reduced AI certainty by adding aim error, tracking delay and dispersion instead of
  allowing every salvo to hit.

## Phase 2 — Damage, collision and usability

- Added physical collision volumes and location-dependent ramming damage.
- Added compartments, modules, fire, flooding, manpower-limited damage control and
  recoverable hull health; `H` performs progressive recovery.
- Added a developer diagnostic panel for health, modules, speed and collision testing.
- Corrected pointer-lock behaviour: cursor hidden during active play, restored on pause/UI.
- Built minimap/full-map flow, `M` shortcut, zoomable map and scope/camera refinements.
- Reduced permanent HUD clutter and moved detailed information behind hold-`Tab`.

## Phase 3 — Modular weapons and progression

- Introduced local captain profile, dockyard, equipment slots, upgrades and saved data.
- Added historical equipment identities for main guns, torpedoes, secondaries, AA,
  depth charges, magazines, engines and steering.
- Replaced cash/gacha progression with research, deterministic procurement, battle-earned
  resources and free supply tickets.
- Added unique equipment card artwork and live 3D dockyard preview changes.
- Merged Armory and Warehouse into a single menu with separate internal views.
- Added bounded inventory scrolling, automatic optimal fitting and minimum seaworthy
  starter builds for newly selected ships.

Key commits:

- `93f9941` — equipment artwork and live dock previews.
- `0dd4742` — free developer equipment loadouts.
- `dfd9ac5` — merged armory/inventory and automatic loadouts.
- `bd9defd` — localization-safe re-rendering and bounded warehouse scrolling.

## Phase 4 — Historical fleet expansion and weapons

- Expanded the roster to five destroyers, five light cruisers and five battleships.
- Added per-class hull, armour, main-battery, secondary-battery and torpedo definitions.
- Added independently traversing main turrets, structural dead zones, correct physical
  shell counts, per-class firing ranges and automatic secondaries.
- Added HE/AP penetration, angle/ricochet, fuse overpenetration, citadel and saturation logic.
- Added destroyer depth charges, smoke, hydroacoustic search and four historical torpedo
  loadouts with distinct range/speed/damage/reload/wake trade-offs.
- Fixed torpedo firing without requiring scope mode and added visible underwater wakes.

Key commits:

- `bd9a75a` — fifteen historical ship classes and ASW slots.
- `5d86567` — playable destroyer depth charges.
- `166fd0c` — automatic cruiser/battleship secondaries.
- `139246b` — historical cruiser/battleship main batteries.
- `5b935ea` — armour and calibre penetration models.
- `6025fbf` — independent main battery turrets.

## Phase 5 — Fleet aviation

- Added command-only carrier aviation; the player directs AI squadrons instead of piloting.
- Implemented RTS box selection, right-click movement, guard, patrol, interception and
  surface-strike orders plus map command UI.
- Added squadron role/loadout decisions for fighters, dive bombers and torpedo bombers.
- Added individual aircraft offsets, turn/bank/altitude variation and status presentation.
- Added developer spectating for aircraft and two-sided fleet AI inspection.

Key commits:

- `a526f9e` — command-only air-operations foundation.
- `3c1461a` — RTS-style air-command layer.
- `041c341` — air strike and defence resolution.
- `70f7f96` — surface-strike tracking and fitted AA.
- `6c27d41` — lightweight aircraft visuals and status.

## Phase 6 — Maps, spotting, AI and scenarios

- Built the irregular Dawn Atoll battlefield with deep water, shallow reefs, sandbars,
  islands and mountainous line-of-sight cover.
- Replaced omniscient target access with sampled optical contacts, noise, acquisition,
  loss, search and reacquisition.
- Added smoke/firing concealment, stale last-known silhouettes and shared perception
  across HUD, scope, tactical map and AI firing gates.
- Added two-sided surface fleet AI with role engagement bands, formations, target priority,
  withdrawal and visible-contact constraints.
- Added declarative mixed-fleet 3v3 scenarios, zero-speed starts, kilometre-scale separation,
  capture progress, scores and objective victory.

Key commits:

- `de4614d` — playable Dawn Atoll map.
- `5718bf7` — spotting silhouettes and refined terrain.
- `a6b6f86` — developer spectating and two-sided fleet AI.
- `3e144cd` — mixed-fleet single-player mission.

## Phase 7 — Rendering, ship presentation and audio

- Rebuilt the shared Destroyer V2 procedural model with stepped bridge, raked funnels,
  tripod mast, breakwater, lifeboats and standardized hardpoints.
- Repaired malformed bow/foredeck geometry, transparent decks, black block materials,
  gun counts and aim-view superstructure occlusion.
- Added transparent pixel water, clear and overcast sky textures, atmospheric perspective,
  bright clear-day materials, volumetric smoke, fire, splashes and projectile trails.
- Added engine telegraph, turret machinery, ocean, seabird, firing and impact audio.
- Improved main-gun sound with transient, pressure and echo layers.
- Added bridge-relay, mechanical-lever and pixel-radiotelegraph synthesized UI sound choices.

Key commits:

- `067dd35` — firing/input/scanline/block-model regression fixes.
- `751e6b9` — scope occlusion and solid deck fixes.
- `e24cf50` — naval instruments and superstructure rebuild.
- `368c0d9` — ship visuals and aviation movement refinement.
- `b23f73f` / `096fda8` — bright clear-day environment and saturation correction.
- `b02fd9e` — friendly map markers and layered gun audio.
- `96fcd51` — selectable interface sound cues.

## Phase 8 — UI, localization and battle preparation

- Added Simplified Chinese, Traditional Chinese, English, Japanese, Spanish, German and
  Russian repository descriptions and in-game localization.
- Replaced a crowded combat overlay with critical ship/weapon panels, naval instruments
  and hold-`Tab` tactical details.
- Added a dedicated scope, map zoom, developer view transfer and camera-input freezing
  while developer UI is open.
- Changed Single Player to open a battle-preparation screen with fleet size/composition,
  saved ship builds and weather selection.
- Added clear, cloud, rain, fog and storm gameplay weather profiles and compacted weather
  selection into a dropdown.
- Fixed locally re-rendered armory/dock strings returning to Chinese after language changes.

Key commits:

- `ccd3c18` — seven-language interface and repository guides.
- `8ae5a2e` — reduced battle HUD and hold-`Tab` details.
- `bf70e78` — developer sandbox and runtime entity tools.
- `f7050b2` — camera freeze while developer panel is open.
- `436af5a` — weather and single-player fleet setup.
- `959b6ed` — compact weather dropdown.

## Phase 9 — Balance and reliability

- Added deterministic simulation tests, equipment/resource lifecycle tests and a balance lab.
- Added class-specific loadouts, paired mirrored spawns, batch matrices, citadel telemetry,
  contact/tracking telemetry and CLI balance reports.
- Rebased destroyer gun DPM, secondary ranges, torpedo warning windows and AI hit rates.
- Added mesh/node/material lifecycle guardrails and projectile/torpedo-trail disposal tests.
- Latest archived test baseline before this documentation update: 386 passing, two offline
  balance reports skipped; production TypeScript/Vite build passed.

Key commits:

- `956c409` — naval combat-system rebalance.
- `b412d47` — first condensed development handoff.
- `b606efb` — installed equipment rendered in combat.

## Current continuation priorities

1. Establish licensed external-model and hardpoint pipelines using Fletcher, Cleveland
   and Yamato as benchmark hulls; create LODs and separate colliders.
2. Capture visual-regression references for menu, dock, setup, battle, scope, map and
   developer mode at 1440x900 and 1280x720.
3. Run at least 100 paired seeds for important mirror/class matchups; investigate Kagero
   versus Fletcher and heavy-ship timeout bias.
4. Tune the mixed-fleet match toward the 15–20 minute target and at least 70% non-timeout endings.
5. Deepen terrain navigation, cover use, delayed shared spotting and multiple objectives.
6. Show complete installed loadouts in the dockyard 3D preview.
7. Package a complete Windows game directory only after the single-player loop and
   visual baseline remain stable; optionally wrap that directory in a ZIP for release.

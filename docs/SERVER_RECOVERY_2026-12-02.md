# CPU server recovery and development continuation

Updated: 2026-12-02. The owner requested restoring the project from GitHub on
the replacement CPU server and resuming development. This supersedes the
2026-10-24 pause and the old GPU-821560 connection instructions.

## Active environment

- Verified hostname: gen-827886, Ubuntu, x86_64, four visible CPU cores,
  approximately 57 GiB RAM and 276 GiB available disk at initial inspection.
- Working SSH alias: cpu-827886, ubuntu@150.65.181.188.
- Configured Tailscale alternative: cpu-827886-ts, 100.74.95.40.
  It timed out during this recovery; the existing strict host-key public SSH
  configuration succeeded. No SSH security checks were disabled.
- Game: /home/ubuntu/battleship; assets: /home/ubuntu/battleship-assets.
- Current development branch: codex/cpu-restore-20261202.
- Node 24.21.0 is project-local in .tools/node, verified with the official
  distribution SHA-256 list. npm 11.19.0 installed the unchanged dependency
  lockfile. npm cache stays in .tools/npm-cache.

No source, dependency, artifact or archive was downloaded to the owner's PC.
No unrelated project or global runtime configuration was changed.

## Restored source and data

The full game clone starts at a4c8fcb0fd9e0052de1a6192331a0425150d0cc4.
Compared with backup-2026-10-24, it only adds three GitHub issue template files;
production source and dependencies remain at the verified backup code state.
The asset clone starts at 7c288bed2b8da4d378768c2130526bebce6b0b99.

Both repositories pass Git object integrity checks and preserve backup ancestry.
All 257 asset mirror entries pass size/SHA-256 checks; 237 current-source entries
also match the restored game. The private three-part archive verifies all
1,216 files / 923,438,465 decoded bytes. All twelve candidate Git blobs were
restored into an isolated audit repository and checked by object hash and content.

The active game .git also imports the archived orphan pack for future historical
investigation. Only the relevant October 23 coastal-recovery/continuation folders
and QA dependency manifests were unpacked; the complete archive remains available
in the asset repository. Old caches, profiles and generated release packages
were not restored.

## Fresh CPU validation

- Regular suite: 2,284 passed, eleven existing opt-in skips, 178 passing files.
  The two balance-report entrypoints remain excluded as before. Runtime 215.30 s.
- TypeScript and production build pass; the existing large-chunk warning remains.
- Runtime ship catalog validation passes with packages empty; ship geometry is
  still project-authored procedural reconstruction, not new third-party models.
- Temporary loopback HTTP check: HTML plus eleven bundled resources return 200.
  The probe resolves the build's relative ./assets paths. The server was closed
  immediately afterward. This checks delivery, not rendered visual quality.
- The strict two-case 240 s coastal recovery acceptance reproduces the old failed
  progress/rejoin gates exactly: zero intended/actual contact and unverified
  control ticks, but zero final-minute path and zero verified rejoins.
  The script still exits 1; it is not counted as a passing regression.

The CPU environment is ready for code, simulation and builds. Native Windows,
real LAN transport, browser visual acceptance and low-end-device FPS were not
retested in this restore. Electron binary download was intentionally skipped;
native desktop packaging requires its project-local runtime/cache setup later.
npm also warns that electron-winstaller's install script is not allowlisted;
this did not affect the verified web build and is not desktop-package acceptance.

Logs and audit artifacts stay in .qa/restore-20261202. No permanent preview
service, public port, new release or local package delivery was enabled.

## Current product state and next development slice

The game is still 0.7.9: twenty-minute single-player battles, two-player LAN
co-op, main guns, torpedoes, AI aviation, modular damage/repair and dock fitting.
The latest engineering work is experimental near-shore navigation, not a new
artwork pass. Its safe stop/hold behavior is improved, but complete autonomous
escape and return to combat are not accepted and remain disabled by default.

Next implement and test the final navigation-adjusted desired heading as explicit
recovery input, then bounded exit-route candidates that preserve enough turning
space. Continuous route segments must start from the previous predicted endpoint,
not from the shared initial state of three alternative proposals. Require complete
stop tails, fresh per-tick checks and actual endpoint agreement before handoff.

Retain the existing per-task 3,600 motion-step / 256 query cap, shared per-frame
1,024 / 64 limits, 100 s exploration deadline and all strict 240 s progress gates.
The 126.75 s manually specified escape remains evidence of physical room, not an
automatic planner solution. Do not enable it or enlarge limits to make it pass.

## 中文交接

已恢复到新 CPU 服务器 gen-827886，使用 cpu-827886 公网 SSH；Tailscale
别名暂时超时。两库完整历史、素材镜像、私有归档与独有候选代码对象均核验通过。
主项目固定依赖、类型检查、构建和 2,284 项回归已在新服务器实际通过；
十一项原有可选测试仍跳过。临时 HTTP 检查结束即关闭，没有常驻测试服务。

当前仍为 0.7.9，已有单人和双人局域网合作、舰炮鱼雷、AI 机群及模块化装配。
下一步从近岸自动离岸路线接上：现有实验能安全停住，却尚不能稳定脱困后
恢复航行，因此维持默认关闭。此前人工路线不能冒充自动 AI 验收通过。

所有开发继续只在服务器。旧 GPU 主机和暂停状态属于历史；本机没有下载
项目，正式 main、备份标签及游戏数值未在恢复过程中改动。

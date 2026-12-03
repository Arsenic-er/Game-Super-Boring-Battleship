import type { AirMissionCommand, AircraftRole, AirSquadronState, BattleState, PlayerTargetView, ShipState } from "../sim/types";
import { HYDRO } from "../sim/config";
import { battleMapDefinition, terrainContour, type BattleMapId } from "../maps/atollMap";
import { TacticalSurfaceOrders, type SurfaceMapOptions } from "./tacticalSurfaceOrders";
import type { GameLocale } from "../i18n/gameLocale";
import { DEFAULT_GAME_LOCALE } from "../i18n/gameLocale";
import { tacticalAirText, type TacticalAirText } from "../i18n/tacticalAirLocale";
import {
  buildAirSquadronStatusView,
  formatAirDuration,
  sortAirSquadronStatus,
} from "./airSquadronStatus";
import { isProjectileVisibleToPlayer } from "../sim/playerPerception";
import {
  TacticalAirCommandController,
  type TacticalMapEntity,
} from "./tacticalAirCommand";

export interface MapPoint {
  x: number;
  y: number;
}

export interface TacticalMapOptions extends SurfaceMapOptions {
  onOpen?: () => void;
  onClose?: () => void;
  locale?: GameLocale;
}

export function worldToHeadingUpMap(
  dx: number,
  dz: number,
  heading: number,
  scale: number,
  centerX: number,
  centerY: number,
): MapPoint {
  const right = dx * Math.cos(heading) - dz * Math.sin(heading);
  const forward = dx * Math.sin(heading) + dz * Math.cos(heading);
  return { x: centerX + right * scale, y: centerY - forward * scale };
}

export const LARGE_MAP_MAX_HALF_EXTENT = 6_000;
export const LARGE_MAP_MIN_HALF_EXTENT = 1_200;

export interface LargeMapView {
  centerX: number;
  centerZ: number;
  halfExtent: number;
}

export function clampLargeMapView(view: Readonly<LargeMapView>): LargeMapView {
  const halfExtent = Math.min(
    LARGE_MAP_MAX_HALF_EXTENT,
    Math.max(LARGE_MAP_MIN_HALF_EXTENT, view.halfExtent),
  );
  const centerLimit = LARGE_MAP_MAX_HALF_EXTENT - halfExtent;
  return {
    centerX: Math.min(centerLimit, Math.max(-centerLimit, view.centerX)),
    centerZ: Math.min(centerLimit, Math.max(-centerLimit, view.centerZ)),
    halfExtent,
  };
}

export function largeMapScale(
  width: number,
  height: number,
  halfExtent: number,
): number {
  return Math.min(width, height) * .46 / Math.max(1, halfExtent);
}

export interface FriendlyMapShips {
  own?: ShipState;
  allies: readonly ShipState[];
}

/** Keeps the player marker stable even when developer spawns reorder the ship list. */
export function friendlyMapShips(
  ships: readonly ShipState[],
  preferredOwnId = "player",
): FriendlyMapShips {
  const active = ships.filter(({ team, hull }) => team === "player" && hull > 0);
  const own = active.find(({ id }) => id === preferredOwnId) ?? active[0];
  return {
    own,
    allies: own ? active.filter(({ id }) => id !== own.id) : [],
  };
}

/** Zooms around the world point under the cursor instead of jumping to center. */
export function zoomLargeMapView(
  view: Readonly<LargeMapView>,
  anchor: Readonly<MapPoint>,
  width: number,
  height: number,
  direction: "in" | "out",
): LargeMapView {
  const centerX = width / 2;
  const centerY = height / 2;
  const oldScale = largeMapScale(width, height, view.halfExtent);
  const anchorWorldX = view.centerX + (anchor.x - centerX) / oldScale;
  const anchorWorldZ = view.centerZ + (centerY - anchor.y) / oldScale;
  const nextHalfExtent = view.halfExtent * (direction === "in" ? .8 : 1.25);
  const clampedExtent = Math.min(
    LARGE_MAP_MAX_HALF_EXTENT,
    Math.max(LARGE_MAP_MIN_HALF_EXTENT, nextHalfExtent),
  );
  const nextScale = largeMapScale(width, height, clampedExtent);
  return clampLargeMapView({
    centerX: anchorWorldX - (anchor.x - centerX) / nextScale,
    centerZ: anchorWorldZ - (centerY - anchor.y) / nextScale,
    halfExtent: clampedExtent,
  });
}

function resizeCanvas(
  canvas: HTMLCanvasElement,
  pixelRatioCap = 1.25,
): CanvasRenderingContext2D | null {
  const rect = canvas.getBoundingClientRect();
  const pixelRatio = Math.min(window.devicePixelRatio || 1, pixelRatioCap);
  const width = Math.max(1, Math.round(rect.width * pixelRatio));
  const height = Math.max(1, Math.round(rect.height * pixelRatio));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const context = canvas.getContext("2d");
  context?.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  return context;
}
function drawBattleTerrain(
  context: CanvasRenderingContext2D,
  mapId: BattleMapId,
  project: (x: number, z: number) => MapPoint,
): void {
  const terrain = battleMapDefinition(mapId).terrain;
  if (terrain.length === 0) return;
  const order = { shallow: 0, sandbar: 1, mountain: 2 } as const;
  const zones = [...terrain].sort((left, right) => order[left.kind] - order[right.kind]);
  context.save();
  for (const zone of zones) {
    const points = terrainContour(zone, zone.kind === "mountain" ? 36 : 28);
    if (points.length === 0) continue;
    context.beginPath();
    const first = project(points[0]!.x, points[0]!.z);
    context.moveTo(first.x, first.y);
    for (const point of points.slice(1)) {
      const projected = project(point.x, point.z);
      context.lineTo(projected.x, projected.y);
    }
    context.closePath();
    context.fillStyle = zone.kind === "shallow"
      ? "rgba(39, 139, 151, .3)"
      : zone.kind === "sandbar"
        ? "rgba(209, 191, 124, .84)"
        : "rgba(47, 76, 59, .96)";
    context.strokeStyle = zone.kind === "shallow"
      ? "rgba(96, 210, 210, .4)"
      : zone.kind === "sandbar"
        ? "rgba(241, 222, 153, .82)"
        : "rgba(130, 165, 119, .78)";
    context.lineWidth = zone.kind === "mountain" ? 1.4 : 1;
    context.fill();
    context.stroke();
    if (zone.kind === "mountain") {
      for (const scale of [.7, .42]) {
        const contour = terrainContour(zone, 32, scale);
        context.beginPath();
        const contourFirst = project(contour[0]!.x, contour[0]!.z);
        context.moveTo(contourFirst.x, contourFirst.y);
        for (const point of contour.slice(1)) {
          const projected = project(point.x, point.z);
          context.lineTo(projected.x, projected.y);
        }
        context.closePath();
        context.strokeStyle = "rgba(171, 194, 137, .42)";
        context.lineWidth = 1;
        context.stroke();
      }
    }
  }
  context.restore();
}


function drawFriendlyShip(
  context: CanvasRenderingContext2D,
  ship: ShipState,
  point: MapPoint,
  heading: number,
  kind: "own" | "friendly",
): void {
  const own = kind === "own";
  context.save();
  context.globalAlpha = ship.hull > 0 ? 1 : 0.42;
  context.translate(point.x, point.y);
  context.rotate(heading);
  context.beginPath();
  context.moveTo(0, own ? -10 : -8);
  context.lineTo(own ? 6 : 5, own ? 8 : 6);
  context.lineTo(0, own ? 5 : 4);
  context.lineTo(own ? -6 : -5, own ? 8 : 6);
  context.closePath();
  context.fillStyle = own ? "#9ce1bd" : "#58d9d2";
  context.strokeStyle = own ? "#e8fff2" : "#dcffff";
  context.lineWidth = 1.2;
  context.fill();
  context.stroke();
  context.restore();
}

function drawContact(
  context: CanvasRenderingContext2D,
  target: PlayerTargetView,
  point: MapPoint,
  heading: number,
  time: number,
): void {
  const stale = !target.live;
  const age = Math.max(0, time - target.lastObservedAt);
  context.save();
  context.globalAlpha = stale ? Math.max(0.28, target.confidence) : 0.72 + target.confidence * 0.28;
  context.translate(point.x, point.y);
  context.rotate(heading);
  context.strokeStyle = stale ? "#e4b97b" : "#ffe1d9";
  context.fillStyle = stale ? "rgba(228, 185, 123, .18)" : "#ef806b";
  context.lineWidth = stale ? 1 : 1.2;
  if (stale) context.setLineDash([3, 3]);
  context.beginPath();
  if (stale) {
    context.moveTo(0, -7);
    context.lineTo(7, 0);
    context.lineTo(0, 7);
    context.lineTo(-7, 0);
  } else {
    context.moveTo(0, -8);
    context.lineTo(5, 6);
    context.lineTo(0, 4);
    context.lineTo(-5, 6);
  }
  context.closePath();
  context.fill();
  context.stroke();
  if (stale) {
    context.rotate(-heading);
    context.beginPath();
    context.arc(0, 0, Math.min(28, 9 + age * 0.75), 0, Math.PI * 2);
    context.stroke();
  }
  context.restore();
}

const AIR_CONTACT_VALID_SECONDS = 5;

const AIR_ROLE_GLYPH: Record<AircraftRole, string> = {
  fighter: "F",
  diveBomber: "D",
  torpedoBomber: "T",
};

const AIR_ROLE_LABEL: Record<AircraftRole, string> = {
  fighter: "\u6218\u6597\u673a",
  diveBomber: "\u4fef\u51b2\u8f70\u70b8",
  torpedoBomber: "\u9c7c\u96f7\u8f70\u70b8",
};

function drawAirSquadron(
  context: CanvasRenderingContext2D,
  squadron: {
    role?: AircraftRole;
    heading: number;
    aircraftOperational: number;
    order?: AirSquadronState["order"];
  },
  point: MapPoint,
  friendly: boolean,
  selected: boolean,
  pending: boolean,
): void {
  context.save();
  context.translate(point.x, point.y);
  context.rotate(squadron.heading);
  context.fillStyle = friendly ? "#58d9d2" : "#f47f6a";
  context.strokeStyle = selected
    ? "#fff3b1" : pending ? "#ffb65c" : friendly ? "#dcffff" : "#ffe2d9";
  context.lineWidth = selected ? 2.2 : 1.2;
  context.beginPath();
  context.moveTo(0, -8);
  context.lineTo(7, 5);
  context.lineTo(2, 3);
  context.lineTo(0, 7);
  context.lineTo(-2, 3);
  context.lineTo(-7, 5);
  context.closePath();
  context.fill();
  context.stroke();
  if (selected || pending) {
    context.beginPath();
    context.arc(0, 0, 12, 0, Math.PI * 2);
    context.stroke();
  }
  context.rotate(-squadron.heading);
  context.fillStyle = friendly ? "#d9fffb" : "#ffe0d7";
  context.font = "700 9px monospace";
  context.textAlign = "center";
  context.fillText(squadron.role ? AIR_ROLE_GLYPH[squadron.role] : "?", 0, 3);
  context.textAlign = "left";
  const roleLabel = squadron.role ? AIR_ROLE_LABEL[squadron.role] : "\u672a\u8bc6\u522b\u673a\u7fa4";
  const countLabel = squadron.aircraftOperational > 0
    ? ` x~${squadron.aircraftOperational}` : "";
  context.fillText(`${roleLabel}${countLabel}`, 12, -3);
  if (friendly && squadron.order?.selectedWeapon) {
    const weapon = squadron.order.selectedWeapon === "aerialTorpedo"
      ? "\u822a\u7a7a\u9c7c\u96f7"
      : squadron.order.selectedWeapon === "heBomb" ? "HE\u822a\u5f39" : "\u673a\u70ae";
    context.fillStyle = "#e8c57c";
    context.fillText(weapon, 12, 8);
  }
  context.restore();
}

function objectiveColor(state: BattleState): string {
  if (state.objective.contested) return "#e2b66c";
  if (state.objective.owner === "player") return "#72d5a3";
  if (state.objective.owner === "enemy") return "#df7965";
  return "rgba(207, 225, 222, .68)";
}

function drawObjective(
  context: CanvasRenderingContext2D,
  state: BattleState,
  point: MapPoint,
  radius: number,
): void {
  context.save();
  context.strokeStyle = objectiveColor(state);
  context.fillStyle = state.objective.owner === "player"
    ? "rgba(74, 171, 119, .1)"
    : state.objective.owner === "enemy"
      ? "rgba(181, 75, 59, .1)"
      : "rgba(192, 216, 212, .055)";
  context.lineWidth = state.objective.contested ? 2 : 1.2;
  context.beginPath();
  context.arc(point.x, point.y, radius, 0, Math.PI * 2);
  context.fill();
  context.stroke();
  context.fillStyle = objectiveColor(state);
  context.font = "700 10px monospace";
  context.textAlign = "center";
  context.fillText("A", point.x, point.y + 3);
  context.restore();
}

function drawSmoke(
  context: CanvasRenderingContext2D,
  state: BattleState,
  project: (x: number, z: number) => MapPoint,
  scale: number,
): void {
  context.save();
  context.fillStyle = "rgba(172, 190, 188, .16)";
  context.strokeStyle = "rgba(205, 220, 216, .34)";
  context.lineWidth = 1;
  for (const cloud of state.smokeClouds) {
    const point = project(cloud.position.x, cloud.position.z);
    context.beginPath();
    context.arc(point.x, point.y, cloud.radius * scale, 0, Math.PI * 2);
    context.fill();
    context.stroke();
  }
  context.restore();
}

function drawHydroRange(
  context: CanvasRenderingContext2D,
  player: ShipState,
  point: MapPoint,
  scale: number,
): void {
  if (player.hydroActiveRemaining <= 0) return;
  context.save();
  context.strokeStyle = "rgba(84, 220, 232, .7)";
  context.fillStyle = "rgba(84, 220, 232, .035)";
  context.lineWidth = 1.35;
  context.setLineDash([5, 4]);
  context.beginPath();
  context.arc(point.x, point.y, HYDRO.shipDetectionMeters * scale, 0, Math.PI * 2);
  context.fill();
  context.stroke();
  context.restore();
}

function drawDetectedTorpedoes(
  context: CanvasRenderingContext2D,
  state: BattleState,
  player: ShipState,
  project: (x: number, z: number) => MapPoint,
  headingOffset = 0,
): void {
  context.save();
  context.fillStyle = "#74e9f0";
  context.strokeStyle = "rgba(216, 255, 255, .92)";
  context.lineWidth = 1;
  for (const projectile of state.projectiles) {
    if (
      projectile.kind !== "torpedo"
      || projectile.team === player.team
      || !isProjectileVisibleToPlayer(projectile, player)
    ) continue;
    const point = project(projectile.position.x, projectile.position.z);
    const heading = Math.atan2(projectile.velocity.x, projectile.velocity.z) - headingOffset;
    context.save();
    context.translate(point.x, point.y);
    context.rotate(heading);
    context.beginPath();
    context.moveTo(0, -5);
    context.lineTo(3.5, 4);
    context.lineTo(-3.5, 4);
    context.closePath();
    context.fill();
    context.stroke();
    context.restore();
  }
  context.restore();
}

export class TacticalMap {
  private readonly minimap: HTMLCanvasElement;
  private readonly largeMap: HTMLCanvasElement;
  private readonly overlay: HTMLElement;
  private readonly compassNeedle: HTMLElement;
  private readonly airCommands: TacticalAirCommandController;
  private readonly surface: TacticalSurfaceOrders;
  private readonly zoomLabel: HTMLOutputElement;
  private readonly zoomButtons: HTMLButtonElement[];
  private readonly airStatusTitle: HTMLElement;
  private readonly airStatusList: HTMLElement;
  private locale: GameLocale;
  private expanded = false;
  private lastDrawTime = -1;
  private lastLargeMapDrawTime = -1;
  private lastState?: BattleState;
  private lastContacts: readonly PlayerTargetView[] = [];
  private largeMapView: LargeMapView = { centerX: 0, centerZ: 0, halfExtent: LARGE_MAP_MAX_HALF_EXTENT };

  constructor(
    parent: HTMLElement,
    private readonly options: TacticalMapOptions = {},
  ) {
    this.locale = options.locale ?? DEFAULT_GAME_LOCALE;
    const minimapPanel = document.createElement("section");
    minimapPanel.className = "minimap panel hud-tactical";
    minimapPanel.setAttribute("role", "button");
    minimapPanel.setAttribute("tabindex", "0");
    minimapPanel.setAttribute("aria-label", "展开实时战术地图");
    minimapPanel.title = "点击或按 M 展开大地图";
    minimapPanel.innerHTML = `
      <div class="map-heading"><span>战术海图</span><small>点击展开 · M</small></div>
      <canvas class="minimap-canvas" aria-label="本舰周边态势"></canvas>
      <div class="compass-indicator" aria-hidden="true">
        <span class="compass-n">N</span><span class="compass-needle">↑</span>
      </div>`;

    const overlay = document.createElement("div");
    overlay.className = "map-overlay";
    overlay.hidden = true;
    overlay.innerHTML = `
      <section class="large-map-card" role="dialog" aria-modal="true" aria-label="大战术地图">
        <div class="large-map-heading">
          <div><p class="eyebrow">作战区域</p><h2>北向上战术地图</h2></div>
          <div class="large-map-tools">
            <div class="large-map-north"><b>↑</b><span>N</span></div>
            <div class="map-zoom-controls" aria-label="地图缩放">
              <button type="button" data-map-zoom="out" title="缩小地图">−</button>
              <output class="map-zoom-label">100% · 12 km</output>
              <button type="button" data-map-zoom="in" title="放大地图">＋</button>
              <button type="button" data-map-zoom="reset">全局</button>
            </div>
          </div>
        </div>
        <canvas class="large-map-canvas" aria-label="完整作战区域"></canvas>
        <footer><span>滚轮 / ＋−：缩放</span><kbd>0</kbd><span>返回全局</span><kbd>M</kbd><span>开关地图</span><kbd>ESC</kbd><span>退出</span></footer>
      </section>`;

    parent.append(minimapPanel, overlay);
    const minimap = minimapPanel.querySelector<HTMLCanvasElement>(".minimap-canvas");
    const largeMap = overlay.querySelector<HTMLCanvasElement>(".large-map-canvas");
    const compassNeedle = minimapPanel.querySelector<HTMLElement>(".compass-needle");
    const zoomLabel = overlay.querySelector<HTMLOutputElement>(".map-zoom-label");
    const zoomButtons = Array.from(overlay.querySelectorAll<HTMLButtonElement>("[data-map-zoom]"));
    if (!minimap || !largeMap || !compassNeedle || !zoomLabel || zoomButtons.length !== 3) {
      throw new Error("Failed to create tactical map");
    }
    const airLayer = document.createElement("div");
    airLayer.className = "air-command-layer";
    airLayer.innerHTML = `<div class="map-marquee" hidden></div><div class="map-patrol-preview" hidden></div><div class="air-command-status">\u5de6\u952e\u6846\u9009\u5df1\u65b9\u673a\u7fa4 \u00b7 \u53f3\u952e\u7a7a\u5730\u79fb\u52a8 \u00b7 C\u6253\u5f00\u6307\u4ee4\u83dc\u5355</div><aside class="air-command-palette" hidden><strong>\u822a\u7a7a\u6307\u4ee4 C</strong><button data-air-command="defendShip">\u62a4\u536b\u53cb\u519b</button><button data-air-command="interceptSquadron">\u653b\u51fb\u654c\u65b9\u673a\u7fa4</button><button data-air-command="patrolArea">\u8bbe\u7f6e\u5de1\u903b\u8303\u56f4</button><button data-air-command="strikeShip">\u653b\u51fb\u654c\u65b9\u8230\u8239</button><button data-air-command="recall">\u5168\u90e8\u8fd4\u822a</button><button data-air-command="close">\u5173\u95ed</button></aside><aside class="air-context-menu" hidden><strong>\u53cb\u519b\u76ee\u6807</strong><button data-air-context="guard">\u62a4\u536b\u8be5\u76ee\u6807</button><button data-air-context="patrol">\u5728\u76ee\u6807\u5468\u56f4\u5de1\u903b</button><button data-air-context="move">\u79fb\u52a8\u81f3\u76ee\u6807</button><button data-air-context="close">\u5173\u95ed</button></aside>`;
    const stage = document.createElement("div");
    stage.className = "large-map-stage";
    largeMap.replaceWith(stage);
    stage.append(largeMap, airLayer);
    const mapBody = document.createElement("div");
    mapBody.className = "large-map-body";
    const statusRail = document.createElement("aside");
    statusRail.className = "air-squadron-status-rail";
    statusRail.innerHTML = `<header><b class="air-status-title"></b><small>3</small></header><div class="air-squadron-status-list"></div>`;
    stage.replaceWith(mapBody);
    mapBody.append(stage, statusRail);
    const airStatusTitle = statusRail.querySelector<HTMLElement>(".air-status-title");
    const airStatusList = statusRail.querySelector<HTMLElement>(".air-squadron-status-list");
    if (!airStatusTitle || !airStatusList) throw new Error("Failed to create air status rail");
    this.minimap = minimap;
    this.largeMap = largeMap;
    this.overlay = overlay;
    this.compassNeedle = compassNeedle;
    this.zoomLabel = zoomLabel;
    this.zoomButtons = zoomButtons;
    this.airStatusTitle = airStatusTitle;
    this.airStatusList = airStatusList;
    this.airStatusTitle.textContent = tacticalAirText(this.locale).squadronStatus;
    statusRail.setAttribute("aria-label", tacticalAirText(this.locale).squadronStatus);

    minimapPanel.addEventListener("click", () => this.open());
    const redraw = () => {
      if (this.expanded && this.lastState) this.drawLargeMap(this.lastState, this.lastContacts);
    };
    this.surface = new TacticalSurfaceOrders(this.locale, this.options, () => this.airCommands.resetInteraction(true), redraw);
    mapBody.before(this.surface.panel);
    this.airCommands = new TacticalAirCommandController(largeMap, airLayer, redraw, this.locale, {
      tap: (point, radius, airDistance) => this.surface.tap(point, radius, airDistance),
      leave: () => this.surface.clear(),
    });
    minimapPanel.addEventListener("keydown", (event) => {
      if (event.code === "Enter") {
        event.preventDefault();
        this.open();
      }
    });
    largeMap.addEventListener("pointermove", (event) => {
      if (event.pointerType === "touch" || event.buttons !== 0) return;
      const rect = largeMap.getBoundingClientRect();
      const name = this.surface.hoverLabel({ x: event.clientX - rect.left, y: event.clientY - rect.top });
      if (largeMap.title !== name) largeMap.title = name;
    });
    largeMap.addEventListener("wheel", (event) => {
      if (event.buttons !== 0 || event.deltaY === 0) return;
      event.preventDefault();
      const rect = largeMap.getBoundingClientRect();
      this.changeLargeMapZoom(event.deltaY < 0 ? "in" : "out", {
        x: event.clientX - rect.left,
        y: event.clientY - rect.top,
      });
    }, { passive: false });
    this.zoomButtons.forEach((button) => button.addEventListener("click", () => {
      const action = button.dataset.mapZoom;
      if (action === "reset") this.resetLargeMapView();
      else this.changeLargeMapZoom(action === "in" ? "in" : "out");
    }));
  }

  setLocale(locale: GameLocale): void {
    this.locale = locale;
    this.airCommands.setLocale(locale);
    this.surface.setLocale(locale);
    const label = tacticalAirText(locale).squadronStatus;
    this.airStatusTitle.textContent = label;
    this.airStatusTitle.closest("aside")?.setAttribute("aria-label", label);
    if (this.lastState) {
      this.renderAirStatus(this.lastState);
      if (this.expanded) this.drawLargeMap(this.lastState, this.lastContacts);
    }
  }

  open(): void {
    if (this.expanded) return;
    this.expanded = true;
    this.overlay.hidden = false;
    this.options.onOpen?.();
    if (this.lastState) {
      this.drawLargeMap(this.lastState, this.lastContacts);
      this.lastLargeMapDrawTime = this.lastState.time;
    }
  }

  close(): void {
    if (!this.expanded) return;
    this.surface.clear();
    this.airCommands.suspendInteraction();
    this.expanded = false;
    this.overlay.hidden = true;
    this.options.onClose?.();
  }

  handleKeyDown(event: KeyboardEvent): boolean {
    if (["Equal", "NumpadAdd"].includes(event.code)) {
      event.preventDefault();
      this.changeLargeMapZoom("in");
      return true;
    }
    if (["Minus", "NumpadSubtract"].includes(event.code)) {
      event.preventDefault();
      this.changeLargeMapZoom("out");
      return true;
    }
    if (["Digit0", "Numpad0", "Home"].includes(event.code)) {
      event.preventDefault();
      this.resetLargeMapView();
      return true;
    }
    return this.airCommands.handleKeyDown(event);
  }

  consumeAirMissions(): AirMissionCommand[] {
    return this.airCommands.consumeCommands();
  }

  handleAirEvents(events: Readonly<BattleState["airEvents"]>): void {
    this.airCommands.handleAirEvents(events);
  }

  resetForBattle(): void {
    // A new battle restarts simulation time at zero. Old paint timestamps must not
    // freeze formation status and hit testing until the old match duration elapses.
    this.lastState = undefined; this.lastContacts = [];
    this.lastDrawTime = -1; this.lastLargeMapDrawTime = -1;
    this.surface.clear();
    this.airCommands.resetForBattle();
    this.largeMapView = { centerX: 0, centerZ: 0, halfExtent: LARGE_MAP_MAX_HALF_EXTENT };
    this.updateZoomLabel();
  }

  private resetLargeMapView(): void {
    this.largeMapView = { centerX: 0, centerZ: 0, halfExtent: LARGE_MAP_MAX_HALF_EXTENT };
    this.updateZoomLabel();
    if (this.lastState) this.drawLargeMap(this.lastState, this.lastContacts);
  }

  private changeLargeMapZoom(direction: "in" | "out", anchor?: MapPoint): void {
    const width = this.largeMap.clientWidth;
    const height = this.largeMap.clientHeight;
    if (width <= 0 || height <= 0) return;
    this.largeMapView = zoomLargeMapView(
      this.largeMapView,
      anchor ?? { x: width / 2, y: height / 2 },
      width,
      height,
      direction,
    );
    this.updateZoomLabel();
    if (this.lastState) this.drawLargeMap(this.lastState, this.lastContacts);
  }

  private updateZoomLabel(): void {
    const percent = Math.round(
      LARGE_MAP_MAX_HALF_EXTENT / this.largeMapView.halfExtent * 100,
    );
    const spanKm = this.largeMapView.halfExtent * 2 / 1_000;
    this.zoomLabel.textContent = `${percent}% · ${spanKm.toFixed(spanKm % 1 ? 1 : 0)} km`;
  }

  toggle(): void {
    if (this.expanded) this.close();
    else this.open();
  }

  isExpanded(): boolean {
    return this.expanded;
  }

  update(state: BattleState, target?: PlayerTargetView, contacts: readonly PlayerTargetView[] = target ? [target] : []): void {
    this.lastState = state;
    this.lastContacts = contacts;
    const { own: player } = friendlyMapShips(state.ships);
    if (!player) return;
    this.compassNeedle.style.transform = `rotate(${-player.heading}rad)`;
    if (this.lastDrawTime >= 0 && state.time - this.lastDrawTime < 1 / 15) return;
    this.lastDrawTime = state.time;
    this.drawMinimap(state, player, contacts);
    if (
      this.expanded
      && (this.lastLargeMapDrawTime < 0 || state.time - this.lastLargeMapDrawTime >= 1 / 4)
    ) {
      this.lastLargeMapDrawTime = state.time;
      this.drawLargeMap(state, contacts);
    }
  }

  private airTargetLabel(
    state: BattleState,
    targetId: string | undefined,
    text: TacticalAirText,
  ): string | undefined {
    if (!targetId) return undefined;
    if (targetId === "player") return text.ownShip;
    const ship = state.ships.find(({ id }) => id === targetId);
    if (ship) return ship.team === "player" ? text.friendlyShip : text.enemyShip;
    const squadron = state.airSquadrons.find(({ id }) => id === targetId);
    if (squadron) return squadron.team === "player"
      ? text.roles[squadron.role]
      : text.enemyAircraft;
    return undefined;
  }

  private renderAirStatus(state: BattleState): void {
    const text = tacticalAirText(this.locale);
    const selected = this.airCommands.selectedIds();
    const friendly = sortAirSquadronStatus(
      state.airSquadrons.filter(({ team }) => team === "player"),
    );
    const headerCount = this.airStatusTitle.parentElement?.querySelector("small");
    if (headerCount) headerCount.textContent = String(friendly.length);
    this.airStatusList.innerHTML = friendly.map((squadron) => {
      const view = buildAirSquadronStatusView(state.time, squadron);
      const resourceLabel = view.resourceKind === "ammo" ? text.gunAmmo : text.ordnance;
      const mission = view.missionKind ? text.missions[view.missionKind] : text.noOrder;
      const target = this.airTargetLabel(state, view.targetId, text);
      const missionLine = target ? `${mission} ﾂｷ ${target}` : mission;
      const rearmLine = view.rearmRemainingSeconds === undefined
        ? ""
        : `<div class="air-status-rearm"><span>${text.rearming}</span><b>${view.rearmRemainingSeconds}s</b><i style="--value:${view.rearmPercent ?? 0}%"></i></div>`;
      return `<article class="air-squadron-status${selected.has(view.id) ? " selected" : ""}" data-role="${view.role}" data-phase="${view.phase}">
        <div class="air-status-heading"><b>[${AIR_ROLE_GLYPH[view.role]}] ${text.roles[view.role]}</b><span>${text.phases[view.phase]}</span></div>
        <div class="air-status-numbers"><span>${text.aircraft} ${view.aircraftOperational}/${view.aircraftCapacity}</span><span>${text.airframe} ${view.strengthPercent}%</span></div>
        <div class="air-status-meter strength"><i style="--value:${view.strengthPercent}%"></i></div>
        <div class="air-status-numbers"><span>${text.fuel} ${formatAirDuration(view.fuelSeconds)}</span><span>${view.fuelPercent}%</span></div>
        <div class="air-status-meter fuel"><i style="--value:${view.fuelPercent}%"></i></div>
        <div class="air-status-resource"><span>${resourceLabel}</span><b>${view.resourceCurrent}/${view.resourceMaximum}</b></div>
        ${rearmLine}<small>${text.mission} ﾂｷ ${missionLine}</small>
      </article>`;
    }).join("");
  }

  private drawMinimap(
    state: BattleState,
    player: ShipState,
    contacts: readonly PlayerTargetView[] = [],
  ): void {
    const context = resizeCanvas(this.minimap);
    if (!context) return;
    const width = this.minimap.clientWidth;
    const height = this.minimap.clientHeight;
    const center = { x: width / 2, y: height / 2 };
    const scale = Math.min(width, height) * 0.45 / 3_000;
    context.clearRect(0, 0, width, height);
    context.fillStyle = "rgba(5, 25, 34, .94)";
    context.fillRect(0, 0, width, height);
    drawBattleTerrain(
      context,
      state.mapId,
      (x, z) => worldToHeadingUpMap(
        x - player.position.x,
        z - player.position.z,
        player.heading,
        scale,
        center.x,
        center.y,
      ),
    );
    context.strokeStyle = "rgba(139, 187, 190, .18)";
    context.lineWidth = 1;
    for (const meters of [1_000, 2_000, 3_000]) {
      context.beginPath();
      context.arc(center.x, center.y, meters * scale, 0, Math.PI * 2);
      context.stroke();
    }
    context.beginPath();
    context.moveTo(center.x, 0);
    context.lineTo(center.x, height);
    context.moveTo(0, center.y);
    context.lineTo(width, center.y);
    context.stroke();
    const objectivePoint = worldToHeadingUpMap(
      state.objective.center.x - player.position.x,
      state.objective.center.z - player.position.z,
      player.heading,
      scale,
      center.x,
      center.y,
    );
    drawSmoke(
      context,
      state,
      (x, z) => worldToHeadingUpMap(
        x - player.position.x,
        z - player.position.z,
        player.heading,
        scale,
        center.x,
        center.y,
      ),
      scale,
    );
    drawObjective(context, state, objectivePoint, state.objective.radius * scale);
    const { allies } = friendlyMapShips(state.ships, player.id);
    for (const ally of allies) {
      const point = worldToHeadingUpMap(
        ally.position.x - player.position.x,
        ally.position.z - player.position.z,
        player.heading,
        scale,
        center.x,
        center.y,
      );
      if (point.x < 6 || point.x > width - 6 || point.y < 6 || point.y > height - 6) continue;
      drawFriendlyShip(
        context,
        ally,
        point,
        ally.heading - player.heading,
        "friendly",
      );
    }
    const playerPoint = worldToHeadingUpMap(
      0,
      0,
      player.heading,
      scale,
      center.x,
      center.y,
    );
    drawHydroRange(context, player, playerPoint, scale);
    drawFriendlyShip(context, player, playerPoint, 0, "own");
    drawDetectedTorpedoes(
      context,
      state,
      player,
      (x, z) => worldToHeadingUpMap(
        x - player.position.x,
        z - player.position.z,
        player.heading,
        scale,
        center.x,
        center.y,
      ),
      player.heading,
    );
    for (const contact of contacts) {
      const point = worldToHeadingUpMap(
        contact.position.x - player.position.x,
        contact.position.z - player.position.z,
        player.heading,
        scale,
        center.x,
        center.y,
      );
      if (point.x >= 6 && point.x <= width - 6 && point.y >= 6 && point.y <= height - 6) {
        drawContact(context, contact, point, contact.heading - player.heading, state.time);
      }
    }
  }

  private drawLargeMap(state: BattleState, contacts: readonly PlayerTargetView[] = []): void {
    const context = resizeCanvas(this.largeMap, 1);
    if (!context) return;
    const width = this.largeMap.clientWidth;
    const height = this.largeMap.clientHeight;
    const center = { x: width / 2, y: height / 2 };
    const { centerX: worldCenterX, centerZ: worldCenterZ, halfExtent } = this.largeMapView;
    const scale = largeMapScale(width, height, halfExtent);
    const project = (x: number, z: number): MapPoint =>
      ({
        x: center.x + (x - worldCenterX) * scale,
        y: center.y - (z - worldCenterZ) * scale,
      });
    this.updateZoomLabel();
    context.clearRect(0, 0, width, height);
    context.fillStyle = "#071f2a";
    context.fillRect(0, 0, width, height);
    drawBattleTerrain(context, state.mapId, project);
    context.strokeStyle = "rgba(133, 185, 190, .18)";
    context.fillStyle = "rgba(174, 211, 212, .5)";
    context.font = "10px monospace";
    context.lineWidth = 1;
    const gridStep = halfExtent >= 5_000 ? 1_000 : halfExtent >= 2_500 ? 500 : 250;
    const visibleMinimumX = Math.max(-LARGE_MAP_MAX_HALF_EXTENT, worldCenterX - halfExtent);
    const visibleMaximumX = Math.min(LARGE_MAP_MAX_HALF_EXTENT, worldCenterX + halfExtent);
    const visibleMinimumZ = Math.max(-LARGE_MAP_MAX_HALF_EXTENT, worldCenterZ - halfExtent);
    const visibleMaximumZ = Math.min(LARGE_MAP_MAX_HALF_EXTENT, worldCenterZ + halfExtent);
    for (let meters = Math.ceil(visibleMinimumX / gridStep) * gridStep; meters <= visibleMaximumX; meters += gridStep) {
      const x = project(meters, worldCenterZ).x;
      context.beginPath();
      context.moveTo(x, 0);
      context.lineTo(x, height);
      context.stroke();
    }
    for (let meters = Math.ceil(visibleMinimumZ / gridStep) * gridStep; meters <= visibleMaximumZ; meters += gridStep) {
      const y = project(worldCenterX, meters).y;
      context.beginPath(); context.moveTo(0, y); context.lineTo(width, y); context.stroke();
      context.fillText(`${meters / 1_000} km`, 5, y - 3);
    }
    context.strokeStyle = "rgba(192, 224, 221, .48)";
    const boundaryNorthWest = project(-LARGE_MAP_MAX_HALF_EXTENT, LARGE_MAP_MAX_HALF_EXTENT);
    const boundarySouthEast = project(LARGE_MAP_MAX_HALF_EXTENT, -LARGE_MAP_MAX_HALF_EXTENT);
    context.strokeRect(boundaryNorthWest.x, boundaryNorthWest.y,
      boundarySouthEast.x - boundaryNorthWest.x, boundarySouthEast.y - boundaryNorthWest.y);
    drawSmoke(
      context,
      state,
      project,
      scale,
    );
    drawObjective(
      context,
      state,
      project(state.objective.center.x, state.objective.center.z),
      state.objective.radius * scale,
    );
    const entities: TacticalMapEntity[] = [];
    const { own: player, allies: friendlyShips } = friendlyMapShips(state.ships);
    const activeFriendlyShips = player ? [player, ...friendlyShips] : [];
    for (const ship of activeFriendlyShips) {
      entities.push({
        id: ship.id,
        category: "friendlyShip",
        label: ship.id === "player" ? "\u672c\u8230" : "\u53cb\u519b\u8230\u8239",
        point: project(ship.position.x, ship.position.z),
        world: { ...ship.position },
      });
    }
    for (const contact of contacts) {
      if (!contact.live) continue;
      entities.push({
        id: contact.id,
        category: "enemyShip",
        label: contact.live ? "敌舰观测" : "最后已知敌舰",
        point: project(contact.position.x, contact.position.z),
        world: { ...contact.position },
      });
    }
    for (const ship of friendlyShips) {
      const point = project(ship.position.x, ship.position.z);
      drawFriendlyShip(context, ship, point, ship.heading, "friendly");
      context.fillStyle = "#a7f1eb";
      context.fillText("友舰", point.x + 9, point.y - 7);
    }
    if (player) {
      const point = project(player.position.x, player.position.z);
      drawHydroRange(context, player, point, scale);
      drawFriendlyShip(context, player, point, player.heading, "own");
      drawDetectedTorpedoes(
        context,
        state,
        player,
        project,
      );
      context.fillStyle = "#b7ebce";
      context.fillText("本舰", point.x + 10, point.y - 8);
    }
    const friendlyAir = state.airSquadrons.filter(({ team }) => team === "player");
    const selectableAir = friendlyAir.filter(({ phase }) =>
      !["destroyed", "rearming", "landing", "attackRun"].includes(phase))
      .filter(({ aircraftOperational }) => aircraftOperational > 0);
    const observedEnemyAir = state.airSquadrons.flatMap(({ id, team, contactsByTeam }) => {
      if (team !== "enemy") return [];
      const contact = contactsByTeam.player;
      if (!contact || state.time - contact.observedAt > AIR_CONTACT_VALID_SECONDS) return [];
      return [{ id, contact, position: contact.lastKnownPosition }];
    });
    for (const squadron of selectableAir) {
      entities.push({
        id: squadron.id,
        category: "friendlySquadron",
        label: `${AIR_ROLE_LABEL[squadron.role]} ${squadron.aircraftOperational}`,
        point: project(squadron.position.x, squadron.position.z),
        world: { ...squadron.position },
        role: squadron.role,
      });
    }
    for (const { id, contact, position } of observedEnemyAir) {
      entities.push({
        id,
        category: "enemySquadron",
        label: contact.observedRole ? `\u654c\u65b9${AIR_ROLE_LABEL[contact.observedRole]}` : "\u654c\u673a\u63a5\u89e6",
        point: project(position.x, position.z),
        world: { ...position },
        role: contact.observedRole,
      });
    }
    this.airCommands.sync(state, entities, {
      centerX: center.x, centerY: center.y, scale,
      worldCenterX, worldCenterZ,
    });
    this.surface.sync(state.ships.filter(s => s.team === "player").map((ship, i) => ({
      ship, number: i + 1, point: project(ship.position.x, ship.position.z),
    })).filter(m => m.ship.hull > 0));
    this.surface.drawSelection(context);
    this.renderAirStatus(state);
    const byId = new Map(entities.map((entity) => [entity.id, entity]));
    context.save();
    context.setLineDash([5, 4]);
    for (const squadron of friendlyAir) {
      const start = project(squadron.position.x, squadron.position.z);
      const targetId = squadron.order?.activeTargetId ?? squadron.order?.candidateTargetIds?.[0];
      const destinationWorld = squadron.order?.area?.center
        ?? (targetId ? byId.get(targetId)?.world : undefined)
        ?? squadron.order?.lastKnownPosition;
      if (destinationWorld) {
        const destination = project(destinationWorld.x, destinationWorld.z);
        context.strokeStyle = "rgba(92, 224, 210, .55)";
        context.beginPath();
        context.moveTo(start.x, start.y);
        context.lineTo(destination.x, destination.y);
        context.stroke();
      }
      if (squadron.order?.area && squadron.order.kind === "patrolArea") {
        const patrol = project(squadron.order.area.center.x, squadron.order.area.center.z);
        context.strokeStyle = "rgba(235, 195, 103, .62)";
        context.beginPath();
        context.arc(patrol.x, patrol.y, squadron.order.area.radius * scale, 0, Math.PI * 2);
        context.stroke();
      }
    }
    context.restore();
    const selected = this.airCommands.selectedIds();
    const pending = this.airCommands.pendingTargets();
    for (const squadron of friendlyAir) {
      drawAirSquadron(context, squadron, project(squadron.position.x, squadron.position.z), true, selected.has(squadron.id), pending.has(squadron.id));
    }
    for (const { id, contact, position } of observedEnemyAir) {
      drawAirSquadron(context, {
        role: contact.observedRole,
        heading: contact.observedHeading ?? 0,
        aircraftOperational: contact.estimatedAircraft ?? 0,
      }, project(position.x, position.z), false, false, pending.has(id));
    }
    for (const contact of contacts) {
      const point = project(contact.position.x, contact.position.z);
      if (pending.has(contact.id)) {
        context.strokeStyle = "#ffb65c";
        context.lineWidth = 2;
        context.beginPath();
        context.arc(point.x, point.y, 13, 0, Math.PI * 2);
        context.stroke();
      }
      drawContact(context, contact, point, contact.heading, state.time);
      context.fillStyle = contact.live ? "#ffad9d" : "#e4b97b";
      context.fillText(contact.live ? "敌舰观测" : "最后已知", point.x + 10, point.y - 8);
    }
  }
}

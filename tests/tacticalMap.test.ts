import { describe, expect, it } from "vitest";
import {
  LARGE_MAP_MAX_HALF_EXTENT,
  LARGE_MAP_MIN_HALF_EXTENT,
  TacticalMap,
  clampLargeMapView,
  friendlyMapShips,
  largeMapScale,
  worldToHeadingUpMap,
  zoomLargeMapView,
} from "../src/ui/tacticalMap";
import type { BattleState, ShipState, Team } from "../src/sim/types";

const mapShip = (id: string, team: Team, hull = 100): ShipState =>
  ({ id, team, hull } as ShipState);

describe("heading-up tactical map projection", () => {
  it("places world north above a northbound player", () => {
    expect(worldToHeadingUpMap(0, 1_000, 0, 0.1, 100, 100)).toEqual({ x: 100, y: 0 });
  });

  it("places world north to the left of an eastbound player", () => {
    const point = worldToHeadingUpMap(0, 1_000, Math.PI / 2, 0.1, 100, 100);
    expect(point.x).toBeCloseTo(0, 8);
    expect(point.y).toBeCloseTo(100, 8);
  });
});

describe("friendly tactical map layer", () => {
  it("keeps the player as own ship and exposes every living ally", () => {
    const result = friendlyMapShips([
      mapShip("escort", "player"),
      mapShip("enemy", "enemy"),
      mapShip("player", "player"),
      mapShip("sunk-ally", "player", 0),
      mapShip("screen", "player"),
    ]);
    expect(result.own?.id).toBe("player");
    expect(result.allies.map(({ id }) => id)).toEqual(["escort", "screen"]);
  });

  it("falls back to a surviving ally after the player sinks", () => {
    const result = friendlyMapShips([
      mapShip("player", "player", 0),
      mapShip("escort", "player"),
      mapShip("line", "player"),
    ]);
    expect(result.own?.id).toBe("escort");
    expect(result.allies.map(({ id }) => id)).toEqual(["line"]);
  });
});

describe("large tactical map zoom", () => {
  it("clamps zoom and pan to the playable 12 km square", () => {
    expect(clampLargeMapView({ centerX: 9_000, centerZ: -9_000, halfExtent: 500 }))
      .toEqual({
        centerX: LARGE_MAP_MAX_HALF_EXTENT - LARGE_MAP_MIN_HALF_EXTENT,
        centerZ: -(LARGE_MAP_MAX_HALF_EXTENT - LARGE_MAP_MIN_HALF_EXTENT),
        halfExtent: LARGE_MAP_MIN_HALF_EXTENT,
      });
    expect(clampLargeMapView({ centerX: 200, centerZ: 300, halfExtent: 9_000 }))
      .toEqual({ centerX: 0, centerZ: 0, halfExtent: LARGE_MAP_MAX_HALF_EXTENT });
  });

  it("keeps the cursor's world point fixed while zooming", () => {
    const width = 800;
    const height = 800;
    const anchor = { x: 620, y: 210 };
    const view = { centerX: 0, centerZ: 0, halfExtent: 6_000 };
    const oldScale = largeMapScale(width, height, view.halfExtent);
    const before = {
      x: view.centerX + (anchor.x - width / 2) / oldScale,
      z: view.centerZ + (height / 2 - anchor.y) / oldScale,
    };
    const zoomed = zoomLargeMapView(view, anchor, width, height, "in");
    const newScale = largeMapScale(width, height, zoomed.halfExtent);
    const after = {
      x: zoomed.centerX + (anchor.x - width / 2) / newScale,
      z: zoomed.centerZ + (height / 2 - anchor.y) / newScale,
    };
    expect(after.x).toBeCloseTo(before.x, 8);
    expect(after.z).toBeCloseTo(before.z, 8);
    expect(zoomed.halfExtent).toBe(4_800);
  });
});

describe("tactical map battle lifecycle", () => {
  it("restarts rendering at time zero after a previous 20-minute match", () => {
    const rendered: number[] = [], large: number[] = [];
    const map = Object.assign(Object.create(TacticalMap.prototype), {
      lastDrawTime: 1199, lastLargeMapDrawTime: 1199, expanded: true,
      lastContacts: [{ id: "last-enemy" }], lastState: {},
      airCommands: { resetForBattle() {} }, surface: { clear() {} }, updateZoomLabel() {},
      compassNeedle: { style: {} },
      drawMinimap: (s: BattleState) => { rendered.push(s.time); },
      drawLargeMap: (s: BattleState) => { large.push(s.time); },
    }) as TacticalMap;
    map.resetForBattle();
    const state = { ships: [mapShip("player", "player")], time: 0 } as BattleState;
    map.update(state);
    expect(rendered).toEqual([0]); expect(large).toEqual([0]);
  });
});

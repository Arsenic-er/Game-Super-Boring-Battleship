import { afterEach, describe, expect, it, vi } from "vitest";
import { TacticalSurfaceOrders, pickSurfaceMarker, type SurfaceMarker } from "../src/ui/tacticalSurfaceOrders";
import { tacticalSurfaceText } from "../src/i18n/tacticalSurfaceLocale";
import type { BattleState, ShipState } from "../src/sim/types";
import { createInitialState } from "../src/sim/simulation";

class Control extends EventTarget {
  children: Control[] = [];
  value = ""; className = ""; textContent = ""; hidden = false;
  dataset: Record<string, string> = {};
  setAttribute() { /* Native ARIA rendering is covered by the browser smoke. */ }
  append(...nodes: Control[]) { this.children.push(...nodes); }
  replaceChildren() { this.children = []; }
  fire(type: string) { this.dispatchEvent(new Event(type)); }
  get(predicate: (node: Control) => boolean): Control {
    const queue = [this as Control];
    while (queue.length) {
      const node = queue.shift()!;
      if (predicate(node)) return node;
      queue.push(...node.children);
    }
    throw new Error("Control missing");
  }
}
afterEach(() => vi.unstubAllGlobals());

function fixture() {
  vi.stubGlobal("document", { createElement: () => new Control() });
  const state: BattleState = createInitialState(23, "sea-trials");
  const template = state.ships[0]!;
  const ship = (id: string, x: number, number: number, overrides: Partial<ShipState> = {}): SurfaceMarker => ({
    ship: { ...structuredClone(template), id, team: "player", hull: 100, aiControlled: id !== "player", ...overrides },
    point: { x, y: 60 }, number,
  });
  const player = ship("player", 50, 1), ally = ship("escort", 100, 2), other = ship("cruiser", 180, 3);
  const roster = [player, ally, other];
  let permission = true, accept = true;
  const issue = vi.fn((_id: string, kind: "follow" | "cover" | "cancel", id?: string) => {
    if (!accept) return false;
    if (kind === "cancel") delete ally.ship.surfaceOrder;
    else ally.ship.surfaceOrder = { kind, targetId: id!, issuedAt: 1, slot: 0 };
    return true;
  });
  const surface = new TacticalSurfaceOrders("en-US", { canIssueSurfaceOrders: () => permission, onSurfaceOrder: issue },
    () => {}, () => surface.sync(roster));
  const panel = surface.panel as unknown as Control;
  surface.sync(roster);
  return { surface, issue, roster, ally, player, other, panel, action: (a: string) => panel.get(c => c.dataset.surfaceAction === a),
    status: () => panel.get(c => c.className === "map-surface-status").textContent,
    disable: () => { permission = false; }, reject: () => { accept = false; } };
}
describe("friendly surface orders on the large map", () => {
  it("hands a primary tap to the nearer aircraft unless explicitly picking a friendly leader", () => {
    const { roster, ally, player } = fixture();
    expect(pickSurfaceMarker(roster, ally.point, 16, undefined, 0)).toBeUndefined();
    expect(pickSurfaceMarker(roster, { x: 120, y: 60 }, 16)).toBeUndefined();
    expect(pickSurfaceMarker(roster, { x: 120, y: 60 }, 22)).toBe("escort");
    expect(pickSurfaceMarker(roster, player.point, 22)).toBeUndefined();
    expect(pickSurfaceMarker(roster, player.point, 22, "escort", 0)).toBe("player");
    expect(pickSurfaceMarker(roster, ally.point, 22, "escort")).toBeUndefined();
  });

  it("submits once, reads status from the ship, and never cancels an accepted order on redraw or close", () => {
    const { surface, issue, roster, ally, player, panel, action, status } = fixture();
    expect(surface.tap(ally.point, 16, Infinity)).toBe(true);
    action("follow").fire("click");
    expect(issue).not.toHaveBeenCalled();
    expect(surface.tap({ x: 999, y: 300 }, 16, Infinity)).toBe(true);
    expect(surface.tap(player.point, 16, 0)).toBe(true);
    expect(issue.mock.calls).toEqual([["escort", "follow", "player"]]);
    expect(status()).toContain("Follow");
    surface.sync(roster);
    surface.clear(); // same selection cleanup as Escape/M dismissal
    surface.sync(roster);
    expect(ally.ship.surfaceOrder?.targetId).toBe("player");
    const picker = panel.get(c => c.dataset.surfaceSource === ""); picker.value = "escort"; picker.fire("change");
    expect(status()).toContain("Follow");
    action("cover").fire("click"); action("back").fire("click");
    expect(issue).toHaveBeenCalledTimes(1);
    action("cover").fire("click");
    const leaders = panel.get(c => c.dataset.surfaceTarget === ""); leaders.value = "cruiser"; leaders.fire("change");
    expect(issue.mock.calls[1]).toEqual(["escort", "cover", "cruiser"]);
    action("cancel").fire("click");
    expect(issue.mock.calls[2]).toEqual(["escort", "cancel"]);
    expect(ally.ship.surfaceOrder).toBeUndefined();
  });


  it("shows authoritative obstacle and return phases on selection without sending another order", () => {
    const { surface, roster, ally, player, action, issue, status } = fixture();
    surface.tap(ally.point, 16, Infinity); action("cover").fire("click"); surface.tap(player.point, 16, 0);
    const text = tacticalSurfaceText("en-US");
    for (const [phase, label] of [["avoiding", text.avoiding], ["rejoining", text.rejoining], ["on-station", text.onStation]] as const) {
      ally.ship.aiDecision = { ...ally.ship.aiDecision, surfaceOrder: { phase, station: {x:0,y:0,z:0}, distanceMeters: 0 } } as ShipState["aiDecision"];
      surface.sync(roster); expect(status()).toContain(label);
      surface.clear(); surface.sync(roster); surface.tap(ally.point, 16, Infinity);
      expect(status()).toContain(label);
    }
    expect(issue.mock.calls).toEqual([["escort", "cover", "player"]]);
  });

  it("rejects actions after losing permission, removes a sunk source and never paints rejected orders as accepted", () => {
    const { surface, issue, roster, player, ally, panel, action, status, disable, reject } = fixture();
    surface.tap(ally.point, 16, Infinity); action("cover").fire("click");
    reject(); surface.tap(player.point, 16, Infinity);
    expect(ally.ship.surfaceOrder).toBeUndefined();
    expect(status()).toBe(tacticalSurfaceText("en-US").rejected);
    disable(); surface.tap(player.point, 16, Infinity); action("cancel").fire("click");
    expect(issue).toHaveBeenCalledTimes(1);
    surface.sync(roster); expect(panel.hidden).toBe(true);
    const next = fixture();
    next.surface.tap(next.ally.point, 16, Infinity); next.action("cover").fire("click");
    next.ally.ship.hull = 0; next.surface.sync(next.roster);
    next.surface.tap(next.player.point, 16, Infinity); expect(next.issue).not.toHaveBeenCalled();
  });
});

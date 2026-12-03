import type { GameLocale } from "../i18n/gameLocale";
import { tacticalSurfaceText } from "../i18n/tacticalSurfaceLocale";
import { getShipClass } from "../ships/classes";
import type { ShipState } from "../sim/types";

type Order = "follow" | "cover";
export interface SurfaceMapOptions {
  canIssueSurfaceOrders?: () => boolean;
  onSurfaceOrder?: (shipId: string, kind: Order | "cancel", targetId?: string) => boolean;
}
type Point = { x: number; y: number };
export type SurfaceMarker = { ship: ShipState; point: Point; number: number };
const commandable = (s: ShipState) =>
  s.team === "player" && s.hull > 0 && s.aiControlled === true && !s.isTestTarget && s.id !== "player";

export function pickSurfaceMarker(markers: readonly SurfaceMarker[], point: Point, radius: number,
  source?: string, nearestAircraft = Infinity): string | undefined {
  let hit: string | undefined;
  let best = source ? Infinity : nearestAircraft;
  for (const m of markers) {
    if (m.ship.hull <= 0 || m.ship.team !== "player" || m.ship.isTestTarget
      || (source ? m.ship.id === source : !commandable(m.ship))) continue;
    const d = Math.hypot(point.x - m.point.x, point.y - m.point.y);
    if (d <= radius && d < best) { hit = m.ship.id; best = d; }
  }
  return hit;
}

/** Drafts and selection belong to the map. Accepted missions live only in the simulation. */
export class TacticalSurfaceOrders {
  readonly panel = document.createElement("section");
  private readonly title = document.createElement("strong");
  private readonly ships = document.createElement("select");
  private readonly leaders = document.createElement("select");
  private readonly controls = document.createElement("div");
  private readonly status = document.createElement("output");
  private readonly actions = new Map<Order | "cancel" | "back", HTMLButtonElement>();
  private roster: readonly SurfaceMarker[] = [];
  private selected?: string;
  private draft?: Order;
  private rejected = false;
  private visible = false;
  private optionsKeys = new WeakMap<HTMLSelectElement, string>();

  constructor(private locale: GameLocale, private readonly options: SurfaceMapOptions, private readonly onPick: () => void,
      private readonly invalidate: () => void) {
    this.panel.className = "map-surface-orders";
    this.panel.hidden = true;
    this.ships.dataset.surfaceSource = ""; this.leaders.dataset.surfaceTarget = "";
    this.controls.className = "map-surface-actions"; this.status.className = "map-surface-status";
    this.status.setAttribute("aria-live", "polite");
    this.status.setAttribute("aria-atomic", "true");
    this.panel.append(this.title, this.ships, this.controls, this.leaders, this.status);
    for (const action of ["follow", "cover", "cancel", "back"] as const) {
      const button = document.createElement("button"); button.type = "button"; button.dataset.surfaceAction = action;
      button.addEventListener("click", () => this.act(action));
      this.controls.append(button); this.actions.set(action, button);
    }
    this.ships.addEventListener("change", () => this.select(this.ships.value || undefined));
    this.leaders.addEventListener("change", () => { if (this.leaders.value) this.target(this.leaders.value); });
  }

  private enabled(): boolean { return !!this.options.onSurfaceOrder && this.options.canIssueSurfaceOrders?.() === true; }
  private find(id?: string) { return this.roster.find(m => m.ship.id === id); }
  private label(m: SurfaceMarker): string {
    const klass = getShipClass(m.ship.shipClassId);
    const name = this.locale.startsWith("zh") ? klass.name : klass.englishName;
    return (m.ship.id === "player" ? tacticalSurfaceText(this.locale).ownShip + " · " : "") + name + " · " + m.number;
  }

  hoverLabel(point: Point): string {
    if (!this.visible || !this.enabled()) return "";
    const m = this.find(pickSurfaceMarker(this.roster, point, 16, this.draft ? this.selected : undefined));
    return m ? this.label(m) : "";
  }

  setLocale(locale: GameLocale) { this.locale = locale; this.render(); }
  sync(roster: readonly SurfaceMarker[]) {
    this.roster = roster;
    this.visible = this.enabled() && roster.some(m => commandable(m.ship));
    const selected = this.find(this.selected);
    if (!this.visible || !selected || !commandable(selected.ship)) this.clear();
    this.render();
  }
  clear() { this.selected = undefined; this.draft = undefined; this.rejected = false; }
  /** True means a primary tap was owned by surface orders, including an invalid target in a draft. */
  tap(point: Point, radius: number, nearestAircraft: number): boolean {
    if (!this.visible || !this.enabled()) return false;
    const id = pickSurfaceMarker(this.roster, point, radius, this.draft ? this.selected : undefined, nearestAircraft);
    if (this.draft) {
      if (id) this.target(id);
      return true;
    }
    if (!id) return false;
    this.select(id);
    return true;
  }

  private select(id?: string) {
    if (!this.enabled() || (id && !this.roster.some(m => m.ship.id === id && commandable(m.ship)))) return;
    this.clear(); this.selected = id;
    if (id) this.onPick();
    this.invalidate();
  }
  private act(action: Order | "cancel" | "back") {
    if (!this.selected || !this.enabled()) return;
    this.rejected = false;
    if (action === "cancel") {
      this.draft = undefined;
      this.rejected = !this.options.onSurfaceOrder?.(this.selected, "cancel");
    } else this.draft = action === "back" ? undefined : action;
    this.invalidate();
  }
  private target(id: string) {
    const leader = this.find(id);
    if (!this.selected || !this.draft || !this.enabled() || !leader || leader.ship.hull <= 0 ||
      leader.ship.team !== "player" || leader.ship.isTestTarget || id === this.selected) return;
    // Clear the draft on acceptance, so release, redraw or map dismissal cannot send again.
    this.rejected = !this.options.onSurfaceOrder?.(this.selected, this.draft, id);
    if (!this.rejected) this.draft = undefined;
    this.invalidate();
  }

  private choices(select: HTMLSelectElement, placeholder: string, rows: readonly SurfaceMarker[], value = "") {
    const entries = [["", placeholder], ...rows.map(m => [m.ship.id, this.label(m)])];
    // Don't replace an open native picker just because the simulation delivered another frame.
    const key = JSON.stringify(entries);
    if (this.optionsKeys.get(select) !== key) {
      this.optionsKeys.set(select, key); select.replaceChildren();
      for (const [id, label] of entries) {
        const el = document.createElement("option"); el.value = id!; el.textContent = label!; select.append(el);
      }
    }
    if (select.value !== value) select.value = value;
  }
  private render() {
    this.panel.hidden = !this.visible;
    if (!this.visible) return;
    const t = tacticalSurfaceText(this.locale), selected = this.find(this.selected);
    this.title.textContent = t.fleetOrders; this.panel.setAttribute("aria-label", t.fleetOrders);
    this.ships.setAttribute("aria-label", t.selectShip); this.leaders.setAttribute("aria-label", t.chooseLeader);
    this.choices(this.ships, t.selectShip, this.roster.filter(m => commandable(m.ship)), this.selected);
    this.controls.hidden = !selected; this.status.hidden = !selected; this.leaders.hidden = !this.draft;
    if (!selected) return;
    if (this.draft) this.choices(this.leaders, t.chooseLeader,
      this.roster.filter(m => m.ship.id !== this.selected && m.ship.hull > 0 && !m.ship.isTestTarget));
    const order = selected.ship.surfaceOrder;
    for (const [action, button] of this.actions) {
      button.textContent = action === "cancel" ? t.cancelOrder : action === "back" ? t.cancelDraft : t[action];
      button.hidden = action === "cancel" ? !order || !!this.draft : action === "back" ? !this.draft : !!this.draft;
    }
    const leader = this.find(order?.targetId);
    const phase = selected.ship.aiDecision?.surfaceOrder?.phase;
    const stage = phase === "on-station" ? t.onStation : phase === "avoiding" ? t.avoiding : phase === "rejoining" ? t.rejoining : "";
    const message = this.rejected ? t.rejected : this.draft ? t[this.draft] + " · " + t.chooseLeader
      : order && leader ? [t[order.kind], this.label(leader), stage].filter(Boolean).join(" · ") : t.noOrder;
    if (message !== this.status.textContent) this.status.textContent = message;
  }

  drawSelection(ctx: CanvasRenderingContext2D) {
    if (!this.visible || !this.selected) return;
    const m = this.find(this.selected);
    if (!m) return;
    const leader = this.find(m.ship.surfaceOrder?.targetId);
    ctx.save();
    ctx.strokeStyle = "#f3d78b"; ctx.lineWidth = 1.7;
    if (leader) {
      ctx.setLineDash([4, 6]); ctx.beginPath(); ctx.moveTo(m.point.x, m.point.y);
      ctx.lineTo(leader.point.x, leader.point.y); ctx.stroke(); ctx.setLineDash([]);
      ctx.strokeRect(leader.point.x - 10, leader.point.y - 10, 20, 20);
    }
    ctx.beginPath(); ctx.arc(m.point.x, m.point.y, 13, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }
}

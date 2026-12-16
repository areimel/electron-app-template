import type { CollectionName } from "./collections";
import type { DisplayServer } from "./ipc/app";

/** Desktop widgets: small floating windows. Pure; the window code is in electron/features/widgets.ts. */
export const WIDGET_IDS = ["clock", "timer", "system", "tasks", "news"] as const;
export type WidgetId = (typeof WIDGET_IDS)[number];

export interface WidgetSpec {
  id: WidgetId;
  name: string;
  width: number;
  height: number;
  /** The demo "Open app" goes to; null for Clock. */
  appId: string | null;
  /** Collections this widget may read and update. */
  collections: readonly CollectionName[];
}

export const WIDGETS: Record<WidgetId, WidgetSpec> = {
  clock: { id: "clock", name: "Clock", width: 240, height: 140, appId: null, collections: [] },
  timer: { id: "timer", name: "Timer", width: 260, height: 180, appId: "timer", collections: [] },
  system: { id: "system", name: "System meters", width: 260, height: 180, appId: "system", collections: [] },
  tasks: { id: "tasks", name: "Tasks", width: 300, height: 280, appId: "tasks", collections: ["tasks"] },
  news: { id: "news", name: "News headlines", width: 320, height: 420, appId: "news", collections: [] },
};

export type WidgetLayer = "top" | "normal" | "bottom";
export const WIDGET_LAYERS: readonly WidgetLayer[] = ["top", "normal", "bottom"];

export const MIN_OPACITY = 0.3;
export const MAX_OPACITY = 1;
export const WIDGETS_FILE_VERSION = 1;

export interface WidgetState {
  open: boolean;
  x: number | null;
  y: number | null;
  layer: WidgetLayer;
  locked: boolean;
  /** MIN_OPACITY..1 */
  opacity: number;
  allWorkspaces: boolean;
}
export type WidgetPatch = Partial<Pick<WidgetState, "layer" | "locked" | "opacity" | "allWorkspaces">>;
export interface WidgetsFile { version: 1; hidden: boolean; items: Record<WidgetId, WidgetState> }

export interface WidgetCapabilities {
  layerTop: boolean;
  layerBottom: boolean;
  position: boolean;
  opacity: boolean;
  allWorkspaces: boolean;
  /** One sentence when anything is false, else null. */
  reason: string | null;
}
export interface WidgetsSnapshot { hidden: boolean; items: Record<WidgetId, WidgetState>; capabilities: WidgetCapabilities }

/** Who is calling a channel. Used by main's handle() and the audience rule in shared/ipc. */
export type Caller = { kind: "main" } | { kind: "widget"; id: WidgetId };

export function isWidgetId(x: unknown): x is WidgetId {
  return typeof x === "string" && (WIDGET_IDS as readonly string[]).includes(x);
}

/** Whether a widget may read and update the named collection. */
export function canUseCollection(id: WidgetId, name: CollectionName): boolean {
  return WIDGETS[id].collections.includes(name);
}

export function defaultWidgetState(): WidgetState {
  return { open: false, x: null, y: null, layer: "normal", locked: false, opacity: 1, allWorkspaces: false };
}

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const isLayer = (x: unknown): x is WidgetLayer => typeof x === "string" && (WIDGET_LAYERS as readonly string[]).includes(x);
const clampOpacity = (n: number): number => Math.min(MAX_OPACITY, Math.max(MIN_OPACITY, n));
const isCoord = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && Math.abs(n) <= 1_000_000;

export function healWidgetPatch(raw: unknown): WidgetPatch {
  if (!isObject(raw)) return {};
  const out: WidgetPatch = {};
  if (isLayer(raw.layer)) out.layer = raw.layer;
  if (typeof raw.locked === "boolean") out.locked = raw.locked;
  if (typeof raw.allWorkspaces === "boolean") out.allWorkspaces = raw.allWorkspaces;
  if (typeof raw.opacity === "number" && Number.isFinite(raw.opacity)) out.opacity = clampOpacity(raw.opacity);
  return out;
}

function healState(raw: unknown): WidgetState {
  const base = defaultWidgetState();
  if (!isObject(raw)) return base;
  const hasPos = isCoord(raw.x) && isCoord(raw.y);   // a position is both coordinates or neither
  return {
    ...base,
    ...healWidgetPatch(raw),
    open: raw.open === true,
    x: hasPos ? Math.round(raw.x as number) : null,
    y: hasPos ? Math.round(raw.y as number) : null,
  };
}

export function healWidgetsFile(raw: unknown): WidgetsFile {
  const items = {} as Record<WidgetId, WidgetState>;
  const usable = isObject(raw) && raw.version === WIDGETS_FILE_VERSION && isObject(raw.items);
  for (const id of WIDGET_IDS) items[id] = usable ? healState((raw.items as Record<string, unknown>)[id]) : defaultWidgetState();
  return { version: WIDGETS_FILE_VERSION, hidden: usable && raw.hidden === true, items };
}

const WAYLAND_REASON = "Wayland does not let an app place or layer its own windows. Turn on X11 in Settings.";
const WINDOWS_REASON = "Windows has no bottom layer and no all-workspaces option for widgets.";

export function widgetCapabilities(displayServer: DisplayServer, platform: string): WidgetCapabilities {
  if (platform === "linux" && displayServer === "wayland") {
    return { layerTop: false, layerBottom: false, position: false, opacity: false, allWorkspaces: false, reason: WAYLAND_REASON };
  }
  if (platform === "win32") {
    return { layerTop: true, layerBottom: false, position: true, opacity: true, allWorkspaces: false, reason: WINDOWS_REASON };
  }
  return { layerTop: true, layerBottom: true, position: true, opacity: true, allWorkspaces: true, reason: null };
}

/** What main applies: unavailable options fall back to normal/1/false; a bottom widget is always on all workspaces. */
export function effectiveState(s: WidgetState, c: WidgetCapabilities): WidgetState {
  let layer: WidgetLayer = s.layer;
  if ((layer === "top" && !c.layerTop) || (layer === "bottom" && !c.layerBottom)) layer = "normal";
  const allWorkspaces = layer === "bottom" ? c.layerBottom : c.allWorkspaces && s.allWorkspaces;
  return { ...s, layer, opacity: c.opacity ? s.opacity : 1, allWorkspaces };
}

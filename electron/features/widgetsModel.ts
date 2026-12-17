// Pure part of the widget windows (no electron), tested in tests/main/widgetsModel.test.ts.
import { brand } from "../../shared/brand";
import type { CollectionName } from "../../shared/collections";
import type { DeepLink } from "../../shared/ipc/app";
import { mayUse } from "../../shared/ipc";
import {
  WIDGETS, canUseCollection, type WidgetCapabilities, type WidgetId, type WidgetLayer, type WidgetState,
} from "../../shared/widgets";
import { parseDeepLink } from "./deepLinkParse";

/** Why a caller may not use a channel, or null when it may. */
export function refusal(callerKind: "main" | "widget", channel: string): string | null {
  if (mayUse(callerKind, channel)) return null;
  return callerKind === "widget" ? `Refused ${channel}: not available to widgets` : `Refused ${channel}: only for widget windows`;
}

/**
 * Whether a widget-flagged event goes to this widget. `data:changed` goes only to widgets that list the collection
 * (the allowlist limits reading as well as writing).
 */
export function widgetReceives(event: string, id: WidgetId, payload: unknown): boolean {
  if (!mayUse("widget", event)) return false;
  if (event === "data:changed") {
    const name = (payload as { name?: unknown } | undefined)?.name;
    return typeof name === "string" && canUseCollection(id, name as CollectionName);
  }
  return true;
}

/** `type: "desktop"` is fixed at creation: moving to or from the bottom layer needs a new window. Takes effective states. */
export function needsRecreate(before: WidgetState, after: WidgetState): boolean {
  return (before.layer === "bottom") !== (after.layer === "bottom");
}

/** The calls main makes on a window for an effective state; null means "leave it" (the platform cannot do it). */
export interface WindowOps { alwaysOnTop: boolean; movable: boolean; opacity: number | null; allWorkspaces: boolean | null }
export function windowOps(eff: WidgetState, c: WidgetCapabilities): WindowOps {
  return {
    alwaysOnTop: eff.layer === "top",
    movable: !eff.locked,
    opacity: c.opacity ? eff.opacity : null,
    allWorkspaces: c.allWorkspaces ? eff.allWorkspaces : null,
  };
}

/**
 * Hide-all: the widget windows close and keep their open flags. With the main window closed the app would be alive
 * with nothing on screen, so the main window opens first (design decision 3).
 */
export function hideAllPlan(hidden: boolean, mainOpen: boolean): { openMainFirst: boolean; closeWindows: boolean; openMarked: boolean } {
  return hidden
    ? { openMainFirst: !mainOpen, closeWindows: true, openMarked: false }
    : { openMainFirst: false, closeWindows: false, openMarked: true };
}

/** Where "Open app" goes: the widget's demo, or home for a widget without one (Clock). */
export function openMainLink(id: WidgetId): DeepLink {
  const appId = WIDGETS[id].appId;
  return (appId && parseDeepLink(`${brand.scheme}://open/${appId}`)) || { view: "home" };
}

export type WidgetMenuAction =
  | { kind: "layer"; layer: WidgetLayer }
  | { kind: "lock"; on: boolean }
  | { kind: "allWorkspaces"; on: boolean }
  | { kind: "openMain" }
  | { kind: "hide" }
  | { kind: "quit" };

/** An electron-free menu item; widgets.ts maps it onto MenuItemConstructorOptions. */
export interface WidgetMenuItem {
  type: "normal" | "radio" | "checkbox" | "separator" | "submenu";
  label?: string;
  checked?: boolean;
  enabled?: boolean;
  action?: WidgetMenuAction;
  submenu?: WidgetMenuItem[];
}

const LAYER_LABELS: Record<WidgetLayer, string> = { top: "Above other windows", normal: "Normal", bottom: "Below other windows" };

/**
 * Layer > (three radios), Lock position, Show on all workspaces, -, Open ..., Hide widget, -, Quit <brand>.
 * `eff` is the effective state (what is applied), so the checks show what the window really does.
 */
export function widgetMenuTemplate(id: WidgetId, eff: WidgetState, c: WidgetCapabilities, appName: string = brand.name): WidgetMenuItem[] {
  const layerOk: Record<WidgetLayer, boolean> = { top: c.layerTop, normal: true, bottom: c.layerBottom };
  const layers: WidgetMenuItem[] = (["top", "normal", "bottom"] as const).map((layer) => ({
    type: "radio", label: LAYER_LABELS[layer], checked: eff.layer === layer, enabled: layerOk[layer],
    action: { kind: "layer", layer },
  }));
  const spec = WIDGETS[id];
  return [
    { type: "submenu", label: "Layer", enabled: c.layerTop || c.layerBottom, submenu: layers },
    { type: "checkbox", label: "Lock position", checked: eff.locked, action: { kind: "lock", on: !eff.locked } },
    {
      type: "checkbox", label: "Show on all workspaces", checked: eff.allWorkspaces,
      // A bottom widget is always on every workspace: the box shows it, but cannot turn it off.
      enabled: c.allWorkspaces && eff.layer !== "bottom",
      action: { kind: "allWorkspaces", on: !eff.allWorkspaces },
    },
    { type: "separator" },
    { type: "normal", label: spec.appId ? `Open in ${appName}` : `Open ${appName}`, action: { kind: "openMain" } },
    { type: "normal", label: "Hide widget", action: { kind: "hide" } },
    { type: "separator" },
    { type: "normal", label: `Quit ${appName}`, action: { kind: "quit" } },
  ];
}

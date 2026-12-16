// One widget's BrowserWindow: creation and applying its state. The registry is in widgets.ts.
import { BrowserWindow, screen } from "electron";
import { WIDGETS, effectiveState, type WidgetCapabilities, type WidgetId, type WidgetState } from "../../shared/widgets";
import { fitPosition } from "../store/windowStateShape";
import { trackBounds } from "../store/windowState";
import { appWebPreferences, currentBackground, followTheme } from "../window";
import { pageUrl } from "./appProtocol";
import { log } from "./logger";
import { windowOps } from "./widgetsModel";

export interface WidgetWindowHooks {
  /** 500 ms after the last move, and on close (only where the platform reports real positions). */
  onMoved(w: BrowserWindow): void;
  /** The page crashed or was killed: the window is destroyed right after. */
  onGone(w: BrowserWindow): void;
  /** A close asked for (the menu, Alt+F4, w.close(), a quit). Not called by app.exit or a crash, which destroy the window. */
  onClose(w: BrowserWindow): void;
  onClosed(w: BrowserWindow): void;
}

/** Applies an effective state to a live window. The layer "bottom" is fixed at creation (needsRecreate). */
export function applyWidgetState(w: BrowserWindow, eff: WidgetState, c: WidgetCapabilities): void {
  if (w.isDestroyed()) return;
  const ops = windowOps(eff, c);
  if (w.isAlwaysOnTop() !== ops.alwaysOnTop) w.setAlwaysOnTop(ops.alwaysOnTop);
  w.setMovable(ops.movable);   // does nothing on Linux: there the locked plate is not a drag region
  if (ops.opacity !== null) w.setOpacity(ops.opacity);
  if (ops.allWorkspaces !== null) w.setVisibleOnAllWorkspaces(ops.allWorkspaces);
}

/** Shows a widget without taking focus and puts it above other windows (not a bottom one: the desktop layer keeps it). */
export function raiseWidget(w: BrowserWindow, eff: WidgetState): void {
  if (w.isDestroyed()) return;
  if (!w.isVisible()) w.showInactive();
  if (eff.layer !== "bottom") w.moveTop();
}

export function createWidgetWindow(id: WidgetId, state: WidgetState, c: WidgetCapabilities, hooks: WidgetWindowHooks): BrowserWindow {
  const spec = WIDGETS[id];
  const eff = effectiveState(state, c);
  const size = { width: spec.width, height: spec.height };
  const workAreas = screen.getAllDisplays().map((d) => d.workArea);
  // No saved position, or one on no connected display: the OS places it.
  const pos = c.position && state.x !== null && state.y !== null ? fitPosition({ x: state.x, y: state.y }, size, workAreas) : null;

  const w = new BrowserWindow({
    ...size,
    ...(pos ?? {}),
    ...(eff.layer === "bottom" ? { type: "desktop" } : {}),   // below other windows; can only be set at creation
    title: spec.name,
    frame: false, resizable: false, maximizable: false, minimizable: false, fullscreenable: false,
    skipTaskbar: true,
    show: false,                                   // shown on ready-to-show, without focus
    backgroundColor: currentBackground(),          // opaque: opacity is setOpacity, never transparent: true
    webPreferences: appWebPreferences([`--app-widget=${id}`]),
  });
  // No application menu: Ctrl+W, reload and the app's commands do not act on a focused widget.
  if (process.platform !== "darwin") w.setMenu(null);
  applyWidgetState(w, eff, c);
  followTheme(w);
  w.on("page-title-updated", (e) => e.preventDefault());   // the page's <title> is the brand name

  w.once("ready-to-show", () => { if (!w.isDestroyed()) w.showInactive(); });
  w.webContents.once("did-fail-load", (_e, code, desc) => {
    log.error("widgets", `${id}: page failed to load: ${desc} (${code})`);
    if (!w.isDestroyed()) w.showInactive();
  });
  w.webContents.on("render-process-gone", (_e, d) => {
    log.error("widgets", `${id}: page process gone: ${d.reason}`);
    hooks.onGone(w);
    if (!w.isDestroyed()) w.destroy();
  });
  if (c.position) trackBounds(w, () => hooks.onMoved(w));
  w.on("close", () => hooks.onClose(w));
  w.on("closed", () => hooks.onClosed(w));

  void w.loadURL(pageUrl("widget.html"));
  return w;
}

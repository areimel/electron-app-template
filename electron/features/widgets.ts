// Desktop widgets: the registry of widget windows and their saved state (widgets.json).
// One window per widget (widgetWindow.ts); the decisions are pure in widgetsModel.ts.
import { BrowserWindow, Menu, app, type MenuItemConstructorOptions, type WebContents } from "electron";
import {
  WIDGET_IDS, effectiveState, healWidgetsFile, widgetCapabilities,
  type WidgetCapabilities, type WidgetId, type WidgetPatch, type WidgetState, type WidgetsFile, type WidgetsSnapshot,
} from "../../shared/widgets";
import { emit, emitTo, setWidgetLookup } from "../ipc/handle";
import { loadWidgetsFile, saveWidgetsFile } from "../store/widgetState";
import { currentDisplayServer, getWindow, showWindow } from "../window";
import { deliverDeepLink } from "./deepLink";
import { applyWidgetState, createWidgetWindow, raiseWidget } from "./widgetWindow";
import {
  hideAllPlan, needsRecreate, openMainLink, widgetMenuTemplate, type WidgetMenuAction, type WidgetMenuItem,
} from "./widgetsModel";

const windows = new Map<WidgetId, BrowserWindow>();
/** Windows closing without marking their widget closed: hide-all, recreate, a crash, a reset. */
const quiet = new WeakSet<BrowserWindow>();
let file: WidgetsFile | null = null;
let caps: WidgetCapabilities | null = null;
let shuttingDown = false;

const data = (): WidgetsFile => (file ??= loadWidgetsFile());
const capabilities = (): WidgetCapabilities => (caps ??= widgetCapabilities(currentDisplayServer(), process.platform));
const live = (): [WidgetId, BrowserWindow][] => [...windows].filter(([, w]) => !w.isDestroyed());
const effective = (id: WidgetId): WidgetState => effectiveState(data().items[id], capabilities());

setWidgetLookup({
  idOf: (contents) => live().find(([, w]) => w.webContents === contents)?.[0] ?? null,
  all: () => live().map(([id, w]) => ({ id, contents: w.webContents })),
});

function save(): void {
  saveWidgetsFile(data());
}

const listeners: (() => void)[] = [];
/** Main-side listeners (the tray row), called after every change. */
export function onWidgetsChanged(cb: () => void): void {
  listeners.push(cb);
}

/** After every change: main-side listeners, the snapshot to the main window, each widget's own state to that widget. */
function notify(ids: readonly WidgetId[] = WIDGET_IDS): void {
  for (const cb of listeners) cb();
  emit("widgets:changed", widgetsSnapshot());
  for (const id of ids) {
    const w = windows.get(id);
    if (w && !w.isDestroyed()) emitTo(w.webContents, "widgets:self-changed", { ...data().items[id] });
  }
}

function spawn(id: WidgetId): BrowserWindow {
  const w = createWidgetWindow(id, data().items[id], capabilities(), { onMoved: moved, onGone: gone, onClose: closing, onClosed: closed });
  windows.set(id, w);
  return w;
}

const idOfWindow = (w: BrowserWindow): WidgetId | null => [...windows].find(([, x]) => x === w)?.[0] ?? null;

function moved(w: BrowserWindow): void {
  const id = idOfWindow(w);
  if (!id || w.isDestroyed()) return;
  const [x, y] = w.getPosition();
  const s = data().items[id];
  if (s.x === x && s.y === y) return;
  data().items[id] = { ...s, x, y };
  save();
  notify([id]);
}

/** A crashed page: the window goes, the widget stays marked open and returns at the next start. */
function gone(w: BrowserWindow): void {
  quiet.add(w);
  // The last window on screen: open the main window first, or the crash would quit the app (window-all-closed).
  if (!getWindow() && live().length <= 1) showWindow();
}

/** Off Mac, Menu.setApplicationMenu puts the menu back on every window: take it off the widgets again. */
export function stripWidgetMenus(): void {
  if (process.platform === "darwin") return;
  for (const [, w] of live()) w.setMenu(null);
}

/**
 * Closed by any route (the menu, Alt+F4) marks the widget closed, except during quit, hide-all and recreate. On the
 * close request, not on `closed`: app.exit (the capture harness) and a crash destroy the window without one.
 */
function closing(w: BrowserWindow): void {
  const id = idOfWindow(w);
  if (!id || quiet.has(w) || shuttingDown) return;
  data().items[id] = { ...data().items[id], open: false };
  save();
}

function closed(w: BrowserWindow): void {
  const id = idOfWindow(w);
  if (!id) return;                 // already replaced or forgotten
  windows.delete(id);
  if (!quiet.has(w) && !shuttingDown) notify();
}

/** Closes a window without touching its open flag. */
function closeQuietly(id: WidgetId): void {
  const w = windows.get(id);
  if (w && !w.isDestroyed() && capabilities().position) moved(w);   // a drag still inside the save debounce
  windows.delete(id);
  if (w && !w.isDestroyed()) { quiet.add(w); w.close(); }
}

function openMarked(): void {
  for (const id of WIDGET_IDS) if (data().items[id].open && !windows.has(id)) spawn(id);
  for (const [id, w] of live()) raiseWidget(w, effective(id));
}

/** At startup, after the main window: opens every widget marked open, unless widgets are hidden. */
export function initWidgets(): void {
  if (!data().hidden) openMarked();
}

/** Turns a widget on. Widgets that were hidden are shown again, and every open widget is raised (without focus). */
export function openWidget(id: WidgetId): void {
  const f = data();
  f.items[id] = { ...f.items[id], open: true };
  f.hidden = false;
  save();
  openMarked();
  notify();
}

export function closeWidget(id: WidgetId): void {
  data().items[id] = { ...data().items[id], open: false };
  save();
  closeQuietly(id);
  notify();
}

/** Changes a widget's options; a move to or from the bottom layer reopens its window (`type` is fixed at creation). */
export function updateWidget(id: WidgetId, patch: WidgetPatch): void {
  const before = effective(id);
  data().items[id] = { ...data().items[id], ...patch };
  save();
  const after = effective(id);
  const w = windows.get(id);
  if (w && !w.isDestroyed()) {
    if (needsRecreate(before, after)) {
      if (capabilities().position) moved(w);   // keep where it is now, even within the move debounce
      spawn(id);                               // the new window first, so the app never has zero windows in between
      quiet.add(w);
      w.close();
    } else {
      applyWidgetState(w, after, capabilities());
    }
  }
  notify([id]);
}

/** Hide or show every widget; the open flags stay. Hiding with the main window closed opens the main window first. */
export function setWidgetsHidden(hidden: boolean): void {
  const plan = hideAllPlan(hidden, getWindow() !== null);
  data().hidden = hidden;
  save();
  if (plan.openMainFirst) showWindow();
  if (plan.closeWindows) for (const id of WIDGET_IDS) closeQuietly(id);
  if (plan.openMarked) openMarked();
  notify();
}

export function toggleWidgetsHidden(): void {
  setWidgetsHidden(!data().hidden);
}

/** Forgets every saved position and centres the open widgets (the way back for one stranded off-screen). */
export function resetWidgetPositions(): void {
  for (const id of WIDGET_IDS) data().items[id] = { ...data().items[id], x: null, y: null };
  save();
  for (const [id, w] of live()) { w.center(); raiseWidget(w, effective(id)); }
  notify();
}

export function widgetsSnapshot(): WidgetsSnapshot {
  const f = data();
  const items = Object.fromEntries(WIDGET_IDS.map((id) => [id, { ...f.items[id] }])) as Record<WidgetId, WidgetState>;
  return { hidden: f.hidden, items, capabilities: capabilities() };
}

/** `widgets:self`: the calling widget's own state. */
export function widgetSelf(id: WidgetId): { id: WidgetId; state: WidgetState; capabilities: WidgetCapabilities } {
  return { id, state: { ...data().items[id] }, capabilities: capabilities() };
}

/** True when at least one widget is marked open (whether or not widgets are hidden). */
export function hasOpenWidgets(): boolean {
  return WIDGET_IDS.some((id) => data().items[id].open);
}

/** True while widgets are hidden (tray and command label). */
export function widgetsHidden(): boolean {
  return data().hidden;
}

/** The real shutdown path: close every widget window and keep the open flags (they return at the next start). */
export function closeAllWidgets(): void {
  shuttingDown = true;
  for (const [, w] of live()) w.close();
}

/** Data reset: close every widget and write the defaults. */
export function resetWidgets(): void {
  for (const id of WIDGET_IDS) closeQuietly(id);
  file = healWidgetsFile(null);
  save();
  notify();
}

/** `widgets:open-main`: the main window (opened again if it was closed) on the widget's app, or home for Clock. */
export function openMainFor(id: WidgetId): void {
  deliverDeepLink(openMainLink(id));   // shows the window; waits for app:ready when the window is new
}

function run(id: WidgetId, a: WidgetMenuAction): void {
  switch (a.kind) {
    case "layer": updateWidget(id, { layer: a.layer }); break;
    case "lock": updateWidget(id, { locked: a.on }); break;
    case "allWorkspaces": updateWidget(id, { allWorkspaces: a.on }); break;
    case "openMain": openMainFor(id); break;
    case "hide": closeWidget(id); break;
    case "quit": app.quit(); break;   // through before-quit, so the main window's close guard still gets its say
  }
}

function toElectron(id: WidgetId, items: WidgetMenuItem[]): MenuItemConstructorOptions[] {
  return items.map((i) => {
    if (i.type === "separator") return { type: "separator" };
    if (i.type === "submenu") return { label: i.label, enabled: i.enabled, submenu: toElectron(id, i.submenu ?? []) };
    const action = i.action;
    return { type: i.type, label: i.label, checked: i.checked, enabled: i.enabled, click: action ? () => run(id, action) : undefined };
  });
}

/** `widgets:show-menu`: the native context menu, on the calling widget's window. */
export function showWidgetMenu(id: WidgetId, sender: WebContents): void {
  const w = BrowserWindow.fromWebContents(sender);
  if (!w || w !== windows.get(id)) return;
  Menu.buildFromTemplate(toElectron(id, widgetMenuTemplate(id, effective(id), capabilities()))).popup({ window: w });
}

import { screen, type BrowserWindow } from "electron";
import { readJson, writeJson } from "./jsonStore";
import { fitToDisplays, healWindowState, type WindowState } from "./windowStateShape";

export type { WindowState };
export { fitToDisplays, healWindowState };

const FILE = "window-state.json";

/** The saved state, fitted to the displays that are connected now. */
export function loadWindowState(): WindowState {
  return fitToDisplays(readJson(FILE, healWindowState), screen.getAllDisplays().map((d) => d.workArea));
}

/** Calls `save` 500 ms after the last move or resize, and at once on close (a pending timer is cancelled). */
export function trackBounds(win: BrowserWindow, save: () => void): void {
  let timer: NodeJS.Timeout | null = null;
  const later = (): void => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(now, 500);
  };
  const now = (): void => {
    if (timer) clearTimeout(timer);
    timer = null;
    save();
  };
  win.on("resize", later);
  win.on("move", later);
  win.on("close", now);
  // maximize and unmaximize are tracked by trackWindowState, which needs them too
}

/** Saves on resize/move (500 ms debounce) and on close. A maximised window keeps its normal bounds. */
export function trackWindowState(win: BrowserWindow): void {
  const save = (): void => {
    if (win.isDestroyed() || win.isMinimized() || win.isFullScreen()) return;
    writeJson(FILE, { bounds: win.getNormalBounds(), maximized: win.isMaximized() } satisfies WindowState);
  };
  trackBounds(win, save);
  // maximize changes are saved on the same 500 ms delay; the destroyed check in save covers a close in between
  const later = (): void => { setTimeout(save, 500); };
  win.on("maximize", later);
  win.on("unmaximize", later);
}

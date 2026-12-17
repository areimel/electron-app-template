import { app } from "electron";
import { MENU_ACTIONS } from "../../shared/menuModel";
import { brand, type LinkKey } from "../../shared/brand";
import { markRendererReady } from "../features/deepLink";
import { openLink } from "../features/links";
import { log } from "../features/logger";
import { setMenuContext } from "../menu";
import { sanitizeMenuContext } from "../menuTemplate";
import { readLaunchOptions, writeLaunchOptions } from "../store/launchOptions";
import { confirmClose, currentDisplayServer, getWindow, setCloseGuard, toggleFullscreen, windowFrameState } from "../window";
import { runAction, type ActionTarget } from "../windowActions";
import { handle } from "./handle";
import { v } from "./validate";

const LOG_PER_MINUTE = 20;
const logTimesBy = new Map<string, number[]>();

/** Sliding one-minute limit per caller (the main page, each widget) so a looping page cannot fill the disk or starve another's lines. */
function logAllowed(who: string, now: number): boolean {
  const logTimes = logTimesBy.get(who) ?? [];
  logTimesBy.set(who, logTimes);
  while (logTimes.length && now - logTimes[0] > 60_000) logTimes.shift();
  if (logTimes.length >= LOG_PER_MINUTE) return false;
  logTimes.push(now);
  return true;
}

/** The real window behind the narrow ActionTarget; null when there is no window. */
function targetFor(w: Electron.BrowserWindow | null): ActionTarget {
  const c = w?.webContents;
  return {
    undo: () => c?.undo(), redo: () => c?.redo(), cut: () => c?.cut(), copy: () => c?.copy(),
    paste: () => c?.paste(), selectAll: () => c?.selectAll(),
    reload: () => c?.reload(), reloadIgnoringCache: () => c?.reloadIgnoringCache(),
    toggleDevTools: () => c?.toggleDevTools(),
    minimize: () => w?.minimize(), isMaximized: () => w?.isMaximized() ?? false,
    maximize: () => w?.maximize(), unmaximize: () => w?.unmaximize(),
    close: () => w?.close(),                       // not destroy: the close guard and close-to-tray apply
    quit: () => app.quit(), showAbout: () => app.showAboutPanel(),
  };
}

export function register(): void {
  handle("app:info", v.none, () => ({
    version: app.getVersion(), platform: process.platform, electron: process.versions.electron,
    chrome: process.versions.chrome, node: process.versions.node, isPackaged: app.isPackaged,
  }));
  handle("app:ready", v.none, () => { markRendererReady(); });
  handle("menu:set-context", v.args(sanitizeMenuContext), (ctx) => { setMenuContext(ctx); });
  handle("window:set-guard", v.args(v.nullable(v.string({ max: 500 }))), (message) => { setCloseGuard(message); });
  handle("window:confirm-close", v.none, () => { confirmClose(); });
  handle("window:toggle-fullscreen", v.none, () => { toggleFullscreen(); });
  handle("window:run", v.args(v.oneOf(MENU_ACTIONS)), (a) => { runAction(a, targetFor(getWindow()), app.isPackaged); });
  handle("window:get-state", v.none, () => windowFrameState());
  handle("log:write", v.args(v.oneOf(["info", "warn", "error"] as const), v.line({ max: 2000 })), (level, message, ctx) => {
    const who = ctx.caller.kind === "widget" ? `renderer:${ctx.caller.id}` : "renderer";
    if (logAllowed(who, Date.now())) log[level](who, message);
  });
  handle("app:get-launch-options", v.none, () => ({ ...readLaunchOptions(), displayServer: currentDisplayServer() }));
  handle("app:set-launch-options", v.args(v.object({ linuxX11: v.bool })), (o) => { writeLaunchOptions(o); });
  handle("links:open", v.args(v.oneOf(Object.keys(brand.links) as LinkKey[])), (key) => { openLink(key); });
}

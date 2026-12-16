import type { LinkKey } from "../brand";
import type { MenuContext } from "../commands";
import type { MenuAction } from "../menuModel";
import { event, invoke } from "./define";

export interface AppInfo { version: string; platform: string; electron: string; chrome: string; node: string; isPackaged: boolean }
export interface DeepLink { view: "home" | "settings" | "app"; appId?: string; recordId?: string }
export type DisplayServer = "wayland" | "x11" | "other";
/** launch-options.json: choices main needs before it starts (Linux: run under X11 instead of Wayland). */
export interface LaunchOptions { linuxX11: boolean }
export interface LaunchInfo extends LaunchOptions { displayServer: DisplayServer }
/** canKeepOnTop is false on Wayland, where an app cannot keep itself above other windows. */
export interface WindowFrameState { maximized: boolean; fullscreen: boolean; focused: boolean; canKeepOnTop: boolean }
// app-template://home | app-template://settings | app-template://open/<appId>[/<recordId>]
// appId matches ^[a-z][a-z0-9-]{0,31}$, recordId isRecordId; the renderer checks appId against its registry.

export const appIpc = {
  "app:info": invoke<[], AppInfo>(),
  "app:ready": invoke<[], void>(),                       // main then flushes queued app:deep-link
  "app:deep-link": event<DeepLink>(),
  "menu:set-context": invoke<[MenuContext], void>(),
  "menu:command": event<string>(),                       // command id; renderer checks it is active
  "window:set-guard": invoke<[message: string | null], void>(),
  "window:close-requested": event(),
  "window:confirm-close": invoke<[], void>(),
  "window:toggle-fullscreen": invoke<[], void>(),
  "window:run": invoke<[MenuAction], void>(),            // a menu action; reload and dev tools are refused when packaged
  "window:get-state": invoke<[], WindowFrameState>(),
  "window:state-changed": event<WindowFrameState>(),
  "log:write": invoke<[level: "info" | "warn" | "error", message: string], void>({ widget: true }),  // max 2 000 chars, 20/min
  "links:open": invoke<[LinkKey], void>(),
  "app:get-launch-options": invoke<[], LaunchInfo>(),
  "app:set-launch-options": invoke<[LaunchOptions], void>(),   // applies on the next start
} as const;

// Pure: builds the native menu template from the command table and the renderer's MenuContext.
// Imports electron types only, so tests can load it. menu.ts turns the result into a real Menu.
import type { MenuItemConstructorOptions } from "electron";
import { COMMAND_ID, type CommandSpec, type MenuContext } from "../shared/commands";
import type { LinkKey } from "../shared/brand";
import { ACCELERATOR, buildMenuModel, type MenuAction, type MenuEntry, type MenuGroupId } from "../shared/menuModel";
import { IpcArgError } from "./ipc/validate";

export { ACCELERATOR, NAMED_ACCELERATOR, menuAccelerator } from "../shared/menuModel";

export const MAX_APPS = 20;
export const MAX_APP_COMMANDS = 30;
export const MAX_LABEL = 60;
const APP_ID = /^[a-z][a-z0-9-]{0,31}$/;
const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const label = (x: unknown): string | null =>
  typeof x === "string" && x.trim() !== "" && x.length <= MAX_LABEL && !/[\u0000-\u001f\u007f]/.test(x) ? x : null;

function command(raw: unknown): CommandSpec | null {
  if (!isRecord(raw)) return null;
  const { id, group } = raw;
  const text = label(raw.label);
  if (typeof id !== "string" || !COMMAND_ID.test(id) || id.length > 64 || !text || label(group) === null) return null;
  const out: { -readonly [K in keyof CommandSpec]: CommandSpec[K] } = { id, label: text, group: group as string };
  if (typeof raw.accelerator === "string" && ACCELERATOR.test(raw.accelerator)) out.accelerator = raw.accelerator;
  if (Array.isArray(raw.keys)) {
    const keys = raw.keys.filter((k): k is string => typeof k === "string" && k.length > 0 && k.length <= 24).slice(0, 4);
    if (keys.length) out.keys = keys;
  }
  if (raw.menu === false) out.menu = false;
  return out;
}

/**
 * Validates the renderer's menu:set-context. Malformed structure throws; individual bad items are dropped
 * and counts are capped, so a confused renderer can shrink the menu but never put odd text or keys into it.
 */
export function sanitizeMenuContext(raw: unknown, at = "#1"): MenuContext {
  if (!isRecord(raw) || !Array.isArray(raw.apps)) throw new IpcArgError(at, "a menu context");
  const apps: MenuContext["apps"] = [];
  for (const a of raw.apps.slice(0, MAX_APPS)) {
    if (!isRecord(a) || typeof a.id !== "string" || !APP_ID.test(a.id)) continue;
    const name = label(a.name);
    if (name) apps.push({ id: a.id, name });
  }
  let app: MenuContext["app"] = null;
  if (raw.app !== null && raw.app !== undefined) {
    if (!isRecord(raw.app) || !Array.isArray(raw.app.commands)) throw new IpcArgError(at, "a menu context");
    const name = label(raw.app.name);
    if (name) {
      const commands = raw.app.commands.slice(0, MAX_APP_COMMANDS).map(command).filter((c): c is CommandSpec => c !== null);
      app = { name, commands };
    }
  }
  return { apps, app };
}

export interface MenuEnv {
  mac: boolean;
  dev: boolean;
  context: MenuContext;
  send(commandId: string): void;
  openLink(key: LinkKey): void;
}

const ROLE: Record<MenuAction, MenuItemConstructorOptions["role"] | null> = {
  undo: "undo", redo: "redo", cut: "cut", copy: "copy", paste: "paste", selectAll: "selectAll",
  reload: "reload", forceReload: "forceReload", toggleDevTools: "toggleDevTools",
  minimize: "minimize", close: "close", quit: "quit", about: "about",
  // No maximize role off Mac, and the native menu is hidden there; Mac gets windowMenu.
  toggleMaximize: null,
};
const MAC_ROLE: Partial<Record<MenuGroupId, "appMenu" | "editMenu" | "windowMenu">> = { app: "appMenu", edit: "editMenu", window: "windowMenu" };

function mapEntry(e: MenuEntry, env: MenuEnv): MenuItemConstructorOptions | null {
  switch (e.kind) {
    case "separator": return { type: "separator" };
    case "link": return { label: e.label, click: () => env.openLink(e.key) };
    case "command": {
      const o: MenuItemConstructorOptions = { label: e.command.label, click: () => env.send(e.command.id) };
      if (e.accel) Object.assign(o, e.accel);
      return o;
    }
    case "action": {
      const role = ROLE[e.action];
      if (!role) return null;
      return { role, label: e.label, ...e.accel };
    }
  }
}

export function buildTemplate(env: MenuEnv): MenuItemConstructorOptions[] {
  return buildMenuModel({ mac: env.mac, dev: env.dev, context: env.context }).map((g): MenuItemConstructorOptions => {
    const macRole = env.mac ? MAC_ROLE[g.id] : undefined;
    if (macRole) return { role: macRole };
    const submenu = g.entries.map((e) => mapEntry(e, env)).filter((o): o is MenuItemConstructorOptions => o !== null);
    return g.id === "help" ? { label: g.label, role: "help", submenu } : { label: g.label, submenu };
  });
}

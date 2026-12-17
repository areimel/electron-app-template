import { Menu, app } from "electron";
import type { MenuContext } from "../shared/commands";
import { emit } from "./ipc/handle";
import { openLink, setAboutPanel } from "./features/links";
import { buildTemplate } from "./menuTemplate";

// The native menu is generated: shell commands from shared/commands.ts, the Go menu and the active app's
// menu from the context the renderer sends with menu:set-context (checked by sanitizeMenuContext in the handler).
let context: MenuContext = { apps: [], app: null };
let built = false;
let afterRebuild: (() => void) | null = null;

/** Called after every rebuild: setApplicationMenu reaches every window, and widget windows must not keep it. */
export function onMenuRebuilt(cb: () => void): void {
  afterRebuild = cb;
}

function rebuild(): void {
  Menu.setApplicationMenu(Menu.buildFromTemplate(buildTemplate({
    mac: process.platform === "darwin",
    dev: !app.isPackaged,
    context,
    send: (id) => emit("menu:command", id),
    openLink,
  })));
  afterRebuild?.();
}

export function buildMenu(): void {
  if (!built) { built = true; setAboutPanel(); }
  rebuild();
}

/** `next` is already sanitised (ipc/app.ts). Skips the rebuild when nothing changed. */
export function setMenuContext(next: MenuContext): void {
  if (JSON.stringify(next) === JSON.stringify(context)) return;
  context = next;
  rebuild();
}

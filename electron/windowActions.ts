// Pure: which method each menu action calls. window:run builds the ActionTarget from the real window.
import { DEV_ACTIONS, type MenuAction } from "../shared/menuModel";

export interface ActionTarget {
  undo(): void; redo(): void; cut(): void; copy(): void; paste(): void; selectAll(): void;
  reload(): void; reloadIgnoringCache(): void; toggleDevTools(): void;
  minimize(): void; isMaximized(): boolean; maximize(): void; unmaximize(): void;
  close(): void; quit(): void; showAbout(): void;
}

/** Runs one menu action. Reload and the developer tools are refused in a packaged build. */
export function runAction(a: MenuAction, t: ActionTarget, packaged: boolean): void {
  if (packaged && DEV_ACTIONS.includes(a)) throw new Error("Not available in this build");
  switch (a) {
    case "undo": return t.undo();
    case "redo": return t.redo();
    case "cut": return t.cut();
    case "copy": return t.copy();
    case "paste": return t.paste();
    case "selectAll": return t.selectAll();
    case "reload": return t.reload();
    case "forceReload": return t.reloadIgnoringCache();
    case "toggleDevTools": return t.toggleDevTools();
    case "minimize": return t.minimize();
    case "toggleMaximize": return t.isMaximized() ? t.unmaximize() : t.maximize();
    case "close": return t.close();
    case "quit": return t.quit();
    case "about": return t.showAbout();
  }
}

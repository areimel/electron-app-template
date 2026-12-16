// Pure: the menu structure both the native menu (electron/menuTemplate.ts) and the in-app menu read.
// Keeping it as data means the two menus cannot drift apart.
import { SHELL_COMMANDS, goCommands, toAccelerator, type CommandSpec, type MenuContext } from "./commands";
import { brand, type LinkKey } from "./brand";

export const MENU_ACTIONS = ["undo", "redo", "cut", "copy", "paste", "selectAll", "reload", "forceReload", "toggleDevTools",
  "minimize", "toggleMaximize", "close", "quit", "about"] as const;
export type MenuAction = (typeof MENU_ACTIONS)[number];
export const DEV_ACTIONS: readonly MenuAction[] = ["reload", "forceReload", "toggleDevTools"];

/** Accelerators the renderer may send in `accelerator`: the shape of toAccelerator output for chords. */
export const ACCELERATOR = /^((CmdOrCtrl|Ctrl|Alt|Shift)\+){0,3}([A-Z0-9,./]|F\d{1,2})$/;
/** toAccelerator output for named keys (keys: ["Delete"], [" "], ["ArrowLeft"]), with optional modifiers. */
export const NAMED_ACCELERATOR = /^((CmdOrCtrl|Ctrl|Alt|Shift)\+){0,3}(Space|Left|Right|Up|Down|Delete|Backspace|Enter|Escape|Tab|Home|End|PageUp|PageDown)$/;

export interface MenuAccel { accelerator: string; registerAccelerator: boolean }

/** The accelerator a command shows in the menu, and whether the menu itself should fire on it. */
export function menuAccelerator(c: CommandSpec): MenuAccel | null {
  if (c.accelerator && ACCELERATOR.test(c.accelerator)) return { accelerator: c.accelerator, registerAccelerator: true };
  const key = c.keys?.[0];
  const acc = key ? toAccelerator(key) : undefined;
  // Renderer-handled keys are display only: the page already handles them, so the menu must not fire a second time.
  if (acc && (ACCELERATOR.test(acc) || NAMED_ACCELERATOR.test(acc))) return { accelerator: acc, registerAccelerator: false };
  return null;
}

export type MenuEntry =
  | { kind: "command"; command: CommandSpec; accel?: MenuAccel }
  | { kind: "action"; action: MenuAction; label: string; accel?: MenuAccel }
  | { kind: "link"; key: LinkKey; label: string }
  | { kind: "separator" };
export type MenuGroupId = "app" | "file" | "edit" | "view" | "go" | "active" | "window" | "help";
export interface MenuGroup { id: MenuGroupId; label: string; entries: MenuEntry[] }

const ACTION_INFO: Record<MenuAction, [label: string, accelerator?: string]> = {
  undo: ["Undo", "CmdOrCtrl+Z"],
  redo: ["Redo", "CmdOrCtrl+Shift+Z"],
  cut: ["Cut", "CmdOrCtrl+X"],
  copy: ["Copy", "CmdOrCtrl+C"],
  paste: ["Paste", "CmdOrCtrl+V"],
  selectAll: ["Select all", "CmdOrCtrl+A"],
  reload: ["Reload", "CmdOrCtrl+R"],
  forceReload: ["Force reload", "CmdOrCtrl+Shift+R"],
  toggleDevTools: ["Toggle developer tools", "CmdOrCtrl+Shift+I"],
  minimize: ["Minimize", "CmdOrCtrl+M"],
  toggleMaximize: ["Maximize"],
  close: ["Close window", "CmdOrCtrl+W"],
  quit: ["Quit", "CmdOrCtrl+Q"],
  about: [`About ${brand.name}`],
};

const LINK_ITEMS: ReadonlyArray<[LinkKey, string]> = [["website", "Website"], ["issues", "Report an issue"], ["source", "Source code"]];

const SEP: MenuEntry = { kind: "separator" };
const action = (a: MenuAction): MenuEntry => {
  const [label, accelerator] = ACTION_INFO[a];
  return accelerator
    ? { kind: "action", action: a, label, accel: { accelerator, registerAccelerator: true } }
    : { kind: "action", action: a, label };
};
const command = (command: CommandSpec): MenuEntry => ({ kind: "command", command });
const link = ([key, label]: [LinkKey, string]): MenuEntry => ({ kind: "link", key, label });
/** Entries with a separator between the non-empty sections. */
const sections = (...parts: MenuEntry[][]): MenuEntry[] =>
  parts.filter((p) => p.length).flatMap((p, i) => (i ? [SEP, ...p] : p));

export function buildMenuModel(env: { mac: boolean; dev: boolean; context: MenuContext }): MenuGroup[] {
  const { mac, dev, context } = env;
  const shell = (g: string): MenuEntry[] => SHELL_COMMANDS.filter((c) => c.group === g).map(command);

  const groups: MenuGroup[] = [];
  if (mac) groups.push({ id: "app", label: brand.name, entries: [action("about"), SEP, action("quit")] });
  groups.push(
    { id: "file", label: "File", entries: sections(shell("File"), [action(mac ? "close" : "quit")]) },
    { id: "edit", label: "Edit", entries: sections(
      [action("undo"), action("redo")], [action("cut"), action("copy"), action("paste")], [action("selectAll")]) },
    { id: "view", label: "View", entries: sections(shell("View"), dev ? DEV_ACTIONS.map(action) : []) },
    { id: "go", label: "Go", entries: sections(shell("Go"), goCommands(context.apps).map(command)) },
  );
  if (context.app) groups.push({ id: "active", label: context.app.name, entries: context.app.commands.map(command) });
  groups.push(
    { id: "window", label: "Window", entries: [action("minimize"), action("toggleMaximize"), action("close")] },
    { id: "help", label: "Help", entries: sections(
      shell("Help"), LINK_ITEMS.map(link), mac ? [] : [action("about")]) },
  );

  // Menu-hidden commands go; a repeated accelerator stays on its first entry only (group order).
  const used = new Set<string>();
  return groups.map((g) => ({
    ...g,
    entries: g.entries.filter((e) => e.kind !== "command" || e.command.menu !== false).map((e): MenuEntry => {
      if (e.kind === "separator" || e.kind === "link") return e;
      const accel = e.kind === "command" ? menuAccelerator(e.command) : e.accel ?? null;
      if (!accel) return e.kind === "action" ? { kind: "action", action: e.action, label: e.label } : { kind: "command", command: e.command };
      if (used.has(accel.accelerator)) return e.kind === "action" ? { kind: "action", action: e.action, label: e.label } : { kind: "command", command: e.command };
      used.add(accel.accelerator);
      return { ...e, accel };
    }),
  }));
}

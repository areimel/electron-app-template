import { describe, expect, it, vi } from "vitest";
import type { CommandSpec, MenuContext } from "../shared/commands";
import { buildMenuModel } from "../shared/menuModel";
import type { MenuItem } from "../renderer/components/common/menuNav";
import { toMenuItems, type AppMenuDeps } from "../renderer/shell/appMenuModel";

const apps = [{ id: "notes", name: "Notes" }, { id: "tasks", name: "Tasks" }];
const newNote: CommandSpec = { id: "notes.new", label: "New note", group: "Notes", keys: ["n"] };
const ctx: MenuContext = { apps, app: { name: "Notes", commands: [newNote] } };

function deps(over: Partial<AppMenuDeps> = {}): AppMenuDeps {
  return { mac: false, hasHandler: () => true, run: vi.fn(), runAction: vi.fn(), openLink: vi.fn(), ...over };
}
const items = (d = deps(), context = ctx) => toMenuItems(buildMenuModel({ mac: d.mac, dev: false, context }), d);
const sub = (list: MenuItem[], id: string) => {
  const s = list.find((i) => i.kind === "submenu" && i.id === id);
  if (!s || s.kind !== "submenu") throw new Error(`no submenu ${id}`);
  return s.items;
};
const row = (list: MenuItem[], id: string) => {
  const r = list.find((i) => i.kind === "item" && i.id === id);
  if (!r || r.kind !== "item") throw new Error(`no item ${id}`);
  return r;
};

describe("toMenuItems", () => {
  it("makes one submenu per group in order", () => {
    expect(items().map((i) => (i.kind === "submenu" ? i.id : i.kind))).toEqual(["file", "edit", "view", "go", "active", "window", "help"]);
  });
  it("drops empty groups", () => {
    const out = toMenuItems([{ id: "go", label: "Go", entries: [] }, { id: "file", label: "File", entries: [{ kind: "action", action: "quit", label: "Quit" }] }], deps());
    expect(out.map((i) => i.kind === "submenu" && i.id)).toEqual(["file"]);
  });
  it("disables commands without a handler", () => {
    const d = deps({ hasHandler: (id) => id !== "notes.new" });
    const list = items(d);
    expect(row(sub(list, "active"), "notes.new").disabled).toBe(true);
    expect(row(sub(list, "file"), "shell.settings").disabled).toBeFalsy();
  });
  it("shows the command's own key, formatted", () => {
    const list = items();
    expect(row(sub(list, "help"), "shell.shortcuts").shortcut).toBe("?");
    expect(row(sub(list, "go"), "go.notes").shortcut).toBe("Ctrl+1");
  });
  it("runs commands through run", () => {
    const d = deps();
    row(sub(items(d), "go"), "go.notes").onSelect();
    expect(d.run).toHaveBeenCalledWith("go.notes");
  });
  it("runs actions through runAction", () => {
    const d = deps();
    const paste = row(sub(items(d), "edit"), "action:paste");
    expect(paste.shortcut).toBe("Ctrl+V");
    paste.onSelect();
    expect(d.runAction).toHaveBeenCalledWith("paste");
  });
  it("runs links through openLink", () => {
    const d = deps();
    row(sub(items(d), "help"), "link:website").onSelect();
    expect(d.openLink).toHaveBeenCalledWith("website");
  });
  it("drops stray separators", () => {
    const sep = { kind: "separator" } as const;
    const a = { kind: "action", action: "quit", label: "Quit" } as const;
    const out = toMenuItems([{ id: "file", label: "File", entries: [sep, a, sep, sep, a, sep] }], deps());
    const kinds = sub(out, "file").map((i) => i.kind);
    expect(kinds).toEqual(["item", "separator", "item"]);
  });
});

import { describe, expect, it } from "vitest";
import type { CommandSpec, MenuContext } from "../shared/commands";
import { DEV_ACTIONS, buildMenuModel, type MenuEntry } from "../shared/menuModel";

const apps = [{ id: "notes", name: "Notes" }, { id: "tasks", name: "Tasks" }];
const cmd = (over: Partial<CommandSpec> = {}): CommandSpec => ({ id: "notes.new", label: "New note", group: "Notes", ...over });
const ctx: MenuContext = { apps, app: { name: "Notes", commands: [cmd()] } };
const model = (o: { mac?: boolean; dev?: boolean; context?: MenuContext } = {}) =>
  buildMenuModel({ mac: !!o.mac, dev: !!o.dev, context: o.context ?? ctx });
const group = (id: string, o = {}) => model(o).find((g) => g.id === id)!;
const actions = (es: MenuEntry[]) => es.flatMap((e) => (e.kind === "action" ? [e.action] : []));

describe("buildMenuModel", () => {
  it("orders the groups", () => {
    expect(model().map((g) => g.id)).toEqual(["file", "edit", "view", "go", "active", "window", "help"]);
    expect(model({ mac: true })[0].id).toBe("app");
    expect(model({ context: { apps, app: null } }).some((g) => g.id === "active")).toBe(false);
  });
  it("ends File with quit off Mac and close on Mac", () => {
    expect(actions(group("file").entries)).toEqual(["quit"]);
    expect(actions(group("file", { mac: true }).entries)).toEqual(["close"]);
  });
  it("adds dev actions to View only in dev", () => {
    expect(actions(group("view").entries)).toEqual([]);
    expect(actions(group("view", { dev: true }).entries)).toEqual([...DEV_ACTIONS]);
  });
  it("gives edit actions their accelerators", () => {
    const paste = group("edit").entries.find((e) => e.kind === "action" && e.action === "paste");
    expect(paste).toMatchObject({ accel: { accelerator: "CmdOrCtrl+V", registerAccelerator: true } });
  });
  it("drops a repeated accelerator in both", () => {
    const m = model({ context: { apps, app: { name: "N", commands: [cmd({ accelerator: "CmdOrCtrl+K" })] } } });
    const find = (id: string) => m.flatMap((g) => g.entries).find((e) => e.kind === "command" && e.command.id === id);
    expect(find("notes.new")).not.toHaveProperty("accel");
    expect(find("shell.palette")).toMatchObject({ accel: { accelerator: "CmdOrCtrl+K" } });
  });
  it("skips menu: false commands", () => {
    const m = model({ context: { apps, app: { name: "N", commands: [cmd({ id: "notes.hid", menu: false }), cmd()] } } });
    expect(group("active", { context: { apps, app: { name: "N", commands: [cmd({ id: "notes.hid", menu: false }), cmd()] } } }).entries).toHaveLength(1);
    expect(m.length).toBeGreaterThan(0);
  });
  it("puts About in Help off Mac and in the app group on Mac", () => {
    expect(actions(group("help").entries)).toEqual(["about"]);
    expect(actions(group("help", { mac: true }).entries)).toEqual([]);
    expect(actions(group("app", { mac: true }).entries)).toEqual(["about", "quit"]);
  });
  it("builds Go from the registry with CmdOrCtrl+1..9", () => {
    const go = group("go").entries.filter((e) => e.kind === "command" && e.command.id.startsWith("go.notes") || e.kind === "command" && e.command.id === "go.tasks");
    expect(go.map((e) => e.kind === "command" && e.accel?.accelerator)).toEqual(["CmdOrCtrl+1", "CmdOrCtrl+2"]);
  });
});

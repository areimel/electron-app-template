import { describe, expect, it, vi } from "vitest";
import { runAction, type ActionTarget } from "../../electron/windowActions";

function target(maximized = false): ActionTarget {
  return {
    undo: vi.fn(), redo: vi.fn(), cut: vi.fn(), copy: vi.fn(), paste: vi.fn(), selectAll: vi.fn(),
    reload: vi.fn(), reloadIgnoringCache: vi.fn(), toggleDevTools: vi.fn(), minimize: vi.fn(),
    isMaximized: vi.fn(() => maximized), maximize: vi.fn(), unmaximize: vi.fn(),
    close: vi.fn(), quit: vi.fn(), showAbout: vi.fn(),
  };
}

describe("runAction", () => {
  it("paste calls paste", () => {
    const t = target();
    runAction("paste", t, true);
    expect(t.paste).toHaveBeenCalledOnce();
  });

  it("toggleMaximize unmaximizes a maximized window and maximizes otherwise", () => {
    const a = target(true);
    runAction("toggleMaximize", a, true);
    expect(a.unmaximize).toHaveBeenCalledOnce();
    expect(a.maximize).not.toHaveBeenCalled();
    const b = target(false);
    runAction("toggleMaximize", b, true);
    expect(b.maximize).toHaveBeenCalledOnce();
    expect(b.unmaximize).not.toHaveBeenCalled();
  });

  it("close calls close (the guarded path)", () => {
    const t = target();
    runAction("close", t, true);
    expect(t.close).toHaveBeenCalledOnce();
    expect(t.quit).not.toHaveBeenCalled();
  });

  it("refuses dev actions when packaged", () => {
    const t = target();
    expect(() => runAction("reload", t, true)).toThrow("Not available in this build");
    expect(() => runAction("forceReload", t, true)).toThrow("Not available in this build");
    expect(() => runAction("toggleDevTools", t, true)).toThrow("Not available in this build");
    expect(t.reload).not.toHaveBeenCalled();
  });

  it("allows dev actions in dev", () => {
    const t = target();
    runAction("reload", t, false);
    runAction("forceReload", t, false);
    runAction("toggleDevTools", t, false);
    expect(t.reload).toHaveBeenCalledOnce();
    expect(t.reloadIgnoringCache).toHaveBeenCalledOnce();
    expect(t.toggleDevTools).toHaveBeenCalledOnce();
  });

  it("maps the remaining actions to their methods", () => {
    const t = target();
    for (const a of ["undo", "redo", "cut", "copy", "selectAll", "minimize", "quit", "about"] as const) runAction(a, t, true);
    for (const m of ["undo", "redo", "cut", "copy", "selectAll", "minimize", "quit", "showAbout"] as const) expect(t[m]).toHaveBeenCalledOnce();
  });
});

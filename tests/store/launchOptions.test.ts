import { describe, expect, it } from "vitest";
import { X11_RELAUNCH_EXIT, healLaunchOptions, needsX11Relaunch } from "../../electron/store/launchOptionsShape";

describe("healLaunchOptions", () => {
  it("reads the stored envelope and a bare object", () => {
    expect(healLaunchOptions({ version: 1, linuxX11: true })).toEqual({ linuxX11: true });
    expect(healLaunchOptions({ linuxX11: true })).toEqual({ linuxX11: true });
  });
  it("gives defaults for anything else", () => {
    for (const bad of [undefined, null, "x", [], { linuxX11: "yes" }, { version: 2, linuxX11: true }]) {
      expect(healLaunchOptions(bad), JSON.stringify(bad)).toEqual({ linuxX11: false });
    }
  });
});

describe("needsX11Relaunch", () => {
  const base = { platform: "linux" as const, linuxX11: true, ozone: "" };
  it("relaunches on Linux when X11 is on and the flag is missing", () => {
    expect(needsX11Relaunch(base)).toBe(true);
    expect(needsX11Relaunch({ ...base, ozone: "wayland" })).toBe(true);
  });
  it("does not relaunch once the flag is there, when X11 is off, or off Linux", () => {
    expect(needsX11Relaunch({ ...base, ozone: "x11" })).toBe(false);
    expect(needsX11Relaunch({ ...base, linuxX11: false })).toBe(false);
    expect(needsX11Relaunch({ ...base, platform: "darwin" })).toBe(false);
  });
  it("uses an exit code the dev script can recognise", () => {
    expect(X11_RELAUNCH_EXIT).toBe(75);
  });
});

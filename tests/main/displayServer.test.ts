import { describe, expect, it } from "vitest";
import { displayServer } from "../../electron/features/displayServerCore";

const linux = (env: Record<string, string | undefined>, ozone = "") => displayServer({ platform: "linux", env, ozone });

describe("displayServer", () => {
  it("is other off Linux", () => {
    expect(displayServer({ platform: "darwin", env: { WAYLAND_DISPLAY: "wayland-0" }, ozone: "" })).toBe("other");
    expect(displayServer({ platform: "win32", env: {}, ozone: "" })).toBe("other");
  });
  it("follows an explicit ozone platform", () => {
    expect(linux({ WAYLAND_DISPLAY: "wayland-0" }, "x11")).toBe("x11");
    expect(linux({}, "wayland")).toBe("wayland");
  });
  it("defaults to Wayland in a Wayland session, as Electron does", () => {
    expect(linux({ WAYLAND_DISPLAY: "wayland-0" })).toBe("wayland");
    expect(linux({ XDG_SESSION_TYPE: "wayland" })).toBe("wayland");
  });
  it("is X11 otherwise", () => {
    expect(linux({ DISPLAY: ":0", XDG_SESSION_TYPE: "x11" })).toBe("x11");
    expect(linux({})).toBe("x11");
    expect(linux({ WAYLAND_DISPLAY: "" })).toBe("x11");
  });
});

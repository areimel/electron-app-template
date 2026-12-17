import { describe, expect, it } from "vitest";
import { x11Hint } from "../../renderer/settings/x11Model";

describe("x11Hint", () => {
  it("says a restart is needed when X11 is chosen but not yet running", () => {
    expect(x11Hint({ linuxX11: true, displayServer: "wayland" })).toMatch(/Restart the app to switch to X11\.$/);
  });
  it("says nothing extra when the choice is in force", () => {
    expect(x11Hint({ linuxX11: true, displayServer: "x11" })).not.toMatch(/Restart|now/);
    expect(x11Hint({ linuxX11: false, displayServer: "wayland" })).not.toMatch(/Restart|now/);
  });
  it("says the app goes back to Wayland next time when X11 is turned off", () => {
    expect(x11Hint({ linuxX11: false, displayServer: "x11" })).toMatch(/back to Wayland/);
  });
});

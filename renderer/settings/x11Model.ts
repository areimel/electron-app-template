import type { LaunchInfo } from "../../shared/ipc/app";

const BASE = "Lets the window stay on top. Applies the next time the app starts. Native Wayland is sharper on scaled displays.";

/** The X11 switch's hint: what it does, and whether a restart is still needed for the saved choice. */
export function x11Hint(info: LaunchInfo): string {
  if (info.linuxX11 && info.displayServer !== "x11") return `${BASE} Restart the app to switch to X11.`;
  if (!info.linuxX11 && info.displayServer === "x11") return `${BASE} The app is running under X11 now; it goes back to Wayland at the next start, if your desktop uses it.`;
  return BASE;
}

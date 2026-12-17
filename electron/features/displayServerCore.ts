// Pure: which display server the app's window is on. Keep on top needs it: Wayland gives an app no way to
// raise itself above other windows, so the pin is offered only off Wayland.
import type { DisplayServer } from "../../shared/ipc/app";

export type { DisplayServer };

/** `ozone` is the --ozone-platform switch value ("" when unset). Unset, Electron picks Wayland in a Wayland session. */
export function displayServer(i: { platform: NodeJS.Platform; env: Record<string, string | undefined>; ozone: string }): DisplayServer {
  if (i.platform !== "linux") return "other";
  if (i.ozone === "x11" || i.ozone === "wayland") return i.ozone;
  return i.env.WAYLAND_DISPLAY || i.env.XDG_SESSION_TYPE === "wayland" ? "wayland" : "x11";
}

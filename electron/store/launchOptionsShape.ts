// Pure: launch-options.json (always JSON, read before app ready) and the X11 relaunch decision.
import type { LaunchOptions } from "../../shared/ipc/app";

export const LAUNCH_OPTIONS_VERSION = 1;
/** Exit code that asks scripts/dev.mjs to start Electron again with --ozone-platform=x11. */
export const X11_RELAUNCH_EXIT = 75;

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);

/** `{version, linuxX11}` or a bare object; anything else, or a newer version, gives the defaults. */
export function healLaunchOptions(raw: unknown): LaunchOptions {
  const defaults: LaunchOptions = { linuxX11: false };
  if (!isObject(raw)) return defaults;
  if ("version" in raw && (typeof raw.version !== "number" || raw.version > LAUNCH_OPTIONS_VERSION)) return defaults;
  return { linuxX11: typeof raw.linuxX11 === "boolean" ? raw.linuxX11 : false };
}

/**
 * True when the app must start again with --ozone-platform=x11. Chromium picks the display platform before
 * the main script runs, so app.commandLine.appendSwitch is too late (the GPU process crashes): the flag has
 * to be on the real command line.
 */
export function needsX11Relaunch(i: { platform: NodeJS.Platform; linuxX11: boolean; ozone: string }): boolean {
  return i.platform === "linux" && i.linuxX11 && i.ozone !== "x11";
}

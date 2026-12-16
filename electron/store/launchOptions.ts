import { readJson, writeJson } from "./jsonStore";
import { LAUNCH_OPTIONS_VERSION, healLaunchOptions } from "./launchOptionsShape";
import type { LaunchOptions } from "../../shared/ipc/app";

const FILE = "launch-options.json";

/** Safe before app ready: userData is known by then. A bad file reads as the defaults. */
export function readLaunchOptions(): LaunchOptions {
  return readJson(FILE, healLaunchOptions);
}

export function writeLaunchOptions(o: LaunchOptions): void {
  if (!writeJson(FILE, { version: LAUNCH_OPTIONS_VERSION, ...o })) throw new Error("Could not save the launch options");
}

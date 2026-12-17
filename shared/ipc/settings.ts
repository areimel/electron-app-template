import type { Settings } from "../settings";
import { event, invoke } from "./define";

export const settingsIpc = {
  "settings:get": invoke<[], Settings>({ widget: true }),
  "settings:set": invoke<[patch: unknown], Settings>(),
  "settings:changed": event<Settings>({ widget: true }),
} as const;

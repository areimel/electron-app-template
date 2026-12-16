import { readJson, writeJson } from "./jsonStore";
import { log } from "../features/logger";
import { healWidgetsFile, type WidgetsFile } from "../../shared/widgets";

const FILE = "widgets.json";

/** Always JSON, whichever store backend is in use. A bad or missing file reads as the defaults. */
export function loadWidgetsFile(): WidgetsFile {
  return readJson(FILE, healWidgetsFile);
}

/** False (and a warning in the log) when the write failed; never throws. */
export function saveWidgetsFile(f: WidgetsFile): boolean {
  try {
    if (writeJson(FILE, f)) return true;
    log.warn("widgets", "Could not save widgets.json");
  } catch (e) {
    log.warn("widgets", "Could not save widgets.json", e);
  }
  return false;
}

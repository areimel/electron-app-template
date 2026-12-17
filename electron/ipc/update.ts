import { cancelDownload, checkForUpdate, getUpdateState, install, restart, skip, startDownload } from "../features/update";
import { handle } from "./handle";
import { v } from "./validate";

// No channel takes an argument: the release, its URLs and the file all live in main.
export function register(): void {
  handle("update:state", v.none, () => getUpdateState());
  handle("update:check", v.none, () => checkForUpdate({ manual: true }));
  handle("update:download", v.none, () => { void startDownload(); });   // progress arrives in update:changed
  handle("update:cancel", v.none, () => { cancelDownload(); });
  handle("update:install", v.none, () => { void install(); });          // the password prompt can take a while
  handle("update:restart", v.none, () => { restart(); });
  handle("update:skip", v.none, () => { skip(); });
}

import type { UpdateState } from "../../shared/ipc/update";
import { formatBytes } from "../utils/format";

/** What a button in the update dialog does. The dialog maps each id to a call; this file only decides which ones show. */
export type UpdateActionId = "download" | "cancel" | "install" | "restart" | "openPage" | "skip" | "later";
export interface UpdateAction { id: UpdateActionId; label: string }

const POST_AVAILABLE = ["downloading", "verifying", "ready", "installing", "installed"];

/** A byte count for people: "42 MB", not "42.0 MB". */
export function bytesText(n: number): string { return formatBytes(n).replace(".0 ", " "); }

export function progressPercent(p: UpdateState["progress"]): number | null {
  if (!p || !p.total || p.total <= 0) return null;
  return Math.max(0, Math.min(100, Math.round((p.received / p.total) * 100)));
}

export function progressText(p: UpdateState["progress"]): string {
  if (!p) return "";
  return p.total && p.total > 0 ? `${bytesText(p.received)} of ${bytesText(p.total)}` : bytesText(p.received);
}

export interface BadgeModel { version: string; label: string; title: string }

/** The title bar chip: null when there is nothing to say. A skipped release stays hidden until it is being installed. */
export function badgeModel(s: UpdateState | null): BadgeModel | null {
  if (!s?.release) return null;
  const past = POST_AVAILABLE.includes(s.phase);
  if (s.skipped && !past) return null;
  const v = s.release.version;
  const pct = progressPercent(s.progress);
  switch (s.phase) {
    case "downloading": return { version: v, label: pct === null ? "Downloading" : `Downloading ${pct}%`, title: `Downloading version ${v}` };
    case "verifying": return { version: v, label: "Verifying", title: `Verifying version ${v}` };
    case "ready": return { version: v, label: "Ready to install", title: `Version ${v} is downloaded` };
    case "installing": return { version: v, label: "Installing", title: `Installing version ${v}` };
    case "installed": return { version: v, label: "Restart to update", title: `Version ${v} is installed. Restart to finish` };
    default: return { version: v, label: "available", title: `Version ${v} is available` };
  }
}

export interface DialogModel {
  heading: string;
  /** "You have 0.1.0" */
  current: string;
  showNotes: boolean;
  lines: string[];
  /** Download progress bar: `percent` null means indeterminate. */
  progress: { percent: number | null; text: string } | null;
  indeterminate: boolean;
  /** The terminal command block is always visible (method command) or behind a disclosure (method auto). */
  command: "none" | "shown" | "disclosure";
  primary: UpdateAction | null;
  secondary: UpdateAction[];     // beside the primary: Cancel, Open the download page
  footer: UpdateAction[];        // quiet: Skip this version, Later
  error: string | null;
}

export function dialogModel(s: UpdateState): DialogModel {
  const v = s.release?.version ?? "";
  const m: DialogModel = {
    heading: s.release ? `Version ${v} is available` : "No update available",
    current: `You have ${s.currentVersion}`,
    showNotes: !!s.release?.notes.trim(),
    lines: [], progress: null, indeterminate: false, command: "none",
    primary: null, secondary: [], footer: [{ id: "later", label: "Later" }], error: s.error,
  };
  const skip: UpdateAction = { id: "skip", label: "Skip this version" };
  const openPage: UpdateAction = { id: "openPage", label: "Open the download page" };
  switch (s.phase) {
    case "downloading":
      m.lines = ["Downloading the update."];
      m.progress = { percent: progressPercent(s.progress), text: progressText(s.progress) };
      m.secondary = [{ id: "cancel", label: "Cancel" }];
      m.footer = [];
      return m;
    case "verifying":
      m.lines = ["Verifying the download."]; m.indeterminate = true; m.footer = [];
      return m;
    case "ready":
      m.lines = ["The download is verified. Your system will ask for your password to install it."];
      m.primary = { id: "install", label: "Install" };
      return m;
    case "installing":
      m.lines = ["Installing the update. Keep the app open."]; m.indeterminate = true; m.footer = [];
      return m;
    case "installed":
      m.heading = `Version ${v} is installed`;
      m.lines = ["Restart the app to finish the update."];
      m.primary = { id: "restart", label: "Restart to finish" };
      return m;
    default:
      break;
  }
  if (!s.release) return m;
  m.footer = [skip, ...m.footer];
  if (s.method === "auto") {
    m.primary = { id: "download", label: s.error ? "Try again" : "Download and install" };
    m.command = "disclosure";
  } else if (s.method === "command") {
    if (s.methodReason) m.lines = [s.methodReason];
    m.command = "shown";
    m.secondary = [openPage];
  } else {
    if (s.methodReason) m.lines = [s.methodReason];
    m.primary = openPage;
  }
  return m;
}

/** "2 hours ago" for a past time; "just now" under a minute. */
export function relativeTime(then: number, now: number): string {
  const min = Math.floor(Math.max(0, now - then) / 60_000);
  if (min < 1) return "just now";
  const unit = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"} ago`;
  if (min < 60) return unit(min, "minute");
  if (min < 1440) return unit(Math.floor(min / 60), "hour");
  return unit(Math.floor(min / 1440), "day");
}

/** The status line in Settings > About. */
export function aboutStatus(s: UpdateState | null, now: number): string {
  if (!s) return "Not available";
  const v = s.release?.version ?? "";
  switch (s.phase) {
    case "checking": return "Checking for updates";
    case "downloading": return `Downloading version ${v}`;
    case "verifying": return `Verifying version ${v}`;
    case "ready": return `Version ${v} is downloaded and ready to install`;
    case "installing": return `Installing version ${v}`;
    case "installed": return `Version ${v} is installed. Restart to finish`;
    default: break;
  }
  if (s.release) return s.skipped ? `Version ${v} is available (skipped)` : `Version ${v} is available`;
  if (s.error) return `Could not check for updates. ${s.error}`;
  if (s.checkedAt !== null) return `Up to date, checked ${relativeTime(s.checkedAt, now)}`;
  return "Not checked yet";
}

/** True while a check or an install step is running, so the Check button waits. */
export function updateBusy(s: UpdateState | null): boolean {
  return !!s && s.phase !== "idle" && s.phase !== "available";
}

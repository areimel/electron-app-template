// In-app updates. Main asks GitHub for the latest release, tells the page, and on a packaged Linux x64 .deb
// install can download (updateDownload.ts verifies it), then install through pkexec + apt-get. The page sends
// no argument to any of this: the release, its URLs and the file never leave main. Every release fact comes
// from shared/brand.ts. To cut the feature out, delete the update* files and their index lines.
import { app } from "electron";
import { spawn } from "node:child_process";
import { accessSync, constants, mkdtempSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { brand } from "../../shared/brand";
import type { UpdateState } from "../../shared/ipc/update";
import { isSuperseded } from "../../shared/superseded";
import { emit } from "../ipc/handle";
import { readJson, removeJson, writeJson } from "../store/jsonStore";
import { getSettings, onSettingsChanged, updateSettings } from "../store/settings";
import { log } from "./logger";
import { fetchJson } from "./net";
import { notify } from "./notifications";
import { showWindow } from "../window";
import { downloadRelease, removeDownloadDir, sha256OfFile, type DownloadJob } from "./updateDownload";
import { DOWNLOAD_MESSAGES, DownloadError } from "./updateDownloadCore";
import * as M from "./updateModel";

const CACHE_FILE = "update-cache.json";
const PKEXEC = "/usr/bin/pkexec";
const APT_GET = "/usr/bin/apt-get";
const FACTS: M.ReleaseFacts = { repo: brand.repo, packageName: brand.packageName };
const LATEST_URL = `https://api.github.com/repos/${brand.repo}/releases/latest`;
/** Only these variables reach pkexec: enough for the desktop's password prompt, nothing else. */
const ENV_KEYS = ["DISPLAY", "WAYLAND_DISPLAY", "XAUTHORITY", "XDG_RUNTIME_DIR", "DBUS_SESSION_BUS_ADDRESS", "XDG_SESSION_TYPE"] as const;

let core: M.Core = M.initialCore();
let generation = 0;                  // bumped by a data reset and by shutdown: older async work must not touch state
let flight: Promise<void> | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
let job: DownloadJob | null = null;
let downloadDir: string | null = null;
let filePath: string | null = null;  // the verified .deb, set only in phase "ready"
let fileSha: string | null = null;   // the sha256 it was verified against; install() checks the file again
let relaunchAt: number | null = null;
let lastProgressPush = 0;

const executable = (p: string): boolean => {
  try { accessSync(p, constants.X_OK); return true; } catch { return false; }
};

/** The dev stand-in feed: a JSON file holding a "latest release" payload. Ignored in a packaged app. */
const devFeed = (): string | null => (!app.isPackaged && process.env.APP_UPDATE_FEED ? process.env.APP_UPDATE_FEED : null);

function method(): { method: UpdateState["method"]; reason: string | null } {
  return M.installMethod({
    platform: process.platform, arch: process.arch, packaged: app.isPackaged,
    hasPkexec: executable(PKEXEC), hasApt: executable(APT_GET),
    hasAssets: core.release?.debUrl != null && core.release.sumsUrl != null,
  });
}

export function getUpdateState(): UpdateState {
  const m = method();
  return M.toState(core, {
    currentVersion: app.getVersion(), skippedVersion: getSettings().skippedVersion,
    method: m.method, methodReason: m.reason, installCommand: brand.installCommand,
  });
}

function set(next: M.Core): void {
  core = next;
  emit("update:changed", getUpdateState());
}

function cleanDir(): void {
  if (downloadDir) removeDownloadDir(downloadDir);
  downloadDir = null; filePath = null; fileSha = null;
}

// ---- check ----

async function fetchLatest(): Promise<M.Release> {
  const feed = devFeed();
  if (feed) return M.healRelease(JSON.parse(readFileSync(feed, "utf8")), FACTS);
  return fetchJson(LATEST_URL, (raw) => M.healRelease(raw, FACTS));
}

async function runCheck(manual: boolean): Promise<void> {
  const gen = generation;
  const previous = core;
  set(M.checkStarted(core, manual));
  try {
    const latest = await fetchLatest();
    if (gen !== generation) return;
    const found = M.newerOrNull(latest, app.getVersion());
    const now = Date.now();
    // A check must not disturb a download or install that started meanwhile.
    if (M.canCheck(core.phase)) set(M.checkFound(core, found, now)); else core = { ...core, checkedAt: now };
    writeJson(CACHE_FILE, { version: 1, checkedAt: now, release: found });
    if (found && getSettings().skippedVersion !== found.version && M.isFirstSighting(found, previous.release)) {
      notify({ title: `${brand.name} ${found.version} is available`, body: "Open the app to update.", onClick: showWindow });
    }
  } catch (e) {
    if (gen !== generation) return;
    log.warn("update", manual ? "Update check failed" : "Automatic update check failed", e);
    if (M.canCheck(core.phase)) set(M.checkFailed(core, manual, previous));
  }
}

export function checkForUpdate(o: { manual: boolean }): Promise<UpdateState> {
  if (!M.canCheck(core.phase) && core.phase !== "checking") return Promise.resolve(getUpdateState());
  flight ??= runCheck(o.manual).finally(() => { flight = null; });
  return flight.then(getUpdateState);
}

// ---- download ----

export async function startDownload(): Promise<void> {
  const r = core.release;
  if (!r || !r.debUrl || !r.sumsUrl || !M.canDownload(core.phase, method().method)) return;
  const gen = generation;
  let dir: string;
  try {
    dir = mkdtempSync(join(app.getPath("temp"), `${brand.packageName}-update-`));
  } catch (e) {
    log.warn("update", "Could not make a download folder", e);
    set(M.downloadFailed(core));
    return;
  }
  downloadDir = dir;
  lastProgressPush = 0;
  set(M.downloadStarted(core));
  const mine = downloadRelease({
    debUrl: r.debUrl, sumsUrl: r.sumsUrl, fileName: `${brand.packageName}_${r.version}_amd64.deb`, dir,
    onProgress: (received, total) => {
      if (gen !== generation || job !== mine || core.phase !== "downloading") return;
      const now = Date.now();
      if (!M.shouldPushProgress(now, lastProgressPush, received, total)) return;
      lastProgressPush = now;
      set(M.downloadProgress(core, received, total));
    },
    onVerifying: () => { if (gen === generation && job === mine) set(M.downloadVerifying(core)); },
  });
  job = mine;
  try {
    const done = await mine.promise;
    if (gen !== generation || job !== mine) return;
    filePath = done.path; fileSha = done.sha256;
    set(M.downloadReady(core));
  } catch (e) {
    if (gen !== generation || job !== mine) return;
    cleanDir();
    if (isSuperseded(e)) set(M.downloadCancelled(core));
    else { log.warn("update", "Download failed", e); set(M.downloadFailed(core, e instanceof DownloadError ? e.message : undefined)); }
  } finally {
    if (job === mine) job = null;
  }
}

export function cancelDownload(): void {
  if (job && (core.phase === "downloading" || core.phase === "verifying")) job.cancel();
}

// ---- install ----

export async function install(): Promise<void> {
  if (core.phase !== "ready" || !filePath || !fileSha || method().method !== "auto") return;
  const gen = generation;
  const file = filePath;
  const sha = fileSha;
  set(M.installStarted(core));
  // The file sat in a folder this user owns while the dialog was open: hash it again right before it is
  // handed to root. This narrows the swap window to the moment between this check and apt reading the file;
  // it does not close it (that needs a root-owned copy or a signed release; see docs/guides/updates.md).
  const actual = await sha256OfFile(file).catch(() => null);
  if (gen !== generation) return;
  if (actual !== sha) {
    log.warn("update", "The downloaded file changed before the install");
    cleanDir();
    set(M.downloadFailed(core, DOWNLOAD_MESSAGES.mismatch));
    return;
  }
  const env: Record<string, string> = { PATH: "/usr/sbin:/usr/bin:/sbin:/bin", LANG: "C.UTF-8" };
  for (const k of ENV_KEYS) { const v = process.env[k]; if (v) env[k] = v; }
  return new Promise<void>((resolve) => {
    let settled = false;
    const done = (code: number | null): void => {
      if (settled) return;
      settled = true;
      if (gen === generation) {
        if (code === 0) { cleanDir(); set(M.installDone(core)); }
        else { log.warn("update", `Install exited with ${code}`); set(M.installFailed(core, M.installErrorMessage(code))); }
      }
      resolve();
    };
    try {
      const child = spawn(PKEXEC, [APT_GET, "install", "-y", file], { shell: false, stdio: "ignore", env });
      child.once("error", (e) => { log.warn("update", "Could not start the installer", e); done(-1); });
      child.once("exit", (code) => done(code));
    } catch (e) {
      log.warn("update", "Could not start the installer", e);
      done(-1);
    }
  });
}

// ---- restart ----

/** Quits through the close guard; shutdown() then calls relaunchIfRequested(). */
export function restart(): void {
  if (core.phase !== "installed") return;
  relaunchAt = Date.now();
  app.quit();
}

/** Called from main's real shutdown path only, so a quit the close guard held back does not relaunch. */
export function relaunchIfRequested(): void {
  const armed = M.relaunchArmed(relaunchAt, Date.now());
  relaunchAt = null;
  if (armed) app.relaunch();
}

// ---- skip, start, stop, reset ----

export function skip(): void {
  if (core.release) updateSettings({ skippedVersion: core.release.version });
}

export function initUpdates(): void {
  const cached = readJson(CACHE_FILE, (raw) => M.healCache(raw, FACTS));
  core = { ...M.initialCore(), checkedAt: cached.checkedAt };
  const known = M.newerOrNull(cached.release, app.getVersion());
  if (known) core = M.checkFound(core, known, cached.checkedAt ?? Date.now());
  onSettingsChanged(() => emit("update:changed", getUpdateState()));   // `skipped` is derived from settings
  emit("update:changed", getUpdateState());
  const tick = (): void => {
    if (devFeed() || M.shouldAutoCheck(Date.now(), core.checkedAt, getSettings().autoCheckUpdates)) void checkForUpdate({ manual: false });
  };
  tick();
  timer = setInterval(tick, M.CHECK_INTERVAL_MS);
  timer.unref();
}

export function shutdownUpdates(): void {
  generation++;
  if (timer) clearInterval(timer);
  timer = null;
  job?.cancel();
  job = null;
  cleanDir();
}

/** Data reset: forget the cached release and supersede anything running. */
export function clearUpdateCache(): void {
  generation++;
  job?.cancel();
  job = null;
  flight = null;
  cleanDir();
  removeJson(CACHE_FILE);
  set(M.initialCore());
}

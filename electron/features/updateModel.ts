// Pure parts of update.ts (no electron import, so tests can load them). The GitHub payload is untrusted:
// healRelease builds a fresh object from checked fields, and only keeps asset URLs that point at this
// repository's own release downloads.
import { VERSION } from "../../shared/settings";
import type { UpdateMethod, UpdatePhase, UpdateState } from "../../shared/ipc/update";

export const CHECK_INTERVAL_MS = 24 * 60 * 60_000;
export const MAX_NOTES = 4000;
export const PROGRESS_PUSH_MS = 250;   // about four pushes a second
export const RELAUNCH_ARM_MS = 2 * 60_000;
const MAX_URL = 2000;

/** The release as main keeps it. The URLs stay in main: the page only ever gets UpdateRelease. */
export interface Release { version: string; notes: string; publishedAt: number | null; debUrl: string | null; sumsUrl: string | null; size: number | null }
export interface ReleaseFacts { repo: string; packageName: string }

/** "v1.2.3" or "1.2.3" -> "1.2.3"; anything else (pre-release suffixes, short forms) is not a version: null. */
export function parseVersion(tag: unknown): string | null {
  if (typeof tag !== "string") return null;
  const v = tag.startsWith("v") ? tag.slice(1) : tag;
  return VERSION.test(v) ? v : null;
}

/** Negative, zero or positive like a sort comparator. Both must be plain x.y.z. */
export function compareVersions(a: string, b: string): number {
  const x = a.split(".").map(Number);
  const y = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
}

/** True only when both are versions and `candidate` is newer than `current`. */
export function isNewer(candidate: string, current: string): boolean {
  const a = parseVersion(candidate);
  const b = parseVersion(current);
  return a !== null && b !== null && compareVersions(a, b) > 0;
}

/** Plain text for the page: control characters (but not line breaks or tabs) removed, capped. */
export function cleanNotes(x: unknown, max = MAX_NOTES): string {
  if (typeof x !== "string") return "";
  // eslint-disable-next-line no-control-regex
  return x.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u2028\u2029]/g, "").trim().slice(0, max);
}

/** An https URL under `https://github.com/<repo>/releases/download/`, or null. */
function assetUrl(raw: unknown, repo: string): string | null {
  if (typeof raw !== "string" || raw.length > MAX_URL) return null;
  try {
    const u = new URL(raw);
    const ok = u.protocol === "https:" && u.hostname === "github.com" && u.port === "" && u.username === "" && u.password === ""
      && u.pathname.startsWith(`/${repo}/releases/download/`);
    return ok ? u.href : null;
  } catch {
    return null;
  }
}

/** GET /repos/<repo>/releases/latest -> Release. Throws on a pre-release, a draft, or a shape that is not a release. */
export function healRelease(raw: unknown, facts: ReleaseFacts): Release {
  if (typeof raw !== "object" || raw === null) throw new Error("not a release");
  const r = raw as Record<string, unknown>;
  if (r.prerelease === true || r.draft === true) throw new Error("not a final release");
  const version = parseVersion(r.tag_name);
  if (!version) throw new Error("no version");
  const published = typeof r.published_at === "string" ? Date.parse(r.published_at) : NaN;
  const assets = Array.isArray(r.assets) ? r.assets : [];
  const find = (name: string): { url: string | null; size: number | null } => {
    for (const a of assets) {
      if (typeof a !== "object" || a === null) continue;
      const o = a as Record<string, unknown>;
      if (o.name !== name) continue;
      const url = assetUrl(o.browser_download_url, facts.repo);
      if (!url) continue;
      const size = typeof o.size === "number" && Number.isInteger(o.size) && o.size > 0 && o.size <= 2 ** 40 ? o.size : null;
      return { url, size };
    }
    return { url: null, size: null };
  };
  const deb = find(`${facts.packageName}_${version}_amd64.deb`);
  const sums = find("SHA256SUMS");
  return {
    version, notes: cleanNotes(r.body), publishedAt: Number.isFinite(published) ? published : null,
    debUrl: deb.url, sumsUrl: sums.url, size: deb.size,
  };
}

export interface MethodInput {
  platform: string; arch: string; packaged: boolean; hasPkexec: boolean; hasApt: boolean; hasAssets: boolean;
}

/** How this copy can take an update. Only a packaged .deb install on Linux x64 with pkexec and apt-get is "auto". */
export function installMethod(i: MethodInput): { method: UpdateMethod; reason: string | null } {
  if (i.platform !== "linux") return { method: "page", reason: "Updates are installed from the releases page on this system" };
  if (i.arch !== "x64") return { method: "command", reason: "There is no installer file for this processor" };
  if (!i.packaged) return { method: "command", reason: "This copy was not installed from a package" };
  if (!i.hasPkexec || !i.hasApt) return { method: "command", reason: "This computer cannot install packages from the app" };
  if (!i.hasAssets) return { method: "command", reason: "This release has no installer file for this computer" };
  return { method: "auto", reason: null };
}

/** Once every 24 hours; a missing or future timestamp counts as "never checked". */
export function shouldAutoCheck(now: number, checkedAt: number | null, enabled: boolean): boolean {
  if (!enabled) return false;
  if (checkedAt === null || checkedAt > now) return true;
  return now - checkedAt >= CHECK_INTERVAL_MS;
}

export interface CacheFile { version: 1; checkedAt: number | null; release: Release | null }

const int = (x: unknown): number | null => (typeof x === "number" && Number.isInteger(x) && x > 0 && x <= 4_102_444_800_000 ? x : null);

/** update-cache.json: `{ version: 1, checkedAt, release }`. Anything else heals to "nothing cached". */
export function healCache(raw: unknown, facts: ReleaseFacts): CacheFile {
  const empty: CacheFile = { version: 1, checkedAt: null, release: null };
  if (typeof raw !== "object" || raw === null) return empty;
  const r = raw as Record<string, unknown>;
  if (r.version !== 1) return empty;
  let release: Release | null = null;
  const c = r.release;
  if (typeof c === "object" && c !== null) {
    const o = c as Record<string, unknown>;
    const version = parseVersion(o.version);
    if (version) {
      release = {
        version, notes: cleanNotes(o.notes), publishedAt: int(o.publishedAt), size: int(o.size),
        debUrl: assetUrl(o.debUrl, facts.repo), sumsUrl: assetUrl(o.sumsUrl, facts.repo),
      };
    }
  }
  return { version: 1, checkedAt: int(r.checkedAt), release };
}

/** The release to show: only when it is newer than the running version. */
export const newerOrNull = (release: Release | null, current: string): Release | null =>
  release && isNewer(release.version, current) ? release : null;

/** True the first time this version is seen: it differs from the one the cache held before this check. */
export const isFirstSighting = (found: Release, previous: Release | null): boolean => previous?.version !== found.version;

// ---- the state machine: module state in, UpdateState out ----

export interface Core {
  phase: UpdatePhase;
  release: Release | null;
  progress: { received: number; total: number | null } | null;
  error: string | null;
  checkedAt: number | null;
}
export interface StateContext { currentVersion: string; skippedVersion: string | null; method: UpdateMethod; methodReason: string | null; installCommand: string }

export const initialCore = (): Core => ({ phase: "idle", release: null, progress: null, error: null, checkedAt: null });

/** The resting phase for a known release (or none). */
export const restingPhase = (release: Release | null): UpdatePhase => (release ? "available" : "idle");

export function toState(c: Core, x: StateContext): UpdateState {
  return {
    phase: c.phase, currentVersion: x.currentVersion,
    release: c.release ? { version: c.release.version, notes: c.release.notes, publishedAt: c.release.publishedAt, size: c.release.size } : null,
    skipped: c.release !== null && x.skippedVersion === c.release.version,
    progress: c.phase === "downloading" ? c.progress : null,
    error: c.error, checkedAt: c.checkedAt, method: x.method, methodReason: x.methodReason, installCommand: x.installCommand,
  };
}

/** A check may only run while nothing is being downloaded or installed. */
export const canCheck = (p: UpdatePhase): boolean => p === "idle" || p === "available" || p === "checking";
export const canDownload = (p: UpdatePhase, m: UpdateMethod): boolean => p === "available" && m === "auto";

export const checkStarted = (c: Core, manual: boolean): Core => (manual ? { ...c, phase: "checking", error: null } : c);
export const checkFound = (c: Core, release: Release | null, now: number): Core =>
  ({ ...c, phase: restingPhase(release), release, error: null, checkedAt: now, progress: null });
export function checkFailed(c: Core, manual: boolean, previous: Core): Core {
  const phase = restingPhase(previous.release);
  return manual ? { ...c, phase, error: "Could not check for updates" } : { ...c, phase };
}
export const downloadStarted = (c: Core): Core => ({ ...c, phase: "downloading", progress: { received: 0, total: null }, error: null });
export const downloadProgress = (c: Core, received: number, total: number | null): Core => ({ ...c, progress: { received, total } });
export const downloadVerifying = (c: Core): Core => ({ ...c, phase: "verifying", progress: null });
export const downloadReady = (c: Core): Core => ({ ...c, phase: "ready", progress: null });
export const downloadFailed = (c: Core, message = "The download failed. Try again."): Core => ({ ...c, phase: "available", progress: null, error: message });
export const downloadCancelled = (c: Core): Core => ({ ...c, phase: "available", progress: null, error: null });
export const installStarted = (c: Core): Core => ({ ...c, phase: "installing", error: null });
export const installDone = (c: Core): Core => ({ ...c, phase: "installed", error: null });
export const installFailed = (c: Core, message: string): Core => ({ ...c, phase: "ready", error: message });

/** pkexec: 126 = the password prompt was dismissed, 127 = not authorised; any other failure is a failed install. */
export function installErrorMessage(code: number | null): string {
  if (code === 126) return "The install was cancelled";
  if (code === 127) return "Not authorised to install";
  return "The install failed";
}

/** Throttle for progress pushes: true when enough time has passed since the last one (or the download is complete). */
export const shouldPushProgress = (now: number, last: number, received: number, total: number | null): boolean =>
  now - last >= PROGRESS_PUSH_MS || (total !== null && received >= total);

/** A relaunch asked for by restart() stays valid for a while only: a quit that was held back by the close guard and never finished must not relaunch later. */
export const relaunchArmed = (armedAt: number | null, now: number): boolean => armedAt !== null && now >= armedAt && now - armedAt < RELAUNCH_ARM_MS;

import { describe, expect, it } from "vitest";
import * as M from "../../electron/features/updateModel";

const facts = { repo: "me/app", packageName: "my-app" };
const base = "https://github.com/me/app/releases/download/v1.2.0";
const payload = (over: Record<string, unknown> = {}) => ({
  tag_name: "v1.2.0", body: "Notes\r\nline", published_at: "2026-12-01T10:00:00Z", prerelease: false, draft: false,
  assets: [
    { name: "my-app_1.2.0_amd64.deb", browser_download_url: `${base}/my-app_1.2.0_amd64.deb`, size: 5000 },
    { name: "SHA256SUMS", browser_download_url: `${base}/SHA256SUMS`, size: 90 },
  ],
  ...over,
});

describe("versions", () => {
  it("parses x.y.z with an optional v and nothing else", () => {
    expect(M.parseVersion("v1.2.3")).toBe("1.2.3");
    expect(M.parseVersion("1.2.3")).toBe("1.2.3");
    for (const bad of ["1.2", "1.2.3-beta", "vv1.2.3", "latest", "", 3, null]) expect(M.parseVersion(bad)).toBeNull();
  });
  it("compares numerically", () => {
    expect(M.isNewer("1.10.0", "1.9.9")).toBe(true);
    expect(M.isNewer("v2.0.0", "1.99.99")).toBe(true);
    expect(M.isNewer("1.2.3", "1.2.3")).toBe(false);
    expect(M.isNewer("1.2.2", "1.2.3")).toBe(false);
    expect(M.isNewer("junk", "1.0.0")).toBe(false);
    expect(M.compareVersions("0.1.0", "0.1.1")).toBeLessThan(0);
  });
});

describe("healRelease", () => {
  it("builds a release from the payload", () => {
    const r = M.healRelease(payload(), facts);
    expect(r).toMatchObject({ version: "1.2.0", notes: "Notes\nline", size: 5000, debUrl: `${base}/my-app_1.2.0_amd64.deb`, sumsUrl: `${base}/SHA256SUMS` });
    expect(r.publishedAt).toBe(Date.parse("2026-12-01T10:00:00Z"));
  });
  it("refuses pre-releases, drafts and bad shapes", () => {
    for (const raw of [payload({ prerelease: true }), payload({ draft: true }), payload({ tag_name: "nightly" }), null, "x", 3]) {
      expect(() => M.healRelease(raw, facts)).toThrow();
    }
  });
  it("returns null URLs for missing or misnamed assets", () => {
    const r = M.healRelease(payload({ assets: [{ name: "my-app_1.1.0_amd64.deb", browser_download_url: `${base}/x.deb` }] }), facts);
    expect(r.debUrl).toBeNull();
    expect(r.sumsUrl).toBeNull();
    expect(M.healRelease(payload({ assets: "nope" }), facts).debUrl).toBeNull();
  });
  it("drops asset URLs that are not this repository's release downloads", () => {
    for (const url of [
      "http://github.com/me/app/releases/download/v1.2.0/SHA256SUMS", "https://evil.com/me/app/releases/download/v1.2.0/SHA256SUMS",
      "https://github.com/other/app/releases/download/v1.2.0/SHA256SUMS", "https://user:pw@github.com/me/app/releases/download/x/SHA256SUMS", 7,
    ]) {
      const r = M.healRelease(payload({ assets: [{ name: "SHA256SUMS", browser_download_url: url }] }), facts);
      expect(r.sumsUrl, String(url)).toBeNull();
    }
  });
  it("caps notes and strips control characters", () => {
    const r = M.healRelease(payload({ body: `a\u0000b\u001b[31m${"x".repeat(9000)}` }), facts);
    expect(r.notes.length).toBe(M.MAX_NOTES);
    expect(r.notes.startsWith("ab[31m")).toBe(true);
  });
});

describe("installMethod", () => {
  const ok = { platform: "linux", arch: "x64", packaged: true, hasPkexec: true, hasApt: true, hasAssets: true };
  it("is auto only when everything is in place", () => {
    expect(M.installMethod(ok)).toEqual({ method: "auto", reason: null });
  });
  it("falls back to the command on Linux with a reason", () => {
    for (const over of [{ arch: "arm64" }, { packaged: false }, { hasPkexec: false }, { hasApt: false }, { hasAssets: false }]) {
      const m = M.installMethod({ ...ok, ...over });
      expect(m.method).toBe("command");
      expect(m.reason).toMatch(/^[A-Z]/);
    }
    expect(M.installMethod({ ...ok, packaged: false }).reason).toBe("This copy was not installed from a package");
    expect(M.installMethod({ ...ok, hasAssets: false }).reason).toBe("This release has no installer file for this computer");
  });
  it("opens the page elsewhere", () => {
    expect(M.installMethod({ ...ok, platform: "win32" }).method).toBe("page");
    expect(M.installMethod({ ...ok, platform: "darwin" }).method).toBe("page");
  });
});

describe("shouldAutoCheck", () => {
  const now = 10 * M.CHECK_INTERVAL_MS;
  it("checks once per 24 hours and only when enabled", () => {
    expect(M.shouldAutoCheck(now, null, true)).toBe(true);
    expect(M.shouldAutoCheck(now, now - M.CHECK_INTERVAL_MS, true)).toBe(true);
    expect(M.shouldAutoCheck(now, now - M.CHECK_INTERVAL_MS + 1, true)).toBe(false);
    expect(M.shouldAutoCheck(now, now + 5, true)).toBe(true);
    expect(M.shouldAutoCheck(now, null, false)).toBe(false);
  });
});

describe("healCache", () => {
  it("round-trips a good file and heals everything else to empty", () => {
    const release = M.healRelease(payload(), facts);
    expect(M.healCache({ version: 1, checkedAt: 123, release }, facts)).toEqual({ version: 1, checkedAt: 123, release });
    for (const raw of [undefined, null, "x", [], { version: 2, checkedAt: 1, release }, { version: 1 }]) {
      expect(M.healCache(raw, facts)).toEqual({ version: 1, checkedAt: null, release: null });
    }
    expect(M.healCache({ version: 1, checkedAt: -4, release: { version: "oops" } }, facts)).toEqual({ version: 1, checkedAt: null, release: null });
  });
  it("re-checks cached URLs against the repository", () => {
    const c = M.healCache({ version: 1, checkedAt: 1, release: { version: "1.2.0", notes: "", debUrl: "https://evil.com/x.deb", sumsUrl: null } }, facts);
    expect(c.release?.debUrl).toBeNull();
  });
});

describe("state transitions", () => {
  const rel = M.healRelease(payload(), facts);
  const ctx = { currentVersion: "1.0.0", skippedVersion: null, method: "auto" as const, methodReason: null, installCommand: "cmd" };
  it("newerOrNull and isFirstSighting", () => {
    expect(M.newerOrNull(rel, "1.0.0")).toBe(rel);
    expect(M.newerOrNull(rel, "1.2.0")).toBeNull();
    expect(M.newerOrNull(null, "1.0.0")).toBeNull();
    expect(M.isFirstSighting(rel, null)).toBe(true);
    expect(M.isFirstSighting(rel, rel)).toBe(false);
  });
  it("walks check -> download -> install and hides URLs from the page", () => {
    let c = M.initialCore();
    c = M.checkStarted(c, true);
    expect(c.phase).toBe("checking");
    c = M.checkFound(c, rel, 5);
    const s = M.toState(c, { ...ctx, skippedVersion: "1.2.0" });
    expect(s).toMatchObject({ phase: "available", skipped: true, checkedAt: 5, release: { version: "1.2.0", size: 5000 } });
    expect(JSON.stringify(s)).not.toContain("github.com");
    c = M.downloadProgress(M.downloadStarted(c), 10, 100);
    expect(M.toState(c, ctx).progress).toEqual({ received: 10, total: 100 });
    c = M.downloadVerifying(c);
    expect(M.toState(c, ctx)).toMatchObject({ phase: "verifying", progress: null });
    c = M.downloadReady(c);
    expect(c.phase).toBe("ready");
    c = M.installFailed(M.installStarted(c), M.installErrorMessage(126));
    expect(c).toMatchObject({ phase: "ready", error: "The install was cancelled" });
    c = M.installDone(M.installStarted(c));
    expect(c).toMatchObject({ phase: "installed", error: null });
  });
  it("failed downloads return to available with an error, cancel without one", () => {
    const a = M.checkFound(M.initialCore(), rel, 1);
    expect(M.downloadFailed(M.downloadStarted(a))).toMatchObject({ phase: "available", error: expect.any(String), progress: null });
    expect(M.downloadCancelled(M.downloadStarted(a))).toMatchObject({ phase: "available", error: null });
  });
  it("a failed automatic check is silent, a manual one sets the error", () => {
    const before = M.initialCore();
    expect(M.checkFailed(M.checkStarted(before, false), false, before).error).toBeNull();
    const m = M.checkFailed(M.checkStarted(before, true), true, before);
    expect(m).toMatchObject({ phase: "idle", error: "Could not check for updates" });
    const withRel = M.checkFound(before, rel, 1);
    expect(M.checkFailed(M.checkStarted(withRel, true), true, withRel).phase).toBe("available");
  });
  it("guards", () => {
    expect(M.canCheck("downloading")).toBe(false);
    expect(M.canCheck("idle")).toBe(true);
    expect(M.canDownload("available", "auto")).toBe(true);
    expect(M.canDownload("available", "command")).toBe(false);
    expect(M.canDownload("ready", "auto")).toBe(false);
  });
});

describe("misc", () => {
  it("maps pkexec exit codes", () => {
    expect(M.installErrorMessage(126)).toBe("The install was cancelled");
    expect(M.installErrorMessage(127)).toBe("Not authorised to install");
    expect(M.installErrorMessage(100)).toBe("The install failed");
    expect(M.installErrorMessage(null)).toBe("The install failed");
  });
  it("throttles progress to about four a second", () => {
    expect(M.shouldPushProgress(1000, 900, 5, 100)).toBe(false);
    expect(M.shouldPushProgress(1250, 1000, 5, 100)).toBe(true);
    expect(M.shouldPushProgress(1001, 1000, 100, 100)).toBe(true);
  });
  it("a relaunch request expires", () => {
    expect(M.relaunchArmed(null, 5)).toBe(false);
    expect(M.relaunchArmed(1000, 2000)).toBe(true);
    expect(M.relaunchArmed(1000, 1000 + M.RELAUNCH_ARM_MS)).toBe(false);
  });
});

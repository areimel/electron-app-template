import { describe, expect, it } from "vitest";
import type { UpdateState } from "../shared/ipc/update";
import { aboutStatus, badgeModel, bytesText, dialogModel, progressPercent, progressText, relativeTime, updateBusy } from "../renderer/shell/updateViewModel";

const base: UpdateState = {
  phase: "idle", currentVersion: "0.1.0", release: null, skipped: false, progress: null, error: null,
  checkedAt: null, method: "auto", methodReason: null, installCommand: "curl x | sh",
};
const rel = { version: "0.2.0", notes: "Fixes", publishedAt: 1, size: 98_000_000 };
const st = (p: Partial<UpdateState>): UpdateState => ({ ...base, release: rel, phase: "available", ...p });

describe("progress", () => {
  it("computes a percentage and clamps", () => {
    expect(progressPercent({ received: 42, total: 100 })).toBe(42);
    expect(progressPercent({ received: 200, total: 100 })).toBe(100);
    expect(progressPercent({ received: 5, total: null })).toBeNull();
    expect(progressPercent(null)).toBeNull();
  });
  it("words it", () => {
    expect(bytesText(42 * 1024 * 1024)).toBe("42 MB");
    expect(progressText({ received: 42 * 1048576, total: 98 * 1048576 })).toBe("42 MB of 98 MB");
    expect(progressText({ received: 2048, total: null })).toBe("2 KB");
    expect(progressText(null)).toBe("");
  });
});

describe("badgeModel", () => {
  it("hides with no release or a skipped one", () => {
    expect(badgeModel(null)).toBeNull();
    expect(badgeModel(base)).toBeNull();
    expect(badgeModel(st({ skipped: true }))).toBeNull();
  });
  it("shows the version when available", () => {
    expect(badgeModel(st({}))).toMatchObject({ version: "0.2.0", label: "available" });
  });
  it("shows later phases even when skipped", () => {
    expect(badgeModel(st({ phase: "downloading", skipped: true, progress: { received: 1, total: 4 } }))?.label).toBe("Downloading 25%");
    expect(badgeModel(st({ phase: "downloading" }))?.label).toBe("Downloading");
    expect(badgeModel(st({ phase: "installed" }))?.label).toBe("Restart to update");
  });
});

describe("dialogModel", () => {
  it("auto: download, with the terminal behind a disclosure", () => {
    const m = dialogModel(st({}));
    expect(m.heading).toBe("Version 0.2.0 is available");
    expect(m.current).toBe("You have 0.1.0");
    expect(m.primary).toEqual({ id: "download", label: "Download and install" });
    expect(m.command).toBe("disclosure");
    expect(m.footer.map((a) => a.id)).toEqual(["skip", "later"]);
  });
  it("auto: an error offers to try again and keeps the message", () => {
    const m = dialogModel(st({ error: "The download failed." }));
    expect(m.primary?.label).toBe("Try again");
    expect(m.error).toBe("The download failed.");
  });
  it("command: shows the block, the reason and the page link", () => {
    const m = dialogModel(st({ method: "command", methodReason: "Installed by a package manager." }));
    expect(m.command).toBe("shown");
    expect(m.lines).toEqual(["Installed by a package manager."]);
    expect(m.primary).toBeNull();
    expect(m.secondary.map((a) => a.id)).toEqual(["openPage"]);
  });
  it("page: the page is the primary action", () => {
    expect(dialogModel(st({ method: "page" })).primary?.id).toBe("openPage");
  });
  it("walks the auto phases", () => {
    const d = dialogModel(st({ phase: "downloading", progress: { received: 1, total: 2 } }));
    expect(d.progress).toEqual({ percent: 50, text: "1 B of 2 B" });
    expect(d.secondary.map((a) => a.id)).toEqual(["cancel"]);
    expect(d.primary).toBeNull();
    expect(dialogModel(st({ phase: "verifying" })).indeterminate).toBe(true);
    expect(dialogModel(st({ phase: "ready" })).primary?.id).toBe("install");
    expect(dialogModel(st({ phase: "installing" })).footer).toEqual([]);
    const done = dialogModel(st({ phase: "installed" }));
    expect(done.heading).toBe("Version 0.2.0 is installed");
    expect(done.primary).toEqual({ id: "restart", label: "Restart to finish" });
  });
  it("copes with no release", () => {
    const m = dialogModel(base);
    expect(m.heading).toBe("No update available");
    expect(m.primary).toBeNull();
  });
});

describe("aboutStatus", () => {
  const now = 10 * 3_600_000;
  it("says what is known", () => {
    expect(aboutStatus(null, now)).toBe("Not available");
    expect(aboutStatus(base, now)).toBe("Not checked yet");
    expect(aboutStatus({ ...base, checkedAt: now - 2 * 3_600_000 }, now)).toBe("Up to date, checked 2 hours ago");
    expect(aboutStatus(st({}), now)).toBe("Version 0.2.0 is available");
    expect(aboutStatus(st({ skipped: true }), now)).toBe("Version 0.2.0 is available (skipped)");
    expect(aboutStatus({ ...base, phase: "checking" }, now)).toBe("Checking for updates");
    expect(aboutStatus({ ...base, error: "No connection." }, now)).toBe("Could not check for updates. No connection.");
  });
  it("relative times", () => {
    expect(relativeTime(100, 100)).toBe("just now");
    expect(relativeTime(0, 60_000)).toBe("1 minute ago");
    expect(relativeTime(0, 3 * 86_400_000)).toBe("3 days ago");
  });
  it("busy", () => {
    expect(updateBusy(base)).toBe(false);
    expect(updateBusy(st({}))).toBe(false);
    expect(updateBusy(st({ phase: "downloading" }))).toBe(true);
  });
});

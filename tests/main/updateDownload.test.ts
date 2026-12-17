import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { brand } from "../../shared/brand";
import { isSuperseded } from "../../shared/superseded";
import {
  DOWNLOAD_MESSAGES, isAllowedHopUrl, isAllowedInitialUrl, isValidFileName, parseSums, runDownload,
  type DownloadDeps, type Hop, sha256OfFile,
} from "../../electron/features/updateDownloadCore";

const FILE = "electron-app-template_1.2.3_amd64.deb";
const BASE = `https://github.com/${brand.repo}/releases/download/v1.2.3`;
const DEB = `${BASE}/${FILE}`;
const SUMS = `${BASE}/SHA256SUMS`;
const CDN = "https://release-assets.githubusercontent.com/x/y";
const sha = (b: Uint8Array | string): string => createHash("sha256").update(b).digest("hex");

async function* gen(parts: Uint8Array[], opts?: { stallAfter?: number; signal?: AbortSignal }): AsyncGenerator<Uint8Array> {
  for (let i = 0; i < parts.length; i++) {
    if (opts?.stallAfter === i) await new Promise<void>((_, rej) => opts.signal?.addEventListener("abort", () => rej(new Error("x"))));
    yield parts[i];
    await new Promise((r) => setTimeout(r, 0));
  }
}
const ok = (parts: Uint8Array[] | string, headers: Record<string, string> = {}, extra?: Parameters<typeof gen>[1]): Hop => {
  const arr = typeof parts === "string" ? [new TextEncoder().encode(parts)] : parts;
  return { status: 200, headers, body: gen(arr, extra), close: () => undefined };
};
const redirect = (location: string, status = 302): Hop => ({ status, headers: {}, location, body: gen([]), close: () => undefined });
const status = (s: number): Hop => ({ status: s, headers: {}, body: gen([]), close: () => undefined });

let dir: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "dl-test-")); });
afterEach(() => { rmSync(dir, { recursive: true, force: true }); });

const opts = (over: Record<string, unknown> = {}) => ({
  debUrl: DEB, sumsUrl: SUMS, fileName: FILE, dir, onProgress: vi.fn(), onVerifying: vi.fn(), ...over,
});
const route = (table: Record<string, () => Hop>): DownloadDeps["open"] => async (url) => {
  const f = table[url];
  if (!f) throw new Error("no route " + url);
  return f();
};
const payload = [new Uint8Array([1, 2, 3, 4]), new Uint8Array([5, 6, 7])];
const payloadHash = sha(Buffer.concat(payload));
const sumsText = (h = payloadHash) => `${h}  ${FILE}\n${"0".repeat(64)}  other.deb\n`;

describe("URL rules", () => {
  it("accepts this repository's github.com release downloads", () => {
    expect(isAllowedInitialUrl(DEB)).toBe(true);
    expect(isAllowedInitialUrl(SUMS)).toBe(true);
  });
  it("refuses everything else as an initial URL", () => {
    for (const u of [
      `http://github.com/${brand.repo}/releases/download/v1/a`, "https://github.com/other/repo/releases/download/v1/a",
      `https://github.com/${brand.repo}/issues/1`, `https://objects.githubusercontent.com/${brand.repo}/releases/download/a`,
      `https://user:pw@github.com/${brand.repo}/releases/download/a`, `https://github.com:8443/${brand.repo}/releases/download/a`,
      `https://github.com.evil.com/${brand.repo}/releases/download/a`, "not a url", "",
    ]) expect(isAllowedInitialUrl(u), u).toBe(false);
  });
  it("allows redirect hops only on the allowlist", () => {
    for (const h of ["github.com", "objects.githubusercontent.com", "release-assets.githubusercontent.com"]) {
      expect(isAllowedHopUrl(`https://${h}/a`)).toBe(true);
    }
    for (const u of ["http://github.com/a", "https://evil.com/a", "https://githubusercontent.com/a",
      "https://objects.githubusercontent.com.evil.com/a", "https://u:p@github.com/a", "https://github.com:444/a", "ftp://github.com/a"]) {
      expect(isAllowedHopUrl(u), u).toBe(false);
    }
  });
  it("validates file names", () => {
    expect(isValidFileName(FILE)).toBe(true);
    for (const n of ["../x_amd64.deb", "a/b_amd64.deb", "a_arm64.deb", "a_amd64.deb.exe", "", "a b_amd64.deb", "..a_amd64.deb"]) {
      expect(isValidFileName(n), n).toBe(false);
    }
  });
});

describe("parseSums", () => {
  const h = "ab".repeat(32);
  it("finds text and binary entries by exact name, lower-cased", () => {
    expect(parseSums(`${h.toUpperCase()}  ${FILE}\n`, FILE)).toBe(h);
    expect(parseSums(`${h} *${FILE}\r\n`, FILE)).toBe(h);
  });
  it("returns null when absent, partial, malformed or for another name", () => {
    expect(parseSums("", FILE)).toBeNull();
    expect(parseSums(`${h}  x_${FILE}\n${h}  ${FILE}.sig\n`, FILE)).toBeNull();
    expect(parseSums(`${h.slice(1)}  ${FILE}\n`, FILE)).toBeNull();
    expect(parseSums(`${h} ${FILE}\n`, FILE)).toBeNull();
  });
});

describe("runDownload", () => {
  const happy = (): Record<string, () => Hop> => ({
    [SUMS]: () => redirect(CDN + "/sums"),
    [CDN + "/sums"]: () => ok(sumsText()),
    [DEB]: () => redirect(CDN + "/deb"),
    [CDN + "/deb"]: () => ok(payload, { "content-length": "7" }),
  });

  it("downloads through an allowed redirect, verifies, and resolves with the path", async () => {
    const o = opts();
    const done = await runDownload({ open: route(happy()) }, o).promise;
    expect(done.path).toBe(join(dir, FILE));
    expect(done.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(await sha256OfFile(done.path)).toBe(done.sha256);
    expect(Array.from(readFileSync(done.path))).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(o.onProgress).toHaveBeenLastCalledWith(7, 7);
    expect(o.onVerifying).toHaveBeenCalledTimes(1);
    expect(statSync(done.path).mode & 0o777).toBe(0o644);
    expect(statSync(dir).mode & 0o777).toBe(0o755);
  });

  it("refuses a redirect to a disallowed host", async () => {
    const t = happy();
    t[SUMS] = () => redirect("https://evil.example.com/sums");
    await expect(runDownload({ open: route(t) }, opts()).promise).rejects.toThrow(DOWNLOAD_MESSAGES.blocked);
  });
  it("refuses a downgrade to http and a redirect to another port", async () => {
    for (const to of ["http://github.com/x", "https://github.com:8443/x"]) {
      const t = happy();
      t[DEB] = () => redirect(to);
      await expect(runDownload({ open: route(t) }, opts()).promise).rejects.toThrow(DOWNLOAD_MESSAGES.blocked);
    }
  });
  it("gives up after five redirects", async () => {
    const open: DownloadDeps["open"] = async (url) => (url === SUMS ? ok(sumsText()) : redirect(`${CDN}/${Math.random()}`));
    await expect(runDownload({ open }, opts()).promise).rejects.toThrow(DOWNLOAD_MESSAGES.blocked);
    let n = 0;
    const open5: DownloadDeps["open"] = async (url) => {
      if (url === SUMS) return ok(sumsText());
      return n++ < 5 ? redirect(`${CDN}/${n}`) : ok(payload);
    };
    await expect(runDownload({ open: open5 }, opts()).promise).resolves.toMatchObject({ path: join(dir, FILE) });
  });
  it("refuses bad initial URLs and file names without opening anything", async () => {
    const open = vi.fn();
    await expect(runDownload({ open }, opts({ debUrl: "https://evil.com/a" })).promise).rejects.toThrow(DOWNLOAD_MESSAGES.blocked);
    await expect(runDownload({ open }, opts({ fileName: "../x_amd64.deb" })).promise).rejects.toThrow(DOWNLOAD_MESSAGES.blocked);
    expect(open).not.toHaveBeenCalled();
  });
  it("fails when the checksum file has no entry for the installer", async () => {
    const t = happy();
    t[CDN + "/sums"] = () => ok(`${"0".repeat(64)}  other.deb\n`);
    await expect(runDownload({ open: route(t) }, opts()).promise).rejects.toThrow(DOWNLOAD_MESSAGES.noChecksum);
  });
  it("deletes the file on a checksum mismatch", async () => {
    const t = happy();
    t[CDN + "/sums"] = () => ok(sumsText("f".repeat(64)));
    await expect(runDownload({ open: route(t) }, opts()).promise).rejects.toThrow(DOWNLOAD_MESSAGES.mismatch);
    expect(existsSync(join(dir, FILE))).toBe(false);
  });
  it("reports HTTP errors with a fixed sentence", async () => {
    const t = happy();
    t[CDN + "/deb"] = () => status(404);
    const err = await runDownload({ open: route(t) }, opts()).promise.catch((e: Error) => e);
    expect((err as Error).message).toBe(DOWNLOAD_MESSAGES.http);
    expect(existsSync(join(dir, FILE))).toBe(false);
  });
  it("enforces the size cap by content-length and by received bytes", async () => {
    const t = happy();
    t[CDN + "/deb"] = () => ok(payload, { "content-length": "9999" });
    await expect(runDownload({ open: route(t), maxDebBytes: 100 }, opts()).promise).rejects.toThrow(DOWNLOAD_MESSAGES.tooLarge);
    expect(existsSync(join(dir, FILE))).toBe(false);
    const t2 = happy();
    t2[CDN + "/deb"] = () => ok(payload); // no content-length
    await expect(runDownload({ open: route(t2), maxDebBytes: 5 }, opts()).promise).rejects.toThrow(DOWNLOAD_MESSAGES.tooLarge);
    expect(existsSync(join(dir, FILE))).toBe(false);
  });
  it("caps the checksum file at 64 KB", async () => {
    const t = happy();
    t[CDN + "/sums"] = () => ok([new Uint8Array(70 * 1024)]);
    await expect(runDownload({ open: route(t) }, opts()).promise).rejects.toThrow(DOWNLOAD_MESSAGES.tooLarge);
  });
  it("maps a network failure to the offline sentence without leaking the raw message", async () => {
    const open: DownloadDeps["open"] = async () => { throw new Error("getaddrinfo ENOTFOUND /home/secret"); };
    const err = await runDownload({ open }, opts()).promise.catch((e: Error) => e);
    expect((err as Error).message).toBe(DOWNLOAD_MESSAGES.offline);
  });
  it("times out when no bytes arrive", async () => {
    const t = happy();
    t[CDN + "/deb"] = () => {
      const ctrl = new AbortController();
      return { status: 200, headers: {}, body: gen(payload, { stallAfter: 1, signal: ctrl.signal }), close: () => ctrl.abort() };
    };
    const open: DownloadDeps["open"] = async (u, signal) => {
      const h = route(t)(u, signal) as Promise<Hop>;
      return h;
    };
    const err = await runDownload({ open, stallMs: 50 }, opts()).promise.catch((e: Error) => e);
    expect((err as Error).message).toBe(DOWNLOAD_MESSAGES.timeout);
    expect(existsSync(join(dir, FILE))).toBe(false);
  });
  it("cancel mid-stream rejects as superseded and removes the partial file", async () => {
    const t = happy();
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    t[CDN + "/deb"] = () => ({
      status: 200, headers: {}, close: () => undefined,
      body: (async function* () { yield payload[0]; await gate; yield payload[1]; })(),
    });
    const o = opts();
    const job = runDownload({ open: route(t) }, o);
    await vi.waitFor(() => expect(o.onProgress).toHaveBeenCalled());
    expect(existsSync(join(dir, FILE))).toBe(true);
    job.cancel();
    const err = await job.promise.catch((e: Error) => e);
    release();
    expect(isSuperseded(err)).toBe(true);
    expect(existsSync(join(dir, FILE))).toBe(false);
  });
});

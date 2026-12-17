// Pure parts of updateDownload.ts (no electron import, so tests can load them): the URL rules, the
// SHA256SUMS parser and the download state machine. The network is injected as `open`.
import { createHash, timingSafeEqual } from "node:crypto";
import { createReadStream } from "node:fs";
import { chmod, open as openFile, unlink } from "node:fs/promises";
import { join } from "node:path";
import { brand } from "../../shared/brand";
import { supersededError } from "../../shared/superseded";

export const DOWNLOAD_HOSTS = ["github.com", "objects.githubusercontent.com", "release-assets.githubusercontent.com"] as const;
export const MAX_DEB_BYTES = 400 * 1024 * 1024;
export const MAX_SUMS_BYTES = 64 * 1024;
export const MAX_REDIRECTS = 5;
export const STALL_MS = 30_000;

export type DownloadErrorKind = "offline" | "timeout" | "http" | "blocked" | "tooLarge" | "noChecksum" | "mismatch" | "write";
/** Every failure the caller can see: a fixed sentence, never a raw message or a path. */
export const DOWNLOAD_MESSAGES: Record<DownloadErrorKind, string> = {
  offline: "Could not reach the download server",
  timeout: "The download timed out",
  http: "The download server refused the request",
  blocked: "That download address is not allowed",
  tooLarge: "The download is too large",
  noChecksum: "This release has no checksum for its installer",
  mismatch: "The download did not match its checksum; nothing was installed",
  write: "Could not write the downloaded file",
};
export class DownloadError extends Error {
  constructor(public kind: DownloadErrorKind) { super(DOWNLOAD_MESSAGES[kind]); this.name = "DownloadError"; }
}

function parseUrl(url: string): URL | null {
  try { return new URL(url); } catch { return null; }
}
function plainHttps(u: URL): boolean {
  return u.protocol === "https:" && u.port === "" && u.username === "" && u.password === "";
}

/** The two URLs the caller hands over: github.com, and this repository's release downloads. */
export function isAllowedInitialUrl(url: string): boolean {
  const u = parseUrl(url);
  return !!u && plainHttps(u) && u.hostname === "github.com" && u.pathname.startsWith(`/${brand.repo}/releases/download/`);
}
/** Every redirect hop: https, default port, no credentials, host on the allowlist. */
export function isAllowedHopUrl(url: string): boolean {
  const u = parseUrl(url);
  return !!u && plainHttps(u) && (DOWNLOAD_HOSTS as readonly string[]).includes(u.hostname);
}
/** `<packageName>_<x.y.z>_amd64.deb`, no slashes, nothing that can leave the directory. */
export function isValidFileName(name: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9._-]{0,120}_amd64\.deb$/.test(name) && !name.includes("..");
}

/** The lower-cased sha256 listed for `fileName` in a SHA256SUMS text, or null. */
export function parseSums(text: string, fileName: string): string | null {
  for (const raw of text.split("\n")) {
    const m = /^([0-9a-fA-F]{64}) [ *](.+)$/.exec(raw.replace(/\r$/, ""));
    if (m && m[2] === fileName) return m[1].toLowerCase();
  }
  return null;
}

/** One response from the injected network. A redirect has `location` and an empty body. */
export interface Hop {
  status: number;
  headers: Record<string, string>; // lower-case names
  location?: string;
  body: AsyncIterable<Uint8Array>;
  close(): void; // stop reading early
}
export interface DownloadDeps {
  open(url: string, signal: AbortSignal): Promise<Hop>;
  stallMs?: number;
  maxDebBytes?: number;
}
export interface DownloadOptions {
  debUrl: string; sumsUrl: string; fileName: string; dir: string;
  onProgress(received: number, total: number | null): void;
  onVerifying(): void;
}

const REDIRECTS = new Set([301, 302, 303, 307, 308]);

/** What a finished download hands back: the file and the sha256 it was checked against. */
export interface Verified { path: string; sha256: string }

/** The sha256 of a file on disk, lower-case hex. The installer step uses it to check the file again. */
export function sha256OfFile(path: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash("sha256");
    createReadStream(path).on("data", (c) => hash.update(c)).on("error", reject).on("end", () => resolve(hash.digest("hex")));
  });
}

export function runDownload(deps: DownloadDeps, o: DownloadOptions): { promise: Promise<Verified>; cancel(): void } {
  const ctrl = new AbortController();
  let cancelled = false;
  let stalled = false;
  const stallMs = deps.stallMs ?? STALL_MS;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const poke = (): void => {
    clearTimeout(timer);
    timer = setTimeout(() => { stalled = true; ctrl.abort(); }, stallMs);
  };
  const aborted = new Promise<never>((_, reject) => {
    ctrl.signal.addEventListener("abort", () => reject(new Error("aborted")), { once: true });
  });
  aborted.catch(() => undefined);
  // Waits for a promise, but gives up the moment the download is cancelled or stalls.
  const guard = <T>(p: Promise<T>): Promise<T> => Promise.race([p, aborted]);

  /** Follows redirects by hand; returns the final 200 response. */
  async function get(first: string): Promise<Hop> {
    let url = first;
    for (let hops = 0; ; hops++) {
      if (hops > 0 && !isAllowedHopUrl(url)) throw new DownloadError("blocked");
      const res = await guard(deps.open(url, ctrl.signal));
      poke();
      if (REDIRECTS.has(res.status) && res.location) {
        res.close();
        if (hops >= MAX_REDIRECTS) throw new DownloadError("blocked");
        const next = parseUrl(res.location) ?? (() => { try { return new URL(res.location!, url); } catch { return null; } })();
        if (!next) throw new DownloadError("blocked");
        url = next.href;
        continue;
      }
      if (res.status !== 200) { res.close(); throw new DownloadError("http"); }
      return res;
    }
  }
  async function* chunks(res: Hop): AsyncGenerator<Uint8Array> {
    const it = res.body[Symbol.asyncIterator]();
    try {
      for (;;) {
        const r = await guard(it.next());
        if (r.done) return;
        poke();
        yield r.value;
      }
    } finally {
      res.close();
    }
  }
  async function readSums(): Promise<string> {
    const res = await get(o.sumsUrl);
    const len = Number(res.headers["content-length"]);
    if (Number.isFinite(len) && len > MAX_SUMS_BYTES) { res.close(); throw new DownloadError("tooLarge"); }
    const parts: Uint8Array[] = [];
    let total = 0;
    for await (const c of chunks(res)) {
      total += c.byteLength;
      if (total > MAX_SUMS_BYTES) throw new DownloadError("tooLarge");
      parts.push(c);
    }
    return Buffer.concat(parts).toString("utf8");
  }

  const path = join(o.dir, o.fileName);
  let created = false;

  async function run(): Promise<Verified> {
    if (!isValidFileName(o.fileName) || !isAllowedInitialUrl(o.debUrl) || !isAllowedInitialUrl(o.sumsUrl)) {
      throw new DownloadError("blocked");
    }
    poke();
    const expected = parseSums(await readSums(), o.fileName);
    if (!expected) throw new DownloadError("noChecksum");

    const res = await get(o.debUrl);
    const max = deps.maxDebBytes ?? MAX_DEB_BYTES;
    const len = Number(res.headers["content-length"]);
    const total = res.headers["content-length"] !== undefined && Number.isFinite(len) ? len : null;
    if (total !== null && total > max) { res.close(); throw new DownloadError("tooLarge"); }

    let handle;
    try { handle = await openFile(path, "wx", 0o644); created = true; } catch { res.close(); throw new DownloadError("write"); }
    const hash = createHash("sha256");
    let received = 0;
    try {
      for await (const c of chunks(res)) {
        received += c.byteLength;
        if (received > max) throw new DownloadError("tooLarge");
        hash.update(c);
        try { await handle.write(c); } catch { throw new DownloadError("write"); }
        o.onProgress(received, total);
      }
    } finally {
      await handle.close().catch(() => undefined);
    }
    clearTimeout(timer);
    o.onVerifying();
    const actual = Buffer.from(hash.digest("hex"));
    const want = Buffer.from(expected);
    if (actual.length !== want.length || !timingSafeEqual(actual, want)) throw new DownloadError("mismatch");
    try { await chmod(o.dir, 0o755); await chmod(path, 0o644); } catch { throw new DownloadError("write"); }
    return { path, sha256: expected };
  }

  const promise = run().then(
    (p) => { clearTimeout(timer); return p; },
    async (e: unknown) => {
      clearTimeout(timer);
      ctrl.abort();
      if (created) await unlink(path).catch(() => undefined);
      if (cancelled) throw supersededError();
      if (e instanceof DownloadError) throw e;
      throw new DownloadError(stalled ? "timeout" : "offline");
    },
  );
  return { promise, cancel() { cancelled = true; ctrl.abort(); } };
}

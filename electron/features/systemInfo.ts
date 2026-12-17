import { app, BrowserWindow, type WebContents } from "electron";
import os from "node:os";
import { emitTo } from "../ipc/handle";
import { cpuPercent, cpuTimes, osName, roundLoad, shouldSample, type CpuTimes } from "./systemModel";
import type { SystemInfo, SystemSample } from "../../shared/ipc/system";

const INTERVAL_MS = 1000;

/** Static facts. Deliberately no host name, user name, paths, addresses or environment. */
export function getSystemInfo(): SystemInfo {
  const cpus = os.cpus();
  return {
    os: osName(process.platform), release: os.release(), arch: process.arch,
    cpuModel: cpus[0]?.model.trim() ?? "Unknown", cores: cpus.length, totalMemBytes: os.totalmem(),
    versions: { app: app.getVersion(), electron: process.versions.electron, chrome: process.versions.chrome, node: process.versions.node },
  };
}

let last: CpuTimes = cpuTimes(os.cpus());

function sample(): SystemSample {
  const now = cpuTimes(os.cpus());
  const cpu = cpuPercent(last, now);
  last = now;
  const total = os.totalmem();
  // Working set of every Electron process (main, renderer, GPU), reported in KB.
  const appKb = app.getAppMetrics().reduce((sum, m) => sum + m.memory.workingSetSize, 0);
  return {
    at: Date.now(), cpuPercent: cpu, memUsedBytes: total - os.freemem(), memTotalBytes: total,
    appMemBytes: appKb * 1024, uptimeSec: os.uptime(), loadAvg: roundLoad(os.loadavg()),
  };
}

// Sampling runs only while at least one subscriber (the main window, a widget window) is on screen.
interface Subscriber { contents: WebContents; win: BrowserWindow | null; onWindow(): void; onNavigate(d: { isMainFrame: boolean; isSameDocument: boolean }): void; onDestroyed(): void }

const subscribers = new Map<WebContents, Subscriber>();
let timer: NodeJS.Timeout | null = null;

const WINDOW_EVENTS = ["show", "hide", "minimize", "restore", "closed"] as const;

function views() {
  return [...subscribers.values()].map((s) => ({
    alive: !s.contents.isDestroyed() && !!s.win && !s.win.isDestroyed(),
    visible: !!s.win && !s.win.isDestroyed() && s.win.isVisible(),
    minimized: !!s.win && !s.win.isDestroyed() && s.win.isMinimized(),
  }));
}

function sync(): void {
  const run = shouldSample(views());
  if (run && !timer) {
    last = cpuTimes(os.cpus());                     // fresh baseline: the first push covers one interval
    timer = setInterval(push, INTERVAL_MS);
  } else if (!run && timer) {
    clearInterval(timer);
    timer = null;
  }
}

function push(): void {
  const s = sample();
  for (const sub of subscribers.values()) if (!sub.contents.isDestroyed()) emitTo(sub.contents, "system:sample", s);
}

function drop(contents: WebContents): void {
  const sub = subscribers.get(contents);
  if (!sub) return;
  subscribers.delete(contents);
  if (sub.win && !sub.win.isDestroyed()) for (const name of WINDOW_EVENTS) sub.win.removeListener(name as "show", sub.onWindow);
  if (!contents.isDestroyed()) {
    contents.removeListener("did-start-navigation", sub.onNavigate);
    contents.removeListener("destroyed", sub.onDestroyed);
  }
}

/**
 * Adds the caller to the subscribers and returns a first sample (its CPU value is 0: there is no earlier reading);
 * pushes follow every second to every subscriber. Subscribing twice from one page is one subscription.
 */
export function subscribe(contents: WebContents): SystemSample {
  if (!subscribers.has(contents)) {
    const sub: Subscriber = {
      contents, win: BrowserWindow.fromWebContents(contents),
      onWindow: () => { if (sub.win?.isDestroyed()) drop(contents); sync(); },
      // A reload discards the page without running its cleanup, so it counts as an unsubscribe.
      onNavigate: (d) => { if (d.isMainFrame && !d.isSameDocument) { drop(contents); sync(); } },
      onDestroyed: () => { drop(contents); sync(); },
    };
    subscribers.set(contents, sub);
    if (sub.win) for (const name of WINDOW_EVENTS) sub.win.on(name as "show", sub.onWindow);
    contents.on("did-start-navigation", sub.onNavigate);
    contents.on("destroyed", sub.onDestroyed);
  }
  sync();
  return sample();
}

export function unsubscribe(contents: WebContents): void {
  drop(contents);
  sync();
}

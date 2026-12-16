import { BrowserWindow, app, type WebContents } from "electron";
import { writeFileSync } from "node:fs";
import { brand } from "../shared/brand";
import { WIDGETS, isWidgetId, type WidgetId } from "../shared/widgets";
import { openWidget } from "./features/widgets";

const P = brand.envPrefix;
const KEY_GAP_MS = 400;   // a key for a sheet that is still lazy-loading would be lost without a pause

/**
 * Development aid for checking rendering without a person at the screen:
 *   APP_CAPTURE=/path/out.png   screenshot the window, then quit
 *   APP_CAPTURE_DELAY=3000      milliseconds to wait before the screenshot
 *   APP_CAPTURE_KEYS=e,shift+E  keys to press (one per comma) one second after load, KEY_GAP_MS apart
 *   APP_CAPTURE_SIZE=1920x1080  content size of the window
 *   APP_CAPTURE_EVAL=<js>       expression evaluated in the page just before the screenshot; result is logged
 *   APP_CAPTURE_WIDGET=<id>     capture that widget's window instead of the main one (opened if the profile has it
 *                               closed); keys and the eval then go to the widget page. An unknown id is an error.
 * Renderer console output is echoed to stdout while capturing. The run ends with app.exit, which skips quit
 * guards (unsaved-changes prompts, close-to-tray), so an unattended run never hangs. The screenshot waits for
 * the last key, so a long key list is never cut short by a short delay.
 */
export function setupDevCapture(win: BrowserWindow): void {
  const out = process.env[`${P}_CAPTURE`];
  if (!out || app.isPackaged) return;
  const widget = process.env[`${P}_CAPTURE_WIDGET`];
  if (widget === undefined || widget === "") return run(out, win, win.webContents);
  if (!isWidgetId(widget)) {
    console.log(`[capture error] unknown widget "${widget}"`);
    app.exit(1);
    return;
  }
  // Keep the main window out of the way of the widget's own screenshot; the widget is the subject.
  win.webContents.once("did-finish-load", () => void whenWidget(widget).then((contents) => run(out, win, contents, true)));
  openWidget(widget);
}

/** The widget's page, once its window exists and has loaded. Widget windows carry the widget's name as their title. */
function whenWidget(id: WidgetId): Promise<WebContents> {
  return new Promise((resolve) => {
    const timer = setInterval(() => {
      const w = BrowserWindow.getAllWindows().find((x) => !x.isDestroyed() && x.getTitle() === WIDGETS[id].name && x.webContents.getURL().includes("widget.html"));
      if (!w) return;
      clearInterval(timer);
      if (w.webContents.isLoading()) w.webContents.once("did-finish-load", () => resolve(w.webContents));
      else resolve(w.webContents);
    }, 100);
  });
}

function run(out: string, win: BrowserWindow, target: WebContents, isWidget = false): void {
  const delay = Number(process.env[`${P}_CAPTURE_DELAY`]) || 3000;
  const keys = (process.env[`${P}_CAPTURE_KEYS`] ?? "").split(",").filter(Boolean);

  const [w, h] = (process.env[`${P}_CAPTURE_SIZE`] ?? "").split("x").map(Number);
  if (w > 0 && h > 0 && !isWidget) win.setContentSize(w, h);   // a widget has a fixed size

  target.on("console-message", (e) => console.log(`[renderer:${e.level}] ${e.message}`));
  const start = (): void => {
    setTimeout(() => {
      keys.forEach((key, i) => setTimeout(() => {
        // "shift+E" presses E with Shift held.
        const parts = key.split("+");
        const keyCode = parts.pop() ?? "";
        const modifiers = parts as Array<"shift" | "control" | "alt">;
        target.sendInputEvent({ type: "keyDown", keyCode, modifiers });
        target.sendInputEvent({ type: "char", keyCode, modifiers });
        target.sendInputEvent({ type: "keyUp", keyCode, modifiers });
      }, i * KEY_GAP_MS));
    }, 1000);
    setTimeout(() => {
      const probe = process.env[`${P}_CAPTURE_EVAL`];
      const evaluated = probe
        ? target.executeJavaScript(probe).then((r) => console.log(`[eval] ${JSON.stringify(r)}`), (e) => console.log(`[eval error] ${e}`))
        : Promise.resolve();
      // Exit whether or not the capture worked. app.quit() would run the quit guards and could hang.
      void evaluated
        .then(() => new Promise((r) => setTimeout(r, 300)))   // let the page draw what the eval changed
        .then(() => {
          // A window shown without focus may not paint until it is asked to; a widget starts that way.
          const owner = BrowserWindow.fromWebContents(target);
          if (owner && !owner.isDestroyed()) { owner.show(); target.invalidate(); }
          return new Promise((r) => setTimeout(r, 300));
        })
        .then(() => target.capturePage())
        .then((image) => writeFileSync(out, image.toPNG()))
        .catch((e) => console.log(`[capture error] ${e}`))
        .finally(() => app.exit(0));
    }, Math.max(delay, 1000 + keys.length * KEY_GAP_MS + 500));
  };
  if (isWidget || !target.isLoading()) start(); else target.once("did-finish-load", start);
}

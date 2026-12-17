import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ElectronApplication, Page } from "@playwright/test";
import { expect, expectText, openApp, test, type Backend } from "./app";

// Desktop widgets: small frameless windows owned by main. The nested display has no window manager, so these
// tests check what main reports (window count, isAlwaysOnTop) and what the pages show, not stacking order.

const isWidgetUrl = (url: string): boolean => url.includes("widget.html");
const widgetPage = (app: ElectronApplication): Page | undefined => app.windows().find((p) => isWidgetUrl(p.url()));
const mainPage = (app: ElectronApplication): Page | undefined => app.windows().find((p) => !isWidgetUrl(p.url()));

/** The widget's page, waiting for its window to open and the page to settle. */
async function waitForWidget(app: ElectronApplication, title: string): Promise<Page> {
  await expect.poll(() => widgetPage(app) !== undefined, { message: `a widget window opens (${title})` }).toBe(true);
  const page = widgetPage(app) as Page;
  await page.waitForLoadState("domcontentloaded");
  return page;
}

/** Titles of the live windows: the main window carries the brand name, a widget its own name. */
const windowCount = (app: ElectronApplication): Promise<number> =>
  app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => !w.isDestroyed()).length);
const widgetWindowCount = (app: ElectronApplication): Promise<number> =>
  app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => !w.isDestroyed() && w.webContents.getURL().includes("widget.html")).length);

/** Seeds widgets.json before launch: the widgets named are open. */
function seedWidgets(profile: string, open: Record<string, Partial<{ layer: string }>>): void {
  const base = { open: false, x: null, y: null, layer: "normal", locked: false, opacity: 1, allWorkspaces: false };
  const items: Record<string, unknown> = {};
  for (const id of ["clock", "timer", "system", "tasks", "news"]) items[id] = { ...base, ...(open[id] ? { open: true, ...open[id] } : {}) };
  writeFileSync(join(profile, "widgets.json"), JSON.stringify({ version: 1, hidden: false, items }));
}

/** The main window's page. With widgets open at start, the fixture's `page` (firstWindow) may be a widget instead. */
async function waitForMain(app: ElectronApplication): Promise<Page> {
  await expect.poll(() => mainPage(app) !== undefined, { message: "the main window's page exists" }).toBe(true);
  const page = mainPage(app) as Page;
  await page.waitForLoadState("domcontentloaded");
  return page;
}

const invoke = (page: Page, channel: string, ...args: unknown[]): Promise<unknown> =>
  page.evaluate(([c, a]) => (window as unknown as { app: { invoke(c: string, ...a: unknown[]): Promise<unknown> } }).app.invoke(c as string, ...(a as unknown[])), [channel, args] as const);

/** What a refused call says. The preload throws first for a channel the page may not use at all; main's own check
 * (handle() in electron/ipc/handle.ts, per-caller) is behind it. Playwright cannot call ipcRenderer from the main
 * process, so main's check is covered by tests/ipc* unit tests; here we assert the page-side refusal. */
// Playwright prefixes "page.evaluate: Error: ", so compare with toContain.
const refusal = (page: Page, channel: string, ...args: unknown[]): Promise<string> =>
  invoke(page, channel, ...args).then(() => "resolved", (e: unknown) => (e instanceof Error ? e.message : String(e)));

for (const backend of ["json", "sqlite"] as Backend[]) {
  test.describe(`${backend} backend`, () => {
    test.use({ backend });

    test("Clock on opens a second window with the clock, off closes it", async ({ launch }) => {
      const { app, page } = await launch("app-template://settings");
      await expectText(page, "Widgets");
      expect(await windowCount(app)).toBe(1);

      const clock = page.getByRole("switch", { name: "Show Clock", exact: true });
      await clock.click();
      await expect(clock).toHaveAttribute("aria-checked", "true");
      const widget = await waitForWidget(app, "Clock");
      await expect(widget.locator("body")).toContainText(/\d{1,2}:\d{2}/);
      await expect.poll(() => windowCount(app)).toBe(2);

      await clock.click();
      await expect(clock).toHaveAttribute("aria-checked", "false");
      await expect.poll(() => widgetWindowCount(app)).toBe(0);
      expect(await windowCount(app)).toBe(1);
    });

    test("layer Above makes the widget window always on top", async ({ launch }) => {
      const { app, page } = await launch("app-template://settings");
      await page.getByRole("switch", { name: "Show Clock", exact: true }).click();
      await waitForWidget(app, "Clock");
      const widgetTop = () => app.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.webContents.getURL().includes("widget.html"))?.isAlwaysOnTop());
      expect(await widgetTop()).toBe(false);
      await page.getByRole("radiogroup", { name: "Clock layer" }).getByRole("radio", { name: "Above", exact: true }).click();
      await expect.poll(widgetTop).toBe(true);
      await page.getByRole("radiogroup", { name: "Clock layer" }).getByRole("radio", { name: "Normal", exact: true }).click();
      await expect.poll(widgetTop).toBe(false);
    });

    test("a widget outlives the main window and returns after a relaunch", async ({ profile, launch, relaunch }) => {
      seedWidgets(profile, { clock: {} });
      let { app } = await launch();
      await waitForWidget(app, "Clock");
      await expect.poll(() => windowCount(app)).toBe(2);

      // Close the main window only: the app stays up because a widget is still a window.
      await app.evaluate(({ BrowserWindow }) => {
        BrowserWindow.getAllWindows().find((w) => !w.webContents.getURL().includes("widget.html"))?.close();
      });
      await expect.poll(() => mainPage(app) === undefined).toBe(true);
      expect(await widgetWindowCount(app)).toBe(1);
      expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)).toBe(1);

      // The open flag was kept through the quit path: the same profile opens it again.
      ({ app } = await relaunch());
      await waitForWidget(app, "Clock");
      await expect.poll(() => windowCount(app)).toBe(2);
    });

    test("widget pages may not call main-only channels", async ({ profile, launch }) => {
      seedWidgets(profile, { tasks: {} });
      const { app } = await launch();
      const page = await waitForMain(app);
      const widget = await waitForWidget(app, "Tasks");

      // data:export and widgets:self are refused by the preload (shared/ipc `mayUse` against the caller kind) before
      // main sees them; main's own per-caller check (handle() in electron/ipc/handle.ts) is the same rule behind it.
      // data:list "notes" is allowed by the preload, so that refusal is main's per-collection check (electron/ipc/data.ts).
      expect(await refusal(widget, "data:export")).toContain("Refused data:export: not available to widgets");
      expect(await refusal(widget, "data:list", "notes")).toContain("Refused data:list: notes is not available to this widget");
      const tasks = await invoke(widget, "data:list", "tasks");
      expect(Array.isArray(tasks) && tasks.length).toBeGreaterThan(0);

      // The reverse: a widget-only channel from the main page.
      expect(await refusal(page, "widgets:self")).toContain("Refused widgets:self: only for widget windows");
    });

    test("ticking a task in the widget marks it done in the Tasks sheet", async ({ profile, launch }) => {
      seedWidgets(profile, { tasks: {} });
      const { app } = await launch();
      const page = await waitForMain(app);
      const widget = await waitForWidget(app, "Tasks");
      const row = widget.getByRole("checkbox", { name: "Review the pull request" });
      await expect(row).not.toBeChecked();
      await row.click({ force: true });   // not check(): a done task leaves the widget's open list, so it never shows as checked
      await expect(row).toHaveCount(0);

      await openApp(page, "tasks");
      await expect(page.getByRole("checkbox", { name: "Done: Review the pull request" })).toBeChecked();
    });

    test("Hide all widgets closes the windows, Show all brings them back", async ({ profile, launch }) => {
      seedWidgets(profile, { clock: {}, tasks: {} });
      const { app } = await launch("app-template://settings");
      const page = await waitForMain(app);
      await expect.poll(() => widgetWindowCount(app)).toBe(2);

      await page.getByRole("button", { name: "Hide all widgets", exact: true }).click();
      await expect.poll(() => widgetWindowCount(app)).toBe(0);
      // The switches keep their state: hiding is not turning off.
      await expect(page.getByRole("switch", { name: "Show Clock", exact: true })).toHaveAttribute("aria-checked", "true");

      await page.getByRole("button", { name: "Show all widgets", exact: true }).click();
      await expect.poll(() => widgetWindowCount(app)).toBe(2);
    });
  });
}

import { expect, expectText, openApp, test, type Backend } from "./app";

// The custom window frame: in-app window controls and the "..." menu, on both storage backends.
for (const backend of ["json", "sqlite"] as Backend[]) {
  test.describe(`${backend} backend`, () => {
    test.use({ backend });

    test("window controls are present", async ({ launch }) => {
      const { page } = await launch();
      for (const name of ["Minimize", "Maximize", "Close"]) await expect(page.getByRole("button", { name, exact: true })).toBeVisible();
    });

    test("the pin keeps the window on top (X11 display)", async ({ launch }) => {
      const { app, page } = await launch();
      const pin = page.getByRole("button", { name: "Keep on top", exact: true });
      await expect(pin).toHaveAttribute("aria-pressed", "false");
      await pin.click();
      await expect(pin).toHaveAttribute("aria-pressed", "true");
      await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.isAlwaysOnTop())).toBe(true);
      await pin.click();
      await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.isAlwaysOnTop())).toBe(false);
    });

    test("the ... menu navigates", async ({ launch }) => {
      const { page } = await launch();
      await page.getByRole("button", { name: "Menu", exact: true }).click();
      await page.getByRole("menuitem", { name: "Go", exact: true }).hover();
      await page.getByRole("menuitem", { name: "Go to Tasks" }).click();
      await expectText(page, "Review the pull request");
    });

    test("the menu is disabled while the palette is open", async ({ launch }) => {
      const { page } = await launch();
      await page.getByRole("button", { name: "Search commands" }).click();
      await expect(page.getByRole("button", { name: "Menu", exact: true })).toBeDisabled();
    });

    test("close button asks when the editor has unsaved changes", async ({ launch }) => {
      const { app, page } = await launch();
      await openApp(page, "editor");
      await page.getByRole("button", { name: "Start a new file" }).click();
      await page.getByRole("textbox", { name: "Document text" }).fill("unsaved words");
      await page.getByRole("button", { name: "Close", exact: true }).click();
      const dialog = page.getByRole("dialog");
      await expect(dialog).toContainText("Close with unsaved changes?");
      await expect(page.getByRole("banner").getByRole("button", { name: "Close", exact: true })).toBeVisible();   // the backdrop leaves the title bar usable
      await dialog.getByRole("button", { name: "Keep open" }).click();
      await expect(dialog).toHaveCount(0);
      // The guard is still armed, so the fixture's app.close() would be refused and hang: quit for real.
      await app.evaluate(({ app: a }) => a.exit(0)).catch(() => undefined);
    });

    // Fixme: Playwright's synthetic key events never reach Electron's native menu accelerators in this
    // harness. The same test fails on main, where the native menu is visible, so it is not the frameless
    // window. A person has to check that an accelerator opens the palette with the menu hidden.
    test.fixme("Ctrl+K opens the palette with the hidden menu", async ({ launch }) => {
      const { page } = await launch();
      await page.keyboard.press("Control+K");
      await expect(page.getByRole("searchbox", { name: "Search commands" })).toBeVisible();
    });
  });
}

import { brand } from "../shared/brand";
import { expect, test } from "./app";

// The in-app updater, on the JSON backend. Every e2e profile has autoCheckUpdates off, so no run reaches GitHub;
// the dev-only APP_UPDATE_FEED stands in for the "latest release" answer (see the `feed` fixture in e2e/app.ts).
const NOTES = "Added\n- Desktop widgets.\n\nFixed\n- The window keeps its place.";
const release = (body: string) => ({
  tag_name: "v0.2.0", name: "0.2.0", prerelease: false, draft: false, published_at: "2026-12-15T10:00:00Z", body,
  assets: [
    { name: "electron-app-template_0.2.0_amd64.deb", size: 103809024, browser_download_url: "https://github.com/areimel/electron-app-template/releases/download/v0.2.0/electron-app-template_0.2.0_amd64.deb" },
    { name: "SHA256SUMS", size: 110, browser_download_url: "https://github.com/areimel/electron-app-template/releases/download/v0.2.0/SHA256SUMS" },
  ],
});

test.describe("without a feed", () => {
  test("no chip is shown", async ({ launch }) => {
    const { page } = await launch();
    await expect(page.getByRole("list", { name: "Sheet index" })).toBeVisible();
    await expect(page.locator(".update-chip")).toHaveCount(0);
  });
});

test.describe("with a newer release", () => {
  test.use({ feed: release(NOTES) });

  test("the chip opens the dialog with notes, command and reason", async ({ launch }) => {
    const { page } = await launch();
    const chip = page.locator(".update-chip");
    await expect(chip).toContainText("0.2.0 available");
    await chip.click();
    const dialog = page.getByRole("dialog", { name: "Version 0.2.0 is available" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("region", { name: "Release notes" })).toContainText("Desktop widgets");
    await expect(dialog.locator(".update-code")).toHaveText(brand.installCommand);
    await expect(dialog).toContainText("This copy was not installed from a package");
    // Initial focus is a control, not the scrollable notes.
    await expect(dialog.getByRole("button", { name: "Copy command" })).toBeFocused();
  });

  test("Skip this version hides the chip, also after a relaunch", async ({ launch, relaunch }) => {
    const first = await launch();
    await first.page.locator(".update-chip").click();
    await first.page.getByRole("dialog").getByRole("button", { name: "Skip this version" }).click();
    await expect(first.page.getByRole("dialog")).toHaveCount(0);
    await expect(first.page.locator(".update-chip")).toHaveCount(0);

    const { page } = await relaunch("app-template://settings");
    await expect(page.getByText("Version 0.2.0 is available (skipped)")).toBeVisible();
    await expect(page.locator(".update-chip")).toHaveCount(0);
    await page.getByRole("button", { name: "View update" }).click();
    await expect(page.getByRole("dialog", { name: "Version 0.2.0 is available" })).toBeVisible();
  });

  test("About shows the status and the automatic-check switch persists", async ({ launch, relaunch }) => {
    const first = await launch("app-template://settings");
    await expect(first.page.getByRole("status").filter({ hasText: "Version 0.2.0 is available" })).toBeVisible();
    const sw = first.page.getByRole("switch", { name: "Check for updates automatically" });
    await expect(sw).not.toBeChecked();
    await sw.click();
    await expect(sw).toBeChecked();

    const { page } = await relaunch("app-template://settings");
    await expect(page.getByRole("switch", { name: "Check for updates automatically" })).toBeChecked();
  });

  test("Copy command puts the command on the clipboard", async ({ launch }) => {
    const { app, page } = await launch();
    await page.locator(".update-chip").click();
    await page.getByRole("button", { name: "Copy command" }).click();
    await expect(page.getByText("Copied. Paste it into a terminal.")).toBeVisible();
    expect(await app.evaluate(({ clipboard }) => clipboard.readText())).toBe(brand.installCommand);
  });
});

test.describe("release notes with markup", () => {
  const body = "<img src=x onerror=alert(1)><b>bold</b>";
  test.use({ feed: release(body) });

  test("are shown as text, not as elements", async ({ launch }) => {
    const { page } = await launch();
    await page.locator(".update-chip").click();
    const notes = page.getByRole("region", { name: "Release notes" });
    await expect(notes).toHaveText(body);
    await expect(notes.locator("img, b")).toHaveCount(0);
  });
});

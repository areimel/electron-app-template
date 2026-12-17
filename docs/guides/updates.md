# Update notices and the updater

The app can tell the user that a newer release exists and, on a Linux `.deb` install, download, check and install it. This guide says how it works, how a cloned app points it at its own releases, how to try it without cutting a release, and how to remove it. The code is `electron/features/update*.ts` (main) and `renderer/shell/Update*.tsx` (the page); `CLAUDE.md` has the short version ("Updates").

## How it works

Main asks `https://api.github.com/repos/<brand.repo>/releases/latest` when the app starts and then once a day, as long as the setting "Check for updates automatically" (`autoCheckUpdates`, Settings > About) is on. "Check for updates" in Settings > About and the command `shell.checkUpdates` (Ctrl/Cmd+Shift+U) check at once. Only a final release counts: a pre-release, a draft or a tag that is not `x.y.z` (with or without a leading `v`) is ignored. The answer is kept in `update-cache.json`, so a known update shows at the next start before any request is made.

When the release is newer than the running version, main sends one native notification for it (if notifications are on) and pushes the page an `UpdateState`. The title bar shows a chip ("0.2.0 available"); the chip, About and the palette all open the same dialog, which shows the release notes as plain text and the steps for this build's method. "Skip this version" saves `skippedVersion` and hides the chip and the notice until a newer release appears.

No update channel takes an argument. The release, its URLs and the downloaded file stay in main; the page sends "download", "install" and "restart" and nothing else.

## The three methods

`installMethod` in `updateModel.ts` picks one for each copy of the app, and the dialog says why when it is not `auto`.

- **auto.** A packaged build on Linux x64, with `/usr/bin/pkexec` and `/usr/bin/apt-get` present, and a release that has both assets. "Download and install" downloads `SHA256SUMS` and the `.deb` (only from this repository's release URLs, following redirects only to GitHub's own hosts), checks the sha256 while the file is written, and only then offers "Install". Install runs `pkexec apt-get install -y <file>`, so the system asks for the password; then "Restart to finish" quits through the close guard and starts the new version. A terminal command is also there behind "Update from a terminal instead".
- **command.** Linux, but not `auto`: a dev run, another processor, no `pkexec` or `apt-get`, or a release without the two assets. The dialog shows `brand.installCommand` with a copy button, and a button for the releases page.
- **page.** Windows and macOS: the dialog's button opens `brand.links.releases` in the browser. Nothing is installed from the app.

## Point it at your own releases

All of it comes from `shared/brand.ts`:

1. `repo`: your GitHub `owner/name`. This is the repository the app asks and the only one the download accepts.
2. `links.source` and `links.releases`: `https://github.com/<repo>` and `https://github.com/<repo>/releases`. `tests/brand.test.ts` fails if they disagree with `repo`.
3. `installCommand`: the terminal fallback, `curl -fsSL <your site>/install.sh | bash`. In the template it is the website's generated installer (`website/src/config/site.ts`, `website/src/pages/install.sh.ts`); if you do not ship that, use whatever installs your `.deb`. The test requires the `curl -fsSL <url>/install.sh | bash` shape.
4. Keep `packageName` and the `artifactName` prefix in `electron-builder.yml` equal (`start-a-new-app.md`, step 2).

A release the updater can install has two assets, named exactly:

- `<packageName>_<version>_amd64.deb` (what `pnpm dist` writes to `release/`; `<version>` has no `v`)
- `SHA256SUMS`, one line for the `.deb` in `sha256sum` output

The release tag is `v<version>` (or `<version>`), and the version must be a plain `x.y.z` and match `package.json`. To cut one:

```bash
pnpm dist
cd release && sha256sum <packageName>_<version>_amd64.deb > SHA256SUMS && cd ..
gh release create v<version> release/<packageName>_<version>_amd64.deb release/SHA256SUMS --target main
```

A release without the `.deb` or `SHA256SUMS` still produces a notice, but that build gets the `command` method. Mark a release you are not ready to offer as a pre-release; the app never offers it. The website's `install.sh` is different: it takes the newest release including pre-releases. Keep that in mind when you publish one.

The check uses `api.github.com`, which is in `NET_HOSTS` in `electron/features/netCore.ts`; a repository on another host needs a new fetch function and a new allowlist, not an edit of the list.

## Try it without a release

`APP_UPDATE_FEED=<file>` makes main read that JSON file instead of asking GitHub. It is read only when the app is not packaged, and a dev run with it set checks at start even if the automatic check is off. Save this as `/tmp/feed.json` (the asset URLs must be under `https://github.com/<repo>/releases/download/`, or they are dropped):

```json
{
  "tag_name": "v9.9.9",
  "body": "Fixes and a new Settings page.\n\n- One\n- Two",
  "published_at": "2026-12-17T10:00:00Z",
  "prerelease": false,
  "draft": false,
  "assets": [
    {
      "name": "electron-app-template_9.9.9_amd64.deb",
      "browser_download_url": "https://github.com/areimel/electron-app-template/releases/download/v9.9.9/electron-app-template_9.9.9_amd64.deb",
      "size": 90000000
    },
    {
      "name": "SHA256SUMS",
      "browser_download_url": "https://github.com/areimel/electron-app-template/releases/download/v9.9.9/SHA256SUMS",
      "size": 120
    }
  ]
}
```

Then:

```bash
APP_UPDATE_FEED=/tmp/feed.json pnpm dev
```

An unpackaged run is never `auto`, so on Linux this shows the chip, the notes and the `command` dialog (elsewhere the `page` dialog), which is the part you most often restyle. The chip also shows in a capture: `APP_UPDATE_FEED=/tmp/feed.json node scripts/capture.mjs --out shot.png --seed --delay 4000`. Download and install need a packaged build and a real release.

## Remove it

Delete, then run `pnpm typecheck && pnpm test`:

1. Files: `electron/features/update.ts`, `updateModel.ts`, `updateDownload.ts`, `updateDownloadCore.ts`; `electron/ipc/update.ts`; `shared/ipc/update.ts`; `renderer/hooks/useUpdate.ts`; `renderer/shell/UpdateBadge.tsx`, `UpdateDialog.tsx`, `UpdateCommand.tsx`, `updateViewModel.ts`, `update.css`; `tests/main/updateModel.test.ts`, `tests/main/updateDownload.test.ts`, `tests/updateViewModel.test.ts`.
2. `shared/ipc/index.ts`: the `updateIpc` import, the `update` entry in `IPC_PARTS` and the `...updateIpc` spread. `electron/ipc/index.ts`: the `update` import and its place in the list.
3. `electron/main.ts`: the import of `initUpdates`, `relaunchIfRequested`, `shutdownUpdates`; the `initUpdates()` call; and in `shutdown()` the `shutdownUpdates()` and `relaunchIfRequested()` lines. `electron/store/dataTransfer.ts`: the `clearUpdateCache` import and call.
4. `renderer/main.tsx`: the `./shell/update.css` import. `renderer/shell/AppShell.tsx`: `useUpdate`, `updateOpen`, `openUpdate`, `checkUpdates`, the `UpdateDialog` line, `!updateOpen` in `commandsEnabled`, and the `update` and `onUpdate` props. `TitleBar.tsx`: the two props and `<UpdateBadge />`. `ShellContext.tsx`: `openUpdate` in `ShellApi`. `useShellCommands.ts`: `checkUpdates` (option, handler, dependency).
5. `renderer/settings/AboutSection.tsx`: the "Updates" `Field` and its imports and hooks.
6. `shared/commands.ts`: the `shell.checkUpdates` command.
7. `shared/settings.ts`: `autoCheckUpdates`, `skippedVersion`, the `VERSION` pattern, their defaults and their lines in `healSettingsPatch`; update the settings tests that list the keys (`tests/store/settings.test.ts`).
8. `shared/brand.ts`: `repo`, `installCommand` and `links.releases`, and the matching test in `tests/brand.test.ts`. If nothing else uses `api.github.com`, take it out of `NET_HOSTS` (`electron/features/netCore.ts`) and fix any test that lists the hosts.
9. Docs: the "Updates" bullet and the other update lines in `CLAUDE.md`, this guide, and the changelog line.

An existing `update-cache.json` in a user's data folder is left behind, harmless.

## Not covered

- Run once by machine, never by a person: the real download (`downloadRelease` in headless Electron against the live v0.1.0 release downloaded, verified and cancelled correctly).
- Never run by a person or a machine: the `pkexec` password prompt and the `apt-get install`, the restart into the new version, the native notification, and the dialog on a real screen. The logic around them has unit tests (`tests/main/updateModel.test.ts`, `tests/main/updateDownload.test.ts`, `tests/updateViewModel.test.ts`).
- Windows and macOS only open the releases page. There is no `electron-updater`, no signing and no delta update (`not-built.md`).
- The only integrity check is the sha256 from the `SHA256SUMS` of the same release. It catches a damaged or swapped download, not a release published by someone who controls the repository.
- Debian and Ubuntu family only: other Linux systems get the terminal command.
- The app ignores pre-releases; the website's `install.sh` does not.

## Before you ship a real app

Two limits come from keeping this small, and both matter once other people install your app:

- The checksum is not a signature. `SHA256SUMS` comes from the same release as the `.deb`, so it catches a damaged or swapped download, not a release that someone with access to your GitHub account replaced. To close that, sign `SHA256SUMS` (minisign or GPG) with a key you keep offline, build the public key into the app, and check the signature in `runDownload` before the expected hash is taken from the file.
- The verified file waits in a folder the user owns until they click Install. `install()` hashes it again right before `pkexec` runs, which leaves only a very short window, but another program running as the same user could still swap the file in that moment and have it installed as root. To close that, have the privileged step make its own root-owned copy and check the hash there (a small helper run through `pkexec` in place of `apt-get` directly).

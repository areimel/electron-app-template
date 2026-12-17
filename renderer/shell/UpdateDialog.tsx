import { Button } from "../components/common/Button";
import { Dialog } from "../components/common/Dialog";
import { FieldError } from "../components/common/Field";
import { Spinner } from "../components/common/Spinner";
import type { UpdateApi } from "../hooks/useUpdate";
import { UpdateCommand } from "./UpdateCommand";
import { dialogModel, type UpdateAction, type UpdateActionId } from "./updateViewModel";

/** The update sheet: what is new, then the steps for this build's update method. Opened from the title bar chip, About and the palette. */
export function UpdateDialog({ update, onClose }: { update: UpdateApi; onClose(): void }) {
  const s = update.state;
  if (!s) return null;
  const m = dialogModel(s);

  const run: Record<UpdateActionId, () => void> = {
    download: update.download, cancel: update.cancel, install: update.install, restart: update.restart,
    openPage: () => { window.app.invoke("links:open", "releases").catch((e: unknown) => console.warn("links:open failed:", e)); },
    skip: () => { update.skip(); onClose(); },
    later: onClose,
  };
  const btn = (a: UpdateAction, variant: "primary" | "quiet" | "link", extra?: { className?: string }) =>
    <Button key={a.id} variant={variant} className={extra?.className} onClick={run[a.id]}>{a.label}</Button>;
  const [start, ...rest] = m.footer;

  return (
    <Dialog title={m.heading} size="md" onClose={onClose}
      footer={<>
        {start && btn(start, "link", { className: "dialog-foot-start" })}
        {rest.map((a) => btn(a, "quiet"))}
        {m.secondary.map((a) => btn(a, "quiet"))}
        {m.primary && btn(m.primary, "primary")}
      </>}>
      <p className="update-current">{m.current}</p>
      {m.showNotes && (
        <div className="update-notes" tabIndex={0} role="region" aria-label="Release notes">{s.release?.notes}</div>
      )}
      {m.lines.map((l) => <p key={l} className="update-line">{l}</p>)}
      {m.progress && (
        <div className="update-progress">
          <div className="update-bar" role="progressbar" aria-label="Download progress" aria-valuemin={0} aria-valuemax={100}
            aria-valuenow={m.progress.percent ?? undefined}>
            <span className="update-bar-fill" style={{ width: `${m.progress.percent ?? 0}%` }} />
          </div>
          <p className="update-line">{m.progress.percent === null ? m.progress.text || "Starting the download" : `${m.progress.percent}%, ${m.progress.text}`}</p>
        </div>
      )}
      {m.indeterminate && <Spinner label={m.lines[0] ?? "Working"} />}
      {m.error && <FieldError id="update-error">{m.error}</FieldError>}
      {m.command === "shown" && <UpdateCommand command={s.installCommand} />}
      {m.command === "disclosure" && (
        <details className="update-terminal">
          <summary>Update from a terminal instead</summary>
          <UpdateCommand command={s.installCommand} />
        </details>
      )}
    </Dialog>
  );
}

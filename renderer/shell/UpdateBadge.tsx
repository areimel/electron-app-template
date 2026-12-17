import type { UpdateState } from "../../shared/ipc/update";
import { badgeModel } from "./updateViewModel";

/** A quiet chip in the title bar: the new version number, or where the update is. Renders nothing when there is no news. */
export function UpdateBadge({ state, onOpen }: { state: UpdateState | null; onOpen(): void }) {
  const m = badgeModel(state);
  if (!m) return null;
  const versionFirst = m.label === "available";
  return (
    <button type="button" className="update-chip" title={m.title} aria-label={m.title} onClick={onOpen}>
      {versionFirst
        ? <><strong className="update-chip-version">{m.version}</strong> {m.label}</>
        : m.label}
    </button>
  );
}

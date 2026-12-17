import { Checkbox } from "../../components/common/Checkbox";
import { useCollection } from "../../hooks/useCollection";
import { WidgetFrame } from "../../widget/WidgetFrame";
import { openPreview } from "./tasksModel";
import "./tasksWidget.css";

const SHOWN = 6;

/** The first open tasks; ticking one completes it with the same update the Tasks sheet makes. No shell hooks: a widget has no toasts. */
export default function TasksWidget() {
  const { items, status, update } = useCollection("tasks");
  const { shown, more } = openPreview(items, SHOWN);
  const footer = more > 0 ? <span>{more} more</span> : undefined;
  return (
    <WidgetFrame footer={footer}>
      {status === "ready" && shown.length === 0 && <p className="widget-note">No open tasks</p>}
      {status === "error" && <p className="widget-note">Tasks could not be loaded</p>}
      {shown.length > 0 && (
        <ul className="tasks-widget-list" aria-label="Open tasks">
          {shown.map((t) => (
            <li key={t.id} className="tasks-widget-row">
              <Checkbox checked={t.done} label={t.title} className="tasks-widget-check"
                onChange={(done) => { update(t.id, { done }).catch((e: unknown) => console.error("Could not update the task:", e)); }} />
            </li>
          ))}
        </ul>
      )}
    </WidgetFrame>
  );
}

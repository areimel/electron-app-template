import { WIDGET_IDS, WIDGETS, MAX_OPACITY, MIN_OPACITY, type WidgetId, type WidgetsSnapshot } from "../../shared/widgets";
import { Button } from "../components/common/Button";
import { Field } from "../components/common/Field";
import { Segmented } from "../components/common/Segmented";
import { Slider } from "../components/common/Slider";
import { Switch } from "../components/common/Switch";
import { useWidgets, type WidgetsApi } from "../hooks/useWidgets";
import { useShell } from "../shell/ShellContext";
import { hideAllLabel, opacityText, widgetControls } from "./widgetsSectionModel";

function WidgetOptions({ id, snap, api, fail }: { id: WidgetId; snap: WidgetsSnapshot; api: WidgetsApi; fail: (e: unknown) => void }) {
  const name = WIDGETS[id].name;
  const c = widgetControls(snap.items[id], snap.capabilities);
  const run = (p: Promise<void>) => p.catch(fail);
  return (
    <div className="widgets-options">
      <Field label="Layer">
        <div className="widgets-control" inert={c.layer.disabled} aria-disabled={c.layer.disabled}>
          <Segmented label={`${name} layer`} options={c.layer.options} value={c.layer.value} onChange={(layer) => run(api.update(id, { layer }))} />
        </div>
      </Field>
      <Field label="Lock position">
        <Switch label={`${name}: lock position`} checked={c.locked.value} disabled={c.locked.disabled} onChange={(locked) => run(api.update(id, { locked }))} />
      </Field>
      <Field label="Opacity">
        <div className="widgets-control widgets-opacity" inert={c.opacity.disabled} aria-disabled={c.opacity.disabled}>
          <Slider label={`${name} opacity`} min={MIN_OPACITY} max={MAX_OPACITY} step={0.05} value={c.opacity.value}
            valueText={opacityText} onChange={(opacity) => run(api.update(id, { opacity }))} />
          <span className="widgets-opacity-value">{c.opacity.text}</span>
        </div>
      </Field>
      <Field label="Show on all workspaces">
        <Switch label={`${name}: show on all workspaces`} checked={c.allWorkspaces.value} disabled={c.allWorkspaces.disabled}
          onChange={(allWorkspaces) => run(api.update(id, { allWorkspaces }))} />
      </Field>
    </div>
  );
}

/** Desktop widgets: which are shown and how each behaves. Options appear only for a widget that is on. */
export function WidgetsSection() {
  const { toast } = useShell();
  const api = useWidgets();
  const snap = api.snapshot;
  if (!snap) return null;
  const fail = (e: unknown) => {
    console.error("Widgets", e);
    toast("error", "Could not change the widgets. Try again.");
  };
  return (
    <section className="settings-section" aria-labelledby="set-widgets">
      <h2 id="set-widgets">Widgets</h2>
      {snap.capabilities.reason && <p className="settings-note is-warning">{snap.capabilities.reason}</p>}
      {WIDGET_IDS.map((id) => (
        <div className="widgets-row" key={id}>
          <Field label={WIDGETS[id].name}>
            <Switch label={`Show ${WIDGETS[id].name}`} checked={snap.items[id].open} onChange={(open) => api.setOpen(id, open).catch(fail)} />
          </Field>
          {snap.items[id].open && <WidgetOptions id={id} snap={snap} api={api} fail={fail} />}
        </div>
      ))}
      <Field label="All widgets" hint="Hiding keeps your choices; showing brings the widgets back where they were. Reset positions centres them.">
        <Button variant="quiet" onClick={() => api.setHidden(!snap.hidden).catch(fail)}>{hideAllLabel(snap.hidden)}</Button>
        <Button variant="quiet" onClick={() => api.resetPositions().catch(fail)}>Reset positions</Button>
      </Field>
    </section>
  );
}

import { useCallback } from "react";
import { formatClock } from "../../../shared/ipc/timer";
import { Button } from "../../components/common/Button";
import { WidgetFrame } from "../../widget/WidgetFrame";
import { PRESET_MINUTES } from "./timerModel";
import { useTimer } from "./useTimer";
import "./timerWidget.css";

const WIDGET_PRESETS = [...PRESET_MINUTES].sort((a, b) => a - b);

export default function TimerWidget() {
  // A widget has no toasts; a failed call leaves the display as main last reported it.
  const onError = useCallback((message: string) => console.error(message), []);
  const { state, left, start, pause, resume, reset } = useTimer({ onError });

  if (!state) return <WidgetFrame><div className="timer-widget" /></WidgetFrame>;

  const { status } = state;
  const note = status === "done" ? "Time's up" : status === "paused" ? "Paused" : status === "running" ? "" : "Ready";
  const text = [note, status !== "idle" ? state.label : ""].filter(Boolean).join(": ");

  return (
    <WidgetFrame>
      <div className="timer-widget">
        <div className="timer-widget-clock" role="timer" aria-label="Time left">
          {formatClock(status === "idle" ? state.durationMs : left)}
        </div>
        <p className="timer-widget-status" aria-live="polite">{text || " "}</p>
        <div className="timer-widget-actions">
          {status === "idle" && WIDGET_PRESETS.map((m) => (
            <Button key={m} variant="quiet" onClick={() => start(m, "")}>{m} min</Button>
          ))}
          {status === "running" && <Button icon="pause" onClick={pause}>Pause</Button>}
          {status === "paused" && <Button icon="play" onClick={resume}>Resume</Button>}
          {status !== "idle" && <Button variant="quiet" onClick={reset}>Reset</Button>}
        </div>
      </div>
    </WidgetFrame>
  );
}

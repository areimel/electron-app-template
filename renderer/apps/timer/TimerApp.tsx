import { useCallback, useState } from "react";
import { MAX_LABEL, MAX_MINUTES, MIN_MINUTES, formatClock, type TimerState } from "../../../shared/ipc/timer";
import { Button } from "../../components/common/Button";
import { Segmented } from "../../components/common/Segmented";
import { TextField } from "../../components/common/TextField";
import { useCommandHandlers, useHint, useShell } from "../../shell/ShellContext";
import { PRESET_MINUTES, chosenMinutes, elapsedFraction } from "./timerModel";
import { useTimer } from "./useTimer";
import "./timer.css";

const PRESETS = PRESET_MINUTES.map((m) => ({ value: m, label: `${m} min` }));
const STATUS_TEXT = { idle: "Ready", running: "Running", paused: "Paused", done: "Time's up" } as const;

export default function TimerApp() {
  const { toast } = useShell();
  const hint = useHint();
  const [minutes, setMinutes] = useState("25");
  const [label, setLabel] = useState("");

  const onError = useCallback((message: string) => toast("error", message), [toast]);
  const onLoad = useCallback((s: TimerState) => {
    setMinutes(String(Math.round(s.durationMs / 60_000)));
    setLabel(s.label);
  }, []);
  const { state: timerState, left: runningLeft, start: startTimer, pause, resume, reset } = useTimer({ onError, onLoad });

  const chosen = chosenMinutes(minutes);
  const start = useCallback(() => {
    setMinutes(String(chosen));
    startTimer(chosen, label.trim());
  }, [chosen, label, startTimer]);

  const status = timerState?.status ?? "idle";
  const toggle = useCallback(() => {
    if (status === "running") pause();
    else if (status === "paused") resume();
    else start();
  }, [status, pause, resume, start]);
  useCommandHandlers({ "timer.toggle": toggle, "timer.reset": reset });

  if (!timerState) return <div className="app-root timer" />;

  const idle = status === "idle";
  const total = idle ? chosen * 60_000 : timerState.durationMs;
  const left = idle ? total : runningLeft;
  const elapsed = elapsedFraction(total, left);
  const mainLabel = { idle: "Start", running: "Pause", paused: "Resume", done: "Start again" }[status];

  return (
    <div className="app-root timer">
      <div className="timer-body">
        <div className="timer-clock" role="timer" aria-label="Time left">{formatClock(left)}</div>
        <div className="timer-rule" aria-hidden="true"><span style={{ width: `${elapsed * 100}%` }} /></div>
        <p className="timer-status" aria-live="polite">
          {STATUS_TEXT[status]}{status !== "idle" && status !== "done" && timerState.label ? `: ${timerState.label}` : ""}
        </p>

        <div className="timer-actions">
          <Button onClick={toggle} title={hint("timer.toggle")}>{mainLabel}</Button>
          <Button variant="quiet" onClick={reset} disabled={idle} title={hint("timer.reset")}>Reset</Button>
        </div>

        {(idle || status === "done") && (
          <div className="timer-setup">
            <TextField label="Label" value={label} maxLength={MAX_LABEL} placeholder="What are you working on?"
              onChange={setLabel} onEnter={start} />
            <div className="timer-length">
              <Segmented label="Length" options={PRESETS} value={Number(minutes)}
                onChange={(m) => setMinutes(String(m))} />
              <TextField label="Minutes" type="number" min={MIN_MINUTES} max={MAX_MINUTES} value={minutes}
                onChange={setMinutes} onEnter={start} className="timer-minutes" />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

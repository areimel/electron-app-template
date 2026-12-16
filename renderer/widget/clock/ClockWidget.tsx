import { useEffect, useState } from "react";
import { WidgetFrame } from "../WidgetFrame";
import { formatDay, formatTime, formatWeekday, msToNextMinute } from "./clockModel";
import "./clock.css";

/** A timeout chain lands each redraw on the minute boundary; no interval drifts, nothing runs between minutes. */
function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let id: ReturnType<typeof setTimeout>;
    const tick = () => {
      setNow(new Date());
      id = setTimeout(tick, msToNextMinute(Date.now()));
    };
    id = setTimeout(tick, msToNextMinute(Date.now()));
    return () => clearTimeout(id);
  }, []);
  return now;
}

export default function ClockWidget() {
  const now = useNow();
  const { time, period } = formatTime(now);
  return (
    <WidgetFrame>
      <div className="clock-face">
        <div className="clock-time" aria-label={`${time} ${period}`.trim()}>
          <span className="clock-digits">{time}</span>
          {period && <span className="clock-period label">{period}</span>}
        </div>
        <div className="clock-date">{formatWeekday(now)}, {formatDay(now)}</div>
      </div>
    </WidgetFrame>
  );
}

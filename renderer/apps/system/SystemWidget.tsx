import { BarList } from "../../components/common/BarList";
import { WidgetFrame } from "../../widget/WidgetFrame";
import { formatBytes } from "../../utils/format";
import { wholePercent } from "./systemFormat";
import { useSystem } from "./useSystem";
import "./systemWidget.css";

/** Two meters, the percentages as the one bold element. Same data and hook as the System sheet. */
export default function SystemWidget() {
  const { sample, error } = useSystem();
  if (error || !sample) {
    return <WidgetFrame><p className="widget-note">{error ? "Could not read system information." : "Reading…"}</p></WidgetFrame>;
  }
  const items = [
    { id: "cpu", label: "CPU", count: wholePercent(sample.cpuPercent, 100) },
    { id: "mem", label: "Memory", count: wholePercent(sample.memUsedBytes, sample.memTotalBytes) },
  ];
  return (
    <WidgetFrame footer={`${formatBytes(sample.memUsedBytes)} of ${formatBytes(sample.memTotalBytes)}`}>
      <div className="system-widget">
        <BarList items={items} max={100} tone="quiet" ariaLabel="CPU and memory in use, percent" className="system-widget-meters" />
      </div>
    </WidgetFrame>
  );
}

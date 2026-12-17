import { useEffect } from "react";
import { WidgetFrame } from "../../widget/WidgetFrame";
import { plural, relativeTime } from "./relativeTime";
import { useNews } from "./useNews";
import "./newsWidget.css";

const SHOWN = 5;
const REFRESH_MS = 15 * 60_000;

/** The address is looked up by main from the story id; the widget never holds a URL. A story without a link opens its discussion. */
function open(id: number, hasLink: boolean): void {
  window.app.invoke("news:open", id, hasLink ? "article" : "comments")
    .catch((e: unknown) => console.error("Could not open the story:", e));
}

/** The top five headlines. The cache is shown at once; main downloads only when it is stale, and every 15 minutes we ask again. */
export default function NewsWidget() {
  const { page, error, reload } = useNews("top");
  useEffect(() => {
    const id = setInterval(reload, REFRESH_MS);
    return () => clearInterval(id);
  }, [reload]);
  const items = (page?.items ?? []).slice(0, SHOWN);
  const now = Date.now();
  const footer = page?.offline && items.length > 0 ? <span role="status">Offline</span> : undefined;

  let body;
  if (items.length > 0) {
    body = (
      <ul className="news-widget-list" aria-label="Top stories">
        {items.map((s) => (
          <li key={s.id} className="news-widget-row">
            <button type="button" className="news-widget-item" onClick={() => open(s.id, s.host !== null)}>
              <span className="news-widget-title">{s.title}</span>
              <span className="news-widget-meta">
                {[s.host, `${s.score} points`, plural(s.comments, "comment"), relativeTime(s.time, now)].filter(Boolean).join(", ")}
              </span>
            </button>
          </li>
        ))}
      </ul>
    );
  } else if (page) {
    body = <p className="widget-note">{page.offline ? "Offline, nothing saved yet" : "No stories right now"}</p>;
  } else if (error) {
    body = <p className="widget-note">Stories could not be loaded</p>;
  } else {
    body = <p className="widget-note">Loading stories</p>;
  }
  return <WidgetFrame footer={footer}>{body}</WidgetFrame>;
}

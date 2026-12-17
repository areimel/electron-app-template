import { useCallback, useEffect, useRef, useState } from "react";
import type { NewsFeed, NewsPage } from "../../../shared/ipc/news";
import { isSuperseded } from "../../../shared/superseded";
import { useAppEvent } from "../../hooks/useAppEvent";
import { errorMessage } from "../../utils/errorMessage";

export interface NewsState {
  /** Stories for the selected feed, or null until they arrive (a page for another feed is never shown). */
  page: NewsPage | null;
  loading: boolean;
  /** The last request failed (not offline: that is a page with `offline` set). */
  error: string | null;
  refresh(): void;
  /** Asks again without forcing a download and without the loading state: main downloads only when its cache is stale. */
  reload(): void;
}

/**
 * Loads the selected feed through main. Only the latest request may touch state: switching feeds or pressing
 * refresh makes every earlier response irrelevant, even if it arrives later.
 */
export function useNews(feed: NewsFeed): NewsState {
  const [page, setPage] = useState<NewsPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const request = useRef(0);

  // `quiet` re-reads the list without the loading state, so a push from main does not flicker the page.
  const load = useCallback((refresh: boolean, quiet = false) => {
    const id = ++request.current;
    if (!quiet) setLoading(true);
    window.app.invoke("news:list", { feed, refresh }).then(
      (p) => {
        if (id !== request.current) return;
        setPage(p); setError(null); setLoading(false);
      },
      (e: unknown) => {
        if (id !== request.current) return;   // a newer request owns the state
        setLoading(false);                    // superseded or failed, the latest request is over: never leave loading stuck
        if (!isSuperseded(e)) setError(errorMessage(e));
      },
    );
  }, [feed]);

  // Another window (or this one) downloaded the feed: read the fresh cache.
  useAppEvent("news:changed", (changed) => { if (changed === feed) load(false, true); });

  useEffect(() => { setError(null); load(false); }, [load]);

  return {
    page: page?.feed === feed ? page : null,
    loading, error,
    refresh: useCallback(() => load(true), [load]),
    reload: useCallback(() => load(false, true), [load]),
  };
}

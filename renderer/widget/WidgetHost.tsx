import { Suspense } from "react";
import { useTheme } from "../theme/useTheme";
import { WidgetBoundary } from "./WidgetBoundary";
import { WIDGET_COMPONENTS } from "./registry";
import { WidgetSelfContext, useWidgetSelf } from "./useWidgetSelf";

/** The root of a widget window: theme, the widget's own state, an error boundary and the lazy widget for `window.app.widget`. */
export function WidgetHost() {
  useTheme();   // settings:get and settings:changed only
  const self = useWidgetSelf();
  const id = window.app.widget;
  if (!id) return <p className="widget-note">This page is only for widget windows.</p>;
  const Widget = WIDGET_COMPONENTS[id];
  return (
    <WidgetSelfContext.Provider value={self}>
      <WidgetBoundary>
        <Suspense fallback={null}><Widget /></Suspense>
      </WidgetBoundary>
    </WidgetSelfContext.Provider>
  );
}

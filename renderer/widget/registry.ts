import { lazy, type ComponentType, type LazyExoticComponent } from "react";
import type { WidgetId } from "../../shared/widgets";

/** One lazy component per widget id. A widget is a default export that renders a <WidgetFrame>. */
export const WIDGET_COMPONENTS: Record<WidgetId, LazyExoticComponent<ComponentType>> = {
  clock: lazy(() => import("./clock/ClockWidget")),
  timer: lazy(() => import("../apps/timer/TimerWidget")),
  system: lazy(() => import("../apps/system/SystemWidget")),
  tasks: lazy(() => import("../apps/tasks/TasksWidget")),
  news: lazy(() => import("../apps/news/NewsWidget")),
};

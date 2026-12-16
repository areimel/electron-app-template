import { Component, type ErrorInfo, type ReactNode } from "react";
import { WidgetFrame } from "./WidgetFrame";

interface State { error: Error | null }

/** A small error boundary for a widget window. (The shell's ErrorBoundary needs ShellContext, so it is not used here.) */
export class WidgetBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null };
  static getDerivedStateFromError(error: Error): State { return { error }; }
  componentDidCatch(error: Error, info: ErrorInfo) { console.error("Widget crashed:", error, info.componentStack); }
  render() {
    if (!this.state.error) return this.props.children;
    return <WidgetFrame><p className="widget-note">This widget stopped working. Close it and open it again.</p></WidgetFrame>;
  }
}

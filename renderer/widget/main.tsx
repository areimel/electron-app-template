import "../bootstrap";
import { createRoot } from "react-dom/client";
import { WidgetHost } from "./WidgetHost";
import "./widget.css";

document.documentElement.dataset.widget = window.app.widget ?? "";

createRoot(document.getElementById("root")!).render(<WidgetHost />);

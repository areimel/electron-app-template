import "./bootstrap";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./shell/shell.css";
import "./shell/update.css";

createRoot(document.getElementById("root")!).render(<App />);

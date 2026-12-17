// What both pages (the app and a widget window) do before React renders: fonts, theme and base styles, and the
// first-paint theme variant. Import it first from each entry.
import "@fontsource/barlow/400.css";
import "@fontsource/barlow/500.css";
import "@fontsource/barlow/600.css";
import "@fontsource/barlow-condensed/500.css";
import "@fontsource/barlow-condensed/600.css";
import "./theme/index.css";
import "./styles/index.css";

// Set before the first paint so the window never flashes the wrong theme (main passes it to the preload).
const initial = window.app.initialTheme;
document.documentElement.dataset.theme = initial.theme;
document.documentElement.dataset.mode = initial.mode;
document.documentElement.dataset.contrast = initial.contrast;
document.documentElement.dataset.platform = window.app.platform;

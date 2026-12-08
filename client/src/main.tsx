import { createRoot } from "react-dom/client";
import "@fontsource-variable/geist/wght.css";
import "@fontsource-variable/geist-mono/wght.css";
import App from "./App";
import { TooltipProvider } from "./components/ui/tooltip";
import "./index.css";
import "./styles/refine.css";
import "./styles/viz.css";

if (!window.location.hash) {
  window.location.hash = "#/";
}

createRoot(document.getElementById("root")!).render(<TooltipProvider delayDuration={200}><App /></TooltipProvider>);

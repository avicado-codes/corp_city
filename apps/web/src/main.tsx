import { createRoot } from "react-dom/client";
import "./theme/tokens.css";
import { App } from "./App";

// No StrictMode: its dev-only double mount breaks drei's <Html> labels in the 3D floor.
createRoot(document.getElementById("root")!).render(<App />);

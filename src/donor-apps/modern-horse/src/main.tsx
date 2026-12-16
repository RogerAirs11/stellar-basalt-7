import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App";
import { initAppearance } from "./appearance";
import { HORSES } from "./data";

initAppearance();

// Public startup has no registry fetch and no fictional list fallback.
// The optional advanced preview requests its own bounded page.
HORSES.length = 0;

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
);

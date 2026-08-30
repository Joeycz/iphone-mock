import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { StudioCanvas } from "./StudioCanvas";
import "./studio.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <StudioCanvas />
  </StrictMode>,
);

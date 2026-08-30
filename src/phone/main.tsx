import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <main>
      <h1>iphone-mock companion</h1>
      <p>Motion permission and pairing come in later PRs. No 3D on this page.</p>
    </main>
  </StrictMode>,
);

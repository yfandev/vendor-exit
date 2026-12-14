import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import "../styles/theme";
import "../agent/agent.css";

import { LivePage } from "./LivePage";

const root = document.getElementById("root");
if (!root) throw new Error("Missing live mount element.");

createRoot(root).render(
  <StrictMode>
    <LivePage />
  </StrictMode>,
);

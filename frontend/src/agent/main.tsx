import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import "../styles/theme";
import "./agent.css";

import { AgentPage } from "./AgentPage";

const root = document.getElementById("root");
if (!root) throw new Error("Missing agent mount element.");

createRoot(root).render(
  <StrictMode>
    <AgentPage />
  </StrictMode>,
);

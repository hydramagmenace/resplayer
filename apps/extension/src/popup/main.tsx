import "../../../../packages/ui/src/tokens.css";
import "./popup.css";
import React from "react";
import { createRoot } from "react-dom/client";
import { PopupApp } from "./PopupApp";

const rootEl = document.getElementById("root");
if (rootEl) {
  createRoot(rootEl).render(
    <React.StrictMode>
      <PopupApp />
    </React.StrictMode>
  );
}

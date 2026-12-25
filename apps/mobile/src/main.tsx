import React from "react";
import { createRoot } from "react-dom/client";
import AnHooshScreen from "./AnHoosh";
import "./index.css";

createRoot(document.getElementById("root")!).render(
  <React.StrictMode><AnHooshScreen onBack={() => undefined} /></React.StrictMode>,
);

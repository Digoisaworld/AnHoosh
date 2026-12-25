import React from "react";
import { createRoot } from "react-dom/client";
import WebHooshProduction from "./web/WebHooshProduction";
import "./index.css";

function App() {
  const handleAuthRequired = () => {
    window.alert("ورود با حساب Google در مرحله احراز هویت مستقل فعال خواهد شد.");
  };
  return (
    <WebHooshProduction
      onNavigate={() => undefined}
      onAuthRequired={handleAuthRequired}
    />
  );
}

createRoot(document.getElementById("root")!).render(
  <React.StrictMode><App /></React.StrictMode>,
);

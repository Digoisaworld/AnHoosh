import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import WebHooshProduction from "./web/WebHooshProduction";
import "./index.css";

const API_BASE = (import.meta.env.VITE_HOOSH_API_URL || "/api").replace(/\/$/, "");

function tokenExpired(token: string) {
  try {
    const encoded = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = encoded.padEnd(Math.ceil(encoded.length / 4) * 4, "=");
    const claims = JSON.parse(atob(padded));
    return typeof claims.exp !== "number" || claims.exp * 1000 <= Date.now() + 30000;
  } catch {
    return true;
  }
}

function App() {
  const [ready, setReady] = useState(false);
  const handleAuthRequired = () => window.location.assign(`${API_BASE}/auth/google`);

  useEffect(() => {
    const onAuthRequired = () => handleAuthRequired();
    window.addEventListener("anhoosh:auth-required", onAuthRequired);
    const bootstrap = async () => {
      try {
        const params = new URLSearchParams(window.location.search);
        const code = params.get("code");
        if (code) {
          try {
            const response = await fetch(`${API_BASE}/auth/exchange`, {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ code }),
            });
            const result = await response.json();
            if (!response.ok || !result.accessToken) throw new Error("Google sign-in exchange failed");
            localStorage.setItem("anhoosh:accessToken", result.accessToken);
            localStorage.removeItem("anhoosh:guestToken");
          } finally {
            params.delete("code");
            const query = params.toString();
            history.replaceState({}, "", window.location.pathname + (query ? `?${query}` : "") + window.location.hash);
          }
        }
        for (const key of ["anhoosh:accessToken", "anhoosh:guestToken"]) {
          const token = localStorage.getItem(key);
          if (token && tokenExpired(token)) localStorage.removeItem(key);
        }
        if (!localStorage.getItem("anhoosh:accessToken") && !localStorage.getItem("anhoosh:guestToken")) {
          const response = await fetch(`${API_BASE}/auth/guest`, { method: "POST" });
          const result = await response.json();
          if (!response.ok || !result.accessToken) throw new Error(result.error || "Guest session unavailable");
          localStorage.setItem("anhoosh:guestToken", result.accessToken);
        }
      } catch (error) {
        console.error("AnHoosh session bootstrap failed", error);
      } finally {
        setReady(true);
      }
    };
    void bootstrap();
    return () => window.removeEventListener("anhoosh:auth-required", onAuthRequired);
  }, []);

  if (!ready) return <div dir="rtl" style={{minHeight:"100dvh",display:"grid",placeItems:"center",background:"#031522",color:"#e5e7eb",fontFamily:"Vazirmatn,sans-serif"}}>در حال آماده‌سازی آن هوش…</div>;
  return <WebHooshProduction onNavigate={() => undefined} onAuthRequired={handleAuthRequired} />;
}

createRoot(document.getElementById("root")!).render(
  <React.StrictMode><App /></React.StrictMode>,
);

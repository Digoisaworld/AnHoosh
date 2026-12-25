import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import AnHooshScreen from "./AnHoosh";
import "./index.css";

const API_BASE = (import.meta.env.VITE_HOOSH_API_URL || "/api").replace(/\/$/, "");

if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => {
    void navigator.serviceWorker.register("/sw.js").catch((error) => {
      console.error("AnHoosh PWA service worker registration failed", error);
    });
  });
}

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
        console.error("AnHoosh mobile session bootstrap failed", error);
      } finally {
        setReady(true);
      }
    };
    void bootstrap();
    return () => window.removeEventListener("anhoosh:auth-required", onAuthRequired);
  }, []);

  if (!ready) return <div dir="rtl" style={{minHeight:"100dvh",display:"grid",placeItems:"center",background:"#031522",color:"#e5e7eb",fontFamily:"Vazirmatn,sans-serif"}}>در حال آماده‌سازی آن هوش…</div>;
  return <AnHooshScreen onBack={() => undefined} />;
}

createRoot(document.getElementById("root")!).render(
  <React.StrictMode><App /></React.StrictMode>,
);

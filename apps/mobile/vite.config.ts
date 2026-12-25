import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": path.resolve(__dirname, "./src") } },
  server: { host: "0.0.0.0", port: 5175, strictPort: true, proxy: { "/api": { target: process.env.HOOSH_API_PROXY_TARGET || "http://127.0.0.1:4008", changeOrigin: true } }, } ,
  preview: { host: "0.0.0.0", port: 4175, strictPort: true },
  build: { sourcemap: false, outDir: "dist", emptyOutDir: true },
});

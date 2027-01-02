import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const target = env.VITE_API_TARGET || "http://localhost:5000";
  return {
    plugins: [react()],
    build: {
      rollupOptions: {
        output: {
          manualChunks: {
            "react-vendor": ["react", "react-dom", "react-router-dom"],
            "query-net": ["@tanstack/react-query", "axios", "@microsoft/signalr"],
            "i18n-ui": ["i18next", "react-i18next", "lucide-react"],
          },
        },
      },
    },
    server: { port: 5173, proxy: { "/api": { target, changeOrigin: true }, "/hubs": { target, changeOrigin: true, ws: true } } },
  };
});

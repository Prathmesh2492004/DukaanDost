import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // send /api calls to the Express server while developing
    proxy: { "/api": "http://localhost:5000" },
  },
  build: {
    rollupOptions: {
      // keep the big chart library in its own file so the app itself loads faster
      output: { manualChunks: { charts: ["recharts"], vendor: ["react", "react-dom", "react-router-dom", "axios"] } },
    },
  },
});

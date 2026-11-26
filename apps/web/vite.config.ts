import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const target = process.env.CORP_SERVER ?? "http://127.0.0.1:8787";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5180,
    host: "127.0.0.1",
    proxy: {
      "/api": target,
      "/runs": target,
      "/ws": { target: target.replace(/^http/, "ws"), ws: true },
    },
  },
});

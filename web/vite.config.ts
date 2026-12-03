import { defineConfig } from "vite";

// Hostnames the Pi is reached by on the LAN and tailnet.
const allowedHosts = ["pi5", "pi5.local", ".ts.net"];

// Relative base so the static build works from any path or file host.
export default defineConfig({
  base: "./",
  server: { allowedHosts },
  preview: { allowedHosts },
});

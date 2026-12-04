import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { defineConfig } from "vite";
import type { Plugin } from "vite";
import { assertSingleBundle, fillServiceWorker, precacheUrls } from "./src/precache.ts";

// Hostnames the Pi is reached by on the LAN and tailnet.
const allowedHosts = ["pi5", "pi5.local", ".ts.net"];

function listFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(dir, join(entry.parentPath, entry.name)));
}

// Writes dist/sw.js from src/sw.js with the finished build's file list and a
// content hash. Hand-rolled instead of a PWA plugin: it is this one hook.
function serviceWorker(): Plugin {
  return {
    name: "solitaire-service-worker",
    apply: "build",
    writeBundle({ dir }) {
      if (!dir) throw new Error("service worker: build has no output directory");
      const urls = precacheUrls(listFiles(dir));
      assertSingleBundle(urls);
      const hash = createHash("sha256");
      for (const url of urls) hash.update(url).update(readFileSync(join(dir, url)));
      const template = readFileSync(new URL("./src/sw.js", import.meta.url), "utf8");
      const version = hash.digest("hex").slice(0, 16);
      writeFileSync(join(dir, "sw.js"), fillServiceWorker(template, { version, urls }));
    },
  };
}

// Relative base so the static build works from any path or file host.
export default defineConfig({
  base: "./",
  plugins: [serviceWorker()],
  server: { allowedHosts },
  preview: { allowedHosts },
});

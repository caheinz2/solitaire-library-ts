import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, loadEnv } from "vite";
import type { Plugin } from "vite";
import { assertSingleBundle, fillServiceWorker, precacheUrls } from "./src/precache.ts";

// Dev and preview servers only answer to localhost unless told otherwise.
// Extra hostnames come from DEV_ALLOWED_HOSTS (comma-separated; a leading dot
// allows subdomains) in an untracked web/.env.local, so machine-specific
// names stay out of the repo.
const parseHosts = (raw: string | undefined): string[] | undefined => {
  const hosts = (raw ?? "")
    .split(",")
    .map((host) => host.trim())
    .filter(Boolean);
  return hosts.length > 0 ? hosts : undefined;
};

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
export default defineConfig(({ mode }) => {
  // Look next to this file rather than in the working directory, so the
  // setting applies however Vite is started. Empty prefix: read the
  // unprefixed variable here without exposing it to client code (only
  // VITE_* reach import.meta.env).
  const configDir = fileURLToPath(new URL(".", import.meta.url));
  const allowedHosts = parseHosts(loadEnv(mode, configDir, "").DEV_ALLOWED_HOSTS);
  return {
    base: "./",
    // When the bundle was built, for the layout diagnostics (STATS, then INFO),
    // so a phone can show which deploy it is running.
    define: {
      __BUILD_TIME__: JSON.stringify(
        `${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC`,
      ),
    },
    plugins: [serviceWorker()],
    server: allowedHosts ? { allowedHosts } : {},
    preview: allowedHosts ? { allowedHosts } : {},
  };
});

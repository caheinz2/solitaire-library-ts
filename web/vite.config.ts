import { defineConfig, loadEnv } from "vite";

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

// Relative base so the static build works from any path or file host.
export default defineConfig(({ mode }) => {
  // Empty prefix: read the unprefixed variable here without exposing it to
  // client code (only VITE_* reach import.meta.env).
  const allowedHosts = parseHosts(loadEnv(mode, process.cwd(), "").DEV_ALLOWED_HOSTS);
  return {
    base: "./",
    server: allowedHosts ? { allowedHosts } : {},
    preview: allowedHosts ? { allowedHosts } : {},
  };
});

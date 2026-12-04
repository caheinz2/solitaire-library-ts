// Build-time helpers for the offline service worker (see vite.config.ts and
// sw.js). Pure so the precache rules can be unit tested.

// The worker itself is fetched by the browser's update check, never from the
// cache. Source maps are only for dev tools, so offline play doesn't need them.
const SKIP = [/^sw\.js$/, /\.map$/];

/**
 * The URLs (relative to the worker's scope) to precache for a build, given
 * the paths of every file in the build output. Sorted so the same build
 * always gives the same worker.
 */
export function precacheUrls(paths: ReadonlyArray<string>): string[] {
  return paths
    .map((path) => path.replaceAll("\\", "/"))
    .filter((path) => !SKIP.some((pattern) => pattern.test(path)))
    .sort();
}

/**
 * Fills the build's version and precache list into the worker template.
 * The version changes whenever any built file does, which makes the new
 * sw.js byte-different, which is what makes browsers install the update.
 */
export function fillServiceWorker(
  template: string,
  build: { readonly version: string; readonly urls: ReadonlyArray<string> },
): string {
  if (!template.includes('"__VERSION__"') || !template.includes("__PRECACHE__")) {
    throw new Error("service worker template is missing its placeholders");
  }
  return template
    .replace('"__VERSION__"', JSON.stringify(build.version))
    .replace("__PRECACHE__", JSON.stringify(build.urls));
}

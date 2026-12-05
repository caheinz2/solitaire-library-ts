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
  return (
    template
      // Function replacers, so a `$` in a file name isn't read as a pattern.
      .replace('"__VERSION__"', () => JSON.stringify(build.version))
      .replace("__PRECACHE__", () => JSON.stringify(build.urls))
  );
}

/**
 * The worker takes over as soon as a new build is installed and drops the old
 * build's cache (sw.js). That is only safe while a running page never fetches
 * a hashed asset after startup, i.e. while the build is a single JS bundle.
 * Fail the build if that stops being true rather than break open pages after
 * a deploy; the fix then is to keep old caches around or stop skipWaiting.
 */
export function assertSingleBundle(urls: ReadonlyArray<string>): void {
  const assets = urls.filter((url) => url.startsWith("assets/"));
  if (assets.length !== 1 || !assets[0]?.endsWith(".js")) {
    throw new Error(
      `service worker: expected one JS bundle in assets/, found ${JSON.stringify(assets)}; ` +
        "see assertSingleBundle in web/src/precache.ts",
    );
  }
}

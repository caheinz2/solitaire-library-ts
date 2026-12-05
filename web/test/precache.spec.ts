import { assertSingleBundle, fillServiceWorker, precacheUrls } from "../src/precache";

describe("precacheUrls", () => {
  it("lists every build file except the worker and source maps, sorted", () => {
    expect(
      precacheUrls([
        "sw.js",
        "index.html",
        "assets/index-abc.js",
        "assets/index-abc.js.map",
        "manifest.webmanifest",
        "icons/icon-192.png",
      ]),
    ).toEqual(["assets/index-abc.js", "icons/icon-192.png", "index.html", "manifest.webmanifest"]);
  });

  it("uses URL slashes for Windows-style paths", () => {
    expect(precacheUrls(["assets\\index-abc.js"])).toEqual(["assets/index-abc.js"]);
  });

  it("keeps files that only contain sw.js in their path", () => {
    expect(precacheUrls(["assets/sw.js-helper.js"])).toEqual(["assets/sw.js-helper.js"]);
  });
});

describe("fillServiceWorker", () => {
  const template = 'const VERSION = "__VERSION__";\nconst PRECACHE = __PRECACHE__;\n';

  it("inserts names containing $ literally", () => {
    expect(fillServiceWorker(template, { version: "v", urls: ["a$&b.png"] })).toContain(
      '["a$&b.png"]',
    );
  });

  it("fills in the version and precache list as JS literals", () => {
    expect(
      fillServiceWorker(template, { version: "abc123", urls: ["index.html", "assets/a.js"] }),
    ).toBe('const VERSION = "abc123";\nconst PRECACHE = ["index.html","assets/a.js"];\n');
  });

  it("produces a different worker for a different build", () => {
    const a = fillServiceWorker(template, { version: "v1", urls: ["index.html"] });
    const b = fillServiceWorker(template, { version: "v2", urls: ["index.html"] });
    expect(a).not.toBe(b);
  });

  it("refuses a template without placeholders rather than ship a broken worker", () => {
    expect(() => fillServiceWorker("const VERSION = 1;", { version: "v1", urls: [] })).toThrow();
  });
});

describe("assertSingleBundle", () => {
  it("accepts a build whose only asset is the JS bundle", () => {
    expect(() =>
      assertSingleBundle(["assets/index-abc.js", "icons/icon-192.png", "index.html"]),
    ).not.toThrow();
  });

  it("rejects extra hashed assets, which an open page could still need after a deploy", () => {
    expect(() => assertSingleBundle(["assets/index-abc.js", "assets/chunk-def.js"])).toThrow();
    expect(() => assertSingleBundle(["assets/index-abc.js", "assets/font-123.woff2"])).toThrow();
  });
});

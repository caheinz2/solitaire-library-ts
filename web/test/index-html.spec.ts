import { readFileSync } from "node:fs";

import { STATUS_STRIP_H } from "../src/viewport-fit";

// Guards for the parts of the iPhone layout fix (issue #39) that live in
// index.html, where no type checker or other test would notice them change.
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

// The declarations of the first rule for `selector` (a top-level rule comes
// before the same selector inside @supports or @media).
const rule = (selector: string): string => {
  const start = html.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`no rule for ${selector}`);
  return html.slice(start, html.indexOf("}", start));
};

describe("index.html, for installed iPhone apps", () => {
  it("doesn't ask iOS to draw the page under the status bar", () => {
    // Apple has deprecated black-translucent; without the meta tag the app
    // starts below the status bar and iOS paints the bar in the strip's colour.
    expect(html).not.toMatch(/<meta[^>]*apple-mobile-web-app-status-bar-style/);
  });

  it("asks for the safe-area insets", () => {
    expect(html).toMatch(/<meta name="viewport" content="[^"]*viewport-fit=cover/);
  });

  it("has an opaque status strip as tall as the board expects", () => {
    expect(html).toMatch(/<div id="status-strip"/);
    const strip = rule("#status-strip");
    expect(strip).toContain("position: fixed;");
    expect(strip).toContain("top: 0;");
    expect(strip).toContain("left: 0;");
    expect(strip).toContain("right: 0;");
    expect(strip).toContain(`height: calc(env(safe-area-inset-top, 0px) + ${STATUS_STRIP_H}px);`);
    // WebKit only extends an opaque colour into the status bar.
    expect(strip).toMatch(/background-color: #[0-9a-f]{6};/);
    expect(strip).not.toContain("backdrop-filter");
    // WebKit finds it by hit testing, which may skip pointer-events: none.
    expect(strip).not.toContain("pointer-events");
  });

  it("measures the viewport and insets with a fixed probe", () => {
    expect(html).toMatch(/<div id="viewport-probe"/);
    const probe = rule("#viewport-probe");
    expect(probe).toContain("position: fixed;");
    expect(probe).toContain("inset: 0;");
    expect(probe).toContain("box-sizing: border-box;");
    for (const side of ["top", "right", "bottom", "left"]) {
      expect(probe).toContain(`env(safe-area-inset-${side}, 0px)`);
    }
  });

  it("places the board in the probe's coordinates", () => {
    expect(rule("#frame")).toContain("position: fixed;");
  });

  it("never sizes the page from vh or lvh units", () => {
    // 100lvh is the whole screen, status bar included, in an app that starts
    // below the status bar (WebKit 316008); it may only cap a min-height.
    expect(html).not.toMatch(/(?<![-\w])height:\s*100[lds]?vh/);
    expect(html).toContain("min-height: min(100lvh, calc(100% + env(safe-area-inset-top, 0px)));");
  });
});

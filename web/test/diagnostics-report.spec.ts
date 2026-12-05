import { formatDiagnostics } from "../src/diagnostics-report";
import type { DiagnosticsSnapshot } from "../src/diagnostics-report";

const snapshot: DiagnosticsSnapshot = {
  build: "index-AbC123.js, built 2026-12-05 10:00 UTC",
  worker: "controls this page, solitaire-xyz",
  displayMode: "standalone",
  userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X)",
  readings: {
    fixedW: 390,
    fixedH: 797,
    clientW: 391,
    clientH: 798,
    innerW: 392,
    innerH: 844,
    screenW: 390,
    screenH: 844,
    insets: { top: 1, right: 2, bottom: 34, left: 4 },
    standalone: true,
    ios: true,
  },
  visualViewport: { width: 390, height: 796.5, offsetLeft: 0, offsetTop: 3, scale: 1 },
  screenAvail: { w: 390, h: 800 },
  screenPosition: { x: 0, y: 0 },
  orientation: "portrait-primary",
  dpr: 3,
  units: { vh: 844, svh: 797, lvh: 844, dvh: 797 },
  stage: { mode: "ios-app-below-status-bar", box: { x: 4, y: 12, w: 384, h: 751 }, stripH: 13 },
  fit: { screenH: 372, scale: 2, frame: { x: 3, y: 13, w: 386, h: 744 } },
  frameDrawn: { x: 3, y: 13, w: 386, h: 744 },
  fitLog: [{ at: 12.4, trigger: "start", box: { x: 4, y: 12, w: 384, h: 751 }, scale: 2 }],
};

describe("formatDiagnostics", () => {
  const text = formatDiagnostics(snapshot);

  it("shows which build is running and how it was launched", () => {
    expect(text).toContain("index-AbC123.js, built 2026-12-05 10:00 UTC");
    expect(text).toContain("solitaire-xyz");
    expect(text).toContain("standalone, installed, iOS");
    expect(text).toContain("iPhone OS 26_1");
  });

  it("shows every viewport reading", () => {
    expect(text).toContain("inner    392 x 844");
    expect(text).toContain("client   391 x 798");
    expect(text).toContain("fixed    390 x 797");
    expect(text).toContain("visual   390 x 796.50 at 0,3, scale 1");
    expect(text).toContain("screen   390 x 844, avail 390 x 800, at 0,0, portrait-primary");
    expect(text).toContain("dpr      3");
    expect(text).toContain("insets   top 1, right 2, bottom 34, left 4");
    expect(text).toContain("units    100vh 844, svh 797, lvh 844, dvh 797");
  });

  it("shows where the board went and why", () => {
    expect(text).toContain("mode     ios-app-below-status-bar");
    expect(text).toContain("box      384 x 751 at 4,12, strip 13");
    expect(text).toContain("board    386 x 744 at 3,13, scale 2, 372 rows");
    expect(text).toContain("drawn    386 x 744 at 3,13");
    expect(text).toContain("fit      12ms start: 384 x 751 at 4,12, scale 2");
  });

  it("copes without a visual viewport or a status strip", () => {
    const plain = formatDiagnostics({
      ...snapshot,
      visualViewport: null,
      stage: { ...snapshot.stage, mode: "browser", stripH: 0 },
    });
    expect(plain).toContain("visual   none");
    expect(plain).toContain("box      384 x 751 at 4,12\n");
  });
});

import { formatDiagnostics } from "../src/diagnostics-report";
import type { DiagnosticsSnapshot, LayoutState } from "../src/diagnostics-report";

const layout: LayoutState = {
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
  stage: { mode: "ios-app-below-status-bar", box: { x: 4, y: 44, w: 384, h: 719 }, stripH: 13 },
  fit: {
    shape: { w: 193, h: 356, landscape: false, readable: false },
    scale: 2,
    frame: { x: 3, y: 47, w: 386, h: 712 },
  },
  fitLog: [{ at: 12.4, trigger: "start", box: { x: 4, y: 44, w: 384, h: 719 }, scale: 2 }],
};

const snapshot: DiagnosticsSnapshot = {
  build: "index-AbC123.js",
  worker: "controls this page, solitaire-xyz",
  displayMode: "standalone",
  navigatorStandalone: true,
  userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X)",
  layout,
  visualViewport: { width: 390, height: 796.5, offsetLeft: 0, offsetTop: 3, scale: 1 },
  screenAvail: { w: 390, h: 800 },
  screenPosition: { x: 0, y: 0 },
  orientation: "portrait-primary",
  dpr: 3,
  units: { vh: 844, svh: 797, lvh: 844, dvh: 797 },
  frameDrawn: { x: 3, y: 47, w: 386, h: 712 },
  strip: { display: "block", height: 13 },
  topHit: "#status-strip",
  opened: { before: { x: 3, y: 47, w: 386, h: 712 }, after: { x: 3, y: 47, w: 386, h: 712 } },
};

describe("formatDiagnostics", () => {
  const text = formatDiagnostics(snapshot);

  it("shows which build is running and how it was launched", () => {
    expect(text).toContain("build    index-AbC123.js");
    expect(text).toContain("solitaire-xyz");
    expect(text).toContain("standalone, navigator.standalone true, installed, iOS");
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
    expect(text).toContain("box      384 x 719 at 4,44, strip 13");
    expect(text).toContain("board    386 x 712 at 3,47, scale 2, 193x356 portrait");
    expect(text).toContain("drawn    386 x 712 at 3,47");
    expect(text).toContain("strip    block, 13 tall; top centre hits #status-strip");
    expect(text).toContain("opened   board was already in place");
    expect(text).toContain("fit      12ms start: 384 x 719 at 4,44, scale 2");
  });

  it("says when opening it had to move the board, and from where", () => {
    const moved = formatDiagnostics({
      ...snapshot,
      opened: { before: { x: 2, y: 15, w: 386, h: 744 }, after: snapshot.frameDrawn },
    });
    expect(moved).toContain("opened   board was at 386 x 744 at 2,15: a fit had been missed");
  });

  it("copes without a visual viewport or a status strip", () => {
    const plain = formatDiagnostics({
      ...snapshot,
      visualViewport: null,
      navigatorStandalone: undefined,
      layout: { ...layout, stage: { ...layout.stage, mode: "browser", stripH: 0 } },
    });
    expect(plain).toContain("visual   none");
    expect(plain).toContain("navigator.standalone undefined");
    expect(plain).toContain("box      384 x 719 at 4,44\n");
  });
});

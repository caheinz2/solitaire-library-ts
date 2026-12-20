import { drawText, glyphTable, textWidth } from "../src/pixel-font";

describe("glyphTable", () => {
  const glyphs = Object.entries(glyphTable);

  it("draws every glyph nine half-pixels tall with rows of equal width", () => {
    for (const [, rows] of glyphs) {
      expect(rows).toHaveLength(9);
      expect(new Set(rows.map((row) => row.length)).size).toBe(1);
    }
  });

  // Seven is the widest a glyph can be and still leave a gap before the next
  // one, which starts eight half-pixels along.
  it("keeps every glyph six or seven half-pixels wide", () => {
    for (const [, rows] of glyphs) {
      expect([6, 7]).toContain(rows[0]?.length);
    }
  });

  // The point of the half-pixel font (issues #25, #46): letters with a middle
  // stroke can be mirror images of themselves.
  it("draws M, V, W and # symmetrically", () => {
    for (const char of ["M", "V", "W", "#"]) {
      for (const row of glyphTable[char] ?? []) {
        expect(row).toBe([...row].reverse().join(""));
      }
    }
  });
});

describe("textWidth", () => {
  it("advances four board pixels per glyph and measures the last glyph's ink", () => {
    expect(textWidth("")).toBe(0);
    expect(textWidth("A")).toBe(3);
    expect(textWidth("AB")).toBe(7);
    expect(textWidth("MOVES")).toBe(19);
  });

  it("counts a seven-wide last glyph's extra half pixel", () => {
    expect(textWidth("W")).toBe(3.5);
    expect(textWidth("new")).toBe(11.5);
  });

  it("falls back to the ? glyph for unknown characters", () => {
    expect(textWidth("~")).toBe(textWidth("?"));
  });

  it("scales", () => {
    expect(textWidth("MOVES", 2)).toBe(2 * textWidth("MOVES"));
  });
});

describe("drawText", () => {
  // The top left corner of what it draws: an E's ink starts in its corner.
  const drawnAt = (x: number, y: number): readonly [number, number] => {
    const rects: (readonly [number, number])[] = [];
    const ctx = {
      fillStyle: "",
      fillRect: (left: number, top: number) => rects.push([left, top]),
    } as unknown as CanvasRenderingContext2D;
    drawText(ctx, "E", x, y, "#fff");
    return [Math.min(...rects.map(([left]) => left)), Math.min(...rects.map(([, top]) => top))];
  };

  // Labels centred on a half pixel must stay there (issue #72).
  it("snaps to the nearest half board pixel", () => {
    expect(drawnAt(88.5, 3)).toEqual([88.5, 3]);
    expect(drawnAt(88.3, 2.6)).toEqual([88.5, 2.5]);
    expect(drawnAt(88.1, 2.9)).toEqual([88, 3]);
  });
});

import { textWidth } from "../src/pixel-font";

describe("textWidth", () => {
  it("adds glyph widths plus one pixel between glyphs", () => {
    expect(textWidth("")).toBe(0);
    expect(textWidth("A")).toBe(3);
    expect(textWidth("AB")).toBe(7);
  });

  it("counts M as five pixels and W as four", () => {
    expect(textWidth("M")).toBe(5);
    expect(textWidth("MOVES")).toBe(5 + 3 * 4 + 4);
    expect(textWidth("W")).toBe(4);
    expect(textWidth("new")).toBe(3 + 3 + 4 + 2);
  });

  // A bit string whose length isn't a multiple of the glyph height would
  // give a fractional width and draw sheared.
  it("gives every glyph a whole-pixel width", () => {
    for (const char of "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 :#.!-/?+<>'%") {
      expect(Number.isInteger(textWidth(char))).toBe(true);
    }
  });

  it("scales", () => {
    expect(textWidth("MOVES", 2)).toBe(2 * textWidth("MOVES"));
  });
});

import { textWidth } from "../src/pixel-font";

describe("textWidth", () => {
  it("adds glyph widths plus one pixel between glyphs", () => {
    expect(textWidth("")).toBe(0);
    expect(textWidth("A")).toBe(3);
    expect(textWidth("AB")).toBe(7);
  });

  it("counts the wide M and W glyphs as five pixels", () => {
    expect(textWidth("M")).toBe(5);
    expect(textWidth("MOVES")).toBe(5 + 3 * 4 + 4);
    expect(textWidth("new")).toBe(3 + 3 + 5 + 2);
  });

  it("scales", () => {
    expect(textWidth("MOVES", 2)).toBe(2 * textWidth("MOVES"));
  });
});

import { MORE_CLOSED, closeMore, moreShown, noticeUp, openMore, toggleMore } from "../src/more-row";

describe("the row MORE opens", () => {
  it("opens and closes with MORE", () => {
    const open = toggleMore(MORE_CLOSED);
    expect(moreShown(MORE_CLOSED)).toBe(false);
    expect(moreShown(open)).toBe(true);
    expect(toggleMore(open)).toEqual(MORE_CLOSED);
    expect(closeMore(open)).toEqual(MORE_CLOSED);
  });

  it("steps aside for a notice and comes back after it", () => {
    const aside = noticeUp(openMore(MORE_CLOSED), true);
    expect(moreShown(aside)).toBe(false);
    expect(moreShown(noticeUp(aside, true))).toBe(false);
    expect(moreShown(noticeUp(aside, false))).toBe(true);
  });

  it("can be opened and closed on top of a notice", () => {
    for (const before of [MORE_CLOSED, openMore(MORE_CLOSED)]) {
      const opened = toggleMore(noticeUp(before, true));
      expect(moreShown(opened)).toBe(true);
      // The notice is still the same one, so it doesn't push the row away again.
      expect(moreShown(noticeUp(opened, true))).toBe(true);
      const closed = toggleMore(opened);
      expect(moreShown(closed)).toBe(false);
      // Closed by the player, so it stays closed once the notice has gone.
      expect(moreShown(noticeUp(closed, false))).toBe(false);
    }
  });

  it("stays closed through a notice if it was closed", () => {
    expect(noticeUp(noticeUp(MORE_CLOSED, true), false)).toEqual(MORE_CLOSED);
  });
});

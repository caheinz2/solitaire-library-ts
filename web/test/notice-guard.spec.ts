import {
  NOTICE_TAP_GUARD_MS,
  noticeShownSince,
  noticeTapsReady,
  winShownSince,
} from "../src/notice-guard";

describe("noticeShownSince", () => {
  it("starts the clock when the notice first shows", () => {
    expect(noticeShownSince(null, true, 1000)).toBe(1000);
  });

  it("keeps the first time while the notice stays up", () => {
    expect(noticeShownSince(1000, true, 1500)).toBe(1000);
  });

  it("clears once the notice goes, so the next appearance starts afresh", () => {
    expect(noticeShownSince(1000, false, 1500)).toBeNull();
    expect(noticeShownSince(null, true, 2000)).toBe(2000);
  });
});

describe("noticeTapsReady", () => {
  it("ignores taps while the notice is not showing", () => {
    expect(noticeTapsReady(null, 5000)).toBe(false);
  });

  it("ignores taps just after the notice appears", () => {
    expect(noticeTapsReady(1000, 1000)).toBe(false);
    expect(noticeTapsReady(1000, 1000 + NOTICE_TAP_GUARD_MS - 1)).toBe(false);
  });

  it("answers taps once the guard has passed", () => {
    expect(noticeTapsReady(1000, 1000 + NOTICE_TAP_GUARD_MS)).toBe(true);
  });
});

describe("winShownSince", () => {
  it("stays hidden while the game is not won", () => {
    expect(winShownSince(null, false, true, 1000)).toBeNull();
  });

  it("waits while the last cards are still flying", () => {
    expect(winShownSince(null, true, false, 1000)).toBeNull();
  });

  it("shows once every card has landed", () => {
    expect(winShownSince(null, true, true, 1200)).toBe(1200);
  });

  it("stays up if cards move again after it showed", () => {
    expect(winShownSince(1200, true, false, 1500)).toBe(1200);
  });

  it("goes when the win is undone, and waits again for the next one", () => {
    expect(winShownSince(1200, false, true, 1500)).toBeNull();
    expect(winShownSince(null, true, false, 1600)).toBeNull();
  });
});

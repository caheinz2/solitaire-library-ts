import { NOTICE_TAP_GUARD_MS, noticeShownSince, noticeTapsReady } from "../src/notice-guard";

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

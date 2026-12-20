import { createRateLimit } from "../src/rate-limit.js";

describe("createRateLimit", () => {
  it("limits each key on its own, and starts again with the next window", () => {
    let now = 0;
    const allow = createRateLimit(2, 1000, () => now);

    expect([allow("a"), allow("a"), allow("a")]).toEqual([true, true, false]);
    expect(allow("b")).toBe(true);
    now = 999;
    expect(allow("a")).toBe(false);
    now = 1000;
    expect(allow("a")).toBe(true);
  });
});

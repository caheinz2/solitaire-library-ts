import { buildId, newGameId, resultOnLeaving } from "../src/usage";

describe("newGameId", () => {
  it("is 32 hex digits, different each time", () => {
    expect(newGameId()).toMatch(/^[0-9a-f]{32}$/);
    expect(newGameId()).not.toBe(newGameId());
  });
});

describe("buildId", () => {
  it("is the fingerprint in the built script's name", () => {
    expect(buildId("https://example.com/assets/index-B7d_x-9Q.js")).toBe("B7d_x-9Q");
    expect(buildId("https://example.com/app/assets/index--Ab3dE5f.js?x=1")).toBe("-Ab3dE5f");
  });

  it("is dev on the dev server", () => {
    expect(buildId("http://localhost:5173/src/usage.ts?t=123")).toBe("dev");
  });
});

describe("resultOnLeaving", () => {
  it("tells a dead end from a game given up", () => {
    expect(resultOnLeaving(true)).toBe("stuck");
    expect(resultOnLeaving(false)).toBe("abandoned");
  });
});

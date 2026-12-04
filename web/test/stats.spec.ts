import { EMPTY_STATS, recordGameStarted, recordWin, winRate } from "../src/stats";

describe("stats", () => {
  it("counts games, wins, best time and win rate", () => {
    let stats = recordGameStarted(recordGameStarted(EMPTY_STATS));
    stats = recordWin(stats, 300);
    stats = recordWin(stats, 200);

    expect(stats).toEqual({ played: 2, won: 2, bestSeconds: 200 });
    expect(winRate(EMPTY_STATS)).toBeNull();
    expect(winRate({ played: 3, won: 1, bestSeconds: null })).toBe(33);
  });
});

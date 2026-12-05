import { EMPTY_STATS, recordGameStarted, recordWin, resetStats, winRate } from "../src/stats";

describe("stats", () => {
  it("counts games, wins, best time and win rate", () => {
    let stats = recordGameStarted(recordGameStarted(EMPTY_STATS));
    stats = recordWin(stats, 300, 4000);
    stats = recordWin(stats, 200, 3500);

    expect(stats).toEqual({ played: 2, won: 2, bestSeconds: 200, bestScore: 4000 });
    expect(winRate(EMPTY_STATS)).toBeNull();
    expect(winRate({ ...EMPTY_STATS, played: 3, won: 1 })).toBe(33);
  });

  it("resets to zero, keeping a game in progress counted as played", () => {
    expect(resetStats(false)).toEqual(EMPTY_STATS);
    expect(resetStats(true)).toEqual({ ...EMPTY_STATS, played: 1 });
    // Winning the in-progress game after a reset gives a sensible record.
    const won = recordWin(resetStats(true), 120, 5000);
    expect(winRate(won)).toBe(100);
    expect(won).toEqual({ played: 1, won: 1, bestSeconds: 120, bestScore: 5000 });
  });
});

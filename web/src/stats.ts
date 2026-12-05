export type Stats = Readonly<{
  played: number;
  won: number;
  bestSeconds: number | null;
  // Highest final score of a won game. Stats saved before scoring existed
  // have no such field and load with null.
  bestScore: number | null;
}>;

export const EMPTY_STATS: Stats = { played: 0, won: 0, bestSeconds: null, bestScore: null };

// Pure updates; saving goes through the GameStore.
export const recordGameStarted = (stats: Stats): Stats => ({
  ...stats,
  played: stats.played + 1,
});

export const recordWin = (stats: Stats, seconds: number, score: number): Stats => ({
  ...stats,
  won: stats.won + 1,
  bestSeconds:
    stats.bestSeconds === null ? seconds : Math.min(stats.bestSeconds, seconds),
  bestScore: stats.bestScore === null ? score : Math.max(stats.bestScore, score),
});

// Fresh stats after the player resets them. A deal that's in progress was
// already counted as played, so it keeps that count: winning it afterwards
// then reads 1/1 rather than 1 win out of 0 played.
export const resetStats = (gameInProgress: boolean): Stats => ({
  ...EMPTY_STATS,
  played: gameInProgress ? 1 : 0,
});

// Whole percent of games won, or null before any game has been played.
export const winRate = (stats: Stats): number | null =>
  stats.played === 0 ? null : Math.round((stats.won / stats.played) * 100);

export const formatTime = (seconds: number): string => {
  const minutes = Math.floor(seconds / 60);
  return `${String(minutes).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
};

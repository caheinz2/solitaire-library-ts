export type Stats = Readonly<{
  played: number;
  won: number;
  bestSeconds: number | null;
}>;

export const EMPTY_STATS: Stats = { played: 0, won: 0, bestSeconds: null };

// Pure updates; saving goes through the GameStore.
export const recordGameStarted = (stats: Stats): Stats => ({
  ...stats,
  played: stats.played + 1,
});

export const recordWin = (stats: Stats, seconds: number): Stats => ({
  ...stats,
  won: stats.won + 1,
  bestSeconds:
    stats.bestSeconds === null ? seconds : Math.min(stats.bestSeconds, seconds),
});

// Whole percent of games won, or null before any game has been played.
export const winRate = (stats: Stats): number | null =>
  stats.played === 0 ? null : Math.round((stats.won / stats.played) * 100);

export const formatTime = (seconds: number): string => {
  const minutes = Math.floor(seconds / 60);
  return `${String(minutes).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
};

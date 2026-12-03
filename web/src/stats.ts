export type Stats = Readonly<{
  played: number;
  won: number;
  bestSeconds: number | null;
}>;

const KEY = "lofi-solitaire-stats";
const EMPTY: Stats = { played: 0, won: 0, bestSeconds: null };

export const loadStats = (): Stats => {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...EMPTY, ...(JSON.parse(raw) as Partial<Stats>) } : EMPTY;
  } catch {
    return EMPTY;
  }
};

const saveStats = (stats: Stats): Stats => {
  try {
    localStorage.setItem(KEY, JSON.stringify(stats));
  } catch {
    // Storage can be unavailable (private mode); stats are best effort.
  }
  return stats;
};

export const recordGameStarted = (stats: Stats): Stats =>
  saveStats({ ...stats, played: stats.played + 1 });

export const recordWin = (stats: Stats, seconds: number): Stats =>
  saveStats({
    ...stats,
    won: stats.won + 1,
    bestSeconds:
      stats.bestSeconds === null ? seconds : Math.min(stats.bestSeconds, seconds),
  });

export const formatTime = (seconds: number): string => {
  const minutes = Math.floor(seconds / 60);
  return `${String(minutes).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
};

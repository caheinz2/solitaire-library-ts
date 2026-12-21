import { EMPTY_STATS } from "../stats";
import type { Stats } from "../stats";
import type { GameStore, SavedGame } from "./game-store";

const GAME_KEY = "lofi-solitaire-game";
// Same key the stats used before the store existed, so numbers carry over.
const STATS_KEY = "lofi-solitaire-stats";

// Minimal Storage surface, so tests can pass an in-memory stand-in.
type KeyValue = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const readJson = (storage: KeyValue, key: string): unknown => {
  try {
    const raw = storage.getItem(key);
    return raw === null ? null : (JSON.parse(raw) as unknown);
  } catch {
    return null;
  }
};

// Storage can be unavailable or full (private mode, quota): saving is best
// effort and never breaks the game.
const writeJson = (storage: KeyValue, key: string, value: unknown): void => {
  try {
    storage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore
  }
};

const isNumberOrNull = (value: unknown): boolean =>
  value === null || (typeof value === "number" && Number.isFinite(value));

const isStartScore = (value: unknown): boolean => {
  if (value === undefined) return true;
  if (typeof value !== "object" || value === null) return false;
  const { points, recycles } = value as Record<string, unknown>;
  return [points, recycles].every((n) => Number.isInteger(n) && (n as number) >= 0);
};

// Shape check for a stored save. Individual moves are checked by replaying
// them, which rejects anything the rules don't allow.
export const isSavedGame = (value: unknown): value is SavedGame => {
  if (typeof value !== "object" || value === null) return false;
  const save = value as Record<string, unknown>;
  return (
    save.version === 1 &&
    Number.isInteger(save.seed) &&
    (save.seed as number) > 0 &&
    Array.isArray(save.log) &&
    isStartScore(save.startScore) &&
    Number.isInteger(save.moves) &&
    isNumberOrNull(save.elapsedMs) &&
    isNumberOrNull(save.finishedSeconds) &&
    typeof save.winRecorded === "boolean" &&
    typeof save.autoPlaying === "boolean" &&
    Array.isArray(save.undoGroups) &&
    Array.isArray(save.heldBack) &&
    (save.usageId === undefined || save.usageId === null || typeof save.usageId === "string")
  );
};

// GameStore is async so a remote store can implement it; this one is
// synchronous underneath, and async keeps errors as rejections.
//
// `shared` (localStorage) holds the stats and the game any tab saved last,
// which is what a new visit resumes. `tab` (sessionStorage) is the tab's own
// and survives its refreshes, so with the game open in two tabs, refreshing
// either one resumes its own game rather than the other tab's.
/* eslint-disable @typescript-eslint/require-await */
export const createLocalStore = (shared: KeyValue, tab?: KeyValue): GameStore => {
  const loadGame = (storage: KeyValue): SavedGame | null => {
    const value = readJson(storage, GAME_KEY);
    return isSavedGame(value) ? value : null;
  };
  const clearGame = (storage: KeyValue): void => {
    try {
      storage.removeItem(GAME_KEY);
    } catch {
      // ignore
    }
  };
  const loadStats = (): Stats => {
    const value = readJson(shared, STATS_KEY);
    return typeof value === "object" && value !== null
      ? { ...EMPTY_STATS, ...(value as Partial<Stats>) }
      : EMPTY_STATS;
  };
  return {
    async loadGame() {
      return (tab && loadGame(tab)) ?? loadGame(shared);
    },
    async saveGame(game) {
      if (tab) writeJson(tab, GAME_KEY, game);
      writeJson(shared, GAME_KEY, game);
    },
    // Drops the save loadGame returns: when the tab's own can't be restored,
    // the shared one may be another tab's game, still good.
    async clearGame() {
      clearGame(tab && loadGame(tab) ? tab : shared);
    },
    async loadStats() {
      return loadStats();
    },
    // Read right before writing, in the same task: only another tab's write
    // landing in that same instant could still be lost.
    async updateStats(change) {
      const next = change(loadStats());
      writeJson(shared, STATS_KEY, next);
      return next;
    },
  };
};
/* eslint-enable @typescript-eslint/require-await */

// In-memory stand-in for when the browser refuses storage entirely: the game
// still works, it just won't survive a refresh.
const memoryStorage = (): KeyValue => {
  const data = new Map<string, string>();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  };
};

// Even reading window.localStorage can throw (cookies blocked, sandboxed
// frames), so that falls back to memory too.
const browserStorage = (read: () => KeyValue): KeyValue => {
  try {
    return read();
  } catch {
    return memoryStorage();
  }
};

// The browser's store.
export const createBrowserStore = (): GameStore =>
  createLocalStore(
    browserStorage(() => window.localStorage),
    browserStorage(() => window.sessionStorage),
  );

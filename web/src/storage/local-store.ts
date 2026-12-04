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

const isSavedGame = (value: unknown): value is SavedGame =>
  typeof value === "object" &&
  value !== null &&
  (value as { version?: unknown }).version === 1 &&
  typeof (value as { seed?: unknown }).seed === "number" &&
  Array.isArray((value as { log?: unknown }).log) &&
  Array.isArray((value as { undoGroups?: unknown }).undoGroups) &&
  Array.isArray((value as { heldBack?: unknown }).heldBack);

export const createLocalStore = (storage: KeyValue): GameStore => ({
  async loadGame() {
    const value = readJson(storage, GAME_KEY);
    return isSavedGame(value) ? value : null;
  },
  async saveGame(game) {
    writeJson(storage, GAME_KEY, game);
  },
  async clearGame() {
    try {
      storage.removeItem(GAME_KEY);
    } catch {
      // ignore
    }
  },
  async loadStats() {
    const value = readJson(storage, STATS_KEY);
    return typeof value === "object" && value !== null
      ? { ...EMPTY_STATS, ...(value as Partial<Stats>) }
      : EMPTY_STATS;
  },
  async saveStats(stats) {
    writeJson(storage, STATS_KEY, stats);
  },
});

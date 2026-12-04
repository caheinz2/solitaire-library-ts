import type { SavedGame } from "../src/storage/game-store";
import { createLocalStore } from "../src/storage/local-store";

const memoryStorage = () => {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  };
};

const saved: SavedGame = {
  version: 1,
  seed: 12,
  log: [{ kind: "draw" }],
  moves: 1,
  elapsedMs: 4200,
  finishedSeconds: null,
  winRecorded: false,
  undoGroups: [{ coreMoves: 1, counted: true }],
  heldBack: [],
};

describe("createLocalStore", () => {
  it("round-trips a saved game and clears it", async () => {
    const store = createLocalStore(memoryStorage());

    expect(await store.loadGame()).toBeNull();
    await store.saveGame(saved);
    expect(await store.loadGame()).toEqual(saved);
    await store.clearGame();
    expect(await store.loadGame()).toBeNull();
  });

  it("ignores corrupt or unknown-version saves", async () => {
    const storage = memoryStorage();
    const store = createLocalStore(storage);

    storage.data.set("lofi-solitaire-game", "{not json");
    expect(await store.loadGame()).toBeNull();
    storage.data.set("lofi-solitaire-game", JSON.stringify({ ...saved, version: 99 }));
    expect(await store.loadGame()).toBeNull();
  });

  it("reads stats saved under the original key, filling in missing fields", async () => {
    const storage = memoryStorage();
    storage.data.set("lofi-solitaire-stats", JSON.stringify({ played: 5, won: 2 }));
    const store = createLocalStore(storage);

    expect(await store.loadStats()).toEqual({ played: 5, won: 2, bestSeconds: null });
    await store.saveStats({ played: 6, won: 3, bestSeconds: 90 });
    expect(JSON.parse(storage.data.get("lofi-solitaire-stats")!)).toEqual({ played: 6, won: 3, bestSeconds: 90 });
  });

  it("keeps the game running when storage throws", async () => {
    const store = createLocalStore({
      getItem: () => { throw new Error("blocked"); },
      setItem: () => { throw new Error("full"); },
      removeItem: () => { throw new Error("blocked"); },
    });

    await expect(store.saveGame(saved)).resolves.toBeUndefined();
    expect(await store.loadGame()).toBeNull();
    expect((await store.loadStats()).played).toBe(0);
  });
});

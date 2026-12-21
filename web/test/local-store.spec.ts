import type { SavedGame } from "../src/storage/game-store";
import { createLocalStore, isSavedGame } from "../src/storage/local-store";
import { startupPlan } from "../src/storage/resume";
import { recordGameStarted } from "../src/stats";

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
  autoPlaying: false,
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

  it("keeps the usage log's game id, and loads saves from before it", async () => {
    const store = createLocalStore(memoryStorage());
    for (const usageId of ["a".repeat(32), null]) {
      await store.saveGame({ ...saved, usageId });
      expect(await store.loadGame()).toEqual({ ...saved, usageId });
    }
    expect(isSavedGame(saved)).toBe(true);
    expect(isSavedGame({ ...saved, usageId: 7 })).toBe(false);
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

    expect(await store.loadStats()).toEqual({
      played: 5,
      won: 2,
      bestSeconds: null,
      bestScore: null,
    });
    await store.updateStats(() => ({ played: 6, won: 3, bestSeconds: 90, bestScore: 1200 }));
    expect(JSON.parse(storage.data.get("lofi-solitaire-stats")!)).toEqual({
      played: 6,
      won: 3,
      bestSeconds: 90,
      bestScore: 1200,
    });
  });

  it("applies stats changes to the stats as stored, which another tab may have changed", async () => {
    const shared = memoryStorage();
    const tab1 = createLocalStore(shared, memoryStorage());
    const tab2 = createLocalStore(shared, memoryStorage());
    await tab1.loadStats();
    await tab2.loadStats();

    expect((await tab2.updateStats(recordGameStarted)).played).toBe(1);
    expect((await tab1.updateStats(recordGameStarted)).played).toBe(2);
    expect((await tab2.loadStats()).played).toBe(2);
  });

  it("resumes each tab's own game, and a new tab the game saved last", async () => {
    const shared = memoryStorage();
    const tab1 = memoryStorage();
    const tab2 = memoryStorage();
    await createLocalStore(shared, tab2).saveGame({ ...saved, seed: 2 });
    await createLocalStore(shared, tab1).saveGame({ ...saved, seed: 1 });

    expect((await createLocalStore(shared, tab2).loadGame())?.seed).toBe(2);
    expect((await createLocalStore(shared, tab1).loadGame())?.seed).toBe(1);
    expect((await createLocalStore(shared, memoryStorage()).loadGame())?.seed).toBe(1);

    // Clearing drops only the save that was loaded: tab 2's own, so the
    // shared one (tab 1's game) stays and is what tab 2 loads next.
    await createLocalStore(shared, tab2).clearGame();
    expect((await createLocalStore(shared, tab2).loadGame())?.seed).toBe(1);
    await createLocalStore(shared, tab2).clearGame();
    expect(await createLocalStore(shared, tab2).loadGame()).toBeNull();
  });

  it("keeps the game running when storage throws", async () => {
    const store = createLocalStore({
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("full");
      },
      removeItem: () => {
        throw new Error("blocked");
      },
    });

    await expect(store.saveGame(saved)).resolves.toBeUndefined();
    expect(await store.loadGame()).toBeNull();
    expect((await store.loadStats()).played).toBe(0);
  });
});

describe("isSavedGame", () => {
  it("accepts a complete save and rejects missing or wrongly typed fields", () => {
    expect(isSavedGame(saved)).toBe(true);
    const { finishedSeconds: _unused, ...withoutFinished } = saved;
    expect(isSavedGame(withoutFinished)).toBe(false);
    expect(isSavedGame({ ...saved, seed: 1.5 })).toBe(false);
    expect(isSavedGame({ ...saved, seed: 0 })).toBe(false);
    expect(isSavedGame({ ...saved, elapsedMs: "5" })).toBe(false);
    expect(isSavedGame({ ...saved, moves: undefined })).toBe(false);
    expect(isSavedGame({ ...saved, autoPlaying: undefined })).toBe(false);
  });

  it("takes saves with or without a carried-over score", () => {
    expect(isSavedGame({ ...saved, startScore: undefined })).toBe(true);
    expect(isSavedGame({ ...saved, startScore: { points: 35, recycles: 2 } })).toBe(true);
    expect(isSavedGame({ ...saved, startScore: null })).toBe(false);
    expect(isSavedGame({ ...saved, startScore: { points: "35", recycles: 2 } })).toBe(false);
    expect(isSavedGame({ ...saved, startScore: { points: 35 } })).toBe(false);
    expect(isSavedGame({ ...saved, startScore: { points: -5, recycles: 0 } })).toBe(false);
  });
});

describe("startupPlan", () => {
  it("resumes without a deal number or with the save's own number", () => {
    expect(startupPlan(saved, null)).toBe("resume");
    expect(startupPlan(saved, 12)).toBe("resume");
  });

  it("deals when nothing is saved", () => {
    expect(startupPlan(null, null)).toBe("deal");
    expect(startupPlan(null, 77)).toBe("deal");
  });

  it("asks before a link to another deal replaces a game in progress", () => {
    expect(startupPlan({ ...saved, elapsedMs: 5000, finishedSeconds: null }, 77)).toBe(
      "askToLeave",
    );
  });

  it("deals the linked deal straight away when the save has nothing to lose", () => {
    // No move made yet, or already won.
    expect(startupPlan({ ...saved, elapsedMs: null, finishedSeconds: null }, 77)).toBe("deal");
    expect(startupPlan({ ...saved, elapsedMs: 5000, finishedSeconds: 90 }, 77)).toBe("deal");
  });
});

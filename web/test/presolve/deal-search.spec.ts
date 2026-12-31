import { Game } from "@caheinz2/solitaire-core";
import { Board, packStep, randomBits, RUN, STRIDE } from "../../src/search/board.ts";
import { layoutOf } from "../../src/search/cards.ts";
import type { Layout } from "../../src/search/cards.ts";
import { DealSearch } from "../../src/search/deal-search.ts";
import { replayWins } from "../../presolve/replay.ts";
import { RecordingGame, dealGame } from "../../src/recording-game";
import { playUntilStuck } from "../simulated-player";
import { bruteForce, playAtRandom } from "./brute-force";

const search = new DealSearch(19);

// A small deck, so that every position can be tried: `ranks` cards of each
// suit, in fewer piles.
type SmallDeal = Layout & { ranks: number };
const solveSmall = ({ ranks, ...layout }: SmallDeal) =>
  new DealSearch(16, new Board(layout.piles.length, ranks - 1)).solve(layout, {
    maxNodes: 20_000,
  });

const randomSmallDeal = (random: () => number): SmallDeal => {
  const pick = (count: number): number => random() % count;
  const ranks = 3 + pick(3);
  const deck = [0, 1, 2, 3].flatMap((suit) =>
    Array.from({ length: ranks }, (_, rank) => suit * 13 + rank),
  );
  for (let i = deck.length - 1; i > 0; i -= 1) {
    const j = pick(i + 1);
    [deck[i], deck[j]] = [deck[j]!, deck[i]!];
  }
  const piles = Array.from({ length: 2 + pick(4) }, (_, p) => deck.splice(0, 1 + pick(p + 3)));
  return { ranks, piles, talon: deck };
};

// The app's games hide core's solver, which these tests want.
const coreGameOf = (recording: RecordingGame): Game =>
  (recording as unknown as { game: Game }).game;

describe("DealSearch against brute force", () => {
  it("agrees on small decks that can't be won", () => {
    // A win is checked by replaying it, so the answer to doubt is "unwinnable".
    const random = randomBits(63);
    let checked = 0;
    while (checked < 60) {
      const deal = randomSmallDeal(random);
      if (solveSmall(deal) !== "unwinnable") continue;
      const winnable = bruteForce(deal, deal.ranks - 1, 5_000);
      if (winnable === null) continue;
      expect({ deal, winnable }).toEqual({ deal, winnable: false });
      checked += 1;
    }
  });

  // Positions no deal looks like: cards on the foundations, runs in the piles
  // and the waste drawn to anywhere. Wins are checked too, as REWIND relies on
  // them without replaying them.
  it("agrees on small decks some moves into the game", () => {
    const random = randomBits(66);
    const checked = { winnable: 0, unwinnable: 0 };
    while (checked.unwinnable < 60 || checked.winnable < 60) {
      const { ranks, ...deal } = randomSmallDeal(random);
      const layout = playAtRandom(deal, ranks - 1, 3 + (random() % 25), random);
      const found = solveSmall({ ranks, ...layout });
      if (found === "unknown") continue;
      const winnable = bruteForce(layout, ranks - 1, 5_000);
      if (winnable === null) continue;
      expect({ layout, found }).toEqual({ layout, found: winnable ? "winnable" : "unwinnable" });
      checked[found] += 1;
    }
  });

  // Winning these takes pulling a card off a foundation only to reach the
  // next one down, or to lay another pulled card on. A search that wants
  // every pulled card built on straight away calls them unwinnable.
  it.each<SmallDeal>([
    {
      ranks: 4,
      piles: [[29, 40, 2], [26, 16, 39, 0], [13, 28, 15, 14, 42], [3]],
      talon: [41, 27, 1],
    },
    {
      ranks: 5,
      piles: [
        [3, 29, 0],
        [41, 4, 14],
        [27, 42, 13],
        [1, 17, 30, 40, 16, 15],
        [28, 2, 26, 39, 43],
      ],
      talon: [],
    },
    {
      ranks: 6,
      piles: [
        [18, 1],
        [42, 31],
        [43, 41, 40, 15, 27],
        [13, 26, 16, 44],
      ],
      talon: [30, 2, 17, 14, 4, 5, 29, 39, 0, 3, 28],
    },
  ])("finds wins that need chains of pulls ($ranks ranks)", (deal) => {
    expect(solveSmall(deal)).toBe("winnable");
  });
});

describe("DealSearch from the middle of a game", () => {
  it("never contradicts the live solver, or itself, on the way to getting stuck", () => {
    const settled = { winnable: 0, unwinnable: 0 };
    for (let seed = 1; seed <= 25; seed += 1) {
      const played = playUntilStuck(seed);
      if (!played) continue;
      const boundaries = played.groups.boundaries();
      let lost = false;
      for (let at = 0; at < boundaries.length; at += 9) {
        const replay = (): RecordingGame =>
          RecordingGame.replay(seed, played.game.log.slice(0, boundaries[at]))!;
        const found = search.solve(layoutOf(replay()), { maxNodes: 20_000 });
        if (found === "unknown") continue;
        const core = coreGameOf(replay());
        if (found === "winnable") {
          expect(replayWins(replay(), search.board)).toBe(true);
          // Once a game is lost it stays lost.
          expect({ seed, at, lost }).toEqual({ seed, at, lost: false });
        } else {
          lost = true;
        }
        settled[found] += 1;
        const live = core.solve({ maxNodes: 1_000 });
        if (live !== "unknown") expect({ seed, at, found }).toEqual({ seed, at, found: live });
      }
      expect(search.solve(layoutOf(played.game), { maxNodes: 20_000 })).toBe("unwinnable");
    }
    expect(settled.winnable).toBeGreaterThan(20);
    expect(settled.unwinnable).toBeGreaterThan(20);
  });

  it("never calls a position lost because it ran out of room", () => {
    // Too shallow to win these from the deal, so branches get left out.
    const cramped = new DealSearch(16, new Board(7, 12, 400), { maxDepth: 5, maxSteps: 400 });
    for (const seed of [1, 2, 4, 7, 11]) {
      const layout = layoutOf(dealGame(seed));
      expect(cramped.solve(layout, { maxNodes: 50_000 })).toBe("unknown");
      expect(cramped.nodes).toBeLessThan(50_000);
    }
  });

  it("gives the same answer in slices", () => {
    for (const seed of [2, 3, 47918]) {
      const layout = layoutOf(dealGame(seed));
      const limits = { maxNodes: 30_000 };
      const whole = search.solve(layout, limits);
      const { nodes } = search;
      search.begin(layout, limits);
      let verdict = search.run(700);
      while (verdict === null) verdict = search.run(700);
      expect([verdict, search.nodes]).toEqual([whole, nodes]);
    }
  });
});

describe("DealSearch on real deals", () => {
  it("never contradicts the live solver", () => {
    const settled = { winnable: 0, unwinnable: 0 };
    // #47918 is one the live solver proves unwinnable quickly.
    const seeds = [...Array.from({ length: 30 }, (_, index) => index + 1), 47918];
    for (const seed of seeds) {
      const live = dealGame(seed).solve({ maxNodes: 4_000 });
      const found = search.solve(layoutOf(dealGame(seed)), { maxNodes: 100_000 });
      if (live === "unknown" || found === "unknown") continue;
      expect({ seed, found }).toEqual({ seed, found: live });
      settled[live] += 1;
    }
    expect(settled.winnable).toBeGreaterThan(10);
    expect(settled.unwinnable).toBeGreaterThan(0);
  });

  it("finds wins that hold up in the real game", () => {
    for (const seed of [2, 4, 7, 11]) {
      expect(search.solve(layoutOf(dealGame(seed)), { maxNodes: 200_000 })).toBe("winnable");
      expect(replayWins(dealGame(seed), search.board)).toBe(true);
    }
  });

  it("gives up with unknown at its limit, and answers the same every time", () => {
    const layout = layoutOf(dealGame(3));
    const limits = { maxNodes: 5_000, noise: 60, seed: 9 };
    expect(search.solve(layout, limits)).toBe("unknown");
    expect(search.nodes).toBe(5_000);
    const first = search.solve(layoutOf(dealGame(4)), limits);
    const nodes = search.nodes;
    expect(search.solve(layoutOf(dealGame(4)), limits)).toBe(first);
    expect(search.nodes).toBe(nodes);
  });

  it("starts from the deal the game deals", () => {
    const { talon, piles } = layoutOf(dealGame(1));
    expect(piles.map((pile) => pile.length)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(new Set([...talon, ...piles.flat()]).size).toBe(52);
  });
});

// The small decks above don't notice a wrong merge, so this looks at the keys
// themselves: positions must share one exactly when moving runs between two
// like cards, one of them free, leads from one to the other.
describe("positions counted as the same", () => {
  type Pile = { cards: number[]; down: number };
  type Insides = {
    isNew(pending: number): boolean;
    seen: { add(hashA: number, hashB: number, drawn: number, talonSize: number): boolean };
  };
  const ANYTHING = -1;
  const twinOf = (card: number): number => (3 - Math.floor(card / 13)) * 13 + (card % 13);
  const nameOf = (piles: Pile[]): string =>
    piles
      .map(({ cards, down }) => `${down}:${cards.join()}`)
      .sort()
      .join("/");

  // One name for all the positions such moves lead to.
  const groupOf = (start: Pile[]): string => {
    const names = new Set([nameOf(start)]);
    const open = [start];
    for (let piles = open.pop(); piles; piles = open.pop()) {
      for (const [to, target] of piles.entries()) {
        const top = target.cards.at(-1);
        if (top === undefined) continue;
        for (const [from, source] of piles.entries()) {
          const index = source.cards.indexOf(twinOf(top));
          if (from === to || index < source.down || index === source.cards.length - 1) continue;
          const next = piles.map(({ cards, down }) => ({ cards: [...cards], down }));
          next[to]!.cards.push(...next[from]!.cards.splice(index + 1));
          if (names.has(nameOf(next))) continue;
          names.add(nameOf(next));
          open.push(next);
        }
      }
    }
    return [...names].sort()[0]!;
  };

  it("are those that moving a run between like cards connects", () => {
    const spied = new DealSearch(14);
    const { board } = spied;
    const insides = spied as unknown as Insides;
    const groups = new Map<string, string>();
    const keys = new Map<string, string>();
    const plain = new Set<string>();
    let pending = ANYTHING;
    const isNew = insides.isNew.bind(spied);
    insides.isNew = (value) => isNew((pending = value));
    const add = insides.seen.add.bind(insides.seen);
    let mistakes = 0;
    insides.seen.add = (hashA, hashB, drawn, talonSize) => {
      if (pending === ANYTHING) {
        const piles = Array.from({ length: board.piles }, (_, p) => ({
          cards: [...board.cards.subarray(p * STRIDE, p * STRIDE + board.height[p]!)],
          down: board.down[p]!,
        }));
        const talon = board.talon.subarray(0, talonSize).join();
        const group = `${groupOf(piles)}|${talon}`;
        const key = `${hashA},${hashB}`;
        if ((groups.get(key) ?? group) !== group || (keys.get(group) ?? key) !== key) mistakes += 1;
        groups.set(key, group);
        keys.set(group, key);
        plain.add(`${nameOf(piles)}|${talon}`);
      }
      return add(hashA, hashB, drawn, talonSize);
    };
    for (let seed = 1; seed <= 4; seed += 1) {
      spied.solve(layoutOf(dealGame(seed)), { maxNodes: 6_000 });
    }
    expect(mistakes).toBe(0);
    // Enough positions were merged for that to mean something.
    expect(plain.size - groups.size).toBeGreaterThan(100);
  });
});

describe("replayWins", () => {
  it("rejects a line that breaks the rules or doesn't win", () => {
    search.solve(layoutOf(dealGame(2)), { maxNodes: 200_000 });
    const { board } = search;
    const whole = board.logSize;
    // Near the end the rest of the line can be guessed, so cut it in half.
    board.logSize = whole >> 1;
    expect(replayWins(dealGame(2), board)).toBe(false);
    board.logSize = whole;
    board.log[0] = packStep(RUN, 6, 5, 7);
    expect(replayWins(dealGame(2), board)).toBe(false);
    expect(replayWins(Game.create({ rng: () => 0.5 }), board)).toBe(false);
  });
});

describe("Board", () => {
  it("undoes back to the deal exactly", () => {
    const board = search.board;
    search.solve(layoutOf(dealGame(2)), { maxNodes: 200_000 });
    const fresh = new Board();
    fresh.load(layoutOf(dealGame(2)));
    board.undoTo(0);
    const view = (b: Board) => ({
      piles: Array.from({ length: 7 }, (_, p) => [
        b.down[p],
        ...b.cards.subarray(p * 24, p * 24 + b.height[p]!),
      ]),
      talon: [...b.talon.subarray(0, b.talonSize)],
      found: [...b.found],
      hidden: b.hidden,
    });
    expect(view(board)).toEqual(view(fresh));
  });
});

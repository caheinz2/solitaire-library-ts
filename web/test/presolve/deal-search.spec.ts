import { Game } from "@caheinz2/solitaire-core";
import { Board, packStep, randomBits, RUN } from "../../presolve/board.ts";
import { layoutOf } from "../../presolve/cards.ts";
import type { Layout } from "../../presolve/cards.ts";
import { DealSearch } from "../../presolve/deal-search.ts";
import { replayWins } from "../../presolve/replay.ts";
import { dealGame } from "../../src/recording-game";
import { bruteForce } from "./brute-force";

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

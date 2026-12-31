// How much work to put into a deal. Most are settled at level 0 in well under
// a second; the rest go round again at the next level.

import { Game } from "@caheinz2/solitaire-core";
import { mulberry32 } from "../src/rng.ts";
import { layoutOf } from "../src/search/cards.ts";
import type { DealSearch, SearchLimits, Verdict } from "../src/search/deal-search.ts";
import { replayWins } from "./replay.ts";

// Searches of the same size in different move orders. The first keeps to the
// usual order.
const searches = (count: number, maxNodes: number, firstSeed: number): SearchLimits[] =>
  Array.from({ length: count }, (_, index) => ({
    maxNodes,
    noise: 60,
    seed: firstSeed + index,
  }));

// Many short searches find wins; one long one finds the proofs.
export const LEVELS: ReadonlyArray<ReadonlyArray<SearchLimits>> = [
  [{ maxNodes: 1_000 }, { maxNodes: 20_000 }, ...searches(66, 3_000, 1)],
  [{ maxNodes: 1_000_000 }, ...searches(10, 50_000, 1_000)],
  [{ maxNodes: 10_000_000 }, ...searches(10, 300_000, 2_000)],
  [{ maxNodes: 60_000_000 }],
];

// Enough seen positions for the largest search: 2^25 of them, 256 MB.
export const TABLE_BITS = 25;

export const solveSeed = (search: DealSearch, seed: number, level: number): Verdict => {
  const deal = (): Game => Game.create({ rng: mulberry32(seed) });
  const layout = layoutOf(deal());
  for (const limits of LEVELS[level] ?? []) {
    const verdict = search.solve(layout, limits);
    if (verdict === "unwinnable") return verdict;
    if (verdict === "winnable") {
      if (!replayWins(deal(), search.board)) {
        throw new Error(`deal ${seed}: the win found doesn't hold up in the real game`);
      }
      return verdict;
    }
  }
  return "unknown";
};

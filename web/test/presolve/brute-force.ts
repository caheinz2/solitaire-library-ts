// A plain search over every legal move, draw by draw, to check the pre-solve's
// search against. It shares nothing with it but the card numbers, and is only
// fit for small decks.

import { RANK, RED, SUIT } from "../../src/search/cards.ts";
import type { Layout } from "../../src/search/cards.ts";

type Pile = { cards: number[]; down: number };
type State = { stock: number[]; waste: number[]; found: number[]; piles: Pile[] };

const copy = (state: State): State => ({
  stock: [...state.stock],
  waste: [...state.waste],
  found: [...state.found],
  piles: state.piles.map(({ cards, down }) => ({ cards: [...cards], down })),
});

const keyOf = ({ stock, waste, piles }: State): string => {
  const columns = piles.map(({ cards, down }) => `${cards.join()}/${down}`).sort();
  return `${stock.join()}|${waste.join()}|${columns.join(";")}`;
};

const stateOf = (layout: Layout): State => {
  const drawn = layout.drawn ?? 0;
  return {
    stock: layout.talon.slice(drawn).reverse(),
    waste: layout.talon.slice(0, drawn),
    found: [...(layout.found ?? [0, 0, 0, 0])],
    piles: layout.piles.map((cards, p) => ({
      cards: [...cards],
      down: layout.down?.[p] ?? Math.max(0, cards.length - 1),
    })),
  };
};

// Every position one legal move away.
const nextStates = (state: State, king: number): State[] => {
  const { stock, waste, found, piles } = state;
  const reached: State[] = [];
  const fits = (card: number, pile: Pile): boolean => {
    const top = pile.cards.at(-1);
    if (top === undefined) return RANK[card] === king;
    return RANK[top] === RANK[card]! + 1 && RED[top] !== RED[card];
  };
  const turnOver = (pile: Pile): void => {
    if (pile.down > 0 && pile.down === pile.cards.length) pile.down -= 1;
  };
  const move = (change: (next: State) => void): void => {
    const next = copy(state);
    change(next);
    next.piles.forEach(turnOver);
    reached.push(next);
  };
  const goesUp = (card: number): boolean => found[SUIT[card]!] === RANK[card];

  if (stock.length + waste.length > 0) {
    move((next) => {
      if (next.stock.length === 0) next.stock = next.waste.splice(0).reverse();
      next.waste.push(...next.stock.splice(-3).reverse());
    });
  }
  const wasteTop = waste.at(-1);
  if (wasteTop !== undefined && goesUp(wasteTop)) {
    move((next) => (next.found[SUIT[next.waste.pop()!]!]! += 1));
  }
  piles.forEach((target, to) => {
    if (wasteTop !== undefined && fits(wasteTop, target)) {
      move((next) => next.piles[to]!.cards.push(next.waste.pop()!));
    }
    found.forEach((count, suit) => {
      const card = suit * 13 + count - 1;
      if (count === 0 || !fits(card, target)) return;
      move((next) => {
        next.found[suit]! -= 1;
        next.piles[to]!.cards.push(card);
      });
    });
    piles.forEach((source, from) => {
      if (from === to) return;
      for (let index = source.down; index < source.cards.length; index += 1) {
        if (!fits(source.cards[index]!, target)) continue;
        move((next) => next.piles[to]!.cards.push(...next.piles[from]!.cards.splice(index)));
      }
    });
  });
  piles.forEach((source, from) => {
    const top = source.cards.at(-1);
    if (top === undefined || !goesUp(top)) return;
    move((next) => (next.found[SUIT[next.piles[from]!.cards.pop()!]!]! += 1));
  });
  return reached;
};

// `king` is the highest rank in the deck. Returns null past `maxStates`.
export const bruteForce = (layout: Layout, king: number, maxStates: number): boolean | null => {
  const start = stateOf(layout);
  const seen = new Set([keyOf(start)]);
  const open = [start];
  for (let state = open.pop(); state; state = open.pop()) {
    if (state.found.every((count) => count === king + 1)) return true;
    for (const next of nextStates(state, king)) {
      const key = keyOf(next);
      if (seen.has(key)) continue;
      if (seen.size >= maxStates) return null;
      seen.add(key);
      open.push(next);
    }
  }
  return false;
};

// Where `moves` legal moves picked at random lead.
export const playAtRandom = (
  layout: Layout,
  king: number,
  moves: number,
  random: () => number,
): Layout => {
  let state = stateOf(layout);
  for (let move = 0; move < moves; move += 1) {
    const reached = nextStates(state, king);
    if (reached.length === 0) break;
    state = reached[random() % reached.length]!;
  }
  return {
    talon: [...state.waste, ...[...state.stock].reverse()],
    drawn: state.waste.length,
    piles: state.piles.map(({ cards }) => cards),
    down: state.piles.map(({ down }) => down),
    found: state.found,
  };
};

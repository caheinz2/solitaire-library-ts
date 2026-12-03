import { Game } from "@caheinz2/solitaire-core";
import type { Card } from "@caheinz2/solitaire-core";
import {
  CARD_H,
  SCREEN_H,
  computeLayout,
  hitTestCard,
  overlapArea,
} from "../src/layout";
import type { BoardView } from "../src/layout";

const boardOf = (game: Game): BoardView => ({
  stock: game.stock,
  waste: game.waste,
  wasteFan: game.wasteFan,
  foundations: game.foundations,
  tableau: game.tableau,
});

const emptyBoard: BoardView = {
  stock: [],
  waste: [],
  wasteFan: 0,
  foundations: [
    { suit: null, cards: [] },
    { suit: null, cards: [] },
    { suit: null, cards: [] },
    { suit: null, cards: [] },
  ],
  tableau: [[], [], [], [], [], [], []],
};

describe("computeLayout", () => {
  it("places all 52 cards exactly once", () => {
    const layout = computeLayout(boardOf(Game.create({ rng: () => 0.3 })));
    const ids = new Set(layout.cards.map((placement) => placement.id));

    expect(layout.cards).toHaveLength(52);
    expect(ids.size).toBe(52);
  });

  it("fans the latest draw of three", () => {
    const waste: Card[] = (["2", "3", "4", "5"] as const).map((rank) => ({
      rank,
      suit: "clubs",
      faceUp: true,
    }));
    const layout = computeLayout({ ...emptyBoard, waste, wasteFan: 3 });
    const xs = layout.cards.map((placement) => placement.x);

    expect(xs[0]).toBe(xs[1]);
    expect(xs[2]! - xs[1]!).toBeGreaterThan(0);
    expect(xs[3]! - xs[2]!).toBe(xs[2]! - xs[1]!);
  });

  it("stacks played-through draws under a single visible card", () => {
    const waste: Card[] = (["2", "3", "4"] as const).map((rank) => ({
      rank,
      suit: "clubs",
      faceUp: true,
    }));
    const layout = computeLayout({ ...emptyBoard, waste, wasteFan: 1 });

    expect(new Set(layout.cards.map((placement) => placement.x)).size).toBe(1);
  });

  it("squeezes a very tall pile to fit above the bottom bar", () => {
    const pile: Card[] = [
      ...Array.from({ length: 6 }, (): Card => ({ rank: "2", suit: "clubs", faceUp: false })),
      ...(["K", "Q", "J", "10", "9", "8", "7", "6", "5", "4", "3", "2", "A"] as const).map(
        (rank, index): Card => ({ rank, suit: index % 2 ? "hearts" : "spades", faceUp: true }),
      ),
    ];
    const layout = computeLayout({
      ...emptyBoard,
      tableau: [pile, [], [], [], [], [], []],
    });
    const lastCard = layout.cards.at(-1)!;

    expect(lastCard.y + CARD_H).toBeLessThanOrEqual(SCREEN_H - 16);
  });

  it("hit-tests the topmost overlapping card", () => {
    const pile: Card[] = [
      { rank: "9", suit: "clubs", faceUp: true },
      { rank: "8", suit: "hearts", faceUp: true },
    ];
    const layout = computeLayout({
      ...emptyBoard,
      tableau: [pile, [], [], [], [], [], []],
    });
    const top = layout.cards[1]!;

    expect(hitTestCard(layout, top.x + 2, top.y + 2)?.id).toBe("8-hearts");
  });
});

describe("overlapArea", () => {
  it("is zero for disjoint rects and positive for overlapping ones", () => {
    const a = { x: 0, y: 0, w: 10, h: 10 };

    expect(overlapArea(a, { x: 10, y: 0, w: 5, h: 5 })).toBe(0);
    expect(overlapArea(a, { x: 5, y: 5, w: 10, h: 10 })).toBe(25);
  });
});

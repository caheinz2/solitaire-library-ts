import { Game } from "@caheinz2/solitaire-core";
import type { Card } from "@caheinz2/solitaire-core";
import {
  CARD_H,
  CARD_W,
  LANDSCAPE_MAX_H,
  LANDSCAPE_MIN_H,
  MAX_SCREEN_H,
  READABLE_SPACING,
  SCREEN_H,
  SCREEN_W,
  WASTE_FAN,
  barHeight,
  cardDrop,
  computeLayout,
  hitTestCard,
  overlapArea,
  landscapeMaxW,
  landscapeMinW,
  portraitShape,
  wasteFan,
} from "../src/layout";
import type { BoardShape, BoardView, Layout, Rect } from "../src/layout";
import {
  BIG_INDEX_BOTTOM,
  BIG_SUIT_LEFT,
  bigIndexRight,
  bigSuitRight,
  cornerIndexRight,
} from "../src/sprites";

const boardOf = (game: Game): BoardView => ({
  stock: game.stock,
  waste: game.waste,
  foundations: game.foundations,
  tableau: game.tableau,
});

const emptyBoard: BoardView = {
  stock: [],
  waste: [],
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

  it("fans the last three waste cards", () => {
    const waste: Card[] = (["2", "3", "4", "5"] as const).map((rank) => ({
      rank,
      suit: "clubs",
      faceUp: true,
    }));
    const layout = computeLayout({ ...emptyBoard, waste });
    const xs = layout.cards.map((placement) => placement.x);

    expect(xs[0]).toBe(xs[1]);
    expect(xs[2]! - xs[1]!).toBeGreaterThan(0);
    expect(xs[3]! - xs[2]!).toBe(xs[2]! - xs[1]!);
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

  it("keeps a full waste fan clear of the first foundation", () => {
    const waste: Card[] = (["2", "3", "4"] as const).map((rank) => ({
      rank,
      suit: "clubs",
      faceUp: true,
    }));
    const layout = computeLayout({ ...emptyBoard, waste });
    const topWaste = layout.cards.at(-1)!;

    expect(topWaste.x + CARD_W).toBeLessThan(layout.foundations[0]!.x);
    expect(layout.waste.x + layout.waste.w).toBeLessThan(layout.foundations[0]!.x);
  });

  it("fans the waste wide enough to show every corner index", () => {
    const ranks = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"] as const;
    const suits = ["clubs", "diamonds", "hearts", "spades"] as const;
    const widest = Math.max(
      ...ranks.flatMap((rank) =>
        suits.map((suit) => cornerIndexRight({ rank, suit, faceUp: true })),
      ),
    );

    expect(widest).toBeLessThan(WASTE_FAN);
  });

  it("fits every pile inside the board's width", () => {
    const layout = computeLayout(emptyBoard);
    const rights = [...layout.foundations, ...layout.tableau].map((rect) => rect.x + rect.w);

    expect(Math.max(...rights)).toBeLessThanOrEqual(SCREEN_W);
    expect(layout.stock.x).toBeGreaterThanOrEqual(0);
  });

  it("spreads face-up runs further apart on a tall board", () => {
    const pile: Card[] = (["K", "Q", "J"] as const).map((rank, index): Card => ({
      rank,
      suit: index % 2 ? "hearts" : "spades",
      faceUp: true,
    }));
    const step = (screenH: number): number => {
      const cards = computeLayout(
        { ...emptyBoard, tableau: [pile, [], [], [], [], [], []] },
        portraitShape(screenH),
      ).cards;
      return cards[1]!.y - cards[0]!.y;
    };

    expect(step(SCREEN_H)).toBe(11);
    expect(step(380)).toBeGreaterThan(step(SCREEN_H));
    expect(step(MAX_SCREEN_H)).toBe(16);
  });

  it("squeezes a very tall pile back to the base spacing on a slightly taller board", () => {
    const pile: Card[] = [
      ...Array.from({ length: 6 }, (): Card => ({ rank: "2", suit: "clubs", faceUp: false })),
      ...(["K", "Q", "J", "10", "9", "8", "7", "6", "5", "4", "3", "2", "A"] as const).map(
        (rank, index): Card => ({ rank, suit: index % 2 ? "hearts" : "spades", faceUp: true }),
      ),
    ];
    // Tall enough to prefer 12px face-up spacing, too short for this pile at 12.
    const screenH = 277;
    const cards = computeLayout(
      { ...emptyBoard, tableau: [pile, [], [], [], [], [], []] },
      portraitShape(screenH),
    ).cards;

    expect(cards.at(-1)!.y - cards.at(-2)!.y).toBe(11);
    expect(cards.at(-1)!.y + CARD_H).toBeLessThanOrEqual(screenH - 16);
  });

  it("keeps the cards right under the top bar on a landscape board", () => {
    const layout = computeLayout(emptyBoard, portraitShape(SCREEN_H));

    expect(cardDrop(portraitShape(SCREEN_H))).toBe(0);
    // Pinned to the landscape layout from before the drop existed.
    expect(layout.stock.y).toBe(15);
  });

  it("moves the cards down a tall board, nearer the thumb", () => {
    // A 390pt-wide iPhone's board, about 370 logical pixels tall.
    const tall = computeLayout(emptyBoard, portraitShape(370));
    const short = computeLayout(emptyBoard, portraitShape(SCREEN_H));
    const drop = tall.stock.y - short.stock.y;

    expect(drop).toBeGreaterThan(0);
    expect(tall.tableau[0]!.y - short.tableau[0]!.y).toBe(drop);
    expect(tall.foundations[0]!.y).toBe(tall.stock.y);
    // The fresh deal (tallest column: six face-down cards under one face-up)
    // is centred within a fifth of the board's height of the middle.
    const dealTop = tall.stock.y;
    const dealBottom = tall.tableau[0]!.y + 6 * 4 + CARD_H;
    expect(Math.abs((dealTop + dealBottom) / 2 - 370 / 2)).toBeLessThan(370 / 5);
  });

  it("never drops the cards so far that the longest column needs squeezing", () => {
    const pile: Card[] = [
      ...Array.from({ length: 6 }, (): Card => ({ rank: "2", suit: "clubs", faceUp: false })),
      ...(["K", "Q", "J", "10", "9", "8", "7", "6", "5", "4", "3", "2", "A"] as const).map(
        (rank, index): Card => ({ rank, suit: index % 2 ? "hearts" : "spades", faceUp: true }),
      ),
    ];
    for (let screenH = SCREEN_H; screenH <= MAX_SCREEN_H; screenH += 1) {
      const cards = computeLayout(
        { ...emptyBoard, tableau: [pile, [], [], [], [], [], []] },
        portraitShape(screenH),
      ).cards;
      const lastCard = cards.at(-1)!;
      expect(lastCard.y + CARD_H).toBeLessThanOrEqual(screenH - 16);
      if (cardDrop(portraitShape(screenH)) > 0) {
        // Above the bottom bar (16) and the 3px clearance the drop's cap
        // allows for. (Undropped short boards can squeeze into the clearance.)
        expect(lastCard.y + CARD_H).toBeLessThanOrEqual(screenH - 19);
        // Every face-up gap stays at least the base 11px.
        for (let index = 7; index < cards.length; index += 1) {
          expect(cards[index]!.y - cards[index - 1]!.y).toBeGreaterThanOrEqual(11);
        }
      }
    }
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

// Issue #57: the landscape arrangement and the readable style.

const RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"] as const;
const SUITS = ["clubs", "diamonds", "hearts", "spades"] as const;

// Six face-down cards under a full King-to-Ace run.
const longestPile: Card[] = [
  ...Array.from({ length: 6 }, (): Card => ({ rank: "2", suit: "clubs", faceUp: false })),
  ...(["K", "Q", "J", "10", "9", "8", "7", "6", "5", "4", "3", "2", "A"] as const).map(
    (rank, index): Card => ({ rank, suit: index % 2 ? "hearts" : "spades", faceUp: true }),
  ),
];

const landscape = (w: number, h: number, readable = false): BoardShape => ({
  w,
  h,
  landscape: true,
  readable,
});

const LANDSCAPE_SHAPES: ReadonlyArray<BoardShape> = [false, true].flatMap((readable) => [
  landscape(landscapeMinW(readable), LANDSCAPE_MIN_H, readable),
  landscape(landscapeMaxW(readable), LANDSCAPE_MAX_H, readable),
  landscape(landscapeMinW(readable) + 17, 165, readable),
]);

const overlaps = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

const fullWaste: Card[] = (["2", "3", "4"] as const).map((rank) => ({
  rank,
  suit: "clubs",
  faceUp: true,
}));

const pileRects = (layout: Layout): Rect[] => [
  layout.stock,
  layout.waste,
  ...layout.foundations,
  ...layout.tableau,
];

describe("computeLayout on a landscape board", () => {
  it.each(LANDSCAPE_SHAPES)(
    "$w x $h (readable: $readable): piles stay apart and on the board",
    (shape) => {
      const layout = computeLayout({ ...emptyBoard, waste: fullWaste }, shape);
      const rects = pileRects(layout);
      for (const rect of rects) {
        expect(rect.x).toBeGreaterThanOrEqual(0);
        expect(rect.y).toBeGreaterThanOrEqual(0);
        expect(rect.x + rect.w).toBeLessThanOrEqual(shape.w);
        expect(rect.y + rect.h).toBeLessThanOrEqual(shape.h);
      }
      rects.forEach((a, i) =>
        rects.slice(i + 1).forEach((b) => expect(overlaps(a, b)).toBe(false)),
      );
    },
  );

  it.each(LANDSCAPE_SHAPES)(
    "$w x $h (readable: $readable): foundations left of the tableau, stock and waste right of it",
    (shape) => {
      const layout = computeLayout(emptyBoard, shape);
      const tableauLeft = layout.tableau[0]!.x;
      const tableauRight = layout.tableau[6]!.x + CARD_W;
      for (const rect of layout.foundations) expect(rect.x + rect.w).toBeLessThan(tableauLeft);
      expect(layout.stock.x).toBeGreaterThan(tableauRight);
      expect(layout.waste.x).toBeGreaterThan(tableauRight);
      // The tableau starts at the top: there's no row above it.
      expect(layout.tableau[0]!.y).toBe(layout.foundations[0]!.y);
    },
  );

  it.each(LANDSCAPE_SHAPES)(
    "$w x $h (readable: $readable): the longest possible column stays on the board",
    (shape) => {
      const cards = computeLayout(
        { ...emptyBoard, tableau: [longestPile, [], [], [], [], [], []] },
        shape,
      ).cards;
      expect(cards.at(-1)!.y + CARD_H).toBeLessThanOrEqual(shape.h);
    },
  );

  it("spaces a fresh deal as the portrait board does", () => {
    const game = Game.create({ rng: () => 0.3 });
    const cards = computeLayout(boardOf(game), landscape(landscapeMinW(false), 165)).cards;
    const column = cards.filter(
      (placement) => placement.location.kind === "tableau" && placement.location.tableauIndex === 6,
    );
    expect(column[1]!.y - column[0]!.y).toBe(4);
  });
});

describe("computeLayout in the readable style", () => {
  const readableShapes: ReadonlyArray<BoardShape> = [
    portraitShape(SCREEN_H, true),
    portraitShape(370, true),
    portraitShape(MAX_SCREEN_H, true),
    ...LANDSCAPE_SHAPES.filter((shape) => shape.readable),
  ];

  it("fans the waste wide enough to show every big rank", () => {
    const widest = Math.max(
      ...RANKS.flatMap((rank) => SUITS.map((suit) => bigIndexRight({ rank, suit, faceUp: true }))),
    );
    expect(widest).toBeLessThan(READABLE_SPACING.fan);
  });

  it("keeps every big suit clear of its rank and inside the card", () => {
    for (const rank of RANKS) {
      for (const suit of SUITS) {
        const card = { rank, suit, faceUp: true };
        expect(bigIndexRight(card)).toBeLessThan(BIG_SUIT_LEFT);
        // The card's last two columns are its shade and outline.
        expect(bigSuitRight(card)).toBeLessThanOrEqual(CARD_W - 2);
      }
    }
  });

  it("spaces face-up cards far enough apart to show every big corner index", () => {
    expect(READABLE_SPACING.faceUp).toBeGreaterThanOrEqual(BIG_INDEX_BOTTOM);
    const pile: Card[] = (["K", "Q", "J", "10"] as const).map((rank) => ({
      rank,
      suit: "spades",
      faceUp: true,
    }));
    for (const shape of readableShapes) {
      const cards = computeLayout(
        { ...emptyBoard, tableau: [pile, [], [], [], [], [], []] },
        shape,
      ).cards;
      expect(cards[1]!.y - cards[0]!.y).toBeGreaterThanOrEqual(BIG_INDEX_BOTTOM);
    }
  });

  it("keeps a full waste fan clear of the first foundation upright", () => {
    const layout = computeLayout({ ...emptyBoard, waste: fullWaste }, portraitShape(370, true));
    expect(layout.waste.x + layout.waste.w).toBeLessThan(layout.foundations[0]!.x);
    expect(layout.waste.w).toBe(CARD_W + wasteFan(portraitShape(370, true)) * 2);
  });

  it.each(readableShapes)(
    "$w x $h (landscape: $landscape): the longest possible column stays above the buttons",
    (shape) => {
      const cards = computeLayout(
        { ...emptyBoard, tableau: [longestPile, [], [], [], [], [], []] },
        shape,
      ).cards;
      expect(cards.at(-1)!.y + CARD_H).toBeLessThanOrEqual(shape.h - barHeight(shape));
    },
  );

  it("leaves the normal portrait board as it was", () => {
    const game = Game.create({ rng: () => 0.3 });
    const normal = computeLayout(boardOf(game), portraitShape(370));
    const readable = computeLayout(boardOf(game), portraitShape(370, true));
    expect(readable.cards).not.toEqual(normal.cards);
    // Pinned to the board from before issue #57.
    expect(normal.stock).toEqual({
      x: 3,
      y: 15 + cardDrop(portraitShape(370)),
      w: CARD_W,
      h: CARD_H,
    });
  });
});

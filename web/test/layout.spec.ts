import { Game } from "@caheinz2/solitaire-core";
import type { Card } from "@caheinz2/solitaire-core";
import {
  CARD_H,
  BAR_CLEARANCE,
  CARD_W,
  COMPACT_INDEX_BOTTOM,
  LANDSCAPE_MARGIN,
  NORMAL_SPACING,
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
  uncoveredBy,
  wasteFan,
} from "../src/layout";
import type { BoardShape, BoardView, Layout, Rect } from "../src/layout";
import { morePanel } from "../src/ui-layout";
import {
  BIG_INDEX_BOTTOM,
  BIG_SUIT_LEFT,
  COMPACT_FACE_INDEX_BOTTOM,
  FACE_INDEX_BOTTOM,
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

  it("squeezes a very tall pile's face-down cards to keep its run's spacing", () => {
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

    // Face-down cards give way first (issue #60), so the run keeps its 12.
    expect(cards[1]!.y - cards[0]!.y).toBe(NORMAL_SPACING.minFaceDown);
    expect(cards.at(-1)!.y - cards.at(-2)!.y).toBe(12);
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

// Issue #60: the longest column Klondike can build, at every board size each
// style can get upright and on its side. A phone on its side in BIG CARDS is
// the tightest case.
describe("the longest possible column", () => {
  const kingToTwo = longestPile.slice(0, -1);
  const range = (from: number, to: number): number[] =>
    Array.from({ length: to - from + 1 }, (_, index) => from + index);
  const shapes: ReadonlyArray<BoardShape> = [false, true].flatMap((readable) => [
    ...range(SCREEN_H, MAX_SCREEN_H).map((h) => portraitShape(h, readable)),
    ...range(LANDSCAPE_MIN_H, LANDSCAPE_MAX_H).map((h) =>
      landscape(landscapeMinW(readable), h, readable),
    ),
  ]);
  const cases = shapes.flatMap((shape) =>
    [kingToTwo, longestPile].map((pile) => ({ shape, pile })),
  );
  const columnOf = (shape: BoardShape, pile: ReadonlyArray<Card>): Layout =>
    computeLayout({ ...emptyBoard, tableau: [[], [], [], [], [], [], [...pile]] }, shape);
  const label = ({ shape, pile }: { shape: BoardShape; pile: ReadonlyArray<Card> }): string =>
    `${shape.landscape ? "landscape" : "portrait"} ${shape.w}x${shape.h}` +
    `${shape.readable ? " readable" : ""}, ${pile.length} cards`;

  it("stays on the board and clear of the buttons", () => {
    for (const testCase of cases) {
      const { shape, pile } = testCase;
      const last = columnOf(shape, pile).cards.at(-1)!;
      const limit = shape.landscape
        ? shape.h - LANDSCAPE_MARGIN
        : shape.h - barHeight(shape) - BAR_CLEARANCE;
      expect({ case: label(testCase), bottom: last.y + CARD_H }).toEqual({
        case: label(testCase),
        bottom: Math.min(last.y + CARD_H, limit),
      });
    }
  });

  it("shows every face-up card's rank and suit, in full or in its compact corner", () => {
    for (const testCase of cases) {
      const { shape, pile } = testCase;
      const { cards } = columnOf(shape, pile);
      cards.slice(0, -1).forEach((placement, index) => {
        const step = cards[index + 1]!.y - placement.y;
        if (!placement.card.faceUp) {
          // Each face-down card still shows an edge.
          expect(step).toBeGreaterThanOrEqual(1);
          return;
        }
        const needed = placement.compact
          ? COMPACT_FACE_INDEX_BOTTOM
          : shape.readable
            ? // The double-size last row may lose one of its two pixels.
              BIG_INDEX_BOTTOM - 1
            : FACE_INDEX_BOTTOM;
        expect({ case: label(testCase), index, step }).toEqual({
          case: label(testCase),
          index,
          step: Math.max(step, needed),
        });
      });
      // The card on top shows its whole face.
      expect(cards.at(-1)!.compact).toBe(false);
    }
  });

  it("leaves a strip of every face-up card to tap or drag", () => {
    for (const testCase of cases) {
      const { shape, pile } = testCase;
      const layout = columnOf(shape, pile);
      layout.cards.forEach((placement, index) => {
        if (!placement.card.faceUp) return;
        const next = layout.cards[index + 1];
        const stripBottom = next ? next.y : placement.y + CARD_H;
        const hit = hitTestCard(layout, placement.x + CARD_W / 2, (placement.y + stripBottom) / 2);
        expect({ case: label(testCase), index, hit: hit?.id }).toEqual({
          case: label(testCase),
          index,
          hit: placement.id,
        });
      });
    }
  });

  it("asks each style for as much of a card as its corner index needs", () => {
    expect(COMPACT_INDEX_BOTTOM).toBeGreaterThanOrEqual(COMPACT_FACE_INDEX_BOTTOM);
    expect(NORMAL_SPACING.indexBottom).toBeGreaterThanOrEqual(FACE_INDEX_BOTTOM);
    expect(READABLE_SPACING.indexBottom).toBeGreaterThanOrEqual(BIG_INDEX_BOTTOM - 1);
  });

  it("squeezes face-down cards before the run", () => {
    // Two face-down cards under eleven face-up on the shortest landscape
    // board: at the face-down cards' full spacing the run would get 9.
    const pile = [...longestPile.slice(4, 6), ...longestPile.slice(6, 17)];
    const shape = landscape(landscapeMinW(false), LANDSCAPE_MIN_H);
    const { cards } = columnOf(shape, pile);
    expect(cards[1]!.y - cards[0]!.y).toBe(NORMAL_SPACING.minFaceDown);
    expect(cards[3]!.y - cards[2]!.y).toBe(10);
  });

  it("keeps the big corners on a medium column that fits", () => {
    const pile = longestPile.slice(6, 13);
    for (const h of [SCREEN_H, 370, MAX_SCREEN_H]) {
      const { cards } = columnOf(portraitShape(h, true), pile);
      expect(cards.some((card) => card.compact)).toBe(false);
    }
  });

  it("shows the whole face of the card a lifted run uncovers", () => {
    const { cards } = columnOf(landscape(landscapeMinW(true), LANDSCAPE_MIN_H, true), longestPile);
    const seven = cards.findIndex((card) => card.card.rank === "7");
    const lifted = cards[seven]!.location;
    expect(cards[seven - 1]!.compact).toBe(true);
    expect(uncoveredBy(cards[seven - 1]!, lifted)).toBe(true);
    expect(uncoveredBy(cards[seven - 2]!, lifted)).toBe(false);
    expect(uncoveredBy(cards[seven - 1]!, undefined)).toBe(false);
  });

  it("leaves a column that isn't squeezed with its full faces", () => {
    const game = Game.create({ rng: () => 0.3 });
    for (const shape of shapes) {
      expect(computeLayout(boardOf(game), shape).cards.some((card) => card.compact)).toBe(false);
    }
  });
});

// Issue #103: MORE's row can stay open all game, so columns stop above it.
describe("columns with MORE's row open", () => {
  const range = (from: number, to: number): number[] =>
    Array.from({ length: to - from + 1 }, (_, index) => from + index);
  // Every size a board can have, in both styles.
  const shapes: ReadonlyArray<BoardShape> = [false, true].flatMap((readable) => [
    ...range(SCREEN_H, MAX_SCREEN_H).map((h) => portraitShape(h, readable)),
    ...range(LANDSCAPE_MIN_H, LANDSCAPE_MAX_H).map((h) =>
      landscape(landscapeMinW(readable), h, readable),
    ),
  ]);
  const everywhere = (pile: Card[]): BoardView => ({
    ...emptyBoard,
    tableau: [pile, pile, pile, pile, pile, pile, pile],
  });
  const name = (shape: BoardShape): string =>
    `${shape.landscape ? "landscape" : "portrait"} ${shape.h}${shape.readable ? " readable" : ""}`;
  // The least of any face-up card that shows above the row (or the next card).
  const leastShown = (shape: BoardShape, pile: Card[], withBack: boolean): number => {
    const { panel } = morePanel(shape, withBack);
    const { cards } = computeLayout(everywhere(pile), shape, panel);
    return Math.min(
      ...cards.flatMap((card, index) => {
        if (!card.card.faceUp) return [];
        const next = cards[index + 1];
        const inColumn = next?.x === card.x ? next.y : card.y + CARD_H;
        const under = panel.x < card.x + CARD_W && card.x < panel.x + panel.w;
        return [Math.min(inColumn, under ? panel.y - 1 : Infinity) - card.y];
      }),
    );
  };

  const expectShown = (shape: BoardShape, pile: Card[], withBack: boolean): void => {
    const shown = Math.min(leastShown(shape, pile, withBack), COMPACT_FACE_INDEX_BOTTOM);
    expect([name(shape), shown]).toEqual([name(shape), COMPACT_FACE_INDEX_BOTTOM]);
  };

  it("leaves every card of the longest column readable and in reach", () => {
    // Only the very shortest boards miss by a few pixels.
    const from = ({ landscape: side, readable }: BoardShape): number =>
      side ? (readable ? 161 : 151) : SCREEN_H + 1;
    for (const shape of shapes) {
      if (shape.h >= from(shape)) expectShown(shape, longestPile, false);
    }
  });

  it("does so at every size for columns as long as games usually get", () => {
    // Four face-down cards under King to 4, and with BACK TO WINNABLE there
    // too, three under King to 6.
    const long = longestPile.slice(2, 16);
    for (const shape of shapes) {
      expectShown(shape, long, false);
      expectShown(shape, longestPile.slice(3, 14), true);
    }
  });

  it("moves nothing that was clear of it", () => {
    const game = Game.create({ rng: () => 0.3 });
    for (const shape of shapes) {
      const { panel } = morePanel(shape);
      const before = computeLayout(boardOf(game), shape);
      const after = computeLayout(boardOf(game), shape, panel);
      expect([after.stock, after.waste, after.foundations]).toEqual([
        before.stock,
        before.waste,
        before.foundations,
      ]);
      before.tableau.forEach((column, index) => {
        if (!overlaps(column, { ...panel, y: panel.y - BAR_CLEARANCE })) {
          expect(after.tableau[index]).toEqual(column);
        }
      });
    }
  });

  it("only tightens the columns it reaches into", () => {
    const shape = landscape(landscapeMaxW(false), 165);
    const { panel } = morePanel(shape);
    const pile = longestPile.slice(0, 17);
    const before = computeLayout(everywhere(pile), shape).tableau;
    const after = computeLayout(everywhere(pile), shape, panel).tableau;
    expect(after[0]).toEqual(before[0]);
    expect(after[6]!.h).toBeLessThan(before[6]!.h);
  });

  it("shows a compact corner on a last card that runs on under the row", () => {
    const shape = portraitShape(SCREEN_H, true);
    const { panel } = morePanel(shape);
    const last = computeLayout(everywhere(longestPile), shape, panel).cards.at(-1)!;
    expect(last.y + CARD_H).toBeGreaterThan(panel.y);
    expect(last.compact).toBe(true);
    expect(computeLayout(everywhere(longestPile), shape).cards.at(-1)!.compact).toBe(false);
  });
});

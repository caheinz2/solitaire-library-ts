import { Game } from "@caheinz2/solitaire-core";
import {
  CARD_W,
  LANDSCAPE_MAX_H,
  LANDSCAPE_MIN_H,
  MAX_SCREEN_H,
  SCREEN_H,
  computeLayout,
  landscapeMaxW,
  landscapeMinW,
  portraitShape,
} from "../src/layout";
import type { BoardShape, Rect } from "../src/layout";
import { textWidth } from "../src/pixel-font";
import {
  BAR_BUTTON_LABELS,
  barButtonContent,
  barButtons,
  centredIn,
  dealLabelRect,
  dealPanel,
  fittingScale,
  hudPlan,
  mainPanel,
  panelButton,
  panelButtonRow,
  panelStyle,
  START_OVER_LABEL,
  STUCK_LINE,
  stuckPanel,
  textHeight,
  textScale,
} from "../src/ui-layout";
import type { TextSpot } from "../src/ui-layout";
import { NO_REWIND_LINE, REWIND_LABEL, rewoundLines } from "../src/rewind";
import {
  WIDEST_THINKING_LABEL,
  WINNABLE_ANSWERS,
  WINNABLE_LABEL,
  answerLine,
} from "../src/winnable";

const landscape = (w: number, h: number, readable: boolean): BoardShape => ({
  w,
  h,
  landscape: true,
  readable,
});

// Every kind of board at its smallest, a typical phone size and its biggest.
const SHAPES: ReadonlyArray<BoardShape> = [false, true].flatMap((readable) => [
  portraitShape(SCREEN_H, readable),
  portraitShape(356, readable),
  portraitShape(MAX_SCREEN_H, readable),
  landscape(landscapeMinW(readable), LANDSCAPE_MIN_H, readable),
  landscape(landscapeMinW(readable) + 17, 165, readable),
  landscape(landscapeMaxW(readable), LANDSCAPE_MAX_H, readable),
]);

const inside = (inner: Rect, outer: Rect): boolean =>
  inner.x >= outer.x &&
  inner.y >= outer.y &&
  inner.x + inner.w <= outer.x + outer.w &&
  inner.y + inner.h <= outer.y + outer.h;

const overlaps = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

const boardRect = (shape: BoardShape): Rect => ({ x: 0, y: 0, w: shape.w, h: shape.h });

// The counters at their usual widest: a nine-digit deal, a long game.
const HUD_TEXT = {
  deal: "#123456789",
  moves: "MOVES 345",
  score: "SCORE 1234",
  time: "12:34",
} as const;

const textRect = (spot: TextSpot, text: string, scale: number): Rect => {
  const w = textWidth(text, scale);
  return { x: spot.align === "left" ? spot.x : spot.x - w, y: spot.y, w, h: textHeight(scale) };
};

const hudRects = (shape: BoardShape): Rect[] => {
  const plan = hudPlan(shape);
  return (Object.keys(HUD_TEXT) as (keyof typeof HUD_TEXT)[]).map((key) =>
    textRect(plan[key], HUD_TEXT[key], fittingScale(HUD_TEXT[key], plan.maxTextW, plan.scale)),
  );
};

const describeShape = (shape: BoardShape): string =>
  `${shape.landscape ? "landscape" : "portrait"} ${shape.readable ? "readable " : ""}${shape.w}x${shape.h}`;

describe.each(SHAPES.map((shape) => ({ shape, name: describeShape(shape) })))(
  "$name",
  ({ shape }) => {
    const board = boardRect(shape);
    const piles = (() => {
      const layout = computeLayout({ ...boardOfDeal(), waste: [] }, shape);
      // The top row, and the first card's worth of each column.
      return [layout.stock, layout.waste, ...layout.foundations, ...layout.tableau];
    })();

    it("keeps the counters on the board, apart, and at full size", () => {
      const plan = hudPlan(shape);
      const rects = hudRects(shape);
      expect(inside(plan.backdrop, board)).toBe(true);
      for (const rect of rects) expect(inside(rect, plan.backdrop)).toBe(true);
      rects.forEach((a, i) =>
        rects.slice(i + 1).forEach((b) => expect(overlaps(a, b)).toBe(false)),
      );
      for (const text of Object.values(HUD_TEXT)) {
        expect(fittingScale(text, plan.maxTextW, plan.scale)).toBe(plan.scale);
      }
    });

    it("keeps the counters and buttons off the piles", () => {
      const plan = hudPlan(shape);
      const buttons = barButtons(shape);
      for (const pile of piles) {
        expect(overlaps(plan.backdrop, pile)).toBe(false);
        for (const button of buttons) expect(overlaps(button.hit, pile)).toBe(false);
      }
    });

    it("puts five buttons on the board, apart, each inside its tap area", () => {
      const buttons = barButtons(shape);
      expect(buttons.map((button) => button.id)).toEqual([
        "undo",
        "new",
        "stats",
        "hint",
        "background",
      ]);
      for (const button of buttons) {
        expect(inside(button.rect, board)).toBe(true);
        expect(inside(button.hit, board)).toBe(true);
        expect(inside(button.rect, button.hit)).toBe(true);
      }
      buttons.forEach((a, i) =>
        buttons.slice(i + 1).forEach((b) => expect(overlaps(a.hit, b.hit)).toBe(false)),
      );
    });

    // Issue #72: one button looked smaller than the rest.
    it("gives every bar button the same height, label size and padding", () => {
      const buttons = barButtons(shape).map(({ id, rect }) => {
        const content = barButtonContent(shape, id);
        const at = centredIn(rect, content);
        return {
          id,
          rect,
          content,
          left: at.x - rect.x,
          right: rect.x + rect.w - at.x - content.w,
          above: at.y - rect.y,
          below: rect.y + rect.h - at.y - content.h,
        };
      });
      const same = (values: ReadonlyArray<number>): void => expect(new Set(values).size).toBe(1);
      same(buttons.map(({ rect }) => rect.h));
      for (const { left, right, above, below } of buttons) {
        // In the middle, to the half pixel that text and icons can sit on.
        expect(Math.abs(left - right)).toBeLessThanOrEqual(0.5);
        expect(Math.abs(above - below)).toBeLessThanOrEqual(0.5);
        expect(Math.min(left, right)).toBeGreaterThanOrEqual(1);
        expect(Math.min(above, below)).toBeGreaterThanOrEqual(1);
      }
      const labels = buttons.filter(({ id }) => id !== "background");
      for (const { id, content } of labels) {
        expect(content).toEqual({
          w: textWidth(BAR_BUTTON_LABELS[id], textScale(shape)),
          h: textHeight(textScale(shape)),
        });
      }
      same(labels.map(({ above }) => above));
      const gaps = buttons.slice(1).map(({ rect }, index) => {
        const before = buttons[index]?.rect ?? rect;
        return shape.landscape ? rect.y - before.y - before.h : rect.x - before.x - before.w;
      });
      same(gaps);
      if (shape.landscape) {
        // A column: the buttons share their edges, and labels are centred.
        same(buttons.map(({ rect }) => rect.x));
        same(buttons.map(({ rect }) => rect.w));
      } else {
        // A row: the same room either side of every label, and the row fills
        // the bar with even margins.
        same(buttons.flatMap(({ left, right }) => [left, right]));
        same(buttons.map(({ rect }) => rect.y));
        const first = buttons[0]?.rect ?? board;
        const last = buttons.at(-1)?.rect ?? board;
        expect(Math.abs(first.x - (shape.w - last.x - last.w))).toBeLessThanOrEqual(0.5);
        expect(first.x).toBeLessThanOrEqual(4);
        // Taps count all along the bar, with no dead strips.
        let edge = 0;
        for (const { hit } of barButtons(shape)) {
          expect(hit.x).toBe(edge);
          edge = hit.x + hit.w;
        }
        expect(edge).toBe(shape.w);
      }
    });

    it("keeps the deal number's tap area on the board, round the number", () => {
      const plan = hudPlan(shape);
      const w = textWidth(HUD_TEXT.deal, plan.scale);
      const rect = dealLabelRect(shape, plan, w);
      expect(inside(rect, board)).toBe(true);
      expect(inside(textRect(plan.deal, HUD_TEXT.deal, plan.scale), rect)).toBe(true);
    });

    it("keeps every panel, its lines and its buttons on the board", () => {
      const style = panelStyle(shape);
      for (const lines of [2, 3, 4, 5]) {
        const panel = mainPanel(shape, lines);
        expect(inside(panel, board)).toBe(true);
        const lastLineBottom =
          panel.y + style.linesTop + (lines - 1) * style.lineH + textHeight(style.scale);
        const row = panelButtonRow(shape, panel, 3);
        // Normal panels are a fixed height for their three lines.
        if (shape.readable || lines <= 3) {
          for (const rect of row) expect(rect.y).toBeGreaterThan(lastLineBottom);
        }
        for (const rect of [...row, panelButton(shape, panel, "DEAL AGAIN")]) {
          expect(inside(rect, panel)).toBe(true);
        }
      }
      const stuck = stuckPanel(shape);
      expect(inside(stuck.panel, board)).toBe(true);
      const others = [stuck.undo, stuck.startOver, stuck.newDeal];
      for (const rect of [...others, stuck.ask]) expect(inside(rect, stuck.panel)).toBe(true);
      expect(overlaps(stuck.undo, stuck.newDeal)).toBe(false);
      expect(overlaps(stuck.undo, stuck.startOver)).toBe(false);
      expect(overlaps(stuck.startOver, stuck.newDeal)).toBe(false);
      // Its own row, below the others.
      for (const rect of others) expect(stuck.ask.y).toBeGreaterThan(rect.y + rect.h);
      // A grid: rows share their edges, height and gap, with even margins.
      const right = (rect: Rect): number => rect.x + rect.w;
      const bottom = (rect: Rect): number => rect.y + rect.h;
      const { undo, newDeal, startOver, ask } = stuck;
      expect([undo.x, ask.x]).toEqual([startOver.x, startOver.x]);
      expect([right(newDeal), right(ask)]).toEqual([right(startOver), right(startOver)]);
      expect(newDeal.w).toBe(undo.w);
      expect([undo.h, newDeal.h, ask.h]).toEqual(Array(3).fill(startOver.h));
      expect(startOver.y - bottom(undo)).toBe(ask.y - bottom(startOver));
      const margin = startOver.x - stuck.panel.x;
      expect(right(stuck.panel) - right(startOver)).toBe(margin);
      expect(bottom(stuck.panel) - bottom(ask)).toBe(margin);
      expect(stuck.titleY - stuck.panel.y).toBe(margin);
      // The answer gets a taller panel, with more room above it than the
      // button had; nothing else moves.
      const answered = stuckPanel(shape, 1);
      expect(inside(answered.panel, board)).toBe(true);
      expect(answered.panel.h).toBeGreaterThan(stuck.panel.h);
      expect({ ...answered, panel: stuck.panel }).toEqual(stuck);
      expect(answered.panel.y).toBe(stuck.panel.y);
      const buttonsBottom = bottom(answered.startOver);
      for (const button of barButtons(shape)) {
        expect(overlaps(answered.panel, button.hit)).toBe(false);
      }
      const answerBottom = answered.answerY + textHeight(style.scale);
      expect(answered.answerY - buttonsBottom).toBeGreaterThan(stuck.ask.y - buttonsBottom);
      // As much room below it as above, to the half pixel text can sit on.
      const below = bottom(answered.panel) - answerBottom;
      expect(Math.abs(below - (answered.answerY - buttonsBottom))).toBeLessThanOrEqual(0.5);
      // With REWIND, a row like the others under the answer (issue #66).
      const offered = stuckPanel(shape, 1, true);
      const { rewind } = offered;
      expect({ ...offered, panel: 0, answerY: 0 }).toEqual({ ...stuck, panel: 0, answerY: 0 });
      expect([offered.panel.x, offered.panel.y]).toEqual([stuck.panel.x, stuck.panel.y]);
      expect(inside(offered.panel, { ...board, h: board.h - 2 })).toBe(true);
      expect([rewind.x, rewind.w, rewind.h]).toEqual([startOver.x, startOver.w, startOver.h]);
      expect(bottom(offered.panel) - bottom(rewind)).toBe(margin);
      const offeredBottom = offered.answerY + textHeight(style.scale);
      const above = offered.answerY - buttonsBottom;
      expect(above).toBeGreaterThan(startOver.y - bottom(undo));
      expect(Math.abs(rewind.y - offeredBottom - above)).toBeLessThanOrEqual(0.5);
      // Clear of the button that asks, so a double tap on it can't rewind.
      expect(overlaps(rewind, ask)).toBe(false);
      for (const button of barButtons(shape)) {
        expect(overlaps(offered.panel, button.hit)).toBe(false);
      }
      const deal = dealPanel(shape, 9);
      expect(inside(deal.panel, board)).toBe(true);
      for (const rect of [deal.field, deal.start, deal.cancel]) {
        expect(inside(rect, deal.panel)).toBe(true);
      }
      expect(deal.start.y).toBeGreaterThan(deal.field.y + deal.field.h);
    });

    it("fits the panels' widest lines", () => {
      const style = panelStyle(shape);
      const panel = mainPanel(shape, 5);
      const widest = shape.readable
        ? ["MOVES 345  TIME 12:34", "PLAYED 999  WON 999", "CLEAR ALL STATS?"]
        : ["WIN RATE 100%  BEST TIME 12:34", "WINS 999/999  BEST TIME 12:34"];
      for (const line of widest) {
        expect(textWidth(line, style.scale)).toBeLessThanOrEqual(panel.w - 4);
      }
      const stuck = stuckPanel(shape);
      expect(textWidth(STUCK_LINE, style.scale)).toBeLessThanOrEqual(stuck.panel.w - 4);
      expect(textWidth(START_OVER_LABEL, style.scale)).toBeLessThanOrEqual(stuck.startOver.w - 4);
      for (const label of [WINNABLE_LABEL, WIDEST_THINKING_LABEL]) {
        expect(textWidth(label, style.scale)).toBeLessThanOrEqual(stuck.ask.w - 4);
      }
      for (const answer of WINNABLE_ANSWERS) {
        expect(textWidth(answerLine(answer), style.scale)).toBeLessThanOrEqual(stuck.ask.w);
      }
      for (const text of [REWIND_LABEL, WIDEST_THINKING_LABEL, NO_REWIND_LINE]) {
        expect(textWidth(text, style.scale)).toBeLessThanOrEqual(stuck.rewind.w - 4);
      }
      // The toasts keep to the tableau's width beside a landscape board's columns.
      for (const line of rewoundLines(888, false)) {
        const maxW = shape.landscape ? CARD_W * 7 : shape.w - 12;
        expect(textWidth(line, style.scale)).toBeLessThanOrEqual(maxW);
      }
    });
  },
);

function boardOfDeal() {
  const game = Game.create({ rng: () => 0.3 });
  return {
    stock: game.stock,
    waste: game.waste,
    foundations: game.foundations,
    tableau: game.tableau,
  };
}

describe("the normal portrait board's text and buttons", () => {
  // Pinned to the places they had before issue #57.
  it("keeps the counters where they were", () => {
    const plan = hudPlan(portraitShape(356));
    expect(plan.backdrop).toEqual({ x: 0, y: 0, w: 193, h: 11 });
    expect([plan.deal, plan.moves, plan.score]).toEqual([
      { x: 4, y: 3, align: "left" },
      { x: 66, y: 3, align: "left" },
      { x: 112, y: 3, align: "left" },
    ]);
    expect(plan.time).toEqual({ x: 189, y: 3, align: "right" });
    expect(plan.sceneLabel.toast).toBe(false);
  });

  it("spreads the buttons across the bar (issue #72)", () => {
    const rects = barButtons(portraitShape(356)).map((button) => button.rect);
    expect(rects).toEqual([
      { x: 4, y: 343, w: 35, h: 10 },
      { x: 43, y: 343, w: 31.5, h: 10 },
      { x: 78.5, y: 343, w: 39, h: 10 },
      { x: 121.5, y: 343, w: 35, h: 10 },
      { x: 160.5, y: 343, w: 29, h: 10 },
    ]);
  });
});

describe("fittingScale", () => {
  it("keeps the preferred scale when the text fits, and drops to 1 when not", () => {
    expect(fittingScale("SCORE 10", 100, 2)).toBe(2);
    expect(fittingScale("SCORE 23333", 80, 2)).toBe(1);
    expect(fittingScale("SCORE 10", 10, 1)).toBe(1);
  });
});

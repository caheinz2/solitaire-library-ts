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
  LESS_LABEL,
  barButtonContent,
  barButtons,
  centredIn,
  dealLabelRect,
  dealPanel,
  fittingScale,
  hudPlan,
  mainPanel,
  morePanel,
  panelButton,
  panelButtonRow,
  panelStyle,
  RESTART_LABEL,
  stuckPanel,
  textHeight,
  textScale,
} from "../src/ui-layout";
import type { TextSpot } from "../src/ui-layout";
import { STILL_LABEL } from "../src/still-winnable";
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

    it("puts three buttons on the board, apart, each inside its tap area", () => {
      const buttons = barButtons(shape);
      expect(buttons.map((button) => button.id)).toEqual(["undo", "hint", "more"]);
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
    it.each(["bar", "more"])("gives every button in the %s row the same look", (row) => {
      const more = morePanel(shape, true);
      const inMore = more.buttons.filter(({ id }) => ["new", "stats", "background"].includes(id));
      const spots = row === "bar" ? barButtons(shape) : inMore;
      // Only the bar of a board on its side stacks its buttons.
      const stacked = shape.landscape && row === "bar";
      const across = stacked || row === "bar" || !shape.landscape ? board : more.panel;
      const margin = shape.landscape ? 3 : 4;
      const buttons = spots.map(({ id, rect }) => {
        const content = barButtonContent(shape, id);
        const at = centredIn(rect, content);
        return {
          rect,
          left: at.x - rect.x,
          right: rect.x + rect.w - at.x - content.w,
          above: at.y - rect.y,
          below: rect.y + rect.h - at.y - content.h,
        };
      });
      const same = (values: ReadonlyArray<number>): void => expect(new Set(values).size).toBe(1);
      // To the half pixel that text and buttons can sit on.
      const close = (values: ReadonlyArray<number>): void =>
        expect(Math.max(...values) - Math.min(...values)).toBeLessThanOrEqual(0.5);
      same(buttons.map(({ rect }) => rect.h));
      same(buttons.map(({ above }) => above));
      for (const { left, right, above, below } of buttons) {
        close([left, right]);
        close([above, below]);
        expect(Math.min(left, right)).toBeGreaterThanOrEqual(4);
        expect(Math.min(above, below)).toBeGreaterThanOrEqual(2.5);
      }
      const gaps = buttons.slice(1).map(({ rect }, index) => {
        const before = buttons[index]?.rect ?? rect;
        return stacked ? rect.y - before.y - before.h : rect.x - before.x - before.w;
      });
      if (stacked) {
        // A column: the buttons share their edges, and labels are centred.
        same(gaps);
        same(buttons.map(({ rect }) => rect.x));
        same(buttons.map(({ rect }) => rect.w));
      } else {
        // A row: the same room either side of every label, and the row fills
        // the width of the board, or of its box, with even margins.
        close(gaps);
        close(buttons.flatMap(({ left, right }) => [left, right]));
        same(buttons.map(({ rect }) => rect.y));
        const last = buttons.at(-1)?.rect ?? board;
        expect(buttons[0]?.rect.x).toBe(across.x + margin);
        expect(last.x + last.w).toBe(across.x + across.w - margin);
        // Taps count all along the row, with no dead strips.
        let edge = across.x;
        for (const { hit } of spots) {
          expect(hit.x).toBe(edge);
          edge = hit.x + hit.w;
        }
        expect(edge).toBe(across.x + across.w);
      }
    });

    it.each([false, true])(
      "lays MORE out on a grid clear of the bar (way back: %s)",
      (withBack) => {
        const { panel, buttons } = morePanel(shape, withBack);
        const bar = barButtons(shape);
        const ids = ["still", ...(withBack ? ["back"] : []), "new", "stats", "background"];
        expect(buttons.map((button) => button.id)).toEqual(ids);
        expect(inside(panel, board)).toBe(true);
        expect(overlaps(panel, hudPlan(shape).backdrop)).toBe(false);
        for (const { rect, hit } of buttons) {
          expect(inside(rect, hit)).toBe(true);
          expect(inside(hit, panel)).toBe(true);
          for (const other of bar) expect(overlaps(hit, other.hit)).toBe(false);
        }
        // No gaps for a tap to fall through, and no overlaps.
        const area = (rect: Rect): number => rect.w * rect.h;
        expect(buttons.reduce((sum, { hit }) => sum + area(hit), 0)).toBeCloseTo(area(panel));
        buttons.forEach((a, i) =>
          buttons.slice(i + 1).forEach((b) => expect(overlaps(a.hit, b.hit)).toBe(false)),
        );
        // Every row has the same edges and height, and sits as far from the next.
        const rows = [...new Set(buttons.map(({ rect }) => rect.y))].map((y) =>
          buttons.filter(({ rect }) => rect.y === y).map(({ rect }) => rect),
        );
        const edges = rows.map((row) => [row[0]!.x, row.at(-1)!.x + row.at(-1)!.w, row[0]!.h]);
        for (const edge of edges) expect(edge).toEqual(edges[0]);
        const steps = rows.slice(1).map((row, index) => row[0]!.y - rows[index]![0]!.y);
        expect(new Set(steps).size).toBeLessThanOrEqual(1);
        if (shape.landscape && !withBack) {
          expect(rows.map((row) => row[0]!.y)).toEqual(bar.slice(1).map(({ rect }) => rect.y));
        }
        // LESS takes MORE's place without moving anything.
        const scale = textScale(shape);
        expect(textWidth(LESS_LABEL, scale)).toBe(textWidth(BAR_BUTTON_LABELS.more, scale));
      },
    );

    it("keeps MORE's other buttons still when the way back comes up, and fits its words", () => {
      const before = morePanel(shape).buttons;
      const after = morePanel(shape, true).buttons;
      expect(after.slice(2)).toEqual(before.slice(1));
      // It takes the place of the button that asked.
      expect(after[1]!.rect).toEqual(before[0]!.rect);
      const scale = textScale(shape);
      const answers = WINNABLE_ANSWERS.map((answer) => `${STILL_LABEL} ${answer}`);
      for (const text of [...answers, NO_REWIND_LINE, WIDEST_THINKING_LABEL]) {
        expect(textWidth(text, scale)).toBeLessThanOrEqual(before[0]!.rect.w);
      }
      for (const { id, rect } of after) {
        expect(barButtonContent(shape, id).w).toBeLessThanOrEqual(rect.w - 4);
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
      const { restart, newDeal, ask } = stuck;
      for (const rect of [restart, newDeal, ask]) expect(inside(rect, stuck.panel)).toBe(true);
      expect(overlaps(restart, newDeal)).toBe(false);
      // A grid: rows share their edges, height and gap, with even margins.
      const right = (rect: Rect): number => rect.x + rect.w;
      const bottom = (rect: Rect): number => rect.y + rect.h;
      const gap = newDeal.x - right(restart);
      expect(restart.x).toBe(ask.x);
      expect(right(newDeal)).toBe(right(ask));
      expect(newDeal.w).toBe(restart.w);
      expect(newDeal.y).toBe(restart.y);
      expect([restart.h, newDeal.h]).toEqual([ask.h, ask.h]);
      expect(ask.y - bottom(restart)).toBeGreaterThanOrEqual(5);
      expect(Math.abs(ask.y - bottom(restart) - gap)).toBeLessThanOrEqual(1);
      const margin = ask.x - stuck.panel.x;
      expect(right(stuck.panel) - right(ask)).toBe(margin);
      expect(bottom(stuck.panel) - bottom(ask)).toBe(margin);
      expect(stuck.titleY - stuck.panel.y).toBe(margin);
      // The answer gets a taller panel, with more room above it than the
      // button had; nothing else moves.
      const answered = stuckPanel(shape, 1);
      expect(inside(answered.panel, board)).toBe(true);
      expect(answered.panel.h).toBeGreaterThan(stuck.panel.h);
      expect({ ...answered, panel: stuck.panel }).toEqual(stuck);
      expect(answered.panel.y).toBe(stuck.panel.y);
      const buttonsBottom = bottom(answered.restart);
      for (const button of barButtons(shape)) {
        expect(overlaps(answered.panel, button.hit)).toBe(false);
      }
      const answerBottom = answered.answerY + textHeight(style.scale);
      expect(answered.answerY - buttonsBottom).toBeGreaterThan(stuck.ask.y - buttonsBottom);
      // As much room below it as above, to the half pixel text can sit on.
      const below = bottom(answered.panel) - answerBottom;
      expect(Math.abs(below - (answered.answerY - buttonsBottom))).toBeLessThanOrEqual(0.5);
      // With BACK TO WINNABLE, a row like the others under the answer (issue #66).
      const offered = stuckPanel(shape, 1, true);
      const { rewind } = offered;
      expect({ ...offered, panel: 0, answerY: 0 }).toEqual({ ...stuck, panel: 0, answerY: 0 });
      expect([offered.panel.x, offered.panel.y]).toEqual([stuck.panel.x, stuck.panel.y]);
      expect(inside(offered.panel, { ...board, h: board.h - 2 })).toBe(true);
      expect([rewind.x, rewind.w, rewind.h]).toEqual([ask.x, ask.w, ask.h]);
      expect(bottom(offered.panel) - bottom(rewind)).toBe(margin);
      const offeredBottom = offered.answerY + textHeight(style.scale);
      const above = offered.answerY - buttonsBottom;
      expect(above).toBeGreaterThan(ask.y - bottom(restart));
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
      expect(textWidth(RESTART_LABEL, style.scale)).toBeLessThanOrEqual(stuck.restart.w - 4);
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
      { x: 4, y: 343, w: 59, h: 10 },
      { x: 67, y: 343, w: 59, h: 10 },
      { x: 130, y: 343, w: 59, h: 10 },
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

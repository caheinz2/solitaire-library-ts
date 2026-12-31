// MOCKUPS for issue #99: pictures of three possible control layouts, drawn
// over the real board so sizes and colours are true. Nothing here responds to
// a tap, and none of it is meant to be merged: the chosen design gets built
// properly, in ui-layout.ts and main.ts.

import { HUD_H, READABLE_HUD_H, barHeight, landscapeColumns } from "./layout";
import type { BoardShape, Rect } from "./layout";
import type { Painter } from "./frame-recorder";
import { PALETTE } from "./palette";
import { drawText, textWidth } from "./pixel-font";
import { centredIn, textHeight, textScale } from "./ui-layout";

export type MockState = Readonly<{
  option: "A" | "B" | "C" | "D" | "E";
  stuck?: boolean;
  /** The player has asked about winnability. */
  asked?: boolean;
  menu?: boolean;
  /** Option B: just after HINT, with #98's question offered above the bar. */
  chip?: boolean;
}>;

// prettier-ignore
const ICONS = {
  menu: ["fffffffff", ".........", ".........", "fffffffff", ".........", ".........", "fffffffff"],
  hint: ["...ggg...", "..gwggg..", "g.gwggg.g", "..ggggg..", "...ggg...", "...fff...", "....f...."],
  undo: ["..f......", ".ff......", "ffffffff.", ".ff.....f", "..f.....f", "........f", "...fffff."],
  back: [".....f...", "...fff...", ".fffff...", "ffffff...", ".fffff...", "...fff...", ".....f..."],
  rewind: ["...f....f", "..ff...ff", ".fff..fff", "ffff.ffff", ".fff..fff", "..ff...ff", "...f....f"],
  restart: ["ff......f", "ff....fff", "ff..fffff", "ff.ffffff", "ff..fffff", "ff....fff", "ff......f"],
  new: [".fffffff.", ".f.....f.", ".f..g..f.", ".f.ggg.f.", ".f..g..f.", ".f.....f.", ".fffffff."],
  stats: [".......jj", ".......jj", "....jj.jj", "....jj.jj", ".jj.jj.jj", ".jj.jj.jj", "fffffffff"],
  scene: ["fffffffff", "f.....s.f", "f.......f", "f..h....f", "f.hhh.h.f", "fhhhhhhhf", "fffffffff"],
} as const;
type Icon = keyof typeof ICONS;

const COLORS: Readonly<Record<string, string>> = {
  f: PALETTE.text,
  g: PALETTE.gold,
  w: PALETTE.white,
  j: PALETTE.jewel,
  s: PALETTE.gold,
  h: PALETTE.jewel,
};

const SHADE = "rgba(12, 9, 18, 0.55)";

type Face = Readonly<{ icon?: Icon; label?: string; off?: boolean; lit?: boolean }>;

export const drawMockHud = (
  ctx: Painter,
  shape: BoardShape,
  lines: ReadonlyArray<string>,
): void => {
  // Option C: the menu takes the deal number's place, and the number moves
  // into the menu.
  const [moves = "", score = "", time = ""] = lines;
  const scale = textScale(shape);
  const text = (value: string, x: number, y: number): void =>
    drawText(ctx, value, x, y, PALETTE.text, scale);
  const right = (value: string, y: number): void =>
    text(value, shape.w - 4 - textWidth(value, scale), y);
  ctx.fillStyle = SHADE;
  if (shape.landscape) {
    const { left } = landscapeColumns(shape);
    const lineH = textHeight(scale) + (shape.readable ? 3 : 2.5);
    const top = left.y + 78;
    ctx.fillRect(left.x, top, left.w, Math.ceil(lineH * 3 + 3));
    [moves, score, time].forEach((line, i) => text(line, left.x + 1, top + 3 + i * lineH));
  } else if (shape.readable) {
    ctx.fillRect(0, 0, shape.w, READABLE_HUD_H);
    text(moves, 32, 3);
    text(score, 32, 15);
    right(time, 3);
  } else {
    ctx.fillRect(0, 0, shape.w, HUD_H);
    text(moves, 26, 3);
    text(score, 86, 3);
    right(time, 3);
  }
};

export const drawMock = (ctx: Painter, shape: BoardShape, state: MockState, deal: number): void => {
  const scale = textScale(shape);
  const big = shape.readable;
  const iconScale = big ? 1.5 : 1;
  const textH = textHeight(scale);

  const button = (rect: Rect, face: Face): void => {
    ctx.fillStyle = face.lit ? PALETTE.gold : PALETTE.outline;
    if (face.lit) ctx.fillRect(rect.x - 1, rect.y - 1, rect.w + 2, rect.h + 2);
    else ctx.fillRect(rect.x, rect.y + 1, rect.w, rect.h);
    ctx.fillStyle = face.off ? PALETTE.slotDim : PALETTE.back;
    ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
    ctx.fillStyle = face.off ? PALETTE.slot : PALETTE.backLight;
    ctx.fillRect(rect.x, rect.y, rect.w, 1);
    content(rect, face);
  };

  const content = (rect: Rect, face: Face, left = false): void => {
    const iconW = face.icon ? 9 * iconScale : 0;
    const labelW = face.label ? textWidth(face.label, scale) : 0;
    const gap = face.icon && face.label ? (big ? 5 : 4) : 0;
    const w = iconW + gap + labelW;
    const at = centredIn(rect, { w, h: 7 * iconScale });
    const x = left ? rect.x + (big ? 6 : 5) : at.x;
    if (face.icon) {
      ICONS[face.icon].forEach((row, y) =>
        [...row].forEach((cell, col) => {
          if (cell === ".") return;
          ctx.fillStyle = face.off ? PALETTE.textDisabled : (COLORS[cell] ?? PALETTE.text);
          ctx.fillRect(x + col * iconScale, at.y + y * iconScale, iconScale, iconScale);
        }),
      );
    }
    if (face.label) {
      const y = centredIn(rect, { w, h: textH }).y;
      const color = face.off ? PALETTE.textDisabled : PALETTE.text;
      drawText(ctx, face.label, x + iconW + gap, y, color, scale);
    }
  };

  const box = (rect: Rect): void => {
    ctx.fillStyle = PALETTE.outline;
    ctx.fillRect(rect.x - 1, rect.y - 1, rect.w + 2, rect.h + 3);
    ctx.fillStyle = PALETTE.feltDark;
    ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
    ctx.fillStyle = PALETTE.goldDim;
    ctx.fillRect(rect.x, rect.y, rect.w, 1);
  };

  // Lines of text centred on an area, the first one gold.
  const centred = (lines: ReadonlyArray<string>, area: Rect, first: string = PALETTE.gold): void =>
    lines.forEach((line, i) => {
      const x = area.x + (area.w - textWidth(line, scale)) / 2;
      const y = area.y + i * (textH + (big ? 3 : 2));
      drawText(ctx, line, x, y, line === "YES" ? PALETTE.text : first, scale);
    });

  // -------------------------------------------------------------------------
  // The bar: a strip along the bottom upright, a stack under the waste on a
  // board on its side. Same height as today's bar, so the cards keep theirs.
  const column = shape.landscape ? landscapeColumns(shape).right : null;
  const barH = barHeight(shape);
  const barY = shape.h - barH;
  const btnH = big ? 15 : 10;
  const stackH = big ? 19 : 12;
  const stackGap = 3;

  /** Slots by their share of the bar's width; null leaves one empty. */
  const bar = (slots: ReadonlyArray<readonly [number, Face | null]>): void => {
    if (column) {
      const top = column.y + column.h - slots.length * (stackH + stackGap) + stackGap;
      slots.forEach(([, face], i) => {
        const y = top + i * (stackH + stackGap);
        if (face) button({ x: column.x, y, w: column.w, h: stackH }, face);
      });
      return;
    }
    ctx.fillStyle = SHADE;
    ctx.fillRect(0, barY, shape.w, barH);
    const gap = 4;
    const room = shape.w - 8 - gap * (slots.length - 1);
    const total = slots.reduce((sum, [share]) => sum + share, 0);
    let x = 4;
    slots.forEach(([share, face], i) => {
      const w = i === slots.length - 1 ? shape.w - 4 - x : Math.round((room * share) / total);
      if (face) button({ x, y: barY + (big ? 4 : 3), w, h: btnH }, face);
      x += w + gap;
    });
  };
  const stackTop = (count: number): number =>
    column ? column.y + column.h - count * (stackH + stackGap) + stackGap : 0;

  /** A line or two of text just above the bar. */
  const strip = (lines: ReadonlyArray<string>, slots: number, first?: string): void => {
    const lineH = textH + (big ? 3 : 2);
    const h = lines.length * lineH + (big ? 7 : 6);
    const area = column
      ? { x: column.x, y: stackTop(slots) - h - 2, w: column.w, h }
      : { x: 0, y: barY - h, w: shape.w, h };
    ctx.fillStyle = PALETTE.outline;
    ctx.fillRect(area.x, area.y, area.w, area.h);
    ctx.fillStyle = PALETTE.goldDim;
    ctx.fillRect(area.x, area.y, area.w, 1);
    centred(lines, { ...area, y: area.y + (big ? 5 : 4) }, first);
  };

  const dim = (alpha: number): void => {
    ctx.fillStyle = `rgba(12, 9, 18, ${alpha})`;
    ctx.fillRect(0, 0, shape.w, shape.h);
  };

  const menu = (items: ReadonlyArray<Face>, fromTop: boolean): void => {
    dim(0.3);
    const rowH = big ? 22 : 15;
    const w = Math.max(...items.map((i) => textWidth(i.label ?? "", scale))) + (big ? 33 : 25);
    const h = items.length * rowH;
    const x = column && !fromTop ? column.x - w - 4 : 4;
    const topY = shape.landscape ? 82 : (big ? READABLE_HUD_H : HUD_H) + 3;
    const y = fromTop ? topY : column ? column.y + column.h - h - 1 : barY - h - 4;
    box({ x, y, w, h });
    items.forEach((item, i) => {
      const row = { x, y: y + i * rowH, w, h: rowH };
      if (i > 0) {
        ctx.fillStyle = PALETTE.slotDim;
        ctx.fillRect(row.x + 3, row.y, w - 6, 1);
      }
      content(row, item, true);
    });
  };

  const NEW: Face = { icon: "new", label: "NEW" };
  const STATS: Face = { icon: "stats", label: "STATS" };
  const SCENE: Face = { icon: "scene", label: "SCENE" };
  const RESTART: Face = { icon: "restart", label: "RESTART" };
  const REWIND: Face = { icon: "rewind", label: "REWIND" };
  const { option, stuck = false, asked = false } = state;

  // Round two, after the owner's feedback: words instead of icons, a modal
  // for NO MOVES LEFT, and only the tangential controls behind MORE. D and E
  // differ in how MORE opens.
  if (option === "D" || option === "E") {
    const open = state.menu === true;
    if (stuck || open) dim(stuck ? 0.3 : 0.4);
    // UNDO stays first, where it is today. When stuck, HINT and WIN? have
    // nothing to offer, but keep their places.
    bar([
      [1, { label: "UNDO" }],
      [1, { label: "HINT", off: stuck }],
      [1, { label: "WIN?", off: stuck }],
      [1, { label: open && option === "E" ? "LESS" : "MORE" }],
    ]);
    if (stuck) {
      const pad = 8;
      const gap = big ? 6 : 5;
      const rowH = big ? 19 : 13;
      const w = big ? 184 : 125;
      const heightOf = (rows: number): number => pad * 3 + textH + rows * rowH + (rows - 1) * gap;
      const panel = {
        x: Math.round((shape.w - w) / 2),
        y: Math.round((shape.h - heightOf(3)) / 2),
        w,
        h: heightOf(asked ? 3 : 2),
      };
      box(panel);
      centred(["NO MOVES LEFT"], { ...panel, y: panel.y + pad });
      const rowY = (row: number): number => panel.y + pad * 2 + textH + row * (rowH + gap);
      const x = panel.x + pad;
      const rowW = w - pad * 2;
      const half = Math.floor((rowW - gap) / 2);
      button({ x, y: rowY(0), w: half, h: rowH }, { label: "RESTART" });
      button({ x: x + rowW - half, y: rowY(0), w: half, h: rowH }, { label: "NEW" });
      const ask = { x, y: rowY(1), w: rowW, h: rowH };
      if (asked) {
        content(ask, { label: "WINNABLE? YES" });
        button({ ...ask, y: rowY(2) }, { label: "REWIND" });
      } else {
        button(ask, { label: "WINNABLE?" });
      }
    }
    if (open && option === "D") {
      // A drawer from the right edge, above MORE.
      const w = big ? 112 : 68;
      const pad = big ? 8 : 6;
      const rowH = big ? 21 : 14;
      const gap = big ? 6 : 5;
      const drawer = { x: shape.w - w, y: 0, w: w + 1, h: shape.h };
      box(drawer);
      const items = ["CLOSE", "BACKGROUND", "STATS", "NEW"];
      items.forEach((label, i) => {
        const y = shape.h - pad - rowH - i * (rowH + gap) - (i > 0 ? gap : 0);
        button({ x: drawer.x + pad, y, w: w - pad * 2, h: rowH }, { label });
      });
    }
    if (open && option === "E") {
      const items = ["NEW", "STATS", "BACKGROUND"];
      if (column) {
        // A second stack beside the first, on the same grid.
        const w = big ? 90 : column.w;
        const x = column.x - w - 7;
        const h = stackH * 3 + stackGap * 2;
        const y = column.y + column.h - h;
        box({ x: x - 4, y: y - 4, w: w + 8, h: h + 6 });
        items.forEach((label, i) =>
          button({ x, y: y + i * (stackH + stackGap), w, h: stackH }, { label }),
        );
      } else {
        // The bar grows a second row, as wide as the first.
        ctx.fillStyle = PALETTE.feltDark;
        ctx.fillRect(0, barY - barH, shape.w, barH);
        ctx.fillStyle = PALETTE.goldDim;
        ctx.fillRect(0, barY - barH, shape.w, 1);
        const gap = 4;
        const widths = items.map((label) => textWidth(label, scale));
        const spare = shape.w - 8 - gap * 2 - widths.reduce((sum, w) => sum + w, 0);
        let x = 4;
        items.forEach((label, i) => {
          const w = i === 2 ? shape.w - 4 - x : Math.round((widths[i] ?? 0) + spare / 3);
          button({ x, y: barY - barH + (big ? 4 : 3), w, h: btnH }, { label });
          x += w + gap;
        });
      }
    }
  }

  if (option === "A") {
    // Dimmed first, so the UNDO that matters now stays bright.
    if (stuck) dim(0.3);
    const helps = !stuck;
    bar([
      [1, { icon: "menu" }],
      [1, helps ? { label: "WIN?" } : null],
      [1, helps ? { icon: "hint" } : null],
      [1, { icon: "undo", lit: stuck }],
    ]);
    if (stuck) {
      const pad = 8;
      const gap = big ? 6 : 5;
      const rowH = big ? 19 : 13;
      const w = big ? 184 : 125;
      const rows = asked ? 3 : 2;
      const h = pad + textH + pad + rows * rowH + (rows - 1) * gap + pad;
      const panel = {
        x: Math.round((shape.w - w) / 2),
        y: Math.round((shape.h - (h + (asked ? 0 : rowH + gap))) / 2),
        w,
        h,
      };
      box(panel);
      centred(["NO MOVES LEFT"], { ...panel, y: panel.y + pad });
      const rowY = (row: number): number => panel.y + pad + textH + pad + row * (rowH + gap);
      const x = panel.x + pad;
      const rowW = w - pad * 2;
      const half = Math.floor((rowW - gap) / 2);
      button({ x, y: rowY(0), w: half, h: rowH }, RESTART);
      button({ x: x + rowW - half, y: rowY(0), w: half, h: rowH }, NEW);
      const ask = { x, y: rowY(1), w: rowW, h: rowH };
      if (asked) {
        content(ask, { label: "WINNABLE? YES" });
        button({ ...ask, y: rowY(2) }, REWIND);
      } else {
        button(ask, { label: "WINNABLE?" });
      }
    }
    if (state.menu) menu([NEW, STATS, SCENE], false);
  }

  if (option === "B") {
    const middle: Face = !stuck ? { icon: "hint" } : asked ? REWIND : { label: "WINNABLE?" };
    bar([
      [1, { icon: "menu" }],
      [stuck ? 2.4 : 2.4, middle],
      [1, { icon: "undo" }],
    ]);
    const narrow = shape.landscape;
    if (stuck && !asked) strip(narrow ? ["NO MOVES", "LEFT"] : ["NO MOVES LEFT"], 3);
    if (stuck && asked) {
      strip(narrow && big ? ["WINNABLE?", "YES"] : ["WINNABLE? YES"], 3);
    }
    if (state.chip) {
      const w = textWidth("STILL WINNABLE?", scale) + (big ? 14 : 16);
      const h = big ? 19 : 13;
      const x = Math.round((shape.w - w) / 2);
      button({ x, y: barY - h - 4, w, h }, { label: "STILL WINNABLE?" });
    }
    if (state.menu) menu([NEW, RESTART, STATS, SCENE], false);
  }

  if (option === "C") {
    const { left } = landscapeColumns(shape);
    // The menu, top left, out of the thumb's way.
    if (shape.landscape) {
      const lineH = textH + (big ? 3 : 2.5);
      const y = left.y + 78 + Math.ceil(lineH * 3 + 3) + 3;
      button({ x: left.x, y, w: left.w, h: big ? 17 : 11 }, { icon: "menu" });
    } else if (big) {
      button({ x: 3, y: 4, w: 24, h: 18 }, { icon: "menu" });
    } else {
      content({ x: 3, y: 0, w: 15, h: HUD_H }, { icon: "menu" });
    }
    if (!stuck) {
      bar([
        [1, { label: "WIN?" }],
        [1, { icon: "hint" }],
        [2, { icon: "back" }],
      ]);
    } else {
      const answer = asked ? ["COULDN'T", "BE WON"] : ["NO MOVES", "LEFT"];
      const deck: Face[] = [{ icon: "restart" }, { icon: "rewind", off: asked }, { icon: "back" }];
      if (column) {
        const h = big ? 24 : 16;
        // UNDO stays where it is mid-game; NEW must never land under it.
        const deckY = column.y + column.h - h;
        const newY = deckY - stackH - 5;
        const w = (column.w - 2) / 3;
        const lineH = textH + (big ? 3 : 2);
        const top = newY - lineH * 2 - 7;
        ctx.fillStyle = PALETTE.outline;
        ctx.fillRect(column.x - 2, top, column.w + 4, column.y + column.h - top + 2);
        centred(answer, { ...column, y: top + 4 });
        deck.forEach((face, i) => button({ x: column.x + i * (w + 1), y: deckY, w, h }, face));
        button({ x: column.x, y: newY, w: column.w, h: stackH }, NEW);
      } else {
        const h = big ? 24 : 18;
        const pad = big ? 7 : 6;
        const sheetH = pad + textH + pad + h + pad;
        const sheet = { x: 0, y: shape.h - sheetH, w: shape.w, h: sheetH };
        box(sheet);
        centred([answer.join(" ")], { ...sheet, y: sheet.y + pad });
        const y = sheet.y + pad + textH + pad;
        const newW = big ? 54 : 46;
        const w = (shape.w - 8 - newW - 12 - 2) / 3;
        // NEW stands apart on the left; the three ways back sit together.
        button({ x: 4, y, w: newW, h }, NEW);
        deck.forEach((face, i) => button({ x: 4 + newW + 12 + i * (w + 1), y, w, h }, face));
      }
    }
    if (state.menu) menu([{ label: `DEAL #${deal}` }, NEW, STATS, SCENE], true);
  }
};

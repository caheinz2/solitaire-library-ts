import type { Card } from "@caheinz2/solitaire-core";
import { buildBackground } from "./background";
import { MAX_FIELD_DIGITS, parseDealNumber, sanitizeDealInput } from "./deal-number";
import {
  BAR_H,
  CARD_H,
  CARD_W,
  HUD_H,
  MAX_SCREEN_H,
  SCREEN_H,
  SCREEN_W,
  cardId,
  computeLayout,
  hitTestCard,
  overlapArea,
  pointInRect,
} from "./layout";
import type { BoardView, CardPlacement, Layout, Rect } from "./layout";
import {
  autoFoundationStep,
  smartTargets,
  sourceForLocation,
  tryTargets,
} from "./moves";
import type { MoveSource, MoveTarget } from "./moves";
import { PALETTE } from "./palette";
import { isUpdateReady, registerServiceWorker } from "./pwa";
import { SCENE_LABELS, nextScene, parseScene } from "./scenes";
import type { SceneId } from "./scenes";
import { drawText, textWidth } from "./pixel-font";
import { RecordingGame } from "./recording-game";
import { randomSeed } from "./rng";
import { createSpriteSheet } from "./sprites";
import { UndoGroups } from "./undo-groups";
import type { GameStore, SavedGame } from "./storage/game-store";
import { createBrowserStore } from "./storage/local-store";
import { shouldResume } from "./storage/resume";
import {
  formatTime,
  recordGameStarted,
  recordWin,
  winRate,
} from "./stats";
import type { Stats } from "./stats";
import { displayScore, finalScore } from "./scoring";

// ---------------------------------------------------------------------------
// Canvas setup

// The board is drawn at its native low resolution into `buffer`, then copied
// to the on-screen canvas at full device resolution with nearest-neighbour
// scaling. Doing the upscale ourselves keeps pixels crisp in every browser,
// instead of relying on CSS image-rendering support.
const canvas = document.querySelector<HTMLCanvasElement>("#screen");
const frame = document.querySelector<HTMLElement>("#frame");
const dealInputOrNull = document.querySelector<HTMLInputElement>("#deal-input");
const screenCtxOrNull = canvas?.getContext("2d");
const buffer = document.createElement("canvas");
const ctxOrNull = buffer.getContext("2d");
if (!canvas || !frame || !dealInputOrNull || !screenCtxOrNull || !ctxOrNull) {
  throw new Error("Missing #screen canvas");
}
const dealInput: HTMLInputElement = dealInputOrNull;
const screenCtx: CanvasRenderingContext2D = screenCtxOrNull;
const ctx: CanvasRenderingContext2D = ctxOrNull;
buffer.width = SCREEN_W;
buffer.height = SCREEN_H;

const sprites = createSpriteSheet();
let screenH = SCREEN_H;

// Which background is showing (issue #21 experiment); remembered per browser.
const SCENE_KEY = "lofi-solitaire-background";
const loadScene = (): SceneId => {
  try {
    return parseScene(localStorage.getItem(SCENE_KEY));
  } catch {
    return parseScene(null);
  }
};
let scene = loadScene();
let background = buildBackground(scene, screenH);
// Until when the HUD names the background just picked.
let sceneLabelUntil = 0;
const SCENE_LABEL_MS = 1600;

const cycleScene = (): void => {
  scene = nextScene(scene);
  try {
    localStorage.setItem(SCENE_KEY, scene);
  } catch {
    // Storage can be unavailable (private mode); the choice just won't stick.
  }
  background = buildBackground(scene, screenH);
  sceneLabelUntil = performance.now() + SCENE_LABEL_MS;
};

// Portrait screens get a taller logical board instead of letterboxing.
const fitToWindow = (): void => {
  const aspectHeight = Math.round(
    (SCREEN_W * window.innerHeight) / window.innerWidth,
  );
  const nextH = Math.min(MAX_SCREEN_H, Math.max(SCREEN_H, aspectHeight));
  if (nextH !== screenH) {
    screenH = nextH;
    buffer.height = screenH;
    background = buildBackground(scene, screenH);
    relayout();
  }

  const fit = Math.min(
    window.innerWidth / SCREEN_W,
    window.innerHeight / screenH,
  );
  // Whole-number scaling keeps pixels square when there's room for it.
  const scale = fit >= 2 ? Math.floor(fit) : fit;
  const cssW = Math.floor(SCREEN_W * scale);
  const cssH = Math.floor(screenH * scale);
  const dpr = window.devicePixelRatio || 1;
  frame.style.width = `${cssW}px`;
  frame.style.height = `${cssH}px`;
  canvas.width = Math.round(cssW * dpr);
  canvas.height = Math.round(cssH * dpr);
  ctx.imageSmoothingEnabled = false;
  screenCtx.imageSmoothingEnabled = false;
  positionDealInput();
};

const presentBuffer = (): void => {
  screenCtx.drawImage(buffer, 0, 0, canvas.width, canvas.height);
};

// ---------------------------------------------------------------------------
// Game session

type Session = {
  game: RecordingGame;
  seed: number;
  moves: number;
  startedAt: number | null;
  finishedSeconds: number | null;
  // Stats count a deal's win once, even if it is undone and won again.
  winRecorded: boolean;
  // Sending playable cards to the foundations, one every AUTO_STEP_MS.
  autoPlaying: boolean;
  undoGroups: UndoGroups;
  // Cards the player just pulled down from a foundation. Auto-play leaves
  // them alone until they are covered or moved, or it would undo the pull.
  heldBack: Set<string>;
};

// Games and stats survive a refresh. The store is the only thing that knows
// where they live (localStorage for now).
const store: GameStore = createBrowserStore();
let stats: Stats = await store.loadStats();
const savedGame = await store.loadGame();
// A deal number in the URL that differs from the saved game starts that deal;
// otherwise (no number, or the same one after a refresh) the game resumes.
const linkedSeed = seedFromHash();
const wantsResume = savedGame !== null && shouldResume(savedGame, linkedSeed);
const resumed = wantsResume && savedGame ? restoreSession(savedGame) : null;
// A save that can't be restored is dropped, so it can't break every reload.
if (wantsResume && !resumed) void store.clearGame();
const resumeAutoPlay = resumed !== null && savedGame?.autoPlaying === true;
let session: Session = resumed ?? createSession(linkedSeed ?? randomSeed());
let board: BoardView = readBoard();
let layout: Layout = computeLayout(board, screenH);

function createSession(seed: number): Session {
  history.replaceState(null, "", `#${seed}`);
  return {
    game: RecordingGame.deal(seed),
    seed,
    moves: 0,
    startedAt: null,
    finishedSeconds: null,
    winRecorded: false,
    autoPlaying: false,
    undoGroups: new UndoGroups(),
    heldBack: new Set(),
  };
}

function restoreSession(saved: SavedGame): Session | null {
  const game = RecordingGame.replay(saved.seed, saved.log);
  if (!game) return null;
  history.replaceState(null, "", `#${saved.seed}`);
  return {
    game,
    seed: saved.seed,
    moves: saved.moves,
    // The clock carries on from where it stopped when the page was closed.
    startedAt: saved.elapsedMs === null ? null : performance.now() - saved.elapsedMs,
    finishedSeconds: saved.finishedSeconds,
    winRecorded: saved.winRecorded,
    autoPlaying: false,
    undoGroups: new UndoGroups(saved.undoGroups),
    heldBack: new Set(saved.heldBack),
  };
}

const saveGame = (): void => {
  void store.saveGame({
    version: 1,
    seed: session.seed,
    log: [...session.game.log],
    moves: session.moves,
    elapsedMs: session.startedAt === null ? null : performance.now() - session.startedAt,
    finishedSeconds: session.finishedSeconds,
    winRecorded: session.winRecorded,
    autoPlaying: session.autoPlaying,
    undoGroups: session.undoGroups.toJSON(),
    heldBack: [...session.heldBack],
  });
};

const updateStats = (next: Stats): void => {
  stats = next;
  void store.saveStats(stats);
};

// Same rules as the deal dialog, so any deal the URL names can be edited.
function seedFromHash(): number | null {
  return parseDealNumber(location.hash.slice(1));
}

function relayout(): void {
  layout = computeLayout(board, screenH);
}

function readBoard(): BoardView {
  const { game } = session;
  return {
    stock: game.stock,
    waste: game.waste,
    foundations: game.foundations,
    tableau: game.tableau,
  };
}

// The score as shown: with the time penalty while playing, and with the
// win bonus once the game is won.
const currentScore = (): number => {
  const { points } = session.game.score;
  return session.finishedSeconds === null
    ? displayScore(points, elapsedSeconds())
    : finalScore(points, session.finishedSeconds);
};

const elapsedSeconds = (): number => {
  if (session.finishedSeconds !== null) {
    return session.finishedSeconds;
  }
  return session.startedAt === null
    ? 0
    : Math.floor((performance.now() - session.startedAt) / 1000);
};

// Called after every successful game action. delta is the change in the
// player's move count (0 for auto-play moves).
const afterMove = (delta: number): void => {
  if (session.startedAt === null && delta > 0) {
    session.startedAt = performance.now();
    updateStats(recordGameStarted(stats));
  }
  session.moves = Math.max(0, session.moves + delta);
  wasteSteps = [];
  board = readBoard();
  layout = computeLayout(board, screenH);

  if (session.game.isWon && session.finishedSeconds === null) {
    session.finishedSeconds = elapsedSeconds();
    session.autoPlaying = false;
    // Like the best time, the best score counts only the deal's first win:
    // undoing a win and winning again doesn't update stats.
    if (!session.winRecorded) {
      session.winRecorded = true;
      const seconds = session.finishedSeconds;
      updateStats(recordWin(stats, seconds, finalScore(session.game.score.points, seconds)));
    }
    startConfetti();
  }
  saveGame();
};

// A drag remembers where its cards came from, so anything that changes the
// board under it (draw, undo, new deal) drops it first. Auto-play waits for
// the drag to end instead.
const cancelDrag = (): void => {
  drag = null;
};

// ---------------------------------------------------------------------------
// Auto-play: after every player action (and each deal), every card that can
// go to a foundation slides there one at a time, so each move animates and
// the card it uncovers flips or the waste fan shifts before the next one.

// Wait for the player's card to land (or the deal to finish) before starting.
const AUTO_START_MS = 220;
const AUTO_AFTER_DEAL_MS = 1300;
const AUTO_STEP_MS = 170;
let nextAutoAt = 0;

const stopAutoPlay = (): void => {
  session.autoPlaying = false;
  session.undoGroups.closeAutoPlay();
};

const startAutoPlay = (delayMs: number): void => {
  session.autoPlaying = true;
  nextAutoAt = performance.now() + delayMs;
};

// Called after a successful player move: one undo group, then auto-play.
const afterPlayerMove = (): void => {
  stopAutoPlay();
  session.undoGroups.startPlayerMove();
  afterMove(1);
  if (session.finishedSeconds === null) startAutoPlay(AUTO_START_MS);
};

const wasteMoving = (now: number): boolean =>
  layout.cards.some((placement) => {
    if (placement.location.kind !== "waste") return false;
    const motion = motions.get(placement.id);
    const target = targetOf(placement, now);
    // updateMotions snaps a card onto its target once it is close, so a
    // card at rest sits exactly on it (the same test isFloating uses).
    return !!motion && (motion.x !== target.x || motion.y !== target.y);
  });

const autoPlayStep = (now: number): void => {
  // Hold off while the player is holding cards or a draw is still dealing,
  // and until the waste has come to rest: right after a draw the old fan is
  // still tucking under the new cards, and taking the top card then would
  // show the old cards sliding left behind the new ones shifting right.
  // (Tableau auto-plays wait too; the fan settles in under 200ms.)
  const dealing = wasteSteps.length > 0 && now < (wasteSteps.at(-1)?.at ?? 0);
  if (!session.autoPlaying || now < nextAutoAt || drag || dealing || wasteMoving(now)) {
    return;
  }
  // A held-back card is released once it is no longer on top of a pile.
  const tops = new Set(board.tableau.flatMap((pile) => pile.slice(-1).map(cardId)));
  for (const id of session.heldBack) if (!tops.has(id)) session.heldBack.delete(id);
  const skip = (card: Card): boolean => session.heldBack.has(cardId(card));
  if (autoFoundationStep(session.game, board, skip)) {
    session.undoGroups.addAutoMove();
    nextAutoAt = now + AUTO_STEP_MS;
    afterMove(0);
  } else {
    stopAutoPlay();
  }
};

const draw = (): void => {
  cancelDrag();
  const previousWasteLength = board.waste.length;
  const recycled = board.stock.length === 0;
  if (session.game.draw()) {
    afterPlayerMove();
    animateDraw(previousWasteLength, recycled);
  }
};

const undo = (): void => {
  // Nothing to undo: leave a running auto-play (e.g. the deal's aces) alone.
  if (!session.undoGroups.canUndo) return;
  cancelDrag();
  stopAutoPlay();
  const group = session.undoGroups.takeUndo();
  if (!group) return;
  let undone = 0;
  while (undone < group.coreMoves && session.game.undo()) undone += 1;
  if (undone > 0) {
    if (session.finishedSeconds !== null) {
      session.finishedSeconds = null;
      confetti.length = 0;
    }
    // Undo doesn't start auto-play, or it would replay what was just undone.
    afterMove(group.counted ? -1 : 0);
  }
};

const newGame = (seed = randomSeed()): void => {
  // A new deploy took over while this game was open: start the new deal on
  // the new build. The deal number in the URL differs from the saved game,
  // so the reloaded page deals it rather than resuming the old one.
  if (isUpdateReady()) {
    history.replaceState(null, "", `#${seed}`);
    location.reload();
    return;
  }
  closeDealDialog();
  cancelDrag();
  wasteSteps = [];
  session = createSession(seed);
  board = readBoard();
  layout = computeLayout(board, screenH);
  confetti.length = 0;
  dealAnimation();
  startDealAutoPlay();
  saveGame();
};

// Aces showing in a fresh deal go up once the deal has landed.
function startDealAutoPlay(): void {
  session.undoGroups.startDeal();
  startAutoPlay(AUTO_AFTER_DEAL_MS);
}

// ---------------------------------------------------------------------------
// Card motion: every card eases toward its layout position, so moves, undo,
// draws and deals all animate the same way.

type Motion = {
  x: number;
  y: number;
  faceUp: boolean;
  flipStartedAt: number;
  flipMs: number;
  previousFaceUp: boolean;
  delayUntil: number;
};

const motions = new Map<string, Motion>();
const FLIP_MS = 160;
const DRAW_STAGGER_MS = 110;
const DRAW_FLIP_MS = 90;
const DRAW_SETTLE_MS = 260;

// Drawn cards are dealt off the deck one at a time, filling the fan left
// to right: each goes straight to its final slot, next to the deck first.
// The old fan holds still underneath until the new cards have landed, then
// tucks under them. Drawn cards not yet dealt wait face down on the stock.
// On a recycle, the drawn cards come from the bottom of the old waste, so
// they first travel back to the stock with everything else.
type WasteStep = {
  at: number;
  positions: Map<string, { x: number; y: number }>;
  inDeck: Set<string>;
  // Old fan cards: they stay under the new ones for the whole draw.
  sinking: Set<string>;
  // While a recycled waste flies back to the deck: card ids from the bottom
  // of the old waste pile to its top, so the pile keeps its stacking order.
  returnOrder?: string[];
};
let wasteSteps: WasteStep[] = [];

const wastePositions = (waste: BoardView["waste"]): WasteStep["positions"] => {
  const positions: WasteStep["positions"] = new Map();
  for (const placement of computeLayout({ ...board, waste }, screenH).cards) {
    if (placement.location.kind === "waste") {
      positions.set(placement.id, { x: placement.x, y: placement.y });
    }
  }
  return positions;
};

function animateDraw(previousWasteLength: number, recycled: boolean): void {
  const now = performance.now();
  const baseLength = recycled ? 0 : previousWasteLength;
  const oldIds = board.waste.slice(0, baseLength).map(cardId);
  const drawnIds = board.waste.slice(baseLength).map(cardId);
  const oldPositions = wastePositions(board.waste.slice(0, baseLength));
  const finalPositions = wastePositions(board.waste);
  const deckTop =
    layout.cards.filter((placement) => placement.location.kind === "stock").at(-1) ??
    layout.stock;
  // A short draw (the last 1-2 cards of the deck) leaves some old cards
  // showing, so the old fan slides left while the new cards are dealt.
  // A full draw covers the whole old fan, which then just stays put.
  const shiftFirst = !recycled && oldIds.length > 0 && drawnIds.length < 3;
  const start = now + (recycled ? DRAW_SETTLE_MS : 0);

  const step = (at: number, dealt: number, settled: boolean): WasteStep => {
    const positions: WasteStep["positions"] = new Map();
    const inDeck = new Set<string>();
    for (const id of oldIds) {
      const position = (settled ? finalPositions : oldPositions).get(id);
      if (position) positions.set(id, position);
    }
    drawnIds.forEach((id, index) => {
      const position = index < dealt ? finalPositions.get(id) : undefined;
      if (position) {
        positions.set(id, position);
      } else {
        inDeck.add(id);
        positions.set(id, { x: deckTop.x, y: deckTop.y });
      }
    });
    return { at, positions, inDeck, sinking: new Set(oldIds) };
  };

  const first = step(now, 0, shiftFirst);
  if (recycled) {
    const stockIds = board.stock.map(cardId).reverse();
    first.returnOrder = [...drawnIds, ...stockIds];
  }
  const steps = [first];
  drawnIds.forEach((_id, index) => {
    steps.push(step(start + index * DRAW_STAGGER_MS, index + 1, shiftFirst));
  });
  const lastDeal = start + (drawnIds.length - 1) * DRAW_STAGGER_MS;
  steps.push(step(lastDeal + DRAW_SETTLE_MS, drawnIds.length, true));
  wasteSteps = steps;
}

const currentWasteStep = (now: number): WasteStep | undefined => {
  let current: WasteStep | undefined;
  for (const step of wasteSteps) {
    if (step.at <= now) current = step;
  }
  return current;
};

// Where a card is heading right now: its layout slot, unless a draw is
// still stepping the waste fan along.
const targetOf = (
  placement: CardPlacement,
  now: number,
): { x: number; y: number } => {
  if (placement.location.kind !== "waste") return placement;
  return currentWasteStep(now)?.positions.get(placement.id) ?? placement;
};

// Drawn cards still waiting in the deck show their backs.
const shownFaceUp = (placement: CardPlacement, now: number): boolean =>
  placement.card.faceUp &&
  !(placement.location.kind === "waste" && currentWasteStep(now)?.inDeck.has(placement.id));

const stockOrigin = (): { x: number; y: number } => layout.stock;

function dealAnimation(): void {
  const now = performance.now();
  motions.clear();
  let order = 0;
  for (const placement of layout.cards) {
    const origin = stockOrigin();
    const isTableau = placement.location.kind === "tableau";
    motions.set(placement.id, {
      x: origin.x,
      y: origin.y,
      faceUp: false,
      previousFaceUp: false,
      flipStartedAt: 0,
      flipMs: FLIP_MS,
      delayUntil: isTableau ? now + 120 + order * 28 : now,
    });
    if (isTableau) {
      order += 1;
    }
  }
}

const updateMotions = (now: number, dt: number): void => {
  const ease = 1 - Math.pow(0.7, dt / 16.7);
  for (const placement of layout.cards) {
    let motion = motions.get(placement.id);
    if (!motion) {
      motion = {
        x: placement.x,
        y: placement.y,
        faceUp: placement.card.faceUp,
        previousFaceUp: placement.card.faceUp,
        flipStartedAt: 0,
        flipMs: FLIP_MS,
        delayUntil: 0,
      };
      motions.set(placement.id, motion);
    }
    if (now < motion.delayUntil) {
      continue;
    }
    const faceUp = shownFaceUp(placement, now);
    if (motion.faceUp !== faceUp) {
      motion.previousFaceUp = motion.faceUp;
      motion.faceUp = faceUp;
      motion.flipStartedAt = now;
      // Cards dealt during a draw flip quickly as they leave the deck.
      motion.flipMs =
        placement.location.kind === "waste" && wasteSteps.length > 0
          ? DRAW_FLIP_MS
          : FLIP_MS;
    }
    if (isDragged(placement.id)) {
      continue;
    }
    const target = targetOf(placement, now);
    motion.x += (target.x - motion.x) * ease;
    motion.y += (target.y - motion.y) * ease;
    if (Math.abs(target.x - motion.x) < 0.4) motion.x = target.x;
    if (Math.abs(target.y - motion.y) < 0.4) motion.y = target.y;
  }
  const lastStep = wasteSteps.at(-1);
  if (lastStep && now > lastStep.at + 1000) {
    wasteSteps = [];
  }
};

const isDragged = (id: string): boolean =>
  drag !== null && drag.active && drag.ids.has(id);

// Cards being dragged or still easing into place draw above settled cards,
// except old waste cards tucking under a freshly dealt fan.
const isFloating = (placement: CardPlacement, now: number): boolean => {
  const motion = motions.get(placement.id);
  if (currentWasteStep(now)?.sinking.has(placement.id)) {
    return false;
  }
  return (
    isDragged(placement.id) ||
    (!!motion && (motion.x !== placement.x || motion.y !== placement.y))
  );
};

// ---------------------------------------------------------------------------
// Shake feedback for taps that lead nowhere.

let shake: { ids: Set<string>; until: number } | null = null;

const shakeCards = (ids: ReadonlyArray<string>): void => {
  shake = { ids: new Set(ids), until: performance.now() + 260 };
};

const shakeOffset = (id: string, now: number): number => {
  if (!shake || now > shake.until || !shake.ids.has(id)) {
    return 0;
  }
  return Math.round(Math.sin((shake.until - now) / 22) * 2);
};

// ---------------------------------------------------------------------------
// Win confetti (ambient motion belongs to each background's overlay)

type Particle = { x: number; y: number; vx: number; vy: number; life: number; color: string };

const confetti: Particle[] = [];
const CONFETTI_COLORS = [PALETTE.gold, PALETTE.red, PALETTE.backLight, PALETTE.cardFace];

function startConfetti(): void {
  for (let index = 0; index < 90; index += 1) {
    confetti.push({
      x: Math.random() * SCREEN_W,
      y: -Math.random() * screenH * 0.8,
      vx: (Math.random() - 0.5) * 0.01,
      vy: 0.015 + Math.random() * 0.02,
      life: Math.random() * Math.PI * 2,
      color: CONFETTI_COLORS[index % CONFETTI_COLORS.length] ?? PALETTE.gold,
    });
  }
}

const updateParticles = (dt: number): void => {
  for (const bit of confetti) {
    bit.life += dt * 0.006;
    bit.x += (bit.vx + Math.sin(bit.life) * 0.008) * dt;
    bit.y += bit.vy * dt;
    if (bit.y > screenH + 2) {
      bit.y = -2;
    }
  }
};

// ---------------------------------------------------------------------------
// Buttons (bottom bar and win panel)

type Button = {
  id: "undo" | "new" | "stats" | "background" | "again" | "close" | "start" | "cancel";
  label: string;
  rect: Rect;
  enabled: boolean;
};

// The stats panel sits over the board until closed.
let statsOpen = false;

const barY = (): number => screenH - BAR_H + 3;

const bottomButtons = (): Button[] => [
  { id: "undo", label: "UNDO", rect: { x: 7, y: barY(), w: 25, h: 10 }, enabled: session.undoGroups.canUndo },
  { id: "new", label: "NEW", rect: { x: 36, y: barY(), w: 21, h: 10 }, enabled: true },
  { id: "stats", label: "STATS", rect: { x: 61, y: barY(), w: 27, h: 10 }, enabled: true },
  // Picture icon (no label) at the far right: switches the background.
  { id: "background", label: "", rect: { x: SCREEN_W - 7 - 15, y: barY(), w: 15, h: 10 }, enabled: true },
];

const panel = (): Rect => ({ x: 40, y: Math.round(screenH / 2 - 50), w: SCREEN_W - 80, h: 81 });
const againButton = (): Button => {
  const PANEL = panel();
  return {
    id: "again",
    label: "DEAL AGAIN",
    rect: { x: Math.round(SCREEN_W / 2 - 25), y: PANEL.y + PANEL.h - 18, w: 50, h: 11 },
    enabled: true,
  };
};

// Bar buttons are only 10px tall (about 18 CSS px on a phone), so taps count
// anywhere in the bar's full height above or below them.
const BAR_BUTTONS: ReadonlySet<Button["id"]> = new Set(["undo", "new", "stats", "background"]);
const hitRect = (button: Button): Rect =>
  BAR_BUTTONS.has(button.id)
    ? { x: button.rect.x - 1, y: screenH - BAR_H, w: button.rect.w + 2, h: BAR_H }
    : button.rect;

const closeButton = (): Button => {
  const PANEL = panel();
  return {
    id: "close",
    label: "CLOSE",
    rect: { x: Math.round(SCREEN_W / 2 - 18), y: PANEL.y + PANEL.h - 18, w: 36, h: 11 },
    enabled: true,
  };
};

const activeButtons = (): Button[] => {
  if (dealDialogOpen) return dealDialogButtons();
  if (statsOpen) return [closeButton()];
  return session.finishedSeconds !== null ? [againButton(), ...bottomButtons()] : bottomButtons();
};

const pressButton = (button: Button): void => {
  // A greyed-out START still answers, with the field's shake, so a tap on a
  // phone isn't silently ignored.
  if (button.id === "start") confirmDealDialog();
  if (!button.enabled) return;
  if (button.id === "undo") undo();
  if (button.id === "new" || button.id === "again") newGame();
  if (button.id === "stats") statsOpen = true;
  if (button.id === "close") statsOpen = false;
  if (button.id === "cancel") closeDealDialog();
  if (button.id === "background") cycleScene();
};

// ---------------------------------------------------------------------------
// Deal dialog: tap "DEAL n" in the top bar to type a deal number and start it.

let dealDialogOpen = false;
let dealFieldShakeUntil = 0;

// The tappable "DEAL n" label, padded out to the full height of the top bar
// so it is a reasonable target on a phone.
const dealLabelRect = (): Rect => ({
  x: 0,
  y: 0,
  w: 4 + textWidth(`DEAL ${session.seed}`) + 4,
  h: HUD_H,
});

// Near the top rather than centred: on iPhones the numeric keypad slides over
// the bottom of the page without resizing it, and would hide the buttons.
const dealPanel = (): Rect => ({ ...panel(), y: HUD_H + 26, h: 72 });

const dealField = (): Rect => {
  const PANEL = dealPanel();
  const w = textWidth("9".repeat(MAX_FIELD_DIGITS)) + 12;
  return { x: Math.round((SCREEN_W - w) / 2), y: PANEL.y + 28, w, h: 13 };
};

const dealDialogButtons = (): Button[] => {
  const PANEL = dealPanel();
  const y = PANEL.y + PANEL.h - 18;
  const startW = 31;
  const cancelW = 35;
  const gap = 6;
  const left = Math.round((SCREEN_W - startW - gap - cancelW) / 2);
  return [
    {
      id: "start",
      label: "START",
      rect: { x: left, y, w: startW, h: 11 },
      enabled: parseDealNumber(dealInput.value) !== null,
    },
    { id: "cancel", label: "CANCEL", rect: { x: left + startW + gap, y, w: cancelW, h: 11 }, enabled: true },
  ];
};

// The hidden input sits exactly over the drawn field, so tapping the field
// focuses it (and brings the keypad back if the phone dismissed it).
function positionDealInput(): void {
  const field = dealField();
  dealInput.style.left = `${(field.x / SCREEN_W) * 100}%`;
  dealInput.style.top = `${(field.y / screenH) * 100}%`;
  dealInput.style.width = `${(field.w / SCREEN_W) * 100}%`;
  dealInput.style.height = `${(field.h / screenH) * 100}%`;
}

// Must run inside the tap's event handler: phones only open the keyboard for
// a focus() that comes straight from a user gesture.
const openDealDialog = (): void => {
  dealDialogOpen = true;
  statsOpen = false;
  dealInput.value = String(session.seed);
  positionDealInput();
  dealInput.style.display = "block";
  dealInput.focus();
  // Selected, so typing replaces the current number.
  dealInput.select();
};

function closeDealDialog(): void {
  if (!dealDialogOpen) return;
  dealDialogOpen = false;
  dealInput.blur();
  dealInput.style.display = "none";
}

// Starts the typed deal through newGame, like editing the URL's deal number,
// so it is saved like any other deal. The current number re-deals it fresh.
function confirmDealDialog(): void {
  const seed = parseDealNumber(dealInput.value);
  if (seed === null) {
    dealFieldShakeUntil = performance.now() + 260;
    dealInput.focus();
    return;
  }
  newGame(seed);
}

// A typed letter would replace the selected number and then be stripped,
// leaving the field empty; ignore it instead. (Paste is cleaned up below.)
dealInput.addEventListener("beforeinput", (event) => {
  if (event.inputType === "insertText" && event.data !== null && !/[\d\uFF10-\uFF19]/.test(event.data)) {
    event.preventDefault();
  }
});

dealInput.addEventListener("input", () => {
  const clean = sanitizeDealInput(dealInput.value);
  if (clean !== dealInput.value) dealInput.value = clean;
});

// A tap on the field leaves the hidden input's caret wherever its own 16px
// text was hit, which doesn't line up with the drawn digits; the end of the
// number is where a player expects to type.
// (A drag or double-click selection is left alone.)
dealInput.addEventListener("click", () => {
  if (dealInput.selectionStart !== dealInput.selectionEnd) return;
  const end = dealInput.value.length;
  dealInput.setSelectionRange(end, end);
});

dealInput.addEventListener("keydown", (event) => {
  // This Enter commits an IME composition, not the dialog.
  if (event.isComposing) return;
  if (event.key === "Enter") {
    confirmDealDialog();
  } else if (event.key === "Escape") {
    closeDealDialog();
  } else {
    return;
  }
  event.preventDefault();
});

// ---------------------------------------------------------------------------
// Input: drag to move, tap to auto-play, tap stock to draw.

type Drag = {
  pointerId: number;
  startClientX: number;
  startClientY: number;
  source: MoveSource;
  ids: Set<string>;
  placements: CardPlacement[];
  startX: number;
  startY: number;
  grabX: number;
  grabY: number;
  pointerX: number;
  pointerY: number;
  active: boolean;
};

let drag: Drag | null = null;

const toLogical = (event: PointerEvent): { x: number; y: number } => {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((event.clientX - rect.left) / rect.width) * SCREEN_W,
    y: ((event.clientY - rect.top) / rect.height) * screenH,
  };
};

const placementsFrom = (hit: CardPlacement): CardPlacement[] => {
  const { location } = hit;
  if (location.kind !== "tableau") return [hit];
  return layout.cards.filter(
    (placement) =>
      placement.location.kind === "tableau" &&
      placement.location.tableauIndex === location.tableauIndex &&
      placement.location.index >= location.index,
  );
};

canvas.addEventListener("contextmenu", (event) => event.preventDefault());
// A press on the canvas would otherwise move focus off the deal field (and
// close the phone keyboard) right after the dialog opened or was tapped.
canvas.addEventListener("mousedown", (event) => {
  if (dealDialogOpen) event.preventDefault();
});

canvas.addEventListener("pointerdown", (event) => {
  // Primary button only, and one pointer at a time (a second finger is ignored).
  if (event.button !== 0 || drag) return;
  const { x, y } = toLogical(event);
  const button = activeButtons().find((candidate) => pointInRect(hitRect(candidate), x, y));
  if (button) {
    pressButton(button);
    return;
  }
  // The deal dialog is modal: a tap on the panel keeps typing in the field,
  // a tap outside it cancels.
  if (dealDialogOpen) {
    if (pointInRect(dealPanel(), x, y)) {
      // Re-focusing an already focused input does nothing, so blur first: that
      // brings back a keypad the player dismissed (e.g. Android's back button).
      dealInput.blur();
      dealInput.focus();
    } else {
      closeDealDialog();
    }
    return;
  }
  // A tap outside the stats panel's button closes it too.
  if (statsOpen) {
    statsOpen = false;
    return;
  }
  if (pointInRect(dealLabelRect(), x, y)) {
    openDealDialog();
    return;
  }
  if (session.finishedSeconds !== null) return;

  const hit = hitTestCard(layout, x, y);
  if ((!hit && pointInRect(layout.stock, x, y)) || hit?.location.kind === "stock") {
    draw();
    return;
  }
  if (!hit) return;

  const source = sourceForLocation(hit.location, board);
  if (!source) {
    shakeCards([hit.id]);
    return;
  }

  const placements = placementsFrom(hit);
  drag = {
    pointerId: event.pointerId,
    startClientX: event.clientX,
    startClientY: event.clientY,
    source,
    ids: new Set(placements.map((placement) => placement.id)),
    placements,
    startX: x,
    startY: y,
    // Measured from the layout slot (as hit-testing is), not the animated
    // position, so grabbing a card that is still flying in drops correctly.
    grabX: x - hit.x,
    grabY: y - hit.y,
    pointerX: x,
    pointerY: y,
    active: false,
  };
  canvas.setPointerCapture(event.pointerId);
});

// Movement (in CSS px) before a press counts as a drag instead of a tap.
const DRAG_THRESHOLD_PX = 6;

canvas.addEventListener("pointermove", (event) => {
  if (!drag || event.pointerId !== drag.pointerId) return;
  const { x, y } = toLogical(event);
  drag.pointerX = x;
  drag.pointerY = y;
  const moved = Math.hypot(
    event.clientX - drag.startClientX,
    event.clientY - drag.startClientY,
  );
  if (!drag.active && moved > DRAG_THRESHOLD_PX) {
    drag.active = true;
  }
  if (drag.active) {
    const first = drag.placements[0];
    for (const placement of drag.placements) {
      const motion = motions.get(placement.id);
      if (motion && first) {
        motion.x = x - drag.grabX;
        motion.y = y - drag.grabY + (placement.y - first.y);
      }
    }
  }
});

const dropTargets = (current: Drag): MoveTarget[] => {
  const draggedRect: Rect = {
    x: current.pointerX - current.grabX,
    y: current.pointerY - current.grabY,
    w: CARD_W,
    h: CARD_H,
  };
  const candidates: { target: MoveTarget; area: number }[] = [];
  layout.foundations.forEach((rect, index) => {
    candidates.push({
      target: { kind: "foundation", foundationIndex: index as 0 | 1 | 2 | 3 },
      area: overlapArea(draggedRect, rect),
    });
  });
  layout.tableau.forEach((rect, index) => {
    candidates.push({
      target: { kind: "tableau", tableauIndex: index as 0 | 1 | 2 | 3 | 4 | 5 | 6 },
      area: overlapArea(draggedRect, { ...rect, h: rect.h + 12 }),
    });
  });
  const ranked = candidates
    .filter((candidate) => candidate.area > 0)
    .sort((a, b) => b.area - a.area)
    .map((candidate) => candidate.target);
  // Released mostly over its own pile: put it back, don't try a neighbour.
  const best = ranked[0];
  if (best && isSourcePile(current.source, best)) return [];
  return ranked;
};

const isSourcePile = (source: MoveSource, target: MoveTarget): boolean =>
  (source.kind === "tableau" &&
    target.kind === "tableau" &&
    source.tableauIndex === target.tableauIndex) ||
  (source.kind === "foundation" &&
    target.kind === "foundation" &&
    source.foundationIndex === target.foundationIndex);

const endDrag = (cancelled: boolean): void => {
  const current = drag;
  drag = null;
  if (!current || cancelled) return;

  const targets = current.active
    ? dropTargets(current)
    : smartTargets(current.source, board);
  const pulledDown =
    current.source.kind === "foundation"
      ? board.foundations[current.source.foundationIndex].cards.at(-1)
      : undefined;
  if (tryTargets(session.game, current.source, targets)) {
    if (pulledDown) session.heldBack.add(cardId(pulledDown));
    afterPlayerMove();
  } else if (!current.active) {
    shakeCards([...current.ids]);
  }
};

canvas.addEventListener("pointerup", (event) => {
  if (drag?.pointerId === event.pointerId) endDrag(false);
});
canvas.addEventListener("pointercancel", (event) => {
  if (drag?.pointerId === event.pointerId) endDrag(true);
});
// Safety net: if the browser drops the capture without a pointerup, clear the
// drag so later presses aren't ignored. (After a normal pointerup, drag is
// already null and this does nothing.)
canvas.addEventListener("lostpointercapture", (event) => {
  if (drag?.pointerId === event.pointerId) endDrag(true);
});

window.addEventListener("keydown", (event) => {
  const key = event.key.toLowerCase();
  // The deal dialog is modal too. Its field handles Enter and Esc; this
  // catches them when focus has wandered off the field.
  if (dealDialogOpen) {
    if (event.target !== dealInput && (key === "enter" || key === "escape")) {
      if (key === "enter") confirmDealDialog();
      else closeDealDialog();
      event.preventDefault();
    }
    return;
  }
  // The stats panel is modal: Esc closes it and other game keys do nothing.
  if (statsOpen) {
    if (key === "escape") {
      statsOpen = false;
      event.preventDefault();
    }
    return;
  }
  if (key === "z" && (event.ctrlKey || event.metaKey)) {
    undo();
  } else if (event.ctrlKey || event.metaKey || event.altKey) {
    return;
  } else if (key === " " || key === "d") {
    if (session.finishedSeconds === null) draw();
  } else if (key === "u" || key === "backspace") {
    undo();
  } else if (key === "n") {
    newGame();
  } else if (key === "b") {
    // Holding the key would rebuild a full background every repeat.
    if (!event.repeat) cycleScene();
  } else {
    return;
  }
  event.preventDefault();
});

window.addEventListener("hashchange", () => {
  const seed = seedFromHash();
  if (seed !== null && seed !== session.seed) newGame(seed);
});

// ---------------------------------------------------------------------------
// Rendering

const drawCard = (placement: CardPlacement, now: number, floating: boolean): void => {
  const motion = motions.get(placement.id);
  if (!motion) return;
  const x = Math.round(motion.x) + shakeOffset(placement.id, now);
  const y = Math.round(motion.y);

  const flipProgress = (now - motion.flipStartedAt) / motion.flipMs;
  const flipping = flipProgress < 1;
  const faceUp = flipping && flipProgress < 0.5 ? motion.previousFaceUp : motion.faceUp;
  // A flipping card narrows to its edge; its shadow narrows with it.
  const width = flipping
    ? Math.max(1, Math.round(CARD_W * Math.abs(1 - 2 * flipProgress)))
    : CARD_W;
  const left = x + Math.round((CARD_W - width) / 2);

  if (floating) {
    ctx.fillStyle = PALETTE.shadow;
    ctx.fillRect(left + 2, y + 3, width, CARD_H);
  } else if (placement.location.kind === "waste" && left > layout.waste.x) {
    // Fanned waste cards shade the covered card just left of their edge,
    // matching the 1px shaded edge every card sprite already has.
    ctx.fillStyle = PALETTE.cardShade;
    ctx.fillRect(left - 1, y + 1, 1, CARD_H - 2);
  }
  ctx.drawImage(
    faceUp ? sprites.face(placement.card) : sprites.back,
    left,
    y,
    width,
    CARD_H,
  );
};

const drawSlots = (): void => {
  const stockLabel = board.stock.length === 0 && board.waste.length > 0 ? "O" : "empty";
  ctx.drawImage(sprites.slots[stockLabel], layout.stock.x, layout.stock.y);
  ctx.drawImage(sprites.slots.empty, layout.waste.x, layout.waste.y);
  layout.foundations.forEach((rect) => ctx.drawImage(sprites.slots.A, rect.x, rect.y));
  layout.tableau.forEach((rect) => ctx.drawImage(sprites.slots.K, rect.x, rect.y));
};

const drawHud = (now: number): void => {
  ctx.fillStyle = "rgba(12, 9, 18, 0.55)";
  ctx.fillRect(0, 0, SCREEN_W, HUD_H);
  const deal = `DEAL ${session.seed}`;
  drawText(ctx, deal, 4, 3, PALETTE.textDim);
  // A dotted underline under the number hints that it can be tapped to edit.
  ctx.fillStyle = PALETTE.slot;
  const numberX = 4 + textWidth("DEAL ");
  for (let x = numberX; x < 4 + textWidth(deal); x += 2) ctx.fillRect(x, 9, 1, 1);
  if (now < sceneLabelUntil) {
    // Just after a background switch, its name briefly replaces the counters.
    const label = SCENE_LABELS[scene];
    drawText(ctx, label, Math.round((SCREEN_W - textWidth(label)) / 2), 3, PALETTE.gold);
  } else {
    // Fixed left edges, so the labels don't shuffle as the numbers grow.
    drawText(ctx, `MOVES ${session.moves}`, 70, 3, PALETTE.text);
    drawText(ctx, `SCORE ${currentScore()}`, 126, 3, PALETTE.text);
  }
  const time = formatTime(elapsedSeconds());
  drawText(ctx, time, SCREEN_W - 4 - textWidth(time), 3, PALETTE.text);
};

// A tiny framed landscape (sun over hills), the usual "picture" symbol.
const PICTURE_ICON = [
  "fffffffff",
  "f.....s.f",
  "f.......f",
  "f..h....f",
  "f.hhh.h.f",
  "fhhhhhhhf",
  "fffffffff",
];
const PICTURE_COLORS: Readonly<Record<string, string>> = {
  f: PALETTE.text,
  s: PALETTE.gold,
  h: PALETTE.jewel,
};

const PICTURE_PIXELS = PICTURE_ICON.flatMap((row, y) =>
  [...row].flatMap((cell, x) => {
    const color = PICTURE_COLORS[cell];
    return color ? [{ x, y, color }] : [];
  }),
);

const drawPictureIcon = (left: number, top: number): void => {
  for (const { x, y, color } of PICTURE_PIXELS) {
    ctx.fillStyle = color;
    ctx.fillRect(left + x, top + y, 1, 1);
  }
};

const drawButton = (button: Button): void => {
  const { rect } = button;
  ctx.fillStyle = PALETTE.outline;
  ctx.fillRect(rect.x, rect.y + 1, rect.w, rect.h);
  ctx.fillStyle = button.enabled ? PALETTE.back : PALETTE.slotDim;
  ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
  ctx.fillStyle = button.enabled ? PALETTE.backLight : PALETTE.slot;
  ctx.fillRect(rect.x, rect.y, rect.w, 1);
  const color = button.enabled ? PALETTE.text : PALETTE.textDim;
  if (button.id === "background") {
    drawPictureIcon(rect.x + Math.round((rect.w - 9) / 2), rect.y + Math.round((rect.h - 7) / 2));
    return;
  }
  drawText(
    ctx,
    button.label,
    rect.x + Math.round((rect.w - textWidth(button.label)) / 2),
    rect.y + Math.round((rect.h - 5) / 2),
    color,
  );
};

const drawBottomBar = (): void => {
  ctx.fillStyle = "rgba(12, 9, 18, 0.55)";
  ctx.fillRect(0, screenH - BAR_H, SCREEN_W, BAR_H);
  bottomButtons().forEach(drawButton);
};

// A dimmed board with a framed panel: a big title, centred lines, a button.
const drawPanel = (
  title: string,
  bob: number,
  lines: string[],
  buttons: Button[],
  PANEL: Rect = panel(),
): void => {
  ctx.fillStyle = "rgba(12, 9, 18, 0.5)";
  ctx.fillRect(0, 0, SCREEN_W, screenH);
  ctx.fillStyle = PALETTE.outline;
  ctx.fillRect(PANEL.x - 1, PANEL.y - 1, PANEL.w + 2, PANEL.h + 3);
  ctx.fillStyle = PALETTE.feltDark;
  ctx.fillRect(PANEL.x, PANEL.y, PANEL.w, PANEL.h);
  ctx.fillStyle = PALETTE.gold;
  ctx.fillRect(PANEL.x, PANEL.y, PANEL.w, 1);

  drawText(ctx, title, Math.round((SCREEN_W - textWidth(title, 2)) / 2), PANEL.y + 10 + bob, PALETTE.gold, 2);
  lines.forEach((line, index) => {
    drawText(ctx, line, Math.round((SCREEN_W - textWidth(line)) / 2), PANEL.y + 30 + index * 9, PALETTE.text);
  });
  buttons.forEach(drawButton);
};

const bestTime = (): string =>
  stats.bestSeconds === null ? "--:--" : formatTime(stats.bestSeconds);
const bestScore = (): string => (stats.bestScore === null ? "--" : String(stats.bestScore));

const drawWinPanel = (now: number): void => {
  const seconds = session.finishedSeconds ?? 0;
  drawPanel("YOU WIN!", Math.round(Math.sin(now / 300)), [
    `MOVES ${session.moves}  TIME ${formatTime(seconds)}`,
    `SCORE ${currentScore()}  BEST ${bestScore()}`,
    `WINS ${stats.won}/${stats.played}  BEST TIME ${bestTime()}`,
  ], [againButton()]);
};

const drawStatsPanel = (): void => {
  const rate = winRate(stats);
  drawPanel("STATS", 0, [
    `PLAYED ${stats.played}  WON ${stats.won}`,
    `WIN RATE ${rate === null ? "--" : `${rate}%`}  BEST TIME ${bestTime()}`,
    `BEST SCORE ${bestScore()}`,
  ], [closeButton()]);
};

const drawDealDialog = (now: number): void => {
  drawPanel("NEW DEAL", 0, [], dealDialogButtons(), dealPanel());
  const field = dealField();
  const shaking = now < dealFieldShakeUntil;
  const x = field.x + (shaking ? Math.round(Math.sin((dealFieldShakeUntil - now) / 22) * 2) : 0);
  const valid = parseDealNumber(dealInput.value) !== null;
  ctx.fillStyle = PALETTE.outline;
  ctx.fillRect(x - 1, field.y - 1, field.w + 2, field.h + 2);
  ctx.fillStyle = PALETTE.felt;
  ctx.fillRect(x, field.y, field.w, field.h);
  ctx.fillStyle = shaking ? PALETTE.red : PALETTE.goldDim;
  ctx.fillRect(x, field.y + field.h - 1, field.w, 1);

  const text = dealInput.value;
  const width = textWidth(text);
  const textX = x + Math.round((field.w - width) / 2);
  const textY = field.y + 4;
  // Mirror the hidden input's selection, since typing replaces it.
  const selStart = dealInput.selectionStart ?? text.length;
  const selEnd = dealInput.selectionEnd ?? text.length;
  const hasSelection = selEnd > selStart;
  if (hasSelection) {
    const from = textX + (selStart > 0 ? textWidth(text.slice(0, selStart)) + 1 : 0);
    const to = textX + textWidth(text.slice(0, selEnd));
    ctx.fillStyle = PALETTE.back;
    ctx.fillRect(from - 1, textY - 1, to - from + 2, 7);
  }
  drawText(ctx, text, textX, textY, valid ? PALETTE.text : PALETTE.textDim);
  // A blinking caret, where the input's own (invisible) caret is.
  const focused = document.activeElement === dealInput;
  if (focused && !hasSelection && Math.floor(now / 500) % 2 === 0) {
    const before = text.slice(0, selEnd);
    ctx.fillStyle = PALETTE.gold;
    // Between glyphs it takes the spacing column; at either end it keeps a
    // pixel clear of the digits.
    const nudge = before.length === 0 ? -1 : before.length === text.length ? 1 : 0;
    ctx.fillRect(textX + textWidth(before) + nudge, textY - 1, 1, 7);
  }
};

const drawParticles = (now: number): void => {
  for (const bit of confetti) {
    ctx.fillStyle = bit.color;
    const wide = Math.sin(bit.life + now / 200) > 0;
    ctx.fillRect(Math.round(bit.x), Math.round(bit.y), wide ? 2 : 1, wide ? 1 : 2);
  }
};

const render = (now: number): void => {
  // Time of day goes stale each minute; rebuild it when the clock moves on,
  // or if the system clock is set back past the minute it was drawn for.
  const expiresAt = background.expiresAt;
  if (expiresAt !== null && (Date.now() >= expiresAt || Date.now() < expiresAt - 60000)) {
    background = buildBackground(scene, screenH);
  }
  ctx.drawImage(background.base, 0, 0);
  background.overlay?.(ctx, now);
  drawParticles(now);
  drawHud(now);
  drawSlots();

  const floating: CardPlacement[] = [];
  for (const placement of layout.cards) {
    if (isFloating(placement, now)) {
      floating.push(placement);
    } else {
      drawCard(placement, now, false);
    }
  }
  // Dragged cards always on top; other in-flight cards keep layout order,
  // except a recycled waste, which keeps its old pile order on the way back.
  const returnOrder = currentWasteStep(now)?.returnOrder;
  if (returnOrder) {
    const rank = new Map(returnOrder.map((id, index) => [id, index]));
    floating.sort((a, b) => (rank.get(a.id) ?? -1) - (rank.get(b.id) ?? -1));
  }
  floating.sort((a, b) => Number(isDragged(a.id)) - Number(isDragged(b.id)));
  floating.forEach((placement) => drawCard(placement, now, true));

  drawBottomBar();
  if (dealDialogOpen) {
    drawDealDialog(now);
  } else if (statsOpen) {
    drawStatsPanel();
  } else if (session.finishedSeconds !== null) {
    drawWinPanel(now);
  }
};

// ---------------------------------------------------------------------------
// Main loop

let lastFrame = performance.now();

const tick = (now: number): void => {
  const dt = Math.min(64, now - lastFrame);
  lastFrame = now;

  autoPlayStep(now);

  updateMotions(now, dt);
  updateParticles(dt);
  render(now);
  presentBuffer();
  requestAnimationFrame(tick);
};

window.addEventListener("resize", fitToWindow);
fitToWindow();
if (resumed) {
  // Cards appear in place; finish any auto-play the refresh interrupted.
  if (resumeAutoPlay && session.finishedSeconds === null) startAutoPlay(AUTO_START_MS);
} else {
  dealAnimation();
  startDealAutoPlay();
  saveGame();
}
// Keep the clock right when the page is closed or put in the background.
window.addEventListener("pagehide", saveGame);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") saveGame();
});
requestAnimationFrame(tick);
registerServiceWorker();

// Dev-only read hook for browser-driven tests; stripped from production builds.
if (import.meta.env.DEV) {
  (window as unknown as { __solitaire: unknown }).__solitaire = {
    board: () => board,
    moves: () => session.moves,
    score: () => ({ ...session.game.score, shown: currentScore() }),
  };
}

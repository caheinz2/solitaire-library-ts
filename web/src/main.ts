import type { Card, DealSolver, Move, SolveVerdict } from "@caheinz2/solitaire-core";
import { buildBackground } from "./background";
import { MAX_FIELD_DIGITS, parseDealNumber, readDealLink, sanitizeDealInput } from "./deal-number";
import { FrameRecorder } from "./frame-recorder";
import type { Painter } from "./frame-recorder";
import {
  BUFFER_SCALE,
  CARD_H,
  CARD_W,
  SCREEN_H,
  cardId,
  computeLayout,
  hitTestCard,
  overlapArea,
  pointInRect,
  portraitShape,
  uncoveredBy,
} from "./layout";
import type { BoardShape, BoardView, CardPlacement, Layout, Rect } from "./layout";
import { hintHighlight, hintMoves, nextHintIndex, playMove } from "./hints";
import type { HintHighlight, HintTarget } from "./hints";
import { autoFoundationStep, smartTargets, sourceForLocation, tryTargets } from "./moves";
import type { MoveSource, MoveTarget } from "./moves";
import { PALETTE } from "./palette";
import { isUpdateReady, registerServiceWorker } from "./pwa";
import { SCENE_LABELS, nextScene, parseScene, sceneIsReadable } from "./scenes";
import type { SceneId } from "./scenes";
import { GLYPH_ADVANCE, drawText, textWidth } from "./pixel-font";
import { MORE_CLOSED, closeMore, moreShown, noticeUp, openMore, toggleMore } from "./more-row";
import type { MoreRow } from "./more-row";
import { RecordingGame } from "./recording-game";
import { randomSeed } from "./rng";
import { createSpriteSheet } from "./sprites";
import {
  BAR_BUTTON_LABELS,
  LESS_LABEL,
  RESTART_LABEL,
  barButtons,
  morePanel,
  centredIn,
  dealLabelRect as placeDealLabel,
  dealPanel as placeDealPanel,
  dealUnderlineDy,
  fittingScale,
  hudPlan,
  mainPanel,
  panelButton,
  panelButtonRow,
  panelStyle,
  stuckPanel as placeStuckPanel,
  textHeight,
  textScale,
} from "./ui-layout";
import type { BarButtonId, MoreButtonId, MorePanel, TextSpot } from "./ui-layout";
import { UndoGroups, takeBack } from "./undo-groups";
import {
  NO_REWIND_LINE,
  REWIND_LABEL,
  REWIND_MAX_MS,
  RewindSearch,
  offersRewind,
  rewoundLines,
  startingGap,
} from "./rewind";
import type { RewindPoint } from "./rewind";
import {
  PositionFacts,
  STILL_LABEL,
  dropsPositionCheck,
  hasWayBack,
  positionVerdict,
  searchPosition,
  searchSliceMs,
} from "./still-winnable";
import { layoutOf } from "./search/cards.ts";
import type { GameStore, SavedGame } from "./storage/game-store";
import { createBrowserStore } from "./storage/local-store";
import { startupPlan } from "./storage/resume";
import { clockNow, playedMs, resumedStart } from "./play-clock";
import {
  formatTime,
  recordGameStarted,
  recordWin,
  countsAsInProgress,
  resetStats,
  winRate,
} from "./stats";
import type { Stats } from "./stats";
import { noticeShownSince, noticeTapsReady, winShownSince } from "./notice-guard";
import { newGameId, resultOnLeaving, sendUsage } from "./usage";
import { gameInProgress, repeatedNew } from "./leave-guard";
import type { GameResult } from "./usage";
import {
  WINNABLE_LABEL,
  answerLine,
  answerReveal,
  runSlice,
  solveDeal,
  thinkingLabel,
  winnableAnswer,
} from "./winnable";
import { PRESOLVED_FILE, createPresolvedLoader } from "./presolved";
import { displayScore, finalScore } from "./scoring";
import { elapsedSecondsAt, resumedStartedAt } from "./game-clock";
import {
  INSTALL_TIP,
  shouldEnterFullscreen,
  shouldExitFullscreen,
  shouldShowInstallTip,
} from "./fullscreen";
import type { FullscreenState } from "./fullscreen";
import { computeStage, fitBoard } from "./viewport-fit";
import type { ViewportReadings } from "./viewport-fit";
import { readViewport } from "./viewport-readings";
import type { FitLogEntry, LayoutState } from "./diagnostics-report";
import { closeDiagnostics, isDiagnosticsOpen, openDiagnostics } from "./layout-diagnostics";

// ---------------------------------------------------------------------------
// Canvas setup

// The board is drawn at its native low resolution into `buffer`, then copied
// to the on-screen canvas at full device resolution with nearest-neighbour
// scaling. Doing the upscale ourselves keeps pixels crisp in every browser,
// instead of relying on CSS image-rendering support.
const canvas = document.querySelector<HTMLCanvasElement>("#screen");
const frame = document.querySelector<HTMLElement>("#frame");
const probe = document.querySelector<HTMLElement>("#viewport-probe");
const statusStrip = document.querySelector<HTMLElement>("#status-strip");
const dealInputOrNull = document.querySelector<HTMLInputElement>("#deal-input");
const screenCtxOrNull = canvas?.getContext("2d");
const buffer = document.createElement("canvas");
const ctxOrNull = buffer.getContext("2d");
if (
  !canvas ||
  !frame ||
  !probe ||
  !statusStrip ||
  !dealInputOrNull ||
  !screenCtxOrNull ||
  !ctxOrNull
) {
  throw new Error(
    "index.html lacks #screen, #frame, #viewport-probe, #status-strip or #deal-input, or canvas 2D is unavailable",
  );
}
const dealInput: HTMLInputElement = dealInputOrNull;
const screenCtx: CanvasRenderingContext2D = screenCtxOrNull;
const bufferCtx: CanvasRenderingContext2D = ctxOrNull;
// Frames draw into a recorder, which replays them onto the buffer only when
// they differ from the frame on screen (issue #88, see frame-recorder.ts).
const frameRecorder = new FrameRecorder();
const ctx: Painter = frameRecorder;
// The buffer has BUFFER_SCALE pixels per board pixel so text can be drawn in
// half pixels; the transform lets everything else keep drawing in board
// pixels. Resizing a canvas resets its transform, so this redoes it.
const sizeBuffer = (width: number, height: number): void => {
  buffer.width = width * BUFFER_SCALE;
  buffer.height = height * BUFFER_SCALE;
  bufferCtx.setTransform(BUFFER_SCALE, 0, 0, BUFFER_SCALE, 0, 0);
  bufferCtx.imageSmoothingEnabled = false;
  frameRecorder.invalidate();
};

const sprites = createSpriteSheet();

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
// The board's logical size and arrangement (layout.ts), set by each fit.
let shape: BoardShape = portraitShape(SCREEN_H, sceneIsReadable(scene));
sizeBuffer(shape.w, shape.h);
let background = buildBackground(scene, shape.w, shape.h);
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
  sceneLabelUntil = performance.now() + SCENE_LABEL_MS;
  rewoundToast = null;
  // BIG CARDS has its own layout, so the board is fitted again. That builds
  // the new background itself if the board's size changes.
  const { w, h, readable } = shape;
  fitToWindow("background");
  if (moreShown(moreRow) && shape.readable !== readable) shapeSwitchedAt = performance.now();
  if (shape.w === w && shape.h === h) background = buildBackground(scene, shape.w, shape.h);
};

// Browser tests stand in for an iPhone by forcing these (dev builds only).
type ViewportOverrides = Partial<Pick<ViewportReadings, "insets" | "standalone" | "ios">>;
let viewportOverrides: ViewportOverrides = {};
// The last few fits that changed anything, for the layout diagnostics.
const fitLog: FitLogEntry[] = [];
const FIT_LOG_SIZE = 6;
let lastPlace = "";
let lastSize = "";

// Full screen on a phone on its side (fullscreen.ts, issue #57).
const touchScreen = window.matchMedia("(pointer: coarse)").matches;
let fullscreenByBoard = false;
let fullscreenDeclined = false;
let lastStandalone = false;
let lastIos = false;
const INSTALL_TIP_KEY = "lofi-solitaire-install-tip";
const INSTALL_TIP_MS = 6000;
let installTipUntil = 0;

const installTipShown = (): boolean => {
  try {
    return localStorage.getItem(INSTALL_TIP_KEY) !== null;
  } catch {
    // Without storage it would show on every visit; better never.
    return true;
  }
};

const fullscreenState = (): FullscreenState => ({
  enabled: document.fullscreenEnabled,
  active: document.fullscreenElement !== null,
  standalone: lastStandalone,
  landscape: shape.landscape,
  touch: touchScreen,
  declined: fullscreenDeclined,
});

// Must run inside a tap's event handler: browsers only allow full screen
// from a user gesture.
const maybeEnterFullscreen = (): void => {
  if (!shouldEnterFullscreen(fullscreenState())) return;
  fullscreenByBoard = true;
  document.documentElement.requestFullscreen({ navigationUI: "hide" }).catch(() => {
    fullscreenByBoard = false;
  });
};

// After each fit: leave full screen when the phone turns upright, and
// suggest the home screen once in an iPhone Safari tab on its side.
const afterFit = (): void => {
  if (!shape.landscape) fullscreenDeclined = false;
  if (shouldExitFullscreen(fullscreenState(), fullscreenByBoard)) {
    document.exitFullscreen().catch(() => {
      // Already gone.
    });
  }
  if (
    shouldShowInstallTip({
      fullscreenEnabled: document.fullscreenEnabled,
      ios: lastIos,
      standalone: lastStandalone,
      landscape: shape.landscape,
      touch: touchScreen,
      shown: installTipShown(),
    })
  ) {
    installTipUntil = performance.now() + INSTALL_TIP_MS;
    try {
      localStorage.setItem(INSTALL_TIP_KEY, "1");
    } catch {
      // Unreachable: installTipShown() said storage works.
    }
  }
};

document.addEventListener("fullscreenchange", () => {
  if (document.fullscreenElement === null && fullscreenByBoard) {
    fullscreenByBoard = false;
    // Left while still on its side: by the player, so don't push it back.
    if (shape.landscape) fullscreenDeclined = true;
  }
});

// Places and sizes the board for the screen (see viewport-fit.ts). It runs on
// every hint that the viewport or the safe-area insets might have changed,
// and only moves the frame or resizes the canvas when the fit has changed.
// Returns what it measured and chose, for the layout diagnostics.
const fitToWindow = (trigger: string): LayoutState => {
  const readings: ViewportReadings = { ...readViewport(probe), ...viewportOverrides };
  const stage = computeStage(readings);
  const fit = fitBoard(stage.box, sceneIsReadable(scene));
  lastStandalone = readings.standalone;
  lastIos = readings.ios;
  statusStrip.style.display = stage.stripH > 0 ? "block" : "none";
  statusStrip.style.height = `${stage.stripH}px`;
  const next = fit.shape;
  if (
    next.w !== shape.w ||
    next.h !== shape.h ||
    next.landscape !== shape.landscape ||
    next.readable !== shape.readable
  ) {
    const resized = next.w !== shape.w || next.h !== shape.h;
    shape = next;
    if (resized) {
      sizeBuffer(shape.w, shape.h);
      background = buildBackground(scene, shape.w, shape.h);
    }
    relayout();
  }
  const dpr = window.devicePixelRatio || 1;
  const { x, y, w, h } = fit.frame;
  const place = `${x},${y}`;
  // Setting a canvas's size clears it even to the same value, and several
  // triggers can fit for one change, so it is only resized when its size
  // changes, to avoid blank frames.
  const size = `${w}x${h}@${dpr}:${shape.w}x${shape.h}:${shape.landscape}:${shape.readable}`;
  if (place !== lastPlace || size !== lastSize) {
    fitLog.push({ at: performance.now(), trigger, box: stage.box, scale: fit.scale });
    if (fitLog.length > FIT_LOG_SIZE) fitLog.shift();
  }
  if (place !== lastPlace) {
    lastPlace = place;
    frame.style.left = `${x}px`;
    frame.style.top = `${y}px`;
  }
  if (size !== lastSize) {
    lastSize = size;
    frame.style.width = `${w}px`;
    frame.style.height = `${h}px`;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    bufferCtx.imageSmoothingEnabled = false;
    screenCtx.imageSmoothingEnabled = false;
    // Resizing cleared the screen, so the next frame goes up even if it
    // matches the last.
    frameRecorder.invalidate();
    positionDealInput();
  }
  afterFit();
  return { readings, stage, fit, fitLog: [...fitLog] };
};

// The diagnostics re-read this every second, so they fit the board afresh:
// what they show is always what the board was just fitted from.
const diagnosticsState = (): LayoutState => fitToWindow("diagnostics");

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
  // Sending safe cards to the foundations, one every AUTO_STEP_MS.
  autoPlaying: boolean;
  undoGroups: UndoGroups;
  // Cards the player just pulled down from a foundation. Auto-play leaves
  // them alone until they are covered or moved, or it would undo the pull.
  heldBack: Set<string>;
  // No move can make progress any more (see Game.isStuck).
  stuck: boolean;
  // Set while the usage log has this game's start but not its outcome, so
  // each is logged once however often the game is resumed, undone or won.
  usageId: string | null;
};

// The hint cycle: the useful moves when HINT was first pressed, and which
// one is showing. Any move clears it, so the next press starts afresh.
type HintState = { moves: ReadonlyArray<Move>; index: number; shownAt: number };
let hint: HintState | null = null;

// The NO MOVES LEFT notice waits for auto-play and the last card to settle.
// It comes up once each time the game becomes stuck: once dismissed (or
// after an undo), it stays away while the player cycles the deck or undoes,
// until the game gets going again and then gets stuck again.
const STUCK_DELAY_MS = 600;
let stuckDismissed = false;

// The row MORE opens. Only the player closes it (see more-row.ts).
let moreRow: MoreRow = MORE_CLOSED;
// When it last came back from behind a notice or a dialog, for its tap guard.
let moreBackAt: number | null = null;
let moreUnderDialog = false;

// When a background switch last changed the board's shape. That moves MORE's
// row, so a quick next tap on BACKGROUND can miss it: for a moment, a tap
// anywhere else does nothing.
let shapeSwitchedAt: number | null = null;

let stuckVisibleAt = 0;

// WINNABLE? on the NO MOVES LEFT notice (issue #62), about the deal as first
// dealt, and only when the player asks. Every random deal was solved ahead of
// time (issue #63), so the answer is nearly always looked up. A live search is
// the fallback, for a typed deal number above the random ones or if the
// answers can't be loaded. It runs a slice each frame (see winnableSlice); a
// Web Worker would add a second script to the build, which the offline cache
// doesn't allow (see assertSingleBundle). The answer belongs to one deal and
// is kept until the next.
type WinnableCheck = {
  seed: number;
  askedAt: number;
  // Null while the answer is being looked up, and dropped once there's a
  // verdict, to free the search's memory.
  solver: DealSolver | null;
  verdict: SolveVerdict | null;
  // When the answer first showed, for its entrance.
  answeredAt: number | null;
};
let winnableCheck: WinnableCheck | null = null;
const loadPresolved = createPresolvedLoader(PRESOLVED_FILE);

// STILL WINNABLE? behind MORE (issue #98), about the position on the table, and
// only when the player asks. Any move, undo or deal drops it, search and all.
type PositionCheck = {
  askedAt: number;
  // Whether the deal's pre-solved answer has been looked up, which may settle it.
  dealLookedUp: boolean;
  // Dropped once there's a verdict, to free its memory.
  search: RewindSearch | null;
  searchedMs: number;
  verdict: SolveVerdict | null;
  // When the answer first showed, for its entrance.
  answeredAt: number | null;
  // Whether the answer is a NO that BACK TO WINNABLE may help with.
  wayBack: boolean;
};
let positionCheck: PositionCheck | null = null;
// What earlier checks proved about this deal, so they needn't be done again.
let positionFacts: PositionFacts | null = null;

// BACK TO WINNABLE on the same notice (issue #66), and behind MORE: the search
// for the latest position that could still be won. It starts once WINNABLE? or
// STILL WINNABLE? has been answered, so it is usually done before the player
// presses, and is dropped along with that answer, so it always belongs to the
// position on the table.
type RewindCheck = {
  // Dropped once there's a result, to free its memory.
  search: RewindSearch | null;
  searchedMs: number;
  // The number of the current position (see BoundarySearch), which is also how
  // many times UNDO could be pressed.
  current: number;
  result: RewindPoint | null;
  // When the player pressed REWIND, or null while they haven't.
  askedAt: number | null;
};
let rewindCheck: RewindCheck | null = null;
// How far the last rewind went, shown over the board for a while.
let rewoundToast: { lines: ReadonlyArray<string>; until: number } | null = null;
const REWOUND_TOAST_MS = 3500;
// When it went back, so that the second half of a double tap on REWIND doesn't
// play the card that is now under the finger.
let rewoundAt: number | null = null;

// Games and stats survive a refresh. The store is the only thing that knows
// where they live (localStorage, and sessionStorage for each tab's own game).
const store: GameStore = createBrowserStore();
let stats: Stats = await store.loadStats();
const savedGame = await store.loadGame();
// When the play clock stopped because the game went out of sight, or null
// while it is on screen. A game opened out of sight starts paused.
let clockPausedAt: number | null = document.visibilityState === "hidden" ? performance.now() : null;
const playClockNow = (): number => clockNow(clockPausedAt, performance.now());
// A deal number in the URL that differs from the saved game starts that deal,
// asking first if the saved game is in progress; otherwise (no number, or the
// same one after a refresh) the game resumes. A link that isn't a valid deal
// number resumes too, and opens the deal dialog below so it can be fixed.
const startupLink = readDealLink(location.hash);
const linkedSeed = startupLink.kind === "deal" ? startupLink.seed : null;
const startup = startupPlan(savedGame, linkedSeed);
const wantsResume = startup !== "deal";
const resumed = wantsResume && savedGame ? restoreSession(savedGame) : null;
// A save that can't be restored is dropped, so it can't break every reload.
if (wantsResume && !resumed) void store.clearGame();
// The linked deal to ask about over the resumed game. If the save couldn't be
// restored there is nothing to lose, and the link is dealt below.
const linkToAskAbout = startup === "askToLeave" && resumed ? linkedSeed : null;
const resumeAutoPlay = resumed !== null && savedGame?.autoPlaying === true;
// A link to another deal leaves the saved game for good: its outcome is logged
// once everything here is set up.
const leftSession = savedGame && !wantsResume ? restoreSession(savedGame) : null;
let session: Session = resumed ?? createSession(linkedSeed ?? randomSeed());
let board: BoardView = readBoard();
let layout: Layout = computeLayout(board, shape);
// The top of MORE's row when the cards were last laid out, or null without it.
let laidOutAbove: number | null = null;

function createSession(seed: number): Session {
  history.replaceState(null, "", `#${seed}`);
  const game = RecordingGame.deal(seed);
  return {
    game,
    seed,
    moves: 0,
    startedAt: null,
    finishedSeconds: null,
    winRecorded: false,
    autoPlaying: false,
    undoGroups: new UndoGroups(),
    heldBack: new Set(),
    stuck: game.isStuck,
    usageId: null,
  };
}

function restoreSession(saved: SavedGame): Session | null {
  const game = RecordingGame.replay(saved.seed, saved.log, saved.startScore);
  if (!game) return null;
  history.replaceState(null, "", `#${saved.seed}`);
  return {
    game,
    seed: saved.seed,
    moves: saved.moves,
    // The clock carries on from where it stopped when the page was closed.
    startedAt: saved.elapsedMs === null ? null : playClockNow() - saved.elapsedMs,
    finishedSeconds: saved.finishedSeconds,
    winRecorded: saved.winRecorded,
    autoPlaying: false,
    undoGroups: new UndoGroups(saved.undoGroups),
    heldBack: new Set(saved.heldBack),
    stuck: game.isStuck,
    usageId: saved.usageId ?? null,
  };
}

const saveGame = (): void => {
  void store.saveGame({
    version: 1,
    seed: session.seed,
    log: [...session.game.log],
    startScore: session.game.startScore,
    moves: session.moves,
    elapsedMs: playedMs(session.startedAt, clockPausedAt, performance.now()),
    finishedSeconds: session.finishedSeconds,
    winRecorded: session.winRecorded,
    autoPlaying: session.autoPlaying,
    undoGroups: session.undoGroups.toJSON(),
    heldBack: [...session.heldBack],
    usageId: session.usageId,
  });
};

// The usage log's two events per game (see usage.ts). A game starts at its
// first move, like PLAYED in the stats, and is over when it is won or left
// for another deal. Closing the page ends nothing: the save resumes it.
const logGameStart = (): void => {
  session.usageId = newGameId();
  sendUsage({ event: "start", game: session.usageId, seed: session.seed });
};

const logGameOutcome = (game: Session, result: GameResult): void => {
  if (game.usageId === null) return;
  sendUsage({
    event: "outcome",
    game: game.usageId,
    seed: game.seed,
    result,
    moves: game.moves,
    seconds: elapsedSeconds(game),
  });
  game.usageId = null;
};

const logGameLeft = (game: Session): void => logGameOutcome(game, resultOnLeaving(game.stuck));

// Changes go to the stats as stored, which another tab may have changed since
// this one read them (issue #84).
const updateStats = (change: (stats: Stats) => Stats): void => {
  void store.updateStats(change).then((next) => {
    stats = next;
  });
};

const resetAllStats = (): void => {
  const fresh = resetStats(countsAsInProgress(session));
  updateStats(() => fresh);
  resetConfirming = false;
};

function relayout(): void {
  const cover = moreShown(moreRow) ? placedMorePanel().panel : undefined;
  laidOutAbove = cover?.y ?? null;
  layout = computeLayout(board, shape, cover);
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

// Read on the play clock, which stands still while the game is out of sight.
const elapsedSeconds = (game = session): number => elapsedSecondsAt(game, playClockNow());

// Called after every successful game action. delta is the change in the
// player's move count (0 for auto-play moves).
const afterMove = (delta: number): void => {
  if (session.startedAt === null && delta > 0) {
    session.startedAt = playClockNow();
    updateStats(recordGameStarted);
    logGameStart();
  }
  session.moves = Math.max(0, session.moves + delta);
  wasteSteps = [];
  hint = null;
  // It was about the position before this move.
  rewindCheck = null;
  // So was this, unless it is still waiting for auto-play to finish.
  if (dropsPositionCheck(delta, session.game.isWon)) positionCheck = null;
  board = readBoard();
  relayout();
  const wasStuck = session.stuck;
  session.stuck = session.game.isStuck;
  if (session.stuck && !wasStuck) {
    stuckDismissed = false;
  }
  stuckVisibleAt = performance.now() + STUCK_DELAY_MS;

  if (session.game.isWon && session.finishedSeconds === null) {
    session.finishedSeconds = elapsedSeconds();
    session.autoPlaying = false;
    // Auto-play can finish the game under the LEAVE GAME? question. Nothing
    // is lost by leaving a won game, so the question goes and the win shows.
    if (leaveConfirm) answerLeave(false);
    // Like the best time, the best score counts only the deal's first win:
    // undoing a win and winning again doesn't update stats.
    if (!session.winRecorded) {
      session.winRecorded = true;
      const seconds = session.finishedSeconds;
      const score = finalScore(session.game.score.points, seconds);
      updateStats((stored) => recordWin(stored, seconds, score));
      logGameOutcome(session, "won");
    }
    // The confetti waits for the panel, which waits for the cards to land.
    confettiDue = true;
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
// Auto-play: after every player action (and each deal), every card that is
// safe to send up (see isSafeToAutoPlay) slides there one at a time, so each
// move animates and the card it uncovers flips or the waste fan shifts before
// the next one.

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

const undo = (times = 1): void => {
  // Nothing to undo: leave a running auto-play (e.g. the deal's aces) alone.
  if (!session.undoGroups.canUndo) return;
  // Undoing (button or key) means the player has seen the stuck notice.
  stuckDismissed = true;
  cancelDrag();
  stopAutoPlay();
  const undone = takeBack(session.game, session.undoGroups, times);
  if (session.finishedSeconds !== null) {
    session.startedAt = resumedStartedAt(session.finishedSeconds, playClockNow());
    session.finishedSeconds = null;
    confetti.length = 0;
    confettiDue = false;
  }
  // Undo doesn't start auto-play, or it would replay what was just undone.
  afterMove(-undone);
};

// Puts `next`, whose cards are as first dealt, on the table.
const layOutDeal = (next: Session): void => {
  cancelDrag();
  wasteSteps = [];
  session = next;
  board = readBoard();
  hint = null;
  rewindCheck = null;
  positionCheck = null;
  relayout();
  stuckDismissed = false;
  stuckVisibleAt = performance.now() + AUTO_AFTER_DEAL_MS + STUCK_DELAY_MS;
  confetti.length = 0;
  confettiDue = false;
  rewoundToast = null;
  dealAnimation();
  startDealAutoPlay();
  saveGame();
};

// Deals game `seed`, a random one unless given. Stats need nothing here: the
// game being left was counted as played at its first move, and the new one
// will be at its own, even if it is the same deal.
const newGame = (seed = randomSeed()): void => {
  leaveConfirm = null;
  lastDealAt = performance.now();
  logGameLeft(session);
  // A new deploy took over while this game was open: start the new deal on
  // the new build. The new deal becomes the saved game first, so the
  // reloaded page resumes it. (Left as the old game, this reload's pagehide
  // would save that again, and a link over a game in progress asks first.)
  if (isUpdateReady()) {
    session = createSession(seed);
    board = readBoard();
    relayout();
    startDealAutoPlay();
    saveGame();
    location.reload();
    return;
  }
  closeDealDialog();
  // Its answer is about the deal, so dealing the same one again keeps it.
  if (winnableCheck?.seed !== seed) winnableCheck = null;
  layOutDeal(createSession(seed));
};

// The same cards again from the beginning, in the same game (issue #67): the
// clock, score, move count and stats carry on. With nothing new starting, it
// doesn't reload for a waiting update either; that's left to NEW.
const startOver = (): void => {
  const game = RecordingGame.deal(session.seed, session.game.score);
  layOutDeal({
    ...session,
    game,
    autoPlaying: false,
    undoGroups: new UndoGroups(),
    heldBack: new Set(),
    stuck: game.isStuck,
  });
};

// Each press of HINT shows the next useful move. With none left, it brings
// back the NO MOVES LEFT notice instead.
const showHint = (): void => {
  withdrawRewind();
  if (session.finishedSeconds !== null) return;
  const now = performance.now();
  // Once a highlight has faded, the next press starts again from the best move.
  if (hint && now - hint.shownAt > HINT_MS) hint = null;
  if (hint) {
    hint = { ...hint, index: nextHintIndex(hint.index, hint.moves.length), shownAt: now };
    return;
  }
  const moves = hintMoves(session.game.usefulMoves(), board, session.heldBack);
  if (moves.length === 0) {
    stuckDismissed = false;
    stuckVisibleAt = now;
    return;
  }
  hint = { moves, index: 0, shownAt: now };
};

const stuckNoticeShown = (now: number): boolean =>
  session.stuck &&
  !stuckDismissed &&
  !session.autoPlaying &&
  session.finishedSeconds === null &&
  !statsOpen &&
  !dealDialogOpen &&
  !leaveConfirm &&
  now >= stuckVisibleAt;

// When the notice last came on screen, for the tap guard on its buttons.
let stuckShownSince: number | null = null;

// When the YOU WIN! panel came up, or null while it isn't showing (see
// winShownSince). Kept up to date by trackWinPanel, once a frame and on a tap.
let winSince: number | null = null;

const cardsAtRest = (now: number): boolean =>
  !layout.cards.some((placement) => isFloating(placement, now));

const trackWinPanel = (now: number): void => {
  winSince = winShownSince(winSince, session.finishedSeconds !== null, cardsAtRest(now), now);
  if (winSince !== null && confettiDue) {
    confettiDue = false;
    startConfetti();
  }
};

const winPanelShown = (): boolean => winSince !== null;

// Brings stuckShownSince up to date. Also called on a tap, so a notice that
// is due but not drawn yet counts as appearing now.
const trackStuckNotice = (now: number): void => {
  stuckShownSince = noticeShownSince(stuckShownSince, stuckNoticeShown(now), now);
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
  for (const placement of computeLayout({ ...board, waste }, shape).cards) {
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
    layout.cards.filter((placement) => placement.location.kind === "stock").at(-1) ?? layout.stock;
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
const targetOf = (placement: CardPlacement, now: number): { x: number; y: number } => {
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
        placement.location.kind === "waste" && wasteSteps.length > 0 ? DRAW_FLIP_MS : FLIP_MS;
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

const isDragged = (id: string): boolean => drag !== null && drag.active && drag.ids.has(id);

// Cards being dragged or still easing into place draw above settled cards,
// except old waste cards tucking under a freshly dealt fan.
const isFloating = (placement: CardPlacement, now: number): boolean => {
  const motion = motions.get(placement.id);
  if (currentWasteStep(now)?.sinking.has(placement.id)) {
    return false;
  }
  return (
    isDragged(placement.id) || (!!motion && (motion.x !== placement.x || motion.y !== placement.y))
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
// Set by the winning move, and spent when the YOU WIN! panel comes up. A won
// game reopened after a refresh shows the panel without it, as before.
let confettiDue = false;
const CONFETTI_COLORS = [PALETTE.gold, PALETTE.red, PALETTE.backLight, PALETTE.cardFace];

function startConfetti(): void {
  for (let index = 0; index < 90; index += 1) {
    confetti.push({
      x: Math.random() * shape.w,
      y: -Math.random() * shape.h * 0.8,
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
    if (bit.y > shape.h + 2) {
      bit.y = -2;
    }
  }
};

// ---------------------------------------------------------------------------
// Buttons (bottom bar and win panel)

type Button = {
  id:
    | "undo"
    | "new"
    | "stats"
    | "hint"
    | "background"
    | "more"
    | "still"
    | "back"
    | "again"
    | "close"
    | "info"
    | "reset"
    | "resetYes"
    | "resetNo"
    | "leaveYes"
    | "leaveNo"
    | "start"
    | "cancel"
    | "stuckRestart"
    | "stuckNew"
    | "stuckWinnable"
    | "stuckRewind"
    | "stuckAnswer";
  label: string;
  rect: Rect;
  // Where a tap counts, if more than the drawn button.
  hit?: Rect;
  enabled: boolean;
};

// The stats panel sits over the board until closed. Resetting asks first,
// in the same panel, because it can't be undone.
let statsOpen = false;
let resetConfirming = false;

// The LEAVE GAME? question NEW and links to another deal ask while a game is
// in progress (issue #86): the deal YES starts (null for a random one), and
// when it was asked, for its tap guard.
let leaveConfirm: { seed: number | null; askedAt: number } | null =
  linkToAskAbout === null ? null : { seed: linkToAskAbout, askedAt: performance.now() };
// When newGame last dealt, so a double tap on NEW deals only once.
let lastDealAt: number | null = null;

// NEW from behind MORE or the keyboard (seed null), or a link to deal
// `seed`. A game in progress asks first; a fresh one has nothing to lose.
const requestNewGame = (seed: number | null): void => {
  withdrawRewind();
  const now = performance.now();
  if (seed === null && repeatedNew(lastDealAt, now)) return;
  if (!gameInProgress(session)) {
    newGame(seed ?? undefined);
    return;
  }
  // A link can arrive with a panel or a drag open; the question replaces them.
  cancelDrag();
  closeStats();
  closeDealDialog();
  leaveConfirm = { seed, askedAt: leaveConfirm?.askedAt ?? now };
};

const answerLeave = (leave: boolean): void => {
  if (!leaveConfirm) return;
  const { seed } = leaveConfirm;
  leaveConfirm = null;
  if (leave) {
    newGame(seed ?? undefined);
  } else {
    // A link put its own deal number in the URL; the game kept is this one.
    history.replaceState(null, "", `#${session.seed}`);
  }
};

const openStats = (): void => {
  withdrawRewind();
  statsOpen = true;
  resetConfirming = false;
};
const closeStats = (): void => {
  statsOpen = false;
  resetConfirming = false;
};

const barEnabled = (id: BarButtonId | MoreButtonId): boolean => {
  if (id === "undo") return session.undoGroups.canUndo;
  // While the notice is up there is no move to show. Once it's been closed,
  // HINT brings it back (see showHint).
  if (id === "hint") {
    return session.finishedSeconds === null && !stuckNoticeShown(performance.now());
  }
  if (id === "still") return canAskStillWinnable() && !positionCheck;
  if (id === "back") return (rewindCheck?.askedAt ?? null) === null;
  return true;
};

const barLabel = (id: BarButtonId | MoreButtonId): string => {
  if (id === "more" && moreShown(moreRow)) return LESS_LABEL;
  if (id === "still" && positionCheck) {
    return thinkingLabel(performance.now() - positionCheck.askedAt);
  }
  if (id === "back") return rewindLabel();
  return BAR_BUTTON_LABELS[id];
};

const barButton = ({
  id,
  rect,
  hit,
}: Readonly<{ id: BarButtonId | MoreButtonId; rect: Rect; hit: Rect }>): Button => ({
  id,
  label: barLabel(id),
  rect,
  hit,
  enabled: barEnabled(id),
});

const placedMorePanel = (): MorePanel => morePanel(shape, positionCheck?.wayBack);

// Brings MORE's row up to date with the notices, and the columns with the row,
// which has them stop above it. Called once a frame and on a tap. A dialog over
// a notice (STATS, say) hides it only for a while, so the row stays as it was.
const trackMoreRow = (now: number): void => {
  const underDialog = statsOpen || dealDialogOpen || leaveConfirm !== null;
  const wasAside = moreRow.aside;
  if (!underDialog) moreRow = noticeUp(moreRow, winPanelShown() || stuckNoticeShown(now));
  if ((wasAside && !moreRow.aside) || (moreUnderDialog && !underDialog)) moreBackAt = now;
  moreUnderDialog = underDialog;
  const top = moreShown(moreRow) ? placedMorePanel().panel.y : null;
  if (top !== laidOutAbove) relayout();
};

// UNDO, HINT and MORE, and with MORE open the buttons in there (ui-layout.ts).
const bottomButtons = (): Button[] => [
  ...(moreShown(moreRow) ? placedMorePanel().buttons.map(barButton) : []),
  ...barButtons(shape).map(barButton),
];

// The win and stats panels' lines. The readable style's text is twice the
// size, so it gives each figure a line of its own.
const winLines = (): string[] => {
  const seconds = session.finishedSeconds ?? 0;
  return shape.readable
    ? [
        `MOVES ${session.moves}  TIME ${formatTime(seconds)}`,
        `SCORE ${currentScore()}`,
        `BEST SCORE ${bestScore()}`,
        `WINS ${stats.won}/${stats.played}`,
        `BEST TIME ${bestTime()}`,
      ]
    : [
        `MOVES ${session.moves}  TIME ${formatTime(seconds)}`,
        `SCORE ${currentScore()}  BEST ${bestScore()}`,
        `WINS ${stats.won}/${stats.played}  BEST TIME ${bestTime()}`,
      ];
};

const resetLines = (): string[] =>
  shape.readable
    ? ["CLEAR ALL STATS?", "THIS CAN'T", "BE UNDONE"]
    : ["CLEAR ALL STATS?", "THIS CAN'T BE UNDONE"];

const statsLines = (): string[] => {
  const rate = winRate(stats);
  const rateText = rate === null ? "--" : `${rate}%`;
  return shape.readable
    ? [
        `PLAYED ${stats.played}  WON ${stats.won}`,
        `WIN RATE ${rateText}`,
        `BEST TIME ${bestTime()}`,
        `BEST SCORE ${bestScore()}`,
      ]
    : [
        `PLAYED ${stats.played}  WON ${stats.won}`,
        `WIN RATE ${rateText}  BEST TIME ${bestTime()}`,
        `BEST SCORE ${bestScore()}`,
      ];
};

const winPanel = (): Rect => mainPanel(shape, winLines().length);
// The same size while it asks about RESET, so its buttons stay put.
const statsPanel = (): Rect => mainPanel(shape, statsLines().length);

const againButton = (): Button => ({
  id: "again",
  label: "DEAL AGAIN",
  rect: panelButton(shape, winPanel(), "DEAL AGAIN"),
  enabled: true,
});

const hitRect = (button: Button): Rect => button.hit ?? button.rect;

// Buttons in a row of fixed slots along the bottom of the centred panel; a
// null slot stays empty, so a button that replaces another lands where it was.
const panelButtons = (
  panel: Rect,
  slots: ReadonlyArray<readonly [Button["id"], string] | null>,
): Button[] => {
  const rects = panelButtonRow(shape, panel, slots.length);
  return slots.flatMap((slot, index) => {
    const rect = rects[index];
    return slot && rect ? [{ id: slot[0], label: slot[1], rect, enabled: true }] : [];
  });
};
// NO takes RESET's slot, so a double-tap on RESET lands on NO instead of
// wiping the stats unread. (A double-tap on CLOSE or INFO is harmless: the
// panel has gone, or the diagnostics cover it.) INFO opens the layout
// diagnostics, for checking the layout on a phone (issue #39).
const statsButtons = (): Button[] =>
  resetConfirming
    ? panelButtons(statsPanel(), [["resetNo", "NO"], null, ["resetYes", "YES"]])
    : panelButtons(statsPanel(), [
        ["reset", "RESET"],
        ["info", "INFO"],
        ["close", "CLOSE"],
      ]);

const leaveLines = (seed: number | null): string[] => {
  const question = seed === null ? "DEAL A NEW GAME?" : `START DEAL #${seed}?`;
  return shape.readable
    ? [question, "THIS GAME", "WILL BE LOST"]
    : [question, "THIS GAME WILL BE LOST"];
};
// The same size whichever deal it names, as only the first line changes.
const leavePanel = (): Rect => mainPanel(shape, leaveLines(null).length);
// NO on the left, as in RESET?, with the middle slot left empty so the two
// answers sit well apart.
const leaveButtons = (): Button[] =>
  panelButtons(leavePanel(), [["leaveNo", "NO"], null, ["leaveYes", "YES"]]);

// The WINNABLE? question for this deal, if the player has asked.
const currentWinnableCheck = (): WinnableCheck | null =>
  winnableCheck?.seed === session.seed ? winnableCheck : null;

const askWinnable = (): void => {
  if (currentWinnableCheck()) return;
  const { seed } = session;
  const check: WinnableCheck = {
    seed,
    askedAt: performance.now(),
    solver: null,
    verdict: null,
    answeredAt: null,
  };
  winnableCheck = check;
  void loadPresolved().then((deals) => {
    // The player may have moved on to another deal.
    if (winnableCheck !== check) return;
    // A stored "unknown" stands: the pre-solve looked much harder than the
    // live search can.
    check.verdict = deals?.verdictFor(seed) ?? null;
    if (check.verdict === null) check.solver = solveDeal(seed);
  });
};

const sliceMs = (now: number): number => searchSliceMs(drag !== null || !cardsAtRest(now));

// Searches for this frame's share of time, if a search is running and the
// notice is up, and notes when an answer is first on show. Closing the notice
// pauses it, so a player who carries on playing doesn't get heavy frames; it
// picks up where it was when the notice comes back.
const winnableSlice = (now: number): void => {
  const check = currentWinnableCheck();
  if (!check || !stuckNoticeShown(now)) return;
  if (check.solver) {
    try {
      check.verdict = runSlice(check.solver, sliceMs(now), () => performance.now());
    } catch (error) {
      // A solver bug must not stop the frame loop: own up to not knowing.
      console.error("winnable search failed", error);
      check.verdict = "unknown";
    }
    if (check.verdict !== null) check.solver = null;
  }
  // Timed from when the player can see it, whichever way the answer came.
  if (check.verdict !== null) check.answeredAt ??= now;
};

// What has been proven about the deal on the table.
const currentFacts = (): PositionFacts => {
  if (positionFacts?.seed !== session.seed) positionFacts = new PositionFacts(session.seed);
  return positionFacts;
};

// Once the game is won, or NO MOVES LEFT is up, the answer is plain to see.
const canAskStillWinnable = (): boolean =>
  session.finishedSeconds === null && !stuckNoticeShown(performance.now());

const askStillWinnable = (): void => {
  if (positionCheck || !canAskStillWinnable()) return;
  const check: PositionCheck = {
    askedAt: performance.now(),
    dealLookedUp: false,
    search: null,
    searchedMs: 0,
    verdict: null,
    answeredAt: null,
    wayBack: false,
  };
  positionCheck = check;
  void loadPresolved().then((deals) => {
    // The player may have moved on.
    if (positionCheck !== check) return;
    const dealVerdict = deals?.verdictFor(session.seed) ?? currentWinnableCheck()?.verdict ?? null;
    currentFacts().add([], dealVerdict);
    check.dealLookedUp = true;
  });
};

// Searches for this frame's share of time. Cards still going up by themselves
// are waited for: the question is about where they leave the board.
const positionSlice = (now: number): void => {
  const check = positionCheck;
  if (!check) return;
  if (stuckNoticeShown(now)) {
    // It gives the same answer, and has a way back of its own.
    // That one starts afresh: a press made behind MORE doesn't carry over.
    positionCheck = null;
    rewindCheck = null;
    return;
  }
  if (check.verdict !== null || !check.dealLookedUp || session.autoPlaying) return;
  const { game, undoGroups } = session;
  const facts = currentFacts();
  try {
    if (!check.search) {
      check.verdict = session.stuck ? "unwinnable" : facts.verdictFor(game.log);
      if (check.verdict === null) check.search = searchPosition(layoutOf(game));
    }
    if (check.search) {
      const startedAt = performance.now();
      let point = runSlice(check.search, sliceMs(now), () => performance.now());
      check.searchedMs += performance.now() - startedAt;
      if (check.searchedMs >= REWIND_MAX_MS) point ??= check.search.best;
      if (point) check.verdict = positionVerdict(point);
    }
  } catch (error) {
    // As for WINNABLE?: a bug must not stop the frame loop.
    console.error("position search failed", error);
    check.verdict = "unknown";
  }
  if (check.verdict === null) return;
  check.search = null;
  check.answeredAt = now;
  facts.add(game.log, check.verdict);
  check.wayBack =
    check.verdict === "unwinnable" && hasWayBack(facts, game.log, undoGroups.boundaries());
};

// Whether the answer is one that leaves room for REWIND under it.
const rewindOffered = (): boolean => offersRewind(currentWinnableCheck()?.verdict ?? null);

const startRewindCheck = (): RewindCheck => {
  const { seed, game, undoGroups } = session;
  const boundaries = undoGroups.boundaries();
  const layoutAt = (index: number): ReturnType<typeof layoutOf> => {
    const replayed = RecordingGame.replay(seed, game.log.slice(0, boundaries[index]));
    if (!replayed) throw new Error("rewind: the move log doesn't replay");
    return layoutOf(replayed);
  };
  const facts = currentFacts();
  const dealVerdict = currentWinnableCheck()?.verdict ?? facts.verdictFor([]);
  const start = startingGap(dealVerdict, boundaries.length, layoutAt(0));
  const gap = facts.narrow(start, game.log, boundaries);
  return {
    search: new RewindSearch(gap, layoutAt),
    searchedMs: 0,
    current: boundaries.length - 1,
    result: null,
    askedAt: null,
  };
};

// Searches for this frame's share of time, and goes back once the player has
// asked and the position is known. One that turns up nothing stays, so the
// notice can say so.
const rewindSlice = (now: number): void => {
  const onNotice = stuckNoticeShown(now) && rewindOffered();
  if (!onNotice && !positionCheck?.wayBack) {
    rewindCheck = null;
    return;
  }
  // The answer came in this frame, which has done its share of searching.
  if (positionCheck?.answeredAt === now) return;
  // Closing MORE takes the press back, as closing the notice does: the board
  // mustn't jump back once the player has turned to something else.
  if (!onNotice && !moreShown(moreRow) && rewindCheck) rewindCheck.askedAt = null;
  try {
    rewindCheck ??= startRewindCheck();
    const { search } = rewindCheck;
    if (search) {
      const startedAt = performance.now();
      rewindCheck.result = runSlice(search, sliceMs(now), () => performance.now());
      rewindCheck.searchedMs += performance.now() - startedAt;
      if (rewindCheck.searchedMs >= REWIND_MAX_MS) rewindCheck.result ??= search.best;
      if (rewindCheck.result) {
        rewindCheck.search = null;
        const { game, undoGroups } = session;
        currentFacts().addPoint(rewindCheck.result, game.log, undoGroups.boundaries());
      }
    }
  } catch (error) {
    // As for WINNABLE?: a bug must not stop the frame loop.
    console.error("rewind search failed", error);
    rewindCheck = {
      search: null,
      searchedMs: 0,
      current: 0,
      result: { index: null, exact: false },
      askedAt: rewindCheck?.askedAt ?? null,
    };
  }
  if (rewindCheck.askedAt !== null) goBack(rewindCheck);
};

const goBack = ({ result, current }: RewindCheck): void => {
  const index = result?.index ?? null;
  if (!result || index === null) return;
  const moves = current - index;
  rewindCheck = null;
  undo(moves);
  sceneLabelUntil = 0;
  rewoundAt = performance.now();
  rewoundToast = {
    lines: rewoundLines(moves, result.exact),
    until: performance.now() + REWOUND_TOAST_MS,
  };
};

// Takes back a press that is still THINKING, once the player has turned to
// something else with MORE's row left open: the board mustn't jump back then,
// least of all with a card in hand. (A move drops the whole check.)
const withdrawRewind = (): void => {
  if (rewindCheck && !rewindCheck.result) rewindCheck.askedAt = null;
};

const askRewind = (): void => {
  if (rewindCheck?.askedAt !== null) return;
  rewindCheck.askedAt = performance.now();
  goBack(rewindCheck);
};

// REWIND's place: the button, THINKING once it's pressed, and then, if there
// was nothing to go back to, a dead spot under the line that says so.
const rewindButton = (rect: Rect): Button => ({
  id: rewindFailed() ? "stuckAnswer" : "stuckRewind",
  label: rewindLabel(),
  rect,
  enabled: (rewindCheck?.askedAt ?? null) === null,
});

const rewindLabel = (): string => {
  const askedAt = rewindCheck?.askedAt ?? null;
  return askedAt === null ? REWIND_LABEL : thinkingLabel(performance.now() - askedAt);
};

const rewindFailed = (): boolean =>
  rewindCheck !== null && rewindCheck.askedAt !== null && rewindCheck.result?.index === null;

const stuckButtonIds: ReadonlySet<Button["id"]> = new Set([
  "stuckRestart",
  "stuckNew",
  "stuckWinnable",
  "stuckRewind",
  "stuckAnswer",
]);

const stuckButtons = (): Button[] => {
  const withRewind = rewindOffered();
  const placed = placeStuckPanel(shape, 1, withRewind);
  const check = currentWinnableCheck();
  // Once asked, the button stays a dead spot (drawn while thinking, then
  // hidden once the answer is in), so a quick second tap can't close the
  // notice on the answer it asked for. It then covers the answer too, which
  // sits lower than the button did.
  const answerEnd = placed.answerY + textHeight(panelStyle(shape).scale);
  const answeredRect: Rect = {
    ...placed.ask,
    h: Math.max(placed.ask.h, answerEnd - placed.ask.y),
  };
  const ask: Button = {
    id: check?.verdict ? "stuckAnswer" : "stuckWinnable",
    label: check ? thinkingLabel(performance.now() - check.askedAt) : WINNABLE_LABEL,
    rect: check?.verdict ? answeredRect : placed.ask,
    enabled: !check,
  };
  return [
    { id: "stuckRestart", label: RESTART_LABEL, rect: placed.restart, enabled: true },
    { id: "stuckNew", label: "NEW", rect: placed.newDeal, enabled: true },
    ask,
    ...(withRewind ? [rewindButton(placed.rewind)] : []),
  ];
};

const activeButtons = (): Button[] => {
  if (leaveConfirm) return leaveButtons();
  if (dealDialogOpen) return dealDialogButtons();
  if (statsOpen) return statsButtons();
  if (winPanelShown()) return [...bottomButtons(), againButton()];
  if (stuckNoticeShown(performance.now())) return [...bottomButtons(), ...stuckButtons()];
  return bottomButtons();
};

const pressMore = (): void => {
  moreRow = toggleMore(moreRow);
  // Opened by the player, so the next tap on it is meant.
  moreBackAt = null;
};

const pressButton = (button: Button): void => {
  // A greyed-out START still answers, with the field's shake, so a tap on a
  // phone isn't silently ignored.
  if (button.id === "start") confirmDealDialog();
  if (!button.enabled) return;
  if (button.id === "more") pressMore();
  if (button.id === "undo") undo();
  if (button.id === "stuckWinnable") askWinnable();
  if (button.id === "stuckRewind" || button.id === "back") askRewind();
  if (button.id === "still") askStillWinnable();
  // DEAL AGAIN follows a win, and the stuck notice's NEW is already an answer
  // to a question, so neither asks again.
  if (button.id === "again" || button.id === "stuckNew") newGame();
  if (button.id === "new") requestNewGame(null);
  if (button.id === "leaveYes") answerLeave(true);
  if (button.id === "leaveNo") answerLeave(false);
  if (button.id === "stuckRestart") startOver();
  if (button.id === "stats") openStats();
  if (button.id === "close") closeStats();
  if (button.id === "info") {
    // Closed first, so dismissing the diagnostics goes straight back to the board.
    closeStats();
    openDiagnostics(diagnosticsState, frame);
  }
  if (button.id === "reset") resetConfirming = true;
  if (button.id === "resetNo") resetConfirming = false;
  if (button.id === "resetYes") resetAllStats();
  if (button.id === "cancel") closeDealDialog();
  if (button.id === "hint") showHint();
  if (button.id === "background") cycleScene();
};

// ---------------------------------------------------------------------------
// Deal dialog: tap "#n" in the top bar to type a deal number and start it.

let dealDialogOpen = false;
// Opened by a link that isn't a valid deal number; titled to say so until the
// player edits the field.
let dealLinkInvalid = false;
let dealFieldShakeUntil = 0;

// The tappable "#n" deal label, padded out so it is a reasonable target on
// a phone.
const dealLabelRect = (): Rect =>
  placeDealLabel(
    shape,
    hudPlan(shape),
    textWidth(`#${session.seed}`, hudScale(`#${session.seed}`)),
  );

const dealPanel = (): Rect => placeDealPanel(shape, MAX_FIELD_DIGITS).panel;
const dealField = (): Rect => placeDealPanel(shape, MAX_FIELD_DIGITS).field;

const dealDialogButtons = (): Button[] => {
  const placed = placeDealPanel(shape, MAX_FIELD_DIGITS);
  return [
    {
      id: "start",
      label: "START",
      rect: placed.start,
      enabled: parseDealNumber(dealInput.value) !== null,
    },
    { id: "cancel", label: "CANCEL", rect: placed.cancel, enabled: true },
  ];
};

// The hidden input sits exactly over the drawn field, so tapping the field
// focuses it (and brings the keypad back if the phone dismissed it).
function positionDealInput(): void {
  const field = dealField();
  dealInput.style.left = `${(field.x / shape.w) * 100}%`;
  dealInput.style.top = `${(field.y / shape.h) * 100}%`;
  dealInput.style.width = `${(field.w / shape.w) * 100}%`;
  dealInput.style.height = `${(field.h / shape.h) * 100}%`;
}

// From a tap, run it inside the tap's event handler: phones only open the
// keyboard for a focus() that comes straight from a user gesture. (Opened by a
// link, the field is focused but the keypad waits for a tap on it.)
const openDealDialog = (field = String(session.seed), fromInvalidLink = false): void => {
  withdrawRewind();
  dealDialogOpen = true;
  dealLinkInvalid = fromInvalidLink;
  closeStats();
  dealInput.value = field;
  positionDealInput();
  dealInput.style.display = "block";
  dealInput.focus();
  // Selected, so typing replaces the current number.
  dealInput.select();
};

function closeDealDialog(): void {
  if (!dealDialogOpen) return;
  dealDialogOpen = false;
  dealLinkInvalid = false;
  dealInput.blur();
  dealInput.style.display = "none";
  // iOS scrolls the page to show a focused input and can leave it scrolled
  // after the keyboard closes; put the page back level with the screen.
  window.scrollTo(0, 0);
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
  if (
    event.inputType === "insertText" &&
    event.data !== null &&
    !/[\d\uFF10-\uFF19]/.test(event.data)
  ) {
    event.preventDefault();
  }
});

dealInput.addEventListener("input", () => {
  dealLinkInvalid = false;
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

// A link that isn't a valid deal number was opened: show it in the dialog
// rather than silently ignoring it (issue #87). Without a tap, phones won't
// raise the keypad yet; tapping the field does.
if (startupLink.kind === "invalid") openDealDialog(startupLink.field, true);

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
    x: ((event.clientX - rect.left) / rect.width) * shape.w,
    y: ((event.clientY - rect.top) / rect.height) * shape.h,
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

// Holding the top bar beside the deal number (on a board on its side, the
// counters under the foundations) this long opens the layout diagnostics: a
// way in for when STATS, behind MORE, can't be reached (issue #39).
const DIAGNOSTICS_HOLD_MS = 800;
let diagnosticsHold: { pointerId: number; x: number; y: number; timer: number } | null = null;

const cancelDiagnosticsHold = (): void => {
  if (diagnosticsHold) window.clearTimeout(diagnosticsHold.timer);
  diagnosticsHold = null;
};

canvas.addEventListener("pointerdown", (event) => {
  // Primary button only, and one drag at a time (a second finger can't start
  // another).
  if (event.button !== 0 || drag) return;
  cancelDiagnosticsHold();
  // A tap outside the layout diagnostics closes them, and only that.
  if (isDiagnosticsOpen()) {
    closeDiagnostics();
    return;
  }
  const { x, y } = toLogical(event);
  const now = performance.now();
  trackStuckNotice(now);
  trackWinPanel(now);
  trackMoreRow(now);
  // MORE's row has only just stepped aside for a notice, or come back from
  // behind one or a dialog: a tap there was most likely meant for what was
  // there before (the second half of a double tap, say).
  const rowChangedAt = moreRow.aside
    ? (winSince ?? stuckShownSince)
    : moreShown(moreRow) && !moreUnderDialog
      ? moreBackAt
      : null;
  if (
    rowChangedAt !== null &&
    !noticeTapsReady(rowChangedAt, now) &&
    pointInRect(placedMorePanel().panel, x, y)
  ) {
    return;
  }
  if (rewoundAt !== null && !noticeTapsReady(rewoundAt, now)) return;
  // The LEAVE GAME? question is modal. Just after it appears, a tap is most
  // likely the second half of a double tap on NEW: it does nothing, so the
  // question stays up to be read. After that, a tap outside it is a NO.
  if (leaveConfirm) {
    if (!noticeTapsReady(leaveConfirm.askedAt, now)) return;
    const answer = leaveButtons().find((candidate) => pointInRect(hitRect(candidate), x, y));
    if (answer) pressButton(answer);
    else if (!pointInRect(leavePanel(), x, y)) answerLeave(false);
    return;
  }
  const button = activeButtons().find((candidate) => pointInRect(hitRect(candidate), x, y));
  if (button?.id !== "background" && shapeSwitchedAt !== null) {
    if (!noticeTapsReady(shapeSwitchedAt, now)) return;
    shapeSwitchedAt = null;
  }
  if (button) {
    // Just after the notice appears, a tap on its buttons was most likely
    // meant for the card underneath: it does nothing, and the notice stays.
    if (stuckButtonIds.has(button.id) && !noticeTapsReady(stuckShownSince, now)) return;
    // REWIND comes up later than the rest, so it has a guard of its own.
    const answeredAt = currentWinnableCheck()?.answeredAt ?? null;
    if (button.id === "stuckRewind" && !noticeTapsReady(answeredAt, now)) return;
    // Behind MORE it comes up right where STILL WINNABLE? was.
    if (button.id === "back" && !noticeTapsReady(positionCheck?.answeredAt ?? null, now)) return;
    pressButton(button);
    return;
  }
  withdrawRewind();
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
  // A tap outside the stats panel's buttons closes it too (and so cancels a
  // reset that was waiting for its answer).
  if (statsOpen) {
    closeStats();
    return;
  }
  if (pointInRect(dealLabelRect(), x, y)) {
    openDealDialog();
    return;
  }
  // The rest of the top bar does nothing on a tap, so a tap there carries on
  // as before.
  if (pointInRect(hudPlan(shape).backdrop, x, y)) {
    diagnosticsHold = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      timer: window.setTimeout(() => {
        diagnosticsHold = null;
        openDiagnostics(diagnosticsState, frame);
      }, DIAGNOSTICS_HOLD_MS),
    };
    // So letting go off the canvas still cancels it.
    canvas.setPointerCapture(event.pointerId);
  }
  if (session.finishedSeconds !== null) return;
  // Tapping anywhere else just closes the notice, so the player can look.
  if (stuckNoticeShown(performance.now())) {
    stuckDismissed = true;
    return;
  }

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
  const hold = diagnosticsHold;
  if (
    hold?.pointerId === event.pointerId &&
    Math.hypot(event.clientX - hold.x, event.clientY - hold.y) > DRAG_THRESHOLD_PX
  ) {
    cancelDiagnosticsHold();
  }
  if (drag?.pointerId !== event.pointerId) return;
  const { x, y } = toLogical(event);
  drag.pointerX = x;
  drag.pointerY = y;
  const moved = Math.hypot(event.clientX - drag.startClientX, event.clientY - drag.startClientY);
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

  const targets = current.active ? dropTargets(current) : smartTargets(current.source, board);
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
  if (diagnosticsHold?.pointerId === event.pointerId) cancelDiagnosticsHold();
  if (drag?.pointerId === event.pointerId) endDrag(false);
  // Here rather than on pointerdown: a touch only counts as a user gesture
  // when it ends, and the resize then can't land in the middle of a drag.
  if (event.button === 0) maybeEnterFullscreen();
});
canvas.addEventListener("pointercancel", (event) => {
  if (diagnosticsHold?.pointerId === event.pointerId) cancelDiagnosticsHold();
  if (drag?.pointerId === event.pointerId) endDrag(true);
});
// Safety net: if the browser drops the capture without a pointerup, clear the
// drag so later presses aren't ignored. (After a normal pointerup, drag is
// already null and this does nothing.)
canvas.addEventListener("lostpointercapture", (event) => {
  if (diagnosticsHold?.pointerId === event.pointerId) cancelDiagnosticsHold();
  if (drag?.pointerId === event.pointerId) endDrag(true);
});

window.addEventListener("keydown", (event) => {
  const key = event.key.toLowerCase();
  // The layout diagnostics cover the board: Esc closes them and game keys do
  // nothing, but copying their text still works.
  if (isDiagnosticsOpen()) {
    if (key === "escape") {
      closeDiagnostics();
      event.preventDefault();
    }
    return;
  }
  // The LEAVE GAME? question is modal: Y or Enter leaves, N or Esc stays, so
  // pressing N twice keeps the game. Holding N doesn't answer it.
  // Other keys, and browser shortcuts, keep their usual meaning.
  if (leaveConfirm) {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const leave = key === "y" || key === "enter";
    if (!leave && key !== "n" && key !== "escape") return;
    if (!event.repeat) answerLeave(leave);
    event.preventDefault();
    return;
  }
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
  // The stats panel is modal: Esc backs out of a pending reset, then closes
  // it, and other game keys do nothing.
  if (statsOpen) {
    if (key === "escape") {
      if (resetConfirming) resetConfirming = false;
      else closeStats();
      event.preventDefault();
    }
    return;
  }
  if (key === "z" && (event.ctrlKey || event.metaKey)) {
    undo();
  } else if (event.ctrlKey || event.metaKey || event.altKey) {
    return;
  } else if (key === " " || key === "d") {
    // Like a tap, a draw key first just closes the notice.
    if (stuckNoticeShown(performance.now())) stuckDismissed = true;
    else if (session.finishedSeconds === null) draw();
  } else if (key === "u" || key === "backspace") {
    undo();
  } else if (key === "n") {
    if (!event.repeat) requestNewGame(null);
  } else if (key === "h") {
    showHint();
  } else if (key === "escape" && !moreShown(moreRow) && stuckNoticeShown(performance.now())) {
    stuckDismissed = true;
  } else if (key === "w" && stuckNoticeShown(performance.now())) {
    askWinnable();
  } else if (key === "w" && canAskStillWinnable()) {
    // MORE is where the answer shows.
    moreRow = openMore(moreRow);
    askStillWinnable();
  } else if (key === "r" && stuckNoticeShown(performance.now())) {
    startOver();
  } else if (key === "t" && (stuckNoticeShown(performance.now()) || positionCheck?.wayBack)) {
    if (positionCheck?.wayBack) moreRow = openMore(moreRow);
    askRewind();
  } else if (key === "b") {
    // Holding the key would rebuild a full background every repeat.
    if (!event.repeat) cycleScene();
  } else if (key === "m") {
    if (!event.repeat) pressMore();
  } else if (key === "escape" && moreShown(moreRow)) {
    moreRow = closeMore(moreRow);
  } else {
    return;
  }
  event.preventDefault();
});

window.addEventListener("hashchange", () => {
  const link = readDealLink(location.hash);
  if (link.kind === "invalid") {
    // Like a link to another deal, it takes over from whatever was open; the
    // URL goes back to this game's number while the player fixes it.
    history.replaceState(null, "", `#${session.seed}`);
    cancelDrag();
    leaveConfirm = null;
    openDealDialog(link.field, true);
    return;
  }
  const seed = link.kind === "deal" ? link.seed : null;
  // Back to this game's own number (the Back button, say) answers a link's
  // question with NO.
  if (seed === session.seed && leaveConfirm) answerLeave(false);
  else if (seed !== null && seed !== session.seed) requestNewGame(seed);
});

// ---------------------------------------------------------------------------
// Rendering

// ---------------------------------------------------------------------------
// Hint highlight: the cards to move get a gold outline and nudge toward
// where they go, which is outlined too. For a draw, the deck does.

const HINT_MS = 2600;
const HINT_NUDGE_MS = 700;
const HINT_FADE_MS = 300;

type FrameHint = {
  highlight: HintHighlight;
  source: Rect;
  target: Rect | null;
  nudge: { x: number; y: number };
  alpha: number;
};
let frameHint: FrameHint | null = null;

const cardRectAt = (x: number, y: number): Rect => ({ x, y, w: CARD_W, h: CARD_H });

const boundingRect = (rects: ReadonlyArray<Rect>): Rect | null => {
  if (rects.length === 0) return null;
  const left = Math.min(...rects.map((rect) => rect.x));
  const top = Math.min(...rects.map((rect) => rect.y));
  const right = Math.max(...rects.map((rect) => rect.x + rect.w));
  const bottom = Math.max(...rects.map((rect) => rect.y + rect.h));
  return { x: left, y: top, w: right - left, h: bottom - top };
};

const hintTargetRect = (target: HintTarget): Rect => {
  const topOf = (match: (placement: CardPlacement) => boolean): Rect | null => {
    const top = layout.cards.filter(match).at(-1);
    return top ? cardRectAt(top.x, top.y) : null;
  };
  switch (target.kind) {
    case "waste":
      return (
        topOf((placement) => placement.location.kind === "waste") ??
        cardRectAt(layout.waste.x, layout.waste.y)
      );
    case "foundation": {
      const slot = layout.foundations[target.foundationIndex] ?? layout.stock;
      return cardRectAt(slot.x, slot.y);
    }
    case "tableau": {
      const slot = layout.tableau[target.tableauIndex] ?? layout.stock;
      return (
        topOf(
          (placement) =>
            placement.location.kind === "tableau" &&
            placement.location.tableauIndex === target.tableauIndex,
        ) ?? cardRectAt(slot.x, slot.y)
      );
    }
  }
};

const computeFrameHint = (now: number): FrameHint | null => {
  const move = hint?.moves[hint.index];
  if (!hint || !move) return null;
  const age = now - hint.shownAt;
  if (age > HINT_MS) return null;
  const highlight = hintHighlight(move, board);
  const ids = new Set(highlight.sourceIds);
  const source =
    boundingRect(
      layout.cards
        .filter((placement) => ids.has(placement.id))
        .map((placement) => cardRectAt(placement.x, placement.y)),
    ) ?? layout.stock;
  const target = hintTargetRect(highlight.target);
  // Two quick bumps toward the target, then the outline carries on alone.
  const dx = target.x + target.w / 2 - (source.x + source.w / 2);
  const dy = target.y + target.h / 2 - (source.y + source.h / 2);
  const length = Math.hypot(dx, dy) || 1;
  const bump =
    age < HINT_NUDGE_MS ? Math.abs(Math.sin((Math.PI * age) / (HINT_NUDGE_MS / 2))) * 3 : 0;
  return {
    highlight,
    source,
    // A draw only needs the deck lit up; the waste is right next to it.
    target: highlight.fromStock ? null : target,
    nudge: { x: Math.round((dx / length) * bump), y: Math.round((dy / length) * bump) },
    alpha: Math.min(1, (HINT_MS - age) / HINT_FADE_MS) * (0.65 + 0.35 * Math.cos(age / 120)),
  };
};

const outlineRect = (rect: Rect, color: string): void => {
  ctx.fillStyle = color;
  ctx.fillRect(rect.x - 1, rect.y - 1, rect.w + 2, 1);
  ctx.fillRect(rect.x - 1, rect.y + rect.h, rect.w + 2, 1);
  ctx.fillRect(rect.x - 1, rect.y, 1, rect.h);
  ctx.fillRect(rect.x + rect.w, rect.y, 1, rect.h);
};

const drawHintOutlines = (shown: FrameHint): void => {
  ctx.globalAlpha = Math.max(0, shown.alpha);
  const { source, nudge } = shown;
  outlineRect({ ...source, x: source.x + nudge.x, y: source.y + nudge.y }, PALETTE.gold);
  if (shown.target) outlineRect(shown.target, PALETTE.goldDim);
  ctx.globalAlpha = 1;
};

// A run lifted off a squeezed column uncovers the card under it, which then
// shows its whole face rather than its compact corner (issue #60).
const exposedByDrag = (placement: CardPlacement): boolean =>
  uncoveredBy(placement, drag?.active ? drag.placements[0]?.location : undefined);

// The last card being dragged has nothing over it, even if its column ran on
// under MORE's row.
const lastInHand = ({ id }: CardPlacement): boolean =>
  isDragged(id) && drag?.placements.at(-1)?.id === id;

const drawCard = (placement: CardPlacement, now: number, floating: boolean): void => {
  const motion = motions.get(placement.id);
  if (!motion) return;
  const nudge =
    frameHint?.highlight.sourceIds.includes(placement.id) && !isDragged(placement.id)
      ? frameHint.nudge
      : null;
  const x = Math.round(motion.x) + shakeOffset(placement.id, now) + (nudge?.x ?? 0);
  const y = Math.round(motion.y) + (nudge?.y ?? 0);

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
  const face =
    placement.compact && !exposedByDrag(placement) && !lastInHand(placement)
      ? shape.readable
        ? sprites.bigCompactFace
        : sprites.compactFace
      : shape.readable
        ? sprites.bigFace
        : sprites.face;
  ctx.drawImage(faceUp ? face(placement.card) : sprites.back, left, y, width, CARD_H);
};

const drawSlots = (): void => {
  const stockLabel = board.stock.length === 0 && board.waste.length > 0 ? "O" : "empty";
  ctx.drawImage(sprites.slots[stockLabel], layout.stock.x, layout.stock.y);
  ctx.drawImage(sprites.slots.empty, layout.waste.x, layout.waste.y);
  // The A and K labels are drawn here rather than baked into the sprites,
  // because sprites are board resolution and text needs the buffer's.
  const scale = shape.readable ? 2 : 1;
  const labelSlot = (rect: Rect, label: string): void => {
    ctx.drawImage(sprites.slots.empty, rect.x, rect.y);
    const x = scale === 1 ? rect.x + 11 : rect.x + Math.round((CARD_W - textWidth(label, 2)) / 2);
    drawText(ctx, label, x, rect.y + (scale === 1 ? 15 : 13), PALETTE.slotDim, scale);
  };
  layout.foundations.forEach((rect) => labelSlot(rect, "A"));
  layout.tableau.forEach((rect) => labelSlot(rect, "K"));
};

const HUD_SHADE = "rgba(12, 9, 18, 0.55)";

// The counters keep their size unless a rare long value wouldn't fit.
const hudScale = (text: string): number => {
  const plan = hudPlan(shape);
  return fittingScale(text, plan.maxTextW, plan.scale);
};

const drawHudText = (text: string, spot: TextSpot, color: string): void => {
  const scale = hudScale(text);
  const x = spot.align === "left" ? spot.x : spot.x - textWidth(text, scale);
  // Text that dropped to the smaller size stays on its line's middle.
  const y = spot.y + (textHeight(hudPlan(shape).scale) - textHeight(scale)) / 2;
  drawText(ctx, text, x, Math.round(y), color, scale);
};

const drawHud = (now: number): void => {
  const plan = hudPlan(shape);
  ctx.fillStyle = HUD_SHADE;
  const { backdrop } = plan;
  ctx.fillRect(backdrop.x, backdrop.y, backdrop.w, backdrop.h);
  const deal = `#${session.seed}`;
  drawHudText(deal, plan.deal, PALETTE.textDim);
  // A dotted underline under the number hints that it can be tapped to edit.
  ctx.fillStyle = PALETTE.slot;
  const dealScale = hudScale(deal);
  // The number starts one glyph advance after the #. (The # is a wide glyph,
  // so its measured width would put the dots on a half pixel.)
  const numberX = plan.deal.x + GLYPH_ADVANCE * dealScale;
  const underlineY = plan.deal.y + dealUnderlineDy(dealScale);
  const dotW = dealScale === 1 ? 1 : 2;
  for (let x = numberX; x < plan.deal.x + textWidth(deal, dealScale); x += dotW * 2) {
    ctx.fillRect(x, underlineY, dotW, 1);
  }
  const showLabel = now < sceneLabelUntil;
  if (showLabel && !plan.sceneLabel.toast) {
    // Just after a background switch, its name briefly replaces the counters.
    const label = SCENE_LABELS[scene];
    drawText(ctx, label, Math.round((shape.w - textWidth(label)) / 2), 3, PALETTE.gold);
  } else {
    drawHudText(`MOVES ${session.moves}`, plan.moves, PALETTE.text);
    drawHudText(`SCORE ${currentScore()}`, plan.score, PALETTE.text);
  }
  drawHudText(formatTime(elapsedSeconds()), plan.time, PALETTE.text);
};

// Elsewhere the background's name shows as a toast at the top of the board,
// over the cards, so it's drawn after them.
const drawToast = (text: string, y: number, color: string, maxW = shape.w - 12): void => {
  const scale = fittingScale(text, maxW, hudPlan(shape).scale);
  const w = textWidth(text, scale);
  const x = Math.round((shape.w - w) / 2);
  ctx.fillStyle = PALETTE.outline;
  ctx.fillRect(x - 4, y - 3, w + 8, textHeight(scale) + 6);
  drawText(ctx, text, x, y, color, scale);
};

// Where toasts at the foot of a board on its side stop: above MORE's box.
const toastFoot = (): number =>
  shape.landscape && moreShown(moreRow) ? placedMorePanel().panel.y : shape.h;

// One box for all its lines: under the counters upright, and at the foot of a
// board on its side, where the top of the cards would be in the way.
const drawRewoundToast = (lines: ReadonlyArray<string>): void => {
  const { scale, backdrop } = hudPlan(shape);
  const lineH = textHeight(scale) + 3;
  const w = Math.max(...lines.map((line) => textWidth(line, scale)));
  const h = lines.length * lineH - 3;
  const top = shape.landscape ? Math.floor(toastFoot() - h - 8) : backdrop.h + 7;
  ctx.fillStyle = PALETTE.outline;
  ctx.fillRect(Math.round((shape.w - w) / 2) - 5, top - 4, w + 10, h + 8);
  lines.forEach((line, index) => {
    const color = index === 0 ? PALETTE.gold : PALETTE.text;
    drawText(ctx, line, centredTextX(line, scale), top + index * lineH, color, scale);
  });
};

const drawToasts = (now: number): void => {
  const plan = hudPlan(shape);
  if (now < sceneLabelUntil && plan.sceneLabel.toast) {
    drawToast(SCENE_LABELS[scene], plan.sceneLabel.y, PALETTE.gold);
  }
  if (rewoundToast && now < rewoundToast.until) drawRewoundToast(rewoundToast.lines);
  // At the foot of the board, clear of the counters and the buttons' column.
  if (now < installTipUntil) {
    // No wider than the tableau, so it stays clear of the side columns.
    const maxW = shape.landscape ? CARD_W * 7 : shape.w - 12;
    drawToast(INSTALL_TIP, toastFoot() - textHeight(plan.scale) - 6, PALETTE.text, maxW);
  }
};

const drawButton = (button: Button): void => {
  const { rect } = button;
  const scale = textScale(shape);
  ctx.fillStyle = PALETTE.outline;
  ctx.fillRect(rect.x, rect.y + 1, rect.w, rect.h);
  ctx.fillStyle = button.enabled ? PALETTE.back : PALETTE.slotDim;
  ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
  ctx.fillStyle = button.enabled ? PALETTE.backLight : PALETTE.slot;
  ctx.fillRect(rect.x, rect.y, rect.w, 1);
  const label = centredIn(rect, { w: textWidth(button.label, scale), h: textHeight(scale) });
  const color = button.enabled ? PALETTE.text : PALETTE.textDisabled;
  drawText(ctx, button.label, label.x, label.y, color, scale);
};

const drawBottomBar = (now: number): void => {
  if (!shape.landscape) {
    const top = barButtons(shape)[0]?.hit.y ?? shape.h;
    ctx.fillStyle = HUD_SHADE;
    ctx.fillRect(0, top, shape.w, shape.h - top);
  }
  if (moreShown(moreRow)) {
    const { panel } = placedMorePanel();
    if (shape.landscape) {
      ctx.fillStyle = PALETTE.outline;
      ctx.fillRect(panel.x - 1, panel.y - 1, panel.w + 2, panel.h + 2);
    }
    ctx.fillStyle = PALETTE.feltDark;
    ctx.fillRect(panel.x, panel.y, panel.w, panel.h);
    ctx.fillStyle = PALETTE.goldDim;
    ctx.fillRect(panel.x, panel.y, panel.w, 1);
  }
  bottomButtons().forEach((button) => {
    if (button.id === "still" && positionCheck?.verdict) {
      drawPositionAnswer(button.rect, positionCheck.verdict, now);
    } else if (button.id === "back") {
      ctx.globalAlpha = positionAnswerAlpha(now);
      if (rewindFailed()) drawLineIn(button.rect, NO_REWIND_LINE);
      else drawButton(button);
      ctx.globalAlpha = 1;
    } else {
      drawButton(button);
    }
  });
};

// The same fade as the notice's answer.
const positionAnswerAlpha = (now: number): number =>
  answerReveal(now - (positionCheck?.answeredAt ?? now), reducedMotion.matches).alpha;

const drawLineIn = (rect: Rect, line: string): void => {
  const scale = textScale(shape);
  const { x, y } = centredIn(rect, { w: textWidth(line, scale), h: textHeight(scale) });
  drawText(ctx, line, x, y, PALETTE.text, scale);
};

// The answer, where the button that asked was.
const drawPositionAnswer = (rect: Rect, verdict: SolveVerdict, now: number): void => {
  const scale = textScale(shape);
  const answer = winnableAnswer(verdict);
  const line = `${STILL_LABEL} ${answer}`;
  const { x, y } = centredIn(rect, { w: textWidth(line, scale), h: textHeight(scale) });
  const answerX = x + textWidth(line, scale) - textWidth(answer, scale);
  ctx.globalAlpha = positionAnswerAlpha(now);
  drawText(ctx, STILL_LABEL, x, y, PALETTE.textDim, scale);
  drawText(ctx, answer, answerX, y, PALETTE.text, scale);
  ctx.globalAlpha = 1;
};

const centredTextX = (text: string, scale: number): number =>
  Math.round((shape.w - textWidth(text, scale)) / 2);

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

const drawStuckNotice = (now: number): void => {
  const check = currentWinnableCheck();
  const reveal =
    check && check.answeredAt !== null
      ? answerReveal(now - check.answeredAt, reducedMotion.matches)
      : null;
  const placed = placeStuckPanel(shape, reveal?.open, rewindOffered());
  const PANEL = placed.panel;
  const scale = panelStyle(shape).scale;
  ctx.fillStyle = PALETTE.outline;
  ctx.fillRect(PANEL.x - 1, PANEL.y - 1, PANEL.w + 2, PANEL.h + 3);
  ctx.fillStyle = PALETTE.feltDark;
  ctx.fillRect(PANEL.x, PANEL.y, PANEL.w, PANEL.h);
  ctx.fillStyle = PALETTE.goldDim;
  ctx.fillRect(PANEL.x, PANEL.y, PANEL.w, 1);

  const title = "NO MOVES LEFT";
  drawText(ctx, title, centredTextX(title, scale), placed.titleY, PALETTE.gold, scale);
  stuckButtons()
    .filter((button) => button.id !== "stuckAnswer" && button.id !== "stuckRewind")
    .forEach(drawButton);
  if (check?.verdict && reveal) {
    const answer = winnableAnswer(check.verdict);
    ctx.globalAlpha = reveal.alpha;
    const line = answerLine(answer);
    const x = centredTextX(line, scale);
    const answerX = x + textWidth(line, scale) - textWidth(answer, scale);
    drawText(ctx, WINNABLE_LABEL, x, placed.answerY, PALETTE.textDim, scale);
    drawText(ctx, answer, answerX, placed.answerY, PALETTE.text, scale);
    if (rewindFailed()) {
      const y = centredIn(placed.rewind, { w: 0, h: textHeight(scale) }).y;
      drawText(ctx, NO_REWIND_LINE, centredTextX(NO_REWIND_LINE, scale), y, PALETTE.text, scale);
    } else if (rewindOffered()) {
      drawButton(rewindButton(placed.rewind));
    }
    ctx.globalAlpha = 1;
  }
};

// A dimmed board with a framed panel: a big title, centred lines, a button.
const drawPanel = (
  title: string,
  bob: number,
  lines: string[],
  buttons: Button[],
  PANEL: Rect,
): void => {
  const style = panelStyle(shape);
  ctx.fillStyle = "rgba(12, 9, 18, 0.5)";
  ctx.fillRect(0, 0, shape.w, shape.h);
  ctx.fillStyle = PALETTE.outline;
  ctx.fillRect(PANEL.x - 1, PANEL.y - 1, PANEL.w + 2, PANEL.h + 3);
  ctx.fillStyle = PALETTE.feltDark;
  ctx.fillRect(PANEL.x, PANEL.y, PANEL.w, PANEL.h);
  ctx.fillStyle = PALETTE.gold;
  ctx.fillRect(PANEL.x, PANEL.y, PANEL.w, 1);

  const titleY = PANEL.y + (shape.readable ? 8 : 10) + bob;
  drawText(
    ctx,
    title,
    centredTextX(title, style.titleScale),
    titleY,
    PALETTE.gold,
    style.titleScale,
  );
  lines.forEach((line, index) => {
    const scale = fittingScale(line, PANEL.w - 4, style.scale);
    const y = PANEL.y + style.linesTop + index * style.lineH;
    drawText(ctx, line, centredTextX(line, scale), y, PALETTE.text, scale);
  });
  buttons.forEach(drawButton);
};

const bestTime = (): string =>
  stats.bestSeconds === null ? "--:--" : formatTime(stats.bestSeconds);
const bestScore = (): string => (stats.bestScore === null ? "--" : String(stats.bestScore));

const drawWinPanel = (now: number): void => {
  drawPanel("YOU WIN!", Math.round(Math.sin(now / 300)), winLines(), [againButton()], winPanel());
};

const drawStatsPanel = (): void => {
  const lines = resetConfirming ? resetLines() : statsLines();
  drawPanel(resetConfirming ? "RESET?" : "STATS", 0, lines, statsButtons(), statsPanel());
};

// A link with full-width or percent-encoded digits can still hold a valid
// number; that one isn't "no such deal".
const dealTitle = (): string =>
  dealLinkInvalid && parseDealNumber(dealInput.value) === null ? "NO SUCH DEAL" : "NEW DEAL";

const drawDealDialog = (now: number): void => {
  const placed = placeDealPanel(shape, MAX_FIELD_DIGITS);
  drawPanel(dealTitle(), 0, [], dealDialogButtons(), placed.panel);
  const scale = panelStyle(shape).scale;
  const field = placed.field;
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
  const width = textWidth(text, scale);
  const textX = x + Math.round((field.w - width) / 2);
  const textY = field.y + placed.textDy;
  // The selection and caret reach a pixel above and below the digits.
  const markH = Math.ceil(textHeight(scale)) + 2;
  // Mirror the hidden input's selection, since typing replaces it.
  const selStart = dealInput.selectionStart ?? text.length;
  const selEnd = dealInput.selectionEnd ?? text.length;
  const hasSelection = selEnd > selStart;
  if (hasSelection) {
    const from = textX + (selStart > 0 ? textWidth(text.slice(0, selStart), scale) + scale : 0);
    const to = textX + textWidth(text.slice(0, selEnd), scale);
    ctx.fillStyle = PALETTE.back;
    ctx.fillRect(from - 1, textY - 1, to - from + 2, markH);
  }
  drawText(ctx, text, textX, textY, valid ? PALETTE.text : PALETTE.textDim, scale);
  // A blinking caret, where the input's own (invisible) caret is.
  const focused = document.activeElement === dealInput;
  if (focused && !hasSelection && Math.floor(now / 500) % 2 === 0) {
    const before = text.slice(0, selEnd);
    ctx.fillStyle = PALETTE.gold;
    // Between glyphs it takes the spacing column; at either end it keeps a
    // pixel clear of the digits.
    const nudge = (before.length === 0 ? -1 : before.length === text.length ? 1 : 0) * scale;
    ctx.fillRect(textX + textWidth(before, scale) + nudge, textY - 1, scale, markH);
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
  trackStuckNotice(now);
  trackWinPanel(now);
  trackMoreRow(now);
  frameHint = computeFrameHint(now);
  // Time of day goes stale each minute; rebuild it when the clock moves on,
  // or if the system clock is set back past the minute it was drawn for.
  const expiresAt = background.expiresAt;
  if (expiresAt !== null && (Date.now() >= expiresAt || Date.now() < expiresAt - 60000)) {
    background = buildBackground(scene, shape.w, shape.h);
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
  // Cards in hand pass over MORE's row, not behind it, so they wait for it.
  const overRow = moreShown(moreRow) ? floating.filter(({ id }) => isDragged(id)) : [];
  for (const placement of floating) {
    if (!overRow.includes(placement)) drawCard(placement, now, true);
  }
  if (frameHint) drawHintOutlines(frameHint);

  // These two leave the bar in use, so it's drawn over them: UNDO stays lit,
  // and MORE's row, if the player opens it there, goes on top where they
  // overlap, as taps on it count first.
  if (winPanelShown()) {
    if (!leaveConfirm && !dealDialogOpen && !statsOpen) drawWinPanel(now);
  } else if (stuckNoticeShown(now)) {
    ctx.fillStyle = "rgba(12, 9, 18, 0.3)";
    ctx.fillRect(0, 0, shape.w, shape.h);
    drawStuckNotice(now);
  }
  drawBottomBar(now);
  overRow.forEach((placement) => drawCard(placement, now, true));
  if (leaveConfirm) {
    drawPanel("LEAVE GAME?", 0, leaveLines(leaveConfirm.seed), leaveButtons(), leavePanel());
  } else if (dealDialogOpen) {
    drawDealDialog(now);
  } else if (statsOpen) {
    drawStatsPanel();
  }
  drawToasts(now);
};

// ---------------------------------------------------------------------------
// Main loop

let lastFrame = performance.now();

const tick = (now: number): void => {
  const dt = Math.min(64, now - lastFrame);
  lastFrame = now;
  // Frames run only while the page is shown, so this catches a pause that no
  // show event ended.
  if (clockPausedAt !== null) resumeClock();

  autoPlayStep(now);
  winnableSlice(now);
  positionSlice(now);
  rewindSlice(now);

  updateMotions(now, dt);
  updateParticles(dt);
  frameRecorder.begin();
  render(now);
  // A frame that draws what is already on screen is skipped, so a still board
  // costs next to nothing.
  if (!frameRecorder.matchesShown) {
    frameRecorder.replay(bufferCtx);
    presentBuffer();
  }
  requestAnimationFrame(tick);
};

// Fit again on every event that says the viewport or the safe-area insets may
// have changed, and again a frame and half a second after it: WebKit can
// update the insets after the event that announced the change. An installed
// iOS app's viewport and insets can also settle after launch, or on coming
// back from the background, with no event at all (issue #39), hence the watch
// on the probe's box (its padding is the insets) and the timers. Fits that
// change nothing don't touch the frame or canvas.
const refit = (trigger: string): void => {
  fitToWindow(trigger);
  requestAnimationFrame(() => fitToWindow(`${trigger} +frame`));
  window.setTimeout(() => fitToWindow(`${trigger} +500ms`), 500);
};
window.addEventListener("resize", () => refit("resize"));
window.addEventListener("orientationchange", () => refit("orientation"));
window.visualViewport?.addEventListener("resize", () => refit("visual resize"));
window.addEventListener("pageshow", () => {
  frameRecorder.invalidate();
  refit("pageshow");
});
// Two observers: the probe's content box changes with the insets alone, and
// its border box with the viewport, even when the top inset changes by the
// same amount (starting below the status bar or drawing under it moves both
// by the status bar's height, leaving the content box as it was).
for (const box of ["border-box", "content-box"] as const) {
  new ResizeObserver(() => fitToWindow(`probe ${box}`)).observe(probe, { box });
}
fitToWindow("start");
for (const delay of [100, 500, 1500, 4000])
  window.setTimeout(() => fitToWindow(`start +${delay}ms`), delay);
if (resumed) {
  // Cards appear in place; finish any auto-play the refresh interrupted.
  if (resumeAutoPlay && session.finishedSeconds === null) startAutoPlay(AUTO_START_MS);
} else {
  if (leftSession) logGameLeft(leftSession);
  dealAnimation();
  startDealAutoPlay();
  saveGame();
}
// A canvas the browser dropped (to free GPU memory, say) comes back blank,
// with its context reset to defaults: set it up again and redraw, even though
// the frame has not changed. Either canvas can be dropped on its own.
const restoreCanvases = (): void => {
  sizeBuffer(shape.w, shape.h);
  screenCtx.imageSmoothingEnabled = false;
  frameRecorder.invalidate();
};
canvas.addEventListener("contextrestored", restoreCanvases);
buffer.addEventListener("contextrestored", restoreCanvases);
// The play clock runs only while the game is on screen (issue #82): it stops
// when the page is hidden, frozen or put in the back/forward cache, and
// carries on from there when the game is seen again. Each stop also saves,
// so the clock is right if the page is then closed.
const pauseClock = (): void => {
  clockPausedAt ??= performance.now();
  saveGame();
};
const resumeClock = (): void => {
  if (clockPausedAt === null || document.visibilityState !== "visible") return;
  session.startedAt = resumedStart(session.startedAt, clockPausedAt, performance.now());
  clockPausedAt = null;
};
window.addEventListener("pagehide", pauseClock);
window.addEventListener("pageshow", resumeClock);
document.addEventListener("freeze", pauseClock);
document.addEventListener("resume", resumeClock);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") {
    pauseClock();
  } else {
    resumeClock();
    // A browser may drop a background page's canvas without telling it.
    frameRecorder.invalidate();
    refit("visible");
  }
});
// Another tab playing its own game changes the shared stats (issue #84):
// show its numbers here too. The event fires only in the other tabs.
window.addEventListener("storage", () => {
  void store.loadStats().then((next) => {
    stats = next;
  });
});
requestAnimationFrame(tick);
registerServiceWorker();

// Dev-only read hook for browser-driven tests; stripped from production builds.
if (import.meta.env.DEV) {
  (window as unknown as { __solitaire: unknown }).__solitaire = {
    board: () => board,
    moves: () => session.moves,
    // The seconds on the clock, as the HUD shows them.
    elapsedSeconds: () => elapsedSeconds(),
    score: () => ({ ...session.game.score, shown: currentScore() }),
    // Play time in milliseconds (null before the first move), and whether the
    // clock is paused because the game is out of sight.
    clock: () => ({
      ms: playedMs(session.startedAt, clockPausedAt, performance.now()),
      paused: clockPausedAt !== null,
    }),
    hint: () => (hint ? { moves: hint.moves, index: hint.index } : null),
    stuck: () => session.stuck,
    stuckNotice: () => stuckNoticeShown(performance.now()),
    // Whether the game is won, whether any card is still moving, and whether
    // the YOU WIN! panel is up (it waits for the cards to land; issue #85).
    won: () => session.finishedSeconds !== null,
    cardsMoving: () => !cardsAtRest(performance.now()),
    winPanel: () => winPanelShown(),
    // MORE's row: whether it is open and showing, where it is in board pixels,
    // and where the cards are.
    more: () => ({ ...moreRow, shown: moreShown(moreRow), panel: placedMorePanel().panel }),
    cards: () => layout.cards,
    winnable: () => {
      const check = currentWinnableCheck();
      return check ? (check.verdict ?? "thinking") : null;
    },
    stillWinnable: () =>
      positionCheck && {
        verdict: positionCheck.verdict ?? "thinking",
        searchedMs: positionCheck.searchedMs,
        wayBack: positionCheck.wayBack,
      },
    // The search behind REWIND, and what it says after going back.
    rewind: () =>
      rewindCheck && {
        result: rewindCheck.result,
        searchedMs: rewindCheck.searchedMs,
        asked: rewindCheck.askedAt !== null,
      },
    rewound: () => (rewoundToast ? rewoundToast.lines : null),
    // Plays a core move as if the player had made it, so browser tests can
    // reach a given position quickly.
    play: (move: Move): boolean => {
      if (move.kind === "draw") {
        const before = session.moves;
        draw();
        return session.moves !== before;
      }
      cancelDrag();
      if (!playMove(session.game, move)) return false;
      afterPlayerMove();
      return true;
    },
    usefulMoves: () => session.game.usefulMoves(),
    // Draws a given position, such as the longest column Klondike can build,
    // which no quick run of moves reaches (issue #60). It's only a picture:
    // the game underneath is unchanged, and the next move or deal replaces it.
    // Taps and drags on it act on that game, so they may do nothing or
    // something unrelated.
    showBoard: (view: BoardView): void => {
      cancelDrag();
      board = view;
      relayout();
    },
    // Stands in for an iPhone in a desktop browser: forces the safe-area
    // insets, the installed state and iOS detection, then fits again. {}
    // goes back to the real readings.
    simulateViewport: (overrides: ViewportOverrides): void => {
      viewportOverrides = overrides;
      fitToWindow("simulated");
    },
    layout: (): LayoutState => fitToWindow("dev hook"),
    shape: (): BoardShape => shape,
    // Where each active button and the deal number are, in client pixels, so
    // browser tests can tap them for real.
    controls: (): { id: string; x: number; y: number }[] => {
      const rect = canvas.getBoundingClientRect();
      const toClient = (r: Rect, id: string): { id: string; x: number; y: number } => ({
        id,
        x: rect.left + ((r.x + r.w / 2) / shape.w) * rect.width,
        y: rect.top + ((r.y + r.h / 2) / shape.h) * rect.height,
      });
      return [
        ...activeButtons().map((button) => toClient(button.rect, button.id)),
        toClient(dealLabelRect(), "deal"),
      ];
    },
    openDiagnostics: (): void => openDiagnostics(diagnosticsState, frame),
  };
}

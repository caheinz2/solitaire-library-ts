import { handleCommand } from "./commands.js";
import { moveCursor, normalizeCursor } from "./cursor.js";
import { createBoardView } from "./board-from-game.js";
import { renderBoard } from "./render-board.js";
import type {
  AppState,
  BoardView,
  Command,
  Direction,
  PlayableGame,
  RenderSink,
} from "./types/index.js";

const initialState: AppState = {
  cursor: { kind: "stock" },
  selection: null,
  status: "",
};

const directionKeys: Readonly<Record<string, Direction>> = {
  up: "up",
  down: "down",
  left: "left",
  right: "right",
  k: "up",
  j: "down",
  h: "left",
  l: "right",
};

const commandKeys: Readonly<Record<string, Command>> = {
  return: "enter",
  enter: "enter",
  escape: "escape",
  space: "draw",
  d: "draw",
  u: "undo",
  f: "foundation",
};

const HELP = [
  "Arrows/hjkl move | Enter select, then move | Esc clear selection",
  "Space draw | f send to foundation | u undo | n new game | q quit",
].join("\n");

export type AppOptions = Readonly<{
  color?: boolean;
  newGame?: () => PlayableGame;
}>;

export class SolitaireCliApp {
  private state: AppState = initialState;

  public constructor(
    private game: PlayableGame,
    private readonly sink: RenderSink,
    private readonly options: AppOptions = {},
  ) {}

  public start(): void {
    this.render();
  }

  public handleKey(keyName: string): void {
    if (keyName === "q") {
      this.sink.exit();
      return;
    }

    if (keyName === "n") {
      this.applyNewGame();
      return;
    }

    const command = commandKeys[keyName];

    if (command) {
      this.applyCommand(command);
      return;
    }

    this.applyMoveCursorCommand(keyName);
  }

  private applyNewGame(): void {
    if (!this.options.newGame) {
      return;
    }

    this.game = this.options.newGame();
    this.state = { ...initialState, status: "New game dealt." };
    this.render();
  }

  private applyCommand(command: Command): void {
    const nextState = handleCommand(
      command,
      this.state,
      this.boardView,
      this.game,
    );

    this.state = {
      ...nextState,
      cursor: normalizeCursor(nextState.cursor, this.boardView),
    };
    this.render();
  }

  private applyMoveCursorCommand(keyName: string): void {
    const direction = directionKeys[keyName];
    if (!direction) {
      return;
    }

    this.state = {
      ...this.state,
      cursor: moveCursor(this.state.cursor, direction, this.boardView),
    };

    this.render();
  }

  private render(): void {
    const board = renderBoard(this.boardView, {
      cursor: this.state.cursor,
      selection: this.state.selection,
      color: this.options.color ?? false,
    });
    const status = this.game.isWon
      ? "You won! Press n for a new game."
      : this.state.status;
    const footer = status ? `\n\n${status}\n${HELP}` : `\n\n\n${HELP}`;

    this.sink.render(`${board}${footer}`);
  }

  private get boardView(): BoardView {
    return createBoardView(this.game);
  }
}

import { type BoardCursor } from "./board.js";
import { type Selection } from "./interaction.js";

export type RenderSink = {
  render(output: string): void;
  exit(): void;
};

export type AppState = Readonly<{
  cursor: BoardCursor;
  selection: Selection | null;
  status: string;
}>;

#!/usr/bin/env node
import { emitKeypressEvents, type Key } from "node:readline";
import { Game } from "@caheinz2/solitaire-core";
import { SolitaireCliApp } from "./app.js";

const clearScreen = "\x1b[2J\x1b[H";
const hideCursor = "\x1b[?25l";
const showCursor = "\x1b[?25h";

const restoreTerminal = (): void => {
  if (process.stdin.isTTY) {
    process.stdin.setRawMode(false);
  }

  process.stdout.write(`${showCursor}\n`);
};

const app = new SolitaireCliApp(
  Game.create(),
  {
    render(output) {
      process.stdout.write(`${clearScreen}${hideCursor}${output}\n`);
    },
    exit() {
      restoreTerminal();
      process.exit(0);
    },
  },
  {
    color: process.stdout.isTTY && !process.env.NO_COLOR,
    newGame: () => Game.create(),
  },
);

emitKeypressEvents(process.stdin);

if (process.stdin.isTTY) {
  process.stdin.setRawMode(true);
}

// Node types keypress listeners as any, so spell out what readline passes.
process.stdin.on("keypress", (_input: string | undefined, key: Key | undefined) => {
  if (key?.ctrl && key.name === "c") {
    restoreTerminal();
    process.exit(0);
  }

  app.handleKey(key?.name ?? "");
});

app.start();

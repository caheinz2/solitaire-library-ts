# solitaire-workspace

Klondike Solitaire (draw-3) as a TypeScript library, with a terminal app built
on top of it.

## Packages

- `core/` - `@caheinz2/solitaire-core`, the rules engine (no dependencies)
- `cli/` - private terminal app

## Scripts

- `npm test` - run all workspace tests
- `npm run build` - build all workspaces (core first)
- `npm run cli` - build and play in the terminal
- `npm run test:core` / `test:cli` - test a single workspace

## Core API

```ts
import { Game } from "@caheinz2/solitaire-core";

const game = Game.create();          // optional { rng } for deterministic deals
game.draw();                         // draw 3 (recycles waste when stock is empty)
game.moveWasteToTableau(2);          // every move returns true if applied,
game.moveTableauToFoundation(0, 1);  // false if illegal (state unchanged)
game.moveTableauToTableau(3, 5, 2);  // move a 2-card run
game.undo();                         // revert the last applied move
game.canUndo; game.isWon;
game.stock; game.waste; game.foundations; game.tableau; // defensive copies
```

## Playing in the terminal

`npm run cli`

| Key | Action |
| --- | --- |
| Arrows / `hjkl` | move the cursor |
| Enter | draw (on stock), select a card, or move the selection to the cursor |
| Space / `d` | draw |
| `f` | send the selected card (or the card under the cursor) to a foundation |
| `u` | undo |
| Esc | clear selection |
| `n` | new game |
| `q` | quit |

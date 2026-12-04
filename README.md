# solitaire-workspace

Klondike Solitaire (draw-3) as a TypeScript library, with a terminal app and a
lofi pixel-art web app built on top of it.

## Packages

- `core/` - `@caheinz2/solitaire-core`, the rules engine (no dependencies)
- `cli/` - private terminal app
- `web/` - private browser app (Vite + canvas); runs the library client-side

## Scripts

- `npm test` - run all workspace tests
- `npm run build` - build all workspaces (core first)
- `npm run cli` - build and play in the terminal
- `npm run web` - build core and start the web dev server (`--host`, port 5173)
- `npm run build:web` - static build of the web app into `web/dist/`
- `npm run test:core` / `test:cli` / `test:web` - test a single workspace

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

## Playing in the browser

`npm run web`, then open the printed URL. The board is a low-res canvas scaled
up with nearest-neighbour filtering; all game rules come from `core`.

The dev and preview servers accept `localhost` and IP addresses. To open them
by hostname from another device, list the names in an untracked
`web/.env.local`, for example `DEV_ALLOWED_HOSTS=myhost,myhost.local`, or set
that variable in the environment. Names are comma-separated, and a leading dot
(`.example.net`) allows subdomains.

- **Tap** a card to play it to the best spot (foundation first, then the best
  tableau pile)
- **Drag** a card or a face-up run to place it exactly
- **Tap the stock** to draw three
- **Auto-play**: after every move, any card that can go to a foundation slides
  there by itself, one at a time, which also finishes the game for you
- **UNDO** / `U` / `Ctrl+Z` takes back your last move together with the cards it
  sent up; **NEW** / `N`; draw with `Space` or `D`
- A card you pull down from a foundation stays put until it is covered or moved
- **SCORE** uses classic Windows "Standard" scoring: waste → tableau +5, any
  card → foundation +10, turning a tableau card over +5, foundation → tableau
  −15, recycling the stock −20 from the fourth pass on, −2 every 10 seconds,
  and a win bonus of 700,000 ÷ seconds (for wins of 30 s or more). Undo takes
  the points back too
- Each deal has a number in the URL hash (`#4821`) so you can replay it
- The game in progress (with its undo history) and your stats are saved in the
  browser, so a refresh picks up where you left off; **STATS** shows games
  played, won, win rate, best time and best score. Storage sits behind a small `GameStore`
  interface (`web/src/storage/`), so a server-side store can be added later (two open tabs
  share one save, so the last one to move wins)

`npm run build:web` produces a fully static `web/dist/` that can be served from
any file host.

### Docker / Portainer

The repo's `Dockerfile` builds the site and serves it with nginx; `compose.yaml`
runs it as the `solitaire` stack on port 4173.

```sh
docker compose up -d --build   # first run, and after pulling changes
docker image prune -f          # now and then: drops the replaced old images
```

Portainer lists the running stack and can start, stop, restart and show logs
for it. Updates go through the command above, not Portainer's redeploy: the
image is built locally from this repo, and a Portainer redeploy only pulls
published images, so it would keep serving the old build.

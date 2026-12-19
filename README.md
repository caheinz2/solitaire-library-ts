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
- `npm run lint` / `lint:fix` - ESLint (type-aware) over all workspaces; builds core first
- `npm run typecheck` - type-check src and tests of every workspace (Jest doesn't); builds core first
- `npm run format` / `format:check` - format the repo with Prettier, or only check it

`npm install` sets up a pre-commit hook (husky) that runs `typecheck`, lints
the staged files and checks their formatting. Bypass it in an emergency with
`git commit --no-verify`.

## Core API

<!-- Hand-aligned comments; keep Prettier out. -->
<!-- prettier-ignore -->
```ts
import { Game } from "@caheinz2/solitaire-core";

const game = Game.create();          // optional { rng } for deterministic deals
game.draw();                         // draw 3 (recycles waste when stock is empty)
game.moveWasteToTableau(2);          // every move returns true if applied,
game.moveTableauToFoundation(0, 1);  // false if illegal (state unchanged)
game.moveTableauToTableau(3, 5, 2);  // move a 2-card run
game.undo();                         // revert the last applied move
game.canUndo; game.isWon;
game.usefulMoves();                  // legal moves that make progress, best first
game.isStuck;                        // true when none are left, even after cycling the deck
game.solve();                        // "winnable" | "unwinnable" | "unknown" (node budget)
game.createSolver().step(1000);      // the same search in slices; null until it has a verdict
game.stock; game.waste; game.foundations; game.tableau; // defensive copies
```

## Playing in the terminal

`npm run cli`

| Key             | Action                                                                |
| --------------- | --------------------------------------------------------------------- |
| Arrows / `hjkl` | move the cursor                                                       |
| Enter           | draw (on stock), select a card, or move the selection to the cursor   |
| Space / `d`     | draw                                                                  |
| `f`             | send the selected card (or the card under the cursor) to a foundation |
| `u`             | undo                                                                  |
| Esc             | clear selection                                                       |
| `n`             | new game                                                              |
| `q`             | quit                                                                  |

## Playing in the browser

`npm run web`, then open the printed URL. The board is a low-res canvas scaled
up with nearest-neighbour filtering; all game rules come from `core`.

The dev and preview servers accept `localhost` and IP addresses. To open them
by hostname from another device, list the names in an untracked
`web/.env.local`, for example `DEV_ALLOWED_HOSTS=myhost,myhost.local`, or set
that variable in the environment. Names are comma-separated, and a leading dot
(`.example.net`) allows subdomains.

- **Tap** a card to play it to the best spot: the foundation first if it is
  safe to send up (see auto-play below), otherwise the best tableau pile first
  and the foundation only if no pile takes it. HINT likewise lists sending an
  unsafe card up after its other useful moves
- **Drag** a card or a face-up run to place it exactly
- **Tap the stock** to draw three
- **Auto-play**: after every move, cards that are safe to send up slide to the
  foundations by themselves, one at a time: aces and twos always, and any
  other card once both opposite-colour cards one rank lower are up (so nothing
  could still need it). Tap or drag any other card up yourself. Once the stock
  and waste are empty and every card is face up, this finishes the game for you
- **UNDO** / `U` / `Ctrl+Z` takes back your last move together with the cards it
  sent up; **NEW** / `N`; draw with `Space` or `D`
- A card you pull down from a foundation stays put until it is covered or moved
- **HINT** / `H` highlights a useful move; press again for the next one
- When no useful move is left, a **NO MOVES LEFT** notice offers UNDO or NEW
  (tap elsewhere or press `Esc` to keep looking)
- **WINNABLE?** / `W` on that notice says whether the deal, as first dealt,
  could have been won: YES, NO or COULDN'T TELL. The answer never shows unless
  you ask. Every random deal (1–99999) was solved ahead of time, so it's a
  lookup; other deal numbers are searched on the spot, within a budget
- **SCORE** uses classic Windows "Standard" scoring: waste → tableau +5, any
  card → foundation +10, turning a tableau card over +5, foundation → tableau
  −15, recycling the stock −20 from the fourth pass on, −2 every 10 seconds,
  and a win bonus of 700,000 ÷ seconds (for wins of 30 s or more). Undo takes
  the points back too
- The **picture button** cycles the backgrounds. The last one, **BIG CARDS**, is
  the easy-to-read board: plain high-contrast cards showing just a big rank and
  suit, double-size text and a plain background
- **On its side** the board switches to a landscape layout (foundations on the
  left, stock and waste on the right, the tableau using the full height), so the
  cards are at least as big as upright. In an Android browser a tap there goes
  full screen; on an iPhone, _Add to Home Screen_ gives the same without
  Safari's bars
- Each deal has a number in the URL hash (`#4821`) so you can replay it
- The game in progress (with its undo history) and your stats are saved in the
  browser, so a refresh picks up where you left off; **STATS** shows games
  played, won, win rate, best time and best score. Storage sits behind a small `GameStore`
  interface (`web/src/storage/`), so a server-side store can be added later (two open tabs
  share one save, so the last one to move wins)

`npm run build:web` produces a fully static `web/dist/` that can be served from
any file host.

### Pre-solved deals

`web/public/winnable-deals.bin` says for each of the 99,999 random deals whether
it can be won, can't be, or couldn't be settled, at two bits per deal (the
format is in `web/src/presolved.ts`). It is made by `npm run presolve` in
`web/`, a batch job that uses every core, takes hours, and can be stopped and run
again to carry on (Node 22.18 or later). Every win it records has been replayed through the real game.

If the shuffle, the deal or the rules change, the stored answers no longer
apply and a test fails. Delete `web/presolve/progress.log` (if there is one),
run the job again and commit the new file.

### Install on a phone / play offline

The web app is a PWA: it has a manifest, home-screen icons and a service worker
that caches the whole build, so once it is loaded it also plays with no
connection.

- Open the live site over **HTTPS** and use _Add to Home Screen_ (iOS Safari:
  Share menu; Android Chrome: menu / install prompt).
- Open the installed app once while online before relying on it offline: iOS
  gives home-screen apps their own storage, separate from Safari's.
- Browsers only allow service workers over HTTPS (or on `localhost`), so a plain
  **HTTP** address still works as a normal website, but it won't install as a
  standalone app or work offline (at most a home-screen bookmark).
- **Updates:** each build writes a new `sw.js` with its file list and a content
  hash (`web/vite.config.ts` fills in the `web/src/sw.js` template). The app
  checks for it on launch and when it comes back to the foreground, downloads
  the new build in the background, and switches to it at the **next launch or
  the next NEW**. It never reloads in the middle of a game. nginx serves `sw.js`
  and the manifest with `Cache-Control: no-cache` so a deploy is seen at once.
- The service worker is only registered in production builds (`npm run web`
  doesn't use it). Icons are generated by `node web/scripts/make-icons.mjs`.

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

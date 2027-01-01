# solitaire-workspace

Klondike Solitaire (draw-3) as a TypeScript library, with a terminal app and a
lofi pixel-art web app built on top of it.

## Packages

- `core/` - `@caheinz2/solitaire-core`, the rules engine (no dependencies)
- `cli/` - private terminal app
- `web/` - private browser app (Vite + canvas); runs the library client-side
- `server/` - private usage log endpoint for the web app (Node, no dependencies)

## Scripts

- `npm test` - run all workspace tests
- `npm run build` - build all workspaces (core first)
- `npm run cli` - build and play in the terminal
- `npm run web` - build core and start the web dev server (`--host`, port 5173)
- `npm run build:web` - static build of the web app into `web/dist/`
- `npm run test:core` / `test:cli` / `test:web` / `test:server` - test a single workspace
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
game.isStuck;                        // true when no chain of moves leads to any progress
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
  sent up; draw with `Space` or `D`
- A card you pull down from a foundation stays put until it is covered or moved
- **HINT** / `H` highlights a useful move; press again for the next one
- **MORE** / `M` opens more buttons: **STILL WINNABLE?** / `W`, **NEW** / `N`,
  **STATS**, and **BACKGROUND** / `B`. They stay open while you play, until you
  press **LESS** / `M` (or `Esc`): long columns tighten up to stay clear of them,
  and they step aside while NO MOVES LEFT or YOU WIN! is up
- **STILL WINNABLE?** says whether the game can still be won from where it is
  now: YES, NO or UNSURE. It only looks when you ask, and the answer goes as
  soon as the position changes. After a NO, **BACK TO WINNABLE** / `T` shows up
  under it, unless the deal itself can't be won
- When no useful move is left, a **NO MOVES LEFT** notice offers RESTART or NEW,
  with UNDO still on the bar (tap elsewhere or press `Esc` to keep looking)
- **RESTART** / `R` on that notice puts the cards back to the original
  deal in the same game: the clock, score and move count carry on, and nothing
  is recorded in the stats
- **WINNABLE?** / `W` on that notice says whether the deal, as first dealt,
  could have been won: YES, NO or UNSURE. The answer never shows unless you
  ask. Every random deal (1–99999) was solved ahead of time, so it's a lookup;
  other deal numbers are searched on the spot, within a budget
- **BACK TO WINNABLE** / `T` shows up there under a YES or UNSURE. It takes back moves, as that
  many presses of UNDO would, to the latest point in your own game that could
  still be won, and says how many that was. If it can't be sure of the exact
  point it goes to the latest one it can prove, and says a later one might work
  too. If it can't prove any, it says so and leaves the board alone
- **SCORE** uses classic Windows "Standard" scoring: waste → tableau +5, any
  card → foundation +10, turning a tableau card over +5, foundation → tableau
  −15, recycling the stock −20 from the fourth pass on, −2 every 10 seconds,
  and a win bonus of 700,000 ÷ seconds (for wins of 30 s or more). Undo takes
  the points back too
- **BACKGROUND** cycles the backgrounds. The last one, **BIG CARDS**, is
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
any file host. The usage log below is optional: without it the game plays the same.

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

The repo's `Dockerfile` builds the site, served by nginx, and the usage log
server behind it; `compose.yaml` runs both as the `solitaire` stack on port 4173.

```sh
docker compose up -d --build   # first run, and after pulling changes
docker image prune -f          # now and then: drops the replaced old images
```

Portainer lists the running stack and can start, stop, restart and show logs
for it. Updates go through the command above, not Portainer's redeploy: the
image is built locally from this repo, and a Portainer redeploy only pulls
published images, so it would keep serving the old build.

### Usage log

The web app tells its own server when a game is played, for one reason: to know
whether people use it. There are no accounts, ads, third-party analytics or
tracking, and nothing is sold or shared.

Each game sends two events at most (the same game open in two tabs can end
twice; the summary counts it once):

- **start**, at the first move
- **outcome**, when the game is over: `won`, or on leaving it for another deal
  `stuck` (no useful moves were left) or `abandoned`. RESTART carries on the
  same game, and so does closing the page, since the save resumes it. A game
  nobody comes back to therefore has a start and no outcome

| Field              | Events  | What it is                                                |
| ------------------ | ------- | --------------------------------------------------------- |
| `time`             | both    | when the server got the event (UTC)                       |
| `ip`               | both    | the client's IP address                                   |
| `event`            | both    | `start` or `outcome`                                      |
| `game`             | both    | random id that pairs a game's two events, new every game  |
| `seed`             | both    | the deal number                                           |
| `build`            | both    | which build of the app (the fingerprint in its file name) |
| `result`           | outcome | `won`, `stuck` or `abandoned`                             |
| `moves`, `seconds` | outcome | the move count and play time the game showed              |

Events are sent in the background and never retried, so playing offline or with
the server down logs nothing and changes nothing in the game.

The server appends one JSON object per line to `usage.jsonl` on the `usage-log`
Docker volume, which rebuilds and redeploys leave alone (`docker compose down -v`
deletes it). A file is rotated at 10 MB and nine old ones are kept. Requests
that don't match the fields above exactly are rejected, and each address may
send 30 events a minute (600 for everyone together).

```sh
docker compose exec api node dist/summarise.js   # games per day, win rate, repeated deals
docker compose exec api tail /data/usage.jsonl   # the raw log
```

**Behind a reverse proxy**, the client's address comes from `X-Forwarded-For`,
which is only believed from the proxies in `TRUSTED_PROXIES` (comma-separated
addresses or CIDR ranges, in the environment or an untracked `.env` next to
`compose.yaml`; empty trusts none). The default, `172.16.0.0/12`, covers a proxy
on the Docker host itself. For one on another machine, set that machine's address
and keep the default range if you need both. If every event shows the proxy's
address, it isn't in the list. Docker can make some direct connections (IPv6 ones,
say) look like they come from its own network too, so with the default range those
clients could claim another address.

To try it in development, run `npm --workspace @caheinz2/solitaire-server run start`
and set `DEV_API_URL=http://127.0.0.1:8787` in `web/.env.local`. The log then goes
to `server/data/`.

# AGENTS.md

Static Pac-Man MVP: plain HTML/CSS/JS canvas game. There is **no** `package.json`, build step, test suite, linter, or formatter — do not invent or add tooling unless the task explicitly needs it.

## Run and verify

- Open `index.html` directly in a browser, or serve the repo root with `python3 -m http.server`.
- Verification is manual: load the page, check the console, and play. There are no automated checks.

## Load order and globals

- `index.html` loads `js/maze.js` → `js/game.js` → `js/render.js` → `js/main.js`, in that order.
- Files are classic scripts, not modules. Each attaches to `window` and later files depend on those globals. Do **not** add `import`/`export`, `type="module"`, or a bundler.
- Adding a JS file means adding a `<script>` tag in dependency order.
- Responsibilities: `maze.js` = map data/constants, `game.js` = state and rules, `render.js` = pure drawing, `main.js` = RAF loop + keyboard + start/restart overlay.

## Maze and movement constraints

- Maze is exactly **28 columns × 31 rows**. `MAZE_STR` is the readable source (`#` wall=1, `.` dot=2, ` ` walkable=0, `-` ghost door=3) and is parsed into `MAZE`; row symmetry across the vertical axis is intentional.
- `game.grid` is a per-game copy of `MAZE`. Never mutate `MAZE`; otherwise eaten dots persist across restarts. Render from `game.grid`.
- Actors use fractional cell coordinates and only snap/turn at cell centers (`aligned()`). Keep speeds (pacman `1/8`, ghost `1/10` cell per frame) as divisors of 1 or turning/dot-eating breaks.
- The tunnel is `TUNNEL_ROW` (14); `canMove`/`wrapTunnel` handle edge exit/wrap. Don't wall off the tunnel edges.
- Canvas is 560×620 with `TILE = 20`; cell `(0,0)` is the top-left, including the HUD area.

## Conventions

- Comments and all user-facing text are Spanish (`index.html` has `lang="es"`); identifiers and tile values are English. Match this split.
- Formatting: 2-space indent, single quotes in JS, spaces inside parentheses (`foo( bar )`). Match the surrounding style rather than reformatting.

## Spec workflow

- This repo vendors the `/spec` and `/spec-impl` skills in `.agents/skills/` (tracked in `skills-lock.json`). Feature work is expected to start with `/spec`; implementation happens only through `/spec-impl`.
- Specs live in `specs/NN-slug.md` with states `Draft` → `Approved` → `Implemented`; `/spec-impl` refuses anything not marked Approved.
- `specs/.spec-config.yml` controls `AutoCreateBranch` (default `true`, creates `spec-NN-slug`) and `AutoCommitSteps` (default `false`). Do not create `specs/` or its config preemptively.
- Repo state: single local `main` branch, no remote configured.

# CAD Minimal (Prototype)

Lightweight browser CAD prototype with AutoCAD-style commands and Blender-style transform hotkeys.

See `MANUAL.md` for the full usage guide, `VERSION` for release tracking, and `JOURNAL.md` for progress notes.

## Run

Open `index.html` directly in a browser. If module loading is blocked, run a simple local server:

```
python3 -m http.server
```

## Dev Server (Vite)

```
npm install
npm run dev
```

Open `http://localhost:5173`.

## Renderer

- Default: WebGL2 accelerated renderer (fallback to Canvas2D if unavailable).
- Force Canvas2D: `?renderer=canvas`
- Try WebGPU (if supported): `?renderer=webgpu`

## Commands

- `PENCIL` (`P`, `PEN`, `PL`): draw edges (Enter finishes; Shift+Enter or proximity-click closes; auto-split intersections; press `A`, then click end + bulge)
- `LINE`/`PLINE` commands are deprecated; use `PENCIL` for all edge creation.
- `ARC` (`A`): 2-point arc (start, end, bulge)
- `COMPASS` (`ARCC`, `ARC1`): center arc (center, radius/start, end or sweep angle; use `ABS` for absolute)
- `ARC3` (`A3`): 3-point arc (start, mid, end)
- `PIE` (`PIEARC`): compass arc with center legs
- `CIRCLE` (`C`): center + radius
- `RECT` (`RECTANGLE`): rectangle by two corners
- `XLINE` (`XL` / `GUIDE`): construction line
- `PARALLEL` (`PAR`): parallel guide through point
- `PERP`: perpendicular guide through point
- `MOVE` (`G`): move selected
- `SCALE` (`S` / `SC`): scale selected
- `ERASE` (`E`): erase bounded segments (click/drag); `Alt` erases chains, `Shift` preserves intersections
- `TRIM`: trim to nearest intersection (drag window to trim multiple intersections; `Shift` sets boundary)
- `EXTEND` (`EX`): extend line to boundary line
- `FILLET` (`F`): fillet between two lines or polyline corners (`FILLET R 0.5`)
- `DIM` (`DIMALIGNED`): linear dimension
- `AREA` (`ARE`): log area of closed region, optional label
- `JOIN` (`J`): join selected lines/polylines
- `CLOSE` (`PCLOSE`): close a polyline by connecting endpoints
- `MEASURE` (`RULER`): measure distance (log only)
- `UNDO` (`U`) / `REDO`: history
- `DXFIN` (`IMPORT`): import DXF (use `DXFIN CLEAR` to replace scene)
- `DXFOUT` (`EXPORT`): export DXF
- `LAYER` name: set or create active layer (use `LAYER LIST`, `LAYER ON name`, `LAYER OFF name`)
- `SAVE`: download a JSON session
- `LOAD`: load a JSON session
- `AUTOSAVE` (`ON`/`OFF`/`seconds`): local autosave toggle
- `OSNAP`: toggle snap modes (`OSNAP END MID CENTER QUAD INT PERP PAR TAN NEAR GRID`, `OSNAP ALL`, `OSNAP NONE`, `OSNAP RESET`, `OSNAP +INT -GRID`)
- `POLAR`: polar constraint (`POLAR ON`, `POLAR OFF`, `POLAR 45`)
- `HELP` (`/HELP`): quick help (see `MANUAL.md`)
- `TOOLBAR` (`TB`): toggle the quick tools bar

## Hotkeys

- `G`: move
- `S`: scale
- `G` `G`: vertex slide (polyline vertices)
- `A`: arc segment toggle while in Pencil
- `X` / `Y`: axis lock
- `Z`: clear axis lock
- `F8`: ortho lock
- `F3`: grid snap toggle
- `F7`: grid visibility toggle
- `Tab` / `Shift` + `Tab`: cycle snap candidates
- `Shift`: additive selection and tool modifiers (no inference locking)
- `Ctrl`: snap override (GRID)
- `Alt`: snap override (PERP+PARALLEL)
- `Ctrl` + `Shift`: snap override (INTERSECTION)
- `Alt` + `Shift`: snap override (CENTER+QUADRANT)
- `Ctrl` + `Alt`: snap override (NEAREST)
- `B`: set or clear snap base point
- `Enter`: repeat last command
- Selecting closed regions logs area + perimeter in the HUD
- Inference: hover edges/axes to borrow directions (parallel/perp) until the next click
- `T`: toggle tools bar
- `Ctrl/Cmd` + `Z`: undo
- `Ctrl/Cmd` + `Y` or `Shift` + `Ctrl/Cmd` + `Z`: redo
- `Space` + drag: pan
- `Mouse wheel`: zoom
- `Right click`: finish current command
- `Any letter/number`: focus command line and start typing

## Notes

- Trim/extend handle line or polyline segments to boundary line/xline.
- Dimensions are linear and created from two points + offset.
- DXF import/export supports LINE/LWPOLYLINE/ARC. XLINE and DIM are exported as LINE.
- Built to allow a future 3D module (geometry kernel boundary + optional WASM kernel).
- Autosave uses `localStorage` (no background file writes; browser security requires manual downloads).
- Closed regions are filled lightly for clarity.
- Region area/perimeter includes closed chains built from lines and arcs.

## Input

- `x,y` for absolute coordinates (meters)
- `@x,y` for relative coordinates
- `@len<angle` for polar input in degrees
- `len` to draw by length along current direction
- Arc angles (COMPASS/PIE): `10o`, `45deg`, `-90` (clockwise), `+90` (counter-clockwise); use `ABS` for absolute angles
- COMPASS/PIE sweep: press `+` or `-` while drawing to flip direction; hover snaps 45/90/180/360

## Snaps

- `END` (vertex), `MID` (middle), `CENTER`, `QUADRANT`, `INT` (intersection incl. curves), `PERP`, `PARALLEL`, `TAN`, `NEAR`, `GRID`

## Geometry Kernel

- JS fallback lives in `geometry.js`.
- Build the Rust WASM kernel in `wasm/` to replace the heavy geometry ops.
- Run `./build_wasm.sh` to automate Rust update + wasm-pack build (set `SKIP_RUSTUP_UPDATE=1` to skip updates).

## Desktop (Tauri)

This repo includes a minimal Tauri shell in `src-tauri/`.

- Dev: run `npm run dev` then `cargo tauri dev` inside `src-tauri/`
- Build: `npm run build` then `cargo tauri build`

Note: `src-tauri/tauri.conf.json` points to `dist/`.

## Next ideas

- DXF import/export
- Layer manager, linetypes, and line weights
- Constraint solver and parametric edits
- 3D viewport module with shared entity schema

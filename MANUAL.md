# CAD Minimal Manual

## Quick Start
- From `cad/`, run: `python3 -m http.server`
- Open: `http://localhost:8000`
- Renderer: WebGL2 by default; force Canvas2D with `?renderer=canvas`, try WebGPU with `?renderer=webgpu`.
- Dev server (optional): `npm install`, `npm run dev`, open `http://localhost:5173`.

## Interface
- Canvas: drawing area.
- HUD (left): mode, snap, axis, grid, layer, units, autosave, zoom, live readout.
- HUD (right): precision log (toggle button), hints, layers list.
- Precision log shows live COMPASS/PIE sweep degrees while drawing.
- Snap bar: click to toggle snap types on/off.
- Toolbar: quick tools, toggle with `T` or `TOOLBAR`.
- Command line: type commands; autocomplete appears as you type.
- Enter (idle): repeat last command.
- Selecting closed regions logs area + perimeter in the HUD.
- Closed regions receive a subtle fill for visual grouping.

## Navigation
- Pan: Space + drag.
- Zoom: mouse wheel.
- Select: click; Shift+click to add/remove.
- Delete: Backspace/Delete key.
- Undo/Redo: `Ctrl/Cmd+Z`, `Ctrl/Cmd+Y` or toolbar buttons.

## Input Formats
- Absolute: `x,y`
- Relative: `@x,y`
- Polar: `@len<angle` (angle in degrees)
- Single length: `len` (uses last direction or axis lock)
- Units: meters (`m`), 0.000 precision (you can type `1.25m`).
- Arc angles (COMPASS/PIE): `10o`, `45deg`, `-90` (clockwise), `+90` (counter-clockwise); use `ABS` for absolute.
- Compass angle snap: 45/90/180/360 while hovering (COMPASS/PIE).

## Snaps and Axis Locks
- Snap master: `OSNAP ON|OFF` or toolbar `SNAP`.
- Snap cycle: `Tab` / `Shift+Tab`.
- Grid snap toggle: `F3`.
- Grid visibility: `F7`.
- Axis lock: `X` or `Y`.
- Ortho: `F8`.
- Polar constraint: `POLAR 45` (degrees).
- Base snap point: `B` (toggle on/off).
- Snap overrides: `Ctrl` (GRID), `Alt` (PERP+PAR).
- Snap overrides: `Ctrl+Shift` (INT), `Alt+Shift` (CEN+QUAD), `Ctrl+Alt` (NEAR).
- OSNAP modes: `END`, `MID`, `CENTER`, `QUADRANT`, `INTERSECTION`, `PERP`, `PARALLEL`, `TANGENT`, `NEAREST`, `GRID` (intersections include curves).
- OSNAP helpers: `OSNAP ALL`, `OSNAP NONE`, `OSNAP RESET`, `OSNAP +INT -GRID`.
- Inference (SketchUp-style): hover a point/edge briefly to track it, then move away to align to axis/parallel/perp guides; inference clears on click. Hold `Shift` to lock the current inference; arrow keys lock axis (Right = X, Left/Up = Y, Down = free).

## Commands (Steps)
- `PENCIL`: pick points, `Enter` to finish (Shift+Enter closes; proximity-click closes). Auto-splits intersections; press `A` for arc, then click end + bulge.
- `LINE`/`PLINE` commands are deprecated; use `PENCIL`.
- `ARC`: 2-point arc (start, end, bulge).
- `ARC3`: 3-point arc (start, mid, end).
- `COMPASS`: center arc (center, radius/start, end or angle). Angle input uses sweep by default; use `ABS` for absolute angle, press `+` or `-` while drawing to flip direction.
- `PIE`: compass arc with center legs.
- `CIRCLE`: center, radius.
- `RECT`: opposite corners.
- `XLINE` / `GUIDE`: point + direction (construction line).
- `PARALLEL`: pick line/segment, pick point to place a parallel guide.
- `PERP`: pick line/segment, pick point to place a perpendicular guide.
- `MOVE`: select, base, target.
- `SCALE`: select, base, reference, target.
- `VSLIDE` / `GG`: pick vertex/endpoint, slide; type distance to slide along edge.
- `ERASE`: click or drag to remove bounded segments between intersections (lines/polys/arcs). `Alt` erases connected chains; `Shift` preserves intersections (skip erase if no intersections).
- `TRIM`: click or drag to trim to the nearest intersection. Hold `Shift` to set a boundary line.
- `EXTEND`: pick boundary, pick line/polyline segment.
- `FILLET`: pick two lines/segments (polyline corners supported). Set radius with `FILLET R <value>`.
- `OFFSET`: pick line/polyline, type distance, pick side.
- `INSET` / `OUTSET`: closed polyline, type distance.
- `ARRAY`: select, base point, offset. Type count at any time.
- `DIM`: pick 1st point, pick 2nd point, pick offset.
- `AREA`: pick closed region to log area, optional label point.
- `CLOSE`: close a polyline by connecting endpoints, regardless of gap size.
- `JOIN`: select lines/polylines, press `Enter` to join (auto-close when endpoints meet).
- `MEASURE`: pick 1st point, pick 2nd point.
- `LAYER`: name, `LAYER LIST`, `LAYER ON <name>`, `LAYER OFF <name>`, `LAYER SET <name>`.
- Layer list: `MOVE` sends selected entities to the layer, `DEL` prompts and moves entities to layer 0.
- `OSNAP`: toggle modes (`END MID CENTER QUAD INT PERP PAR TAN NEAR GRID`).
- `POLAR`: set polar constraint (`POLAR ON`, `POLAR OFF`, `POLAR 45`).
- `HELP`: quick help (see `MANUAL.md`).
- `SAVE` / `LOAD`: JSON export/import.
- `DXFIN` / `DXFOUT`: DXF import/export.
- `AUTOSAVE ON|OFF|<seconds>`: autosave control.
- `NEW`: clear scene.
- `TOOLBAR`: show/hide toolbar.

## Save and Autosave
- Autosave stores to browser localStorage.
- `SAVE` exports a JSON file.
- `LOAD` imports a JSON file.
- `DXFOUT` exports DXF; `DXFIN` imports DXF.

## Notes
- Region area/perimeter includes closed chains built from lines and arcs.

# CAD Minimal Journal

## 2026-01-03
- Update:
  - Docs now describe inference-only guidance (tracking removed) and rename polar tracking references to polar constraint.
  - Hints refreshed to remove lock language for compass angle snap.
  - Borrowed-direction inference added: hover edges/axes to borrow parallel/perp until the next click.
  - Pencil snap priority adjusted so MID can win over EDGE without Shift bias.
  - WebGL2 renderer scaffolded with a separate GPU canvas and Canvas2D overlay.
  - Optional WebGPU backend added (use `?renderer=webgpu`), with WebGL2 as default.
  - Tauri desktop shell added under `src-tauri/`.
  - Vite build added for Tauri packaging; Tauri config now points to `dist/`.

## 2026-01-02
- Plan:
  - Add arc/circle intersection splitting for Pencil (line-to-curve splits).
  - Tighten Eraser to support bounded arc segments and closed polylines.
  - Replace degree-2 loop finder with face traversal so diagonals keep regions green.
  - Rename arc taxonomy in UI/commands (ARC/COMPASS/ARC3/PIE) and remove ARC2.
  - Update manuals/hints to match new arc tools and eraser behavior.
- Update:
  - Pencil intersections now split arcs/circles; edge projection works for arcs and circles.
  - Eraser now trims bounded arc segments and handles closed polylines as single open chains.
  - Region fills now use directed-edge face traversal for diagonal splits and multi-face topology.
  - Arc commands renamed: ARC (2-point), COMPASS (center), ARC3 (3-point), PIE (wedge).
  - Hints/docs updated for arc taxonomy and new eraser behavior.
  - Compass/PIE arc hover now snaps to 45/90/180/360 with +/- direction flip.
  - Compass/PIE sweep now accumulates cursor rotation (no shortest-path), and Pencil shift-mid snapping includes current segments.
  - Compass/PIE now treats 0° as empty (no full circle until true 360°).
  - Arc rendering now respects ccw direction directly to avoid full-circle flips on small sweeps.
  - Compass/PIE live degrees now show in the precision log header; compass intersections snap to curve/arc/circle crossings.
  - Removed tracking system; replaced with ephemeral inference guides (no locks, no toggles).

## 2026-01-01 (Planned)
- Plan:
  - Pencil closure: Enter finishes only; Shift+Enter forces close; proximity-click closes with preview; keep CLOSE command.
  - Pencil continuation: project snap onto edges/arcs; click splits edge and continues; self-snap prioritized.
  - Tracking/inference: separate hover preview vs locked guides; lock on click/Shift, persist until release; tracking has higher priority than snaps once locked.
  - Eraser: bounded segment erase by default; Alt erase chain; Shift preserve intersections; segment highlight feedback.
  - Arc system: align naming and behavior with intent-driven arc modes; remove ARC2 naming from UI.
  - UI cleanup: remove LINE/PLINE commands from suggestions, update toolbar with Pencil/Eraser icons, remove obsolete hints.
  - Docs: update manual/spec alignment and add tracking/closure rules.
- Update:
  - Pencil Enter now finishes only; Shift+Enter closes; proximity close preview restored.
  - Pencil edge projection snapping added; click on edge splits and continues (self-snap included).
  - Tracking reworked with hover preview vs lock; lock on click/Shift, persistent until used.
  - Eraser now removes bounded segments between intersections; Alt chain erase; Shift preserves intersections.
  - Toolbar hints updated; Pencil/Eraser icons added; LINE/PLINE removed from commands list.
  - Docs updated for closure, tracking, and eraser behavior.
- Note:
  - Tracking was later removed (see 2026-01-02) in favor of inference-only guidance.

## 2025-12-31
- Summary:
  - Added CLOSE tool, trim auto-intersection, and log arrow toggle.
  - ARC sweep now starts from 0 with direction control; curve intersections snap.
  - Updated hints/docs and gitignore; version bumped to 0.1.1.
- Progress:
  - Implemented nearest-intersection trim with optional boundary (Shift).
  - Added polyline close command and area label rendering.
  - ARC sweep calculation adjusted to avoid 360-start behavior.
- Decisions:
  - Keep JOIN simple (endpoint chaining) and AREA label optional.
- Open Questions:
  - Do we want lasso trim or only rectangle windows?
  - Should CLOSE auto-run after JOIN when endpoints are near?
- Next Steps:
  - Validate trim auto-intersection when multiple cuts are near.
  - Confirm ARC sweep input (45/90) no longer creates 360-start behavior.
- Ideas:
  - Add area label style control (prefix, precision, offset).
- Update:
  - Added PENCIL as the primary drawing tool with auto-close and auto-split.
  - HUD now shows region area/perimeter when selecting closed shapes.
  - Updated docs and hints to reflect topology-first workflow.
- Latest:
  - Added PENCIL arc segments (toggle with A) and ERASER tool.
  - Subtle fills applied to closed regions for readability.
  - Toolbar now centers on PENCIL (LINE removed from toolbar).
  - Region fills now detect arc-based loops; selection area/perimeter updated.
  - Eraser modifiers: Alt erase chains, Shift delete segments without trimming.
  - Pencil auto-closes on Enter; arc mode shows on-canvas indicator.

## 2026-01-04
- Summary:
  - Replaced inference logic with SketchUp-style tracking anchors and axis/parallel/perp guides.
  - Added Shift-to-lock inference and arrow-key axis locking.
  - Updated manual guidance for the new inference workflow.
- Progress:
  - Inference now uses point-hover anchors (END/MID/INT/EDGE) to project guides.
  - Axis/parallel/perp inference is computed from anchors and current base.
  - Tauri build fixes: added `build.rs` and placeholder icon for dev.
- Decisions:
  - Keep OSNAP toggles for snapping, but inference always considers point candidates.
  - Clear inference anchors on every click to match SketchUp behavior.
- Next Steps:
  - Validate anchor timing/thresholds with real-world drawing sequences.
  - Add optional 2-point axis intersection inference if needed.

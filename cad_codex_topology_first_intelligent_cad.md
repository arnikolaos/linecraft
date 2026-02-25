# CAD CODEX — TOPOLOGY‑FIRST INTELLIGENT CAD

> **Standalone, holistic CAD for architects and engineers**\
> Architect‑first in interaction, engineer‑credible in logic, topology‑aware by default.

---

## 1. PRODUCT VISION

This CAD is not a clone of AutoCAD, SketchUp, Rhino, or Blender.

It is a **thinking design environment** that understands **space, area, topology, and basic structural sense while you draw**, without burdening users with drafting bureaucracy, BIM overhead, or premature realism.

Core idea:

> Draw intent, not commands. Geometry becomes knowledge.

---

## 2. CORE PRINCIPLES (NON‑NEGOTIABLE)

1. **Topology‑first** — closed shapes are meaningful regions.
2. **Implicit intelligence** — the system infers intent instead of asking.
3. **Minimal interaction** — no constant mode switching.
4. **Precision on demand** — numeric input only when needed.
5. **Honest visuals** — no fake realism while designing.
6. **Read‑only intelligence** — AI and statics never modify geometry automatically.
7. **Modular by design** — features are opt‑in modules.

---

## 3. USER ROLES

### Primary

- Architects (concept → schematic → early technical)

### Secondary

- Structural engineers (verification, sanity checks)
- Architecture students
- Designers / builders

Same drawing. Different focus.

---

## 4. GEOMETRY & TOPOLOGY MODEL

### Internal primitives

- Vertex
- Edge (line / arc)
- Chain (open)
- Loop (closed)
- Region (area‑bearing face)

### Rules

- A closed loop automatically becomes a **region**.
- Regions know:
  - Area
  - Perimeter
  - Orientation
- Regions are future‑proof for 3D extrusion.

Polyline exists **only internally**. Users never think in polylines.

---

## 5. CORE TOOLS (DAILY USE)

### 5.1 PENCIL (PRIMARY TOOL)

**Purpose:** create topology, not just lines.

Behavior:

- Click → start
- Click → continue
- Auto‑snap + inference
- Return near start → auto‑close
- Closed shape → region created

Intelligence:

- Auto‑join intersections
- Auto‑split edges
- Auto‑infer parallel / perpendicular / horizontal / vertical

Modifiers:

- `Shift` → constrain direction
- `Alt` → relate to existing geometry
- `Ctrl` → grid / numeric bias

Pencil can:

- Draw straight edges
- Draw arcs (gesture or key)
- Modify topology continuously

---

### 5.2 ERASER (INTELLIGENT TRIM)

**Purpose:** remove intent, not manage trim boundaries.

Behavior:

- Hover → preview what will be erased
- Click → remove segment up to intersections
- Drag → erase multiple segments

Modifiers:

- `Alt` → erase entire chain
- `Shift` → preserve intersections

No TRIM command needed for daily work.

---

### 5.3 MOVE / TRANSFORM

- Move (`G`)
- Scale (`S`)
- Vertex slide (`GG`)

Transforms respect topology and regions.

---

## 6. ARC SYSTEM (LOCKED TAXONOMY)

### A. ARC (DEFAULT — 2‑POINT ARC)

- Start → End → Bulge
- Visual, shape‑first
- Used for most drawing

### B. COMPASS ARC (1‑POINT ARC)

- Center → Radius → Sweep
- Used for construction, engineering logic

### C. 3‑POINT ARC

- Precision geometric variant

### D. PIE ARC

- Secondary, documentation‑oriented

**ARC2 naming is removed. Tools are named by intent.**

---

## 7. AREA & MEASUREMENT (IMPLICIT)

- Selecting a closed region automatically logs:
  - Area
  - Perimeter
- Multiple regions → summed area

Area labels:

- Optional
- Explicit command or affordance
- Used for documentation only

No mandatory AREA command for daily use.

---

## 8. SNAPPING & INFERENCE (INVISIBLE BY DEFAULT)

- Snaps are inferred, not chosen
- User never thinks in snap types

Modifiers:

- `Shift` → constrain
- `Alt` → relate to geometry
- `Ctrl` → grid / numeric

Snap bar exists for power users and debugging only.

---

## 9. STATIC INTELLIGENCE MODULE (OPTIONAL)

### Purpose

Provide **early‑stage structural intuition**, not engineering certification.

### Capabilities

- Detect spans, cantilevers, unsupported regions
- Material‑aware reasoning:
  - Concrete (C20–C30)
  - Steel (S235 / S355)
  - Timber (later)

### Output

- Status: OK / Borderline / Risky
- Explanation of rule used
- Suggested design alternatives

Example:

```
STATIC CHECK
Material: Concrete C25
Cantilever: 2.4 m
Rule: L ≈ 7–10 × depth
Status: Risky
Suggestion: add support or increase thickness
```

### Rules

- Read‑only
- Explainable
- Opt‑in
- Never modifies geometry

---

## 10. AI ASSISTANCE (STRICT BOUNDARIES)

### What AI DOES

- Compose command sequences
- Suggest optimizations
- Recognize patterns
- Generate documentation tables

### What AI DOES NOT

- Auto‑draw without approval
- Guarantee safety
- Replace engineering judgment

AI always explains its reasoning.

---

## 11. VISUAL LANGUAGE

### Design mode

- Clean linework
- Subtle region fills
- No textures
- No materials
- No shadows

### Print / PDF export

- Line weight hierarchy
- Optional fills / hatches
- Style profiles

**Line weights exist only at export time.**

---

## 12. 3D STRATEGY

### Current

- 2D only
- Topology prepared for extrusion

### Future

- Push/Pull mode
- Simple solids
- No full 3D scene management initially

No cameras, lights, or materials in early versions.

---

## 13. ENGINEER POSITIONING

- Engineers trust the geometry
- Engineers read static notes
- Engineers export reasoning

Statement:

> Architect‑first in interaction, engineer‑credible in logic.

---

## 14. MODULAR ARCHITECTURE

Modules:

- Core drawing
- Static Intelligence
- AI assistant
- Print / PDF
- Future 3D

Modules subscribe to geometry but do not own it.

---

## 15. UNIQUE SELLING PROPOSITIONS (USP)

- Topology‑first CAD
- Implicit area intelligence
- Structural intuition while drawing
- Minimal, honest visuals
- Precision without punishment
- Standalone, holistic product

---

## 16. FINAL STATEMENT

This CAD is designed for **thinking clearly**, **designing responsibly**, and **communicating honestly** — before complexity takes over.

It is not about more features. It is about **better decisions, earlier**.


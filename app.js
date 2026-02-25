import { initKernel, kernel } from "./geometry.js";
import { createWebGLRenderer } from "./renderer.js";
import { createWebGPURenderer } from "./renderer-webgpu.js";

const canvas = document.getElementById("viewport");
const glCanvas = document.getElementById("viewport-gl");
const ctx = canvas.getContext("2d");
const rendererParam = new URLSearchParams(window.location.search).get("renderer");
let glRenderer = null;
let rendererMode = "canvas";

const hudMode = document.getElementById("hud-mode");
const hudSnap = document.getElementById("hud-snap");
const hudAxis = document.getElementById("hud-axis");
const hudGrid = document.getElementById("hud-grid");
const hudZoom = document.getElementById("hud-zoom");
const hudLayer = document.getElementById("hud-layer");
const hudUnits = document.getElementById("hud-units");
const hudAutosave = document.getElementById("hud-autosave");
const hudLive = document.getElementById("hud-live");
const cmdInput = document.getElementById("command-input");
const cmdStatus = document.getElementById("cmd-status");
const precisionLogEl = document.getElementById("precision-log");
const precisionLiveEl = document.getElementById("precision-live");
const layerListEl = document.getElementById("layer-list");
const fileInput = document.getElementById("file-input");
const cmdSuggestionsEl = document.getElementById("command-suggestions");
const toolbarEl = document.getElementById("toolbar");
const snapBarEl = document.getElementById("snap-bar");
const logToggleEl = document.getElementById("precision-toggle");

const OSNAP_KEYS = [
  "END",
  "MID",
  "CENTER",
  "QUADRANT",
  "INTERSECTION",
  "PERP",
  "PARALLEL",
  "TANGENT",
  "NEAREST",
  "GRID",
];

const OSNAP_DEFAULTS = {
  END: true,
  MID: true,
  CENTER: true,
  QUADRANT: false,
  INTERSECTION: true,
  PERP: false,
  PARALLEL: false,
  TANGENT: false,
  NEAREST: false,
  GRID: false,
};

const SNAP_PRIORITY = [
  "BASE",
  "INTERSECTION",
  "END",
  "MID",
  "CENTER",
  "QUADRANT",
  "PERP",
  "PARALLEL",
  "TANGENT",
  "NEAREST",
  "GRID",
];

const INFERENCE_POINT_PRIORITY = ["INTERSECTION", "END", "MID", "CENTER", "QUADRANT"];

const PENCIL_SNAP_PRIORITY = ["BASE", "INTERSECTION", "END", "MID", "EDGE", "GRID"];

const state = {
  entities: [],
  selection: new Set(),
  nextId: 1,
  layers: {
    "0": { name: "0", visible: true },
  },
  activeLayer: "0",
  layerDirty: true,
  settings: {
    units: "m",
    autosave: true,
    autosaveInterval: 30,
  },
  ui: {
    toolbarVisible: true,
    logVisible: true,
  },
  view: {
    origin: { x: 0, y: 0 },
    scale: 60,
  },
  grid: {
    spacing: 1,
    visible: true,
  },
  snap: {
    enabled: true,
    basePoint: null,
  },
  osnap: { ...OSNAP_DEFAULTS },
  osnapOverride: null,
  ortho: false,
  axisLock: null,
  polar: {
    enabled: false,
    step: 45,
  },
  modifiers: {
    shift: false,
    ctrl: false,
    alt: false,
  },
  inference: {
    line: null,
    label: null,
    strength: 0,
    hoverPoint: null,
    hoverAt: 0,
    anchor: null,
    lockLine: null,
    hitPoint: null,
    hitType: null,
    edgeHover: null,
  },
  command: null,
  liveMeasure: null,
  pointer: {
    screen: { x: 0, y: 0 },
    world: { x: 0, y: 0 },
    has: false,
    movedAt: 0,
  },
  panning: {
    active: false,
    startScreen: null,
    startOrigin: null,
  },
  precisionLog: [],
  lastKeyTime: new Map(),
  snapMarker: null,
  snapCycle: null,
  autosaveTimer: null,
  selectionInfo: null,
  selectionInfoSignature: "",
  commandHints: {
    list: [],
    activeIndex: -1,
    filter: "",
    prefill: null,
  },
  filletRadius: 0.2,
  history: {
    undo: [],
    redo: [],
    limit: 100,
    lastSerialized: "",
  },
  lastCommandName: null,
};

const EPS = 1e-9;
const AUTOSAVE_KEY = "cad-minimal-autosave";
const SETTINGS_KEY = "cad-minimal-settings";

const COMMAND_LIST = [
  "PENCIL",
  "ARC",
  "COMPASS",
  "ARC3",
  "PIE",
  "CIRCLE",
  "RECT",
  "XLINE",
  "GUIDE",
  "PARALLEL",
  "PERP",
  "MOVE",
  "SCALE",
  "ERASE",
  "TRIM",
  "EXTEND",
  "FILLET",
  "OFFSET",
  "INSET",
  "OUTSET",
  "ARRAY",
  "DIM",
  "AREA",
  "JOIN",
  "CLOSE",
  "MEASURE",
  "POLAR",
  "UNDO",
  "REDO",
  "LAYER",
  "DXFIN",
  "DXFOUT",
  "SAVE",
  "LOAD",
  "NEW",
  "AUTOSAVE",
  "OSNAP",
  "SNAP",
  "HELP",
  "TOOLBAR",
  "TB",
];

function resizeCanvas() {
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.floor(window.innerWidth * dpr);
  canvas.height = Math.floor(window.innerHeight * dpr);
  canvas.style.width = `${window.innerWidth}px`;
  canvas.style.height = `${window.innerHeight}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (glCanvas) {
    glCanvas.width = Math.floor(window.innerWidth * dpr);
    glCanvas.height = Math.floor(window.innerHeight * dpr);
    glCanvas.style.width = `${window.innerWidth}px`;
    glCanvas.style.height = `${window.innerHeight}px`;
  }
  if (glRenderer) {
    glRenderer.resize(glCanvas.width, glCanvas.height, dpr);
    glRenderer.setView(state.view, dpr);
  }
}

async function initRenderer() {
  if (!glCanvas) return;
  if (rendererParam === "webgpu" || rendererParam === "gpu") {
    try {
      glRenderer = await createWebGPURenderer(glCanvas);
      if (glRenderer) {
        rendererMode = "webgpu";
        return;
      }
    } catch (error) {
      console.warn("WebGPU init failed", error);
      glRenderer = null;
    }
  }
  if (rendererParam !== "canvas") {
    try {
      glRenderer = createWebGLRenderer(glCanvas);
      if (glRenderer) {
        rendererMode = "webgl2";
        return;
      }
    } catch (error) {
      console.warn("WebGL2 init failed", error);
      glRenderer = null;
    }
  }
  rendererMode = "canvas";
}

function worldToScreen(point) {
  const { origin, scale } = state.view;
  return {
    x: point.x * scale + origin.x,
    y: -point.y * scale + origin.y,
  };
}

function screenToWorld(point) {
  const { origin, scale } = state.view;
  return {
    x: (point.x - origin.x) / scale,
    y: -(point.y - origin.y) / scale,
  };
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function isFiniteNumber(value) {
  return Number.isFinite(value);
}

function isFinitePoint(point) {
  return point && isFiniteNumber(point.x) && isFiniteNumber(point.y);
}

function distance(a, b) {
  return kernel.distance(a, b);
}

function distToSegment(point, a, b) {
  return kernel.distToSegment(point, a, b);
}

function distToLine(point, a, b) {
  return kernel.distToLine(point, a, b);
}

function lineIntersection(a1, a2, b1, b2) {
  return kernel.lineIntersection(a1, a2, b1, b2);
}

function normalizeAngle(angle) {
  let a = angle % (Math.PI * 2);
  if (a < 0) a += Math.PI * 2;
  return a;
}

function normalizeDeltaAngle(delta) {
  if (delta > Math.PI) return delta - Math.PI * 2;
  if (delta < -Math.PI) return delta + Math.PI * 2;
  return delta;
}

function isAngleBetween(start, end, angle, ccw) {
  const s = normalizeAngle(start);
  const e = normalizeAngle(end);
  const a = normalizeAngle(angle);
  if (ccw) {
    if (s <= e) return a >= s && a <= e;
    return a >= s || a <= e;
  }
  if (e <= s) return a >= e && a <= s;
  return a >= e || a <= s;
}

function pointOnSegment(point, a, b) {
  const ab = { x: b.x - a.x, y: b.y - a.y };
  const ap = { x: point.x - a.x, y: point.y - a.y };
  const abLenSq = ab.x * ab.x + ab.y * ab.y;
  if (abLenSq < EPS) return false;
  const t = (ap.x * ab.x + ap.y * ab.y) / abLenSq;
  if (t < -1e-6 || t > 1 + 1e-6) return false;
  const proj = { x: a.x + t * ab.x, y: a.y + t * ab.y };
  return distance(proj, point) < 1e-6;
}

function segmentParam(a, b, point) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < EPS) return 0;
  return ((point.x - a.x) * dx + (point.y - a.y) * dy) / lenSq;
}

function addCandidate(candidatesByType, type, point, dist, meta = null) {
  if (!candidatesByType[type]) {
    candidatesByType[type] = [];
  }
  const entry = { point, dist, type };
  if (meta) {
    Object.assign(entry, meta);
  }
  candidatesByType[type].push(entry);
}

function collectNearestCandidates(rawWorld, threshold) {
  const candidates = [];
  for (const entity of state.entities) {
    if (!isLayerVisible(entity)) continue;
    if (entity.type === "line") {
      const result = distToSegment(rawWorld, entity.p1, entity.p2);
      if (result.dist < threshold) {
        candidates.push({ point: result.proj, dist: result.dist });
      }
    } else if (entity.type === "polyline") {
      for (let i = 0; i < entity.points.length - 1; i += 1) {
        const result = distToSegment(rawWorld, entity.points[i], entity.points[i + 1]);
        if (result.dist < threshold) {
          candidates.push({ point: result.proj, dist: result.dist });
        }
      }
    } else if (entity.type === "xline") {
      const result = distToLine(rawWorld, entity.point, {
        x: entity.point.x + entity.dir.x,
        y: entity.point.y + entity.dir.y,
      });
      if (result.dist < threshold) {
        candidates.push({ point: result.proj, dist: result.dist });
      }
    } else if (entity.type === "arc") {
      const angle = Math.atan2(rawWorld.y - entity.center.y, rawWorld.x - entity.center.x);
      const onSweep = isAngleBetween(entity.startAngle, entity.endAngle, angle, entity.ccw);
      const point = {
        x: entity.center.x + Math.cos(angle) * entity.radius,
        y: entity.center.y + Math.sin(angle) * entity.radius,
      };
      const dist = distance(rawWorld, point);
      if (onSweep && dist < threshold) {
        candidates.push({ point, dist });
      }
    } else if (entity.type === "circle") {
      const angle = Math.atan2(rawWorld.y - entity.center.y, rawWorld.x - entity.center.x);
      const point = {
        x: entity.center.x + Math.cos(angle) * entity.radius,
        y: entity.center.y + Math.sin(angle) * entity.radius,
      };
      const dist = distance(rawWorld, point);
      if (dist < threshold) {
        candidates.push({ point, dist });
      }
    }
  }
  return candidates;
}

function collectLineSegments() {
  const segments = [];
  for (const entity of state.entities) {
    if (!isLayerVisible(entity)) continue;
    if (entity.type === "line") {
      segments.push({ a: entity.p1, b: entity.p2, entity, segmentIndex: null });
    } else if (entity.type === "polyline") {
      for (let i = 0; i < entity.points.length - 1; i += 1) {
        segments.push({
          a: entity.points[i],
          b: entity.points[i + 1],
          entity,
          segmentIndex: i,
        });
      }
    }
  }
  return segments;
}

function collectSegmentIntersections(a, b) {
  const segments = collectLineSegments();
  const intersections = [];
  const circles = collectCircleArcs();
  for (const segment of segments) {
    const inter = lineIntersection(a, b, segment.a, segment.b);
    if (!inter) continue;
    if (!pointOnSegment(inter, a, b)) continue;
    if (!pointOnSegment(inter, segment.a, segment.b)) continue;
    intersections.push({
      point: inter,
      t: segmentParam(a, b, inter),
      entity: segment.entity,
      segmentIndex: segment.segmentIndex,
      segT: segmentParam(segment.a, segment.b, inter),
    });
  }
  for (const circle of circles) {
    const hits = lineCircleIntersections(a, b, circle.center, circle.radius);
    for (const hit of hits) {
      if (hit.t < -1e-6 || hit.t > 1 + 1e-6) continue;
      if (circle.type === "arc" && !pointOnArc(hit.point, circle)) continue;
      intersections.push({
        point: hit.point,
        t: hit.t,
        entity: circle.entity,
        segmentIndex: null,
        segAngle: Math.atan2(hit.point.y - circle.center.y, hit.point.x - circle.center.x),
      });
    }
  }
  return intersections;
}

function collectCircleArcs() {
  const circles = [];
  for (const entity of state.entities) {
    if (!isLayerVisible(entity)) continue;
    if (entity.type === "circle") {
      circles.push({ entity, center: entity.center, radius: entity.radius, type: "circle" });
    } else if (entity.type === "arc") {
      circles.push({
        entity,
        center: entity.center,
        radius: entity.radius,
        type: "arc",
        startAngle: entity.startAngle,
        endAngle: entity.endAngle,
        ccw: entity.ccw,
      });
    }
  }
  return circles;
}

function pointKey(point, tolerance = 1e-5) {
  return `${Math.round(point.x / tolerance)}:${Math.round(point.y / tolerance)}`;
}

function arcEndpoint(arc, start) {
  const angle = start ? arc.startAngle : arc.endAngle;
  return {
    x: arc.center.x + Math.cos(angle) * arc.radius,
    y: arc.center.y + Math.sin(angle) * arc.radius,
  };
}

function collectRegionSegments(entities, selectionSet) {
  const segments = [];
  const circles = [];
  for (const entity of entities) {
    if (selectionSet && !selectionSet.has(entity.id)) continue;
    if (!isLayerVisible(entity)) continue;
    if (entity.type === "line") {
      segments.push({ type: "line", start: entity.p1, end: entity.p2, entity });
    } else if (entity.type === "polyline") {
      for (let i = 0; i < entity.points.length - 1; i += 1) {
        segments.push({ type: "line", start: entity.points[i], end: entity.points[i + 1], entity });
      }
    } else if (entity.type === "arc") {
      if (entity.radius > EPS) {
        const start = arcEndpoint(entity, true);
        const end = arcEndpoint(entity, false);
        segments.push({
          type: "arc",
          center: entity.center,
          radius: entity.radius,
          startAngle: entity.startAngle,
          endAngle: entity.endAngle,
          ccw: entity.ccw,
          start,
          end,
          entity,
        });
      }
    } else if (entity.type === "circle") {
      if (entity.radius > EPS) {
        circles.push({ center: entity.center, radius: entity.radius, entity });
      }
    }
  }
  return { segments, circles };
}

function orientSegment(segment, forward) {
  if (segment.type === "line") {
    return {
      type: "line",
      start: forward ? segment.start : segment.end,
      end: forward ? segment.end : segment.start,
    };
  }
  if (segment.type === "arc") {
    if (forward) {
      return {
        type: "arc",
        center: segment.center,
        radius: segment.radius,
        startAngle: segment.startAngle,
        endAngle: segment.endAngle,
        ccw: segment.ccw,
      };
    }
    return {
      type: "arc",
      center: segment.center,
      radius: segment.radius,
      startAngle: segment.endAngle,
      endAngle: segment.startAngle,
      ccw: !segment.ccw,
    };
  }
  return null;
}

function buildRegionLoops(segments) {
  const nodes = new Map();
  const directed = [];
  const addNode = (key, point) => {
    if (!nodes.has(key)) {
      nodes.set(key, { point, outgoing: [] });
    }
    return nodes.get(key);
  };

  for (const segment of segments) {
    const forward = orientSegment(segment, true);
    const backward = orientSegment(segment, false);
    if (!forward || !backward) continue;
    const fStart = segment.start;
    const fEnd = segment.end;
    const bStart = segment.end;
    const bEnd = segment.start;
    const fId = directed.length;
    const bId = fId + 1;
    const fKey = pointKey(fStart);
    const bKey = pointKey(bStart);
    const fAngle =
      forward.type === "line"
        ? Math.atan2(fEnd.y - fStart.y, fEnd.x - fStart.x)
        : Math.atan2(
            forward.ccw ? Math.cos(forward.startAngle) : -Math.cos(forward.startAngle),
            forward.ccw ? -Math.sin(forward.startAngle) : Math.sin(forward.startAngle)
          );
    const bAngle =
      backward.type === "line"
        ? Math.atan2(bEnd.y - bStart.y, bEnd.x - bStart.x)
        : Math.atan2(
            backward.ccw ? Math.cos(backward.startAngle) : -Math.cos(backward.startAngle),
            backward.ccw ? -Math.sin(backward.startAngle) : Math.sin(backward.startAngle)
          );
    const fEdge = {
      id: fId,
      rev: bId,
      from: fKey,
      to: pointKey(fEnd),
      angle: fAngle,
      segment: forward,
      start: fStart,
      end: fEnd,
    };
    const bEdge = {
      id: bId,
      rev: fId,
      from: bKey,
      to: pointKey(bEnd),
      angle: bAngle,
      segment: backward,
      start: bStart,
      end: bEnd,
    };
    directed.push(fEdge, bEdge);
    addNode(fKey, fStart).outgoing.push(fId);
    addNode(bKey, bStart).outgoing.push(bId);
  }

  for (const node of nodes.values()) {
    node.outgoing.sort((a, b) => directed[a].angle - directed[b].angle);
    node.indexByEdge = new Map();
    for (let i = 0; i < node.outgoing.length; i += 1) {
      node.indexByEdge.set(node.outgoing[i], i);
    }
  }

  const loops = [];
  const visited = new Set();
  for (const edge of directed) {
    if (visited.has(edge.id)) continue;
    const loop = [];
    let current = edge;
    let guard = 0;
    let closed = false;
    while (guard < directed.length + 4) {
      if (visited.has(current.id)) {
        break;
      }
      visited.add(current.id);
      loop.push(current.segment);
      const node = nodes.get(current.to);
      if (!node || !node.outgoing.length) break;
      const revIndex = node.indexByEdge.get(current.rev);
      if (revIndex === undefined) break;
      const nextIndex = (revIndex - 1 + node.outgoing.length) % node.outgoing.length;
      const nextId = node.outgoing[nextIndex];
      current = directed[nextId];
      guard += 1;
      if (current.id === edge.id) {
        closed = true;
        break;
      }
    }
    if (closed && loop.length >= 2) {
      loops.push(loop);
    }
  }

  const loopData = loops.map((loop) => {
    const metrics = computeLoopMetrics(loop);
    return { loop, signedArea: metrics.signedArea };
  });
  const positive = loopData.filter((item) => item.signedArea > 1e-7);
  if (positive.length) {
    return positive.map((item) => item.loop);
  }
  const negative = loopData.filter((item) => item.signedArea < -1e-7);
  if (negative.length) {
    return negative.map((item) => item.loop);
  }
  return [];
}

function computeLoopMetrics(loop) {
  let sum = 0;
  let perimeter = 0;
  for (const segment of loop) {
    if (segment.type === "line") {
      sum += segment.start.x * segment.end.y - segment.end.x * segment.start.y;
      perimeter += distance(segment.start, segment.end);
      continue;
    }
    if (segment.type === "arc") {
      const sweep = arcSweepRadians(segment);
      const a = segment.startAngle;
      const b = segment.endAngle;
      const cx = segment.center.x;
      const cy = segment.center.y;
      const r = segment.radius;
      const integral = r * r * sweep + r * (cx * (Math.sin(b) - Math.sin(a)) - cy * (Math.cos(b) - Math.cos(a)));
      sum += integral;
      perimeter += Math.abs(sweep) * r;
    }
  }
  const signedArea = sum / 2;
  return { area: Math.abs(signedArea), perimeter, signedArea };
}

function collectRegionLoops(entities, selectionSet) {
  const { segments, circles } = collectRegionSegments(entities, selectionSet);
  const loops = buildRegionLoops(segments);
  return { loops, circles };
}

function lineCircleIntersections(p1, p2, center, radius) {
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const fx = p1.x - center.x;
  const fy = p1.y - center.y;
  const a = dx * dx + dy * dy;
  const b = 2 * (fx * dx + fy * dy);
  const c = fx * fx + fy * fy - radius * radius;
  const disc = b * b - 4 * a * c;
  if (disc < 0 || Math.abs(a) < EPS) return [];
  const sqrt = Math.sqrt(Math.max(0, disc));
  const t1 = (-b - sqrt) / (2 * a);
  const t2 = (-b + sqrt) / (2 * a);
  const points = [];
  points.push({ t: t1, point: { x: p1.x + dx * t1, y: p1.y + dy * t1 } });
  if (Math.abs(t2 - t1) > 1e-8) {
    points.push({ t: t2, point: { x: p1.x + dx * t2, y: p1.y + dy * t2 } });
  }
  return points;
}

function circleCircleIntersections(c1, r1, c2, r2) {
  const dx = c2.x - c1.x;
  const dy = c2.y - c1.y;
  const d = Math.hypot(dx, dy);
  if (d < EPS) return [];
  if (d > r1 + r2 + EPS) return [];
  if (d < Math.abs(r1 - r2) - EPS) return [];
  const a = (r1 * r1 - r2 * r2 + d * d) / (2 * d);
  const hSq = r1 * r1 - a * a;
  if (hSq < -EPS) return [];
  const h = Math.sqrt(Math.max(0, hSq));
  const xm = c1.x + (a * dx) / d;
  const ym = c1.y + (a * dy) / d;
  const rx = (-dy * h) / d;
  const ry = (dx * h) / d;
  const p1 = { x: xm + rx, y: ym + ry };
  const p2 = { x: xm - rx, y: ym - ry };
  if (distance(p1, p2) < 1e-8) return [p1];
  return [p1, p2];
}

function pointOnArc(point, arc) {
  const angle = Math.atan2(point.y - arc.center.y, point.x - arc.center.x);
  return isAngleBetween(arc.startAngle, arc.endAngle, angle, arc.ccw);
}

function collectIntersectionCandidates(rawWorld, threshold) {
  const segments = collectLineSegments();
  const circles = collectCircleArcs();
  const candidates = [];

  for (let i = 0; i < segments.length; i += 1) {
    for (let j = i + 1; j < segments.length; j += 1) {
      const inter = lineIntersection(segments[i].a, segments[i].b, segments[j].a, segments[j].b);
      if (!inter) continue;
      if (!pointOnSegment(inter, segments[i].a, segments[i].b)) continue;
      if (!pointOnSegment(inter, segments[j].a, segments[j].b)) continue;
      const dist = distance(rawWorld, inter);
      if (dist < threshold) {
        candidates.push({ point: inter, dist });
      }
    }
  }

  for (const segment of segments) {
    for (const circle of circles) {
      const hits = lineCircleIntersections(segment.a, segment.b, circle.center, circle.radius);
      for (const hit of hits) {
        if (hit.t < -1e-6 || hit.t > 1 + 1e-6) continue;
        if (circle.type === "arc" && !pointOnArc(hit.point, circle)) continue;
        const dist = distance(rawWorld, hit.point);
        if (dist < threshold) {
          candidates.push({ point: hit.point, dist });
        }
      }
    }
  }

  for (let i = 0; i < circles.length; i += 1) {
    for (let j = i + 1; j < circles.length; j += 1) {
      const a = circles[i];
      const b = circles[j];
      const points = circleCircleIntersections(a.center, a.radius, b.center, b.radius);
      for (const point of points) {
        if (a.type === "arc" && !pointOnArc(point, a)) continue;
        if (b.type === "arc" && !pointOnArc(point, b)) continue;
        const dist = distance(rawWorld, point);
        if (dist < threshold) {
          candidates.push({ point, dist });
        }
      }
    }
  }

  return candidates;
}

function collectCompassIntersectionCandidates(center, radius, rawWorld, threshold) {
  if (!center || !Number.isFinite(radius) || radius <= EPS) return [];
  const candidates = [];
  const segments = collectLineSegments();
  for (const segment of segments) {
    const hits = lineCircleIntersections(segment.a, segment.b, center, radius);
    for (const hit of hits) {
      if (hit.t < -1e-6 || hit.t > 1 + 1e-6) continue;
      if (!pointOnSegment(hit.point, segment.a, segment.b)) continue;
      const dist = distance(rawWorld, hit.point);
      if (dist < threshold) {
        candidates.push({ point: hit.point, dist });
      }
    }
  }
  for (const circle of collectCircleArcs()) {
    const points = circleCircleIntersections(center, radius, circle.center, circle.radius);
    for (const point of points) {
      if (circle.type === "arc" && !pointOnArc(point, circle)) continue;
      const dist = distance(rawWorld, point);
      if (dist < threshold) {
        candidates.push({ point, dist });
      }
    }
  }
  return candidates;
}

function collectBasicCandidates(rawWorld, threshold, mask) {
  const candidatesByType = {};
  for (const entity of state.entities) {
    if (!isLayerVisible(entity)) continue;
    if (entity.type === "line") {
      if (mask.END) {
        const d1 = distance(rawWorld, entity.p1);
        const d2 = distance(rawWorld, entity.p2);
        if (d1 < threshold) addCandidate(candidatesByType, "END", entity.p1, d1);
        if (d2 < threshold) addCandidate(candidatesByType, "END", entity.p2, d2);
      }
      if (mask.MID) {
        const mid = midpoint(entity.p1, entity.p2);
        const d = distance(rawWorld, mid);
        if (d < threshold) addCandidate(candidatesByType, "MID", mid, d);
      }
    } else if (entity.type === "polyline") {
      if (mask.END) {
        for (const point of entity.points) {
          const d = distance(rawWorld, point);
          if (d < threshold) addCandidate(candidatesByType, "END", point, d);
        }
      }
      if (mask.MID) {
        for (let i = 0; i < entity.points.length - 1; i += 1) {
          const mid = midpoint(entity.points[i], entity.points[i + 1]);
          const d = distance(rawWorld, mid);
          if (d < threshold) addCandidate(candidatesByType, "MID", mid, d);
        }
      }
    } else if (entity.type === "arc") {
      if (mask.END) {
        const startPoint = {
          x: entity.center.x + Math.cos(entity.startAngle) * entity.radius,
          y: entity.center.y + Math.sin(entity.startAngle) * entity.radius,
        };
        const endPoint = {
          x: entity.center.x + Math.cos(entity.endAngle) * entity.radius,
          y: entity.center.y + Math.sin(entity.endAngle) * entity.radius,
        };
        const d1 = distance(rawWorld, startPoint);
        const d2 = distance(rawWorld, endPoint);
        if (d1 < threshold) addCandidate(candidatesByType, "END", startPoint, d1);
        if (d2 < threshold) addCandidate(candidatesByType, "END", endPoint, d2);
      }
      if (mask.CENTER) {
        const d = distance(rawWorld, entity.center);
        if (d < threshold) addCandidate(candidatesByType, "CENTER", entity.center, d);
      }
      if (mask.QUADRANT) {
        const quadrants = [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2];
        for (const angle of quadrants) {
          if (!isAngleBetween(entity.startAngle, entity.endAngle, angle, entity.ccw)) continue;
          const point = {
            x: entity.center.x + Math.cos(angle) * entity.radius,
            y: entity.center.y + Math.sin(angle) * entity.radius,
          };
          const d = distance(rawWorld, point);
          if (d < threshold) addCandidate(candidatesByType, "QUADRANT", point, d);
        }
      }
    } else if (entity.type === "circle") {
      if (mask.CENTER) {
        const d = distance(rawWorld, entity.center);
        if (d < threshold) addCandidate(candidatesByType, "CENTER", entity.center, d);
      }
      if (mask.QUADRANT) {
        const quadrants = [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2];
        for (const angle of quadrants) {
          const point = {
            x: entity.center.x + Math.cos(angle) * entity.radius,
            y: entity.center.y + Math.sin(angle) * entity.radius,
          };
          const d = distance(rawWorld, point);
          if (d < threshold) addCandidate(candidatesByType, "QUADRANT", point, d);
        }
      }
    }
  }
  return candidatesByType;
}

function circleFrom3Points(a, b, c) {
  const ax = a.x;
  const ay = a.y;
  const bx = b.x;
  const by = b.y;
  const cx = c.x;
  const cy = c.y;
  const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
  if (Math.abs(d) < EPS) return null;
  const ax2ay2 = ax * ax + ay * ay;
  const bx2by2 = bx * bx + by * by;
  const cx2cy2 = cx * cx + cy * cy;
  const ux = (ax2ay2 * (by - cy) + bx2by2 * (cy - ay) + cx2cy2 * (ay - by)) / d;
  const uy = (ax2ay2 * (cx - bx) + bx2by2 * (ax - cx) + cx2cy2 * (bx - ax)) / d;
  const center = { x: ux, y: uy };
  return { center, radius: distance(center, a) };
}

function distToArc(point, arc) {
  const angle = Math.atan2(point.y - arc.center.y, point.x - arc.center.x);
  const inSweep = isAngleBetween(arc.startAngle, arc.endAngle, angle, arc.ccw);
  const radial = Math.abs(distance(point, arc.center) - arc.radius);
  if (inSweep) {
    return radial;
  }
  const startPoint = {
    x: arc.center.x + Math.cos(arc.startAngle) * arc.radius,
    y: arc.center.y + Math.sin(arc.startAngle) * arc.radius,
  };
  const endPoint = {
    x: arc.center.x + Math.cos(arc.endAngle) * arc.radius,
    y: arc.center.y + Math.sin(arc.endAngle) * arc.radius,
  };
  return Math.min(distance(point, startPoint), distance(point, endPoint));
}

function normalizeVector(vec) {
  const len = Math.hypot(vec.x, vec.y);
  if (len < EPS) return { x: 0, y: 0 };
  return { x: vec.x / len, y: vec.y / len };
}

function dot(a, b) {
  return a.x * b.x + a.y * b.y;
}

function clampUnit(value) {
  return Math.max(-1, Math.min(1, value));
}

function applyFillet(lineA, lineB, hitA, hitB, radius) {
  const intersection = lineIntersection(lineA.p1, lineA.p2, lineB.p1, lineB.p2);
  if (!intersection) return null;

  let dir1 = normalizeVector({ x: lineA.p2.x - lineA.p1.x, y: lineA.p2.y - lineA.p1.y });
  let dir2 = normalizeVector({ x: lineB.p2.x - lineB.p1.x, y: lineB.p2.y - lineB.p1.y });

  const toHit1 = { x: hitA.hit.x - intersection.x, y: hitA.hit.y - intersection.y };
  if (dot(toHit1, dir1) < 0) {
    dir1 = { x: -dir1.x, y: -dir1.y };
  }
  const toHit2 = { x: hitB.hit.x - intersection.x, y: hitB.hit.y - intersection.y };
  if (dot(toHit2, dir2) < 0) {
    dir2 = { x: -dir2.x, y: -dir2.y };
  }

  const angle = Math.acos(clampUnit(dot(dir1, dir2)));
  if (!isFiniteNumber(angle) || angle < EPS || Math.abs(Math.PI - angle) < 1e-4) {
    return null;
  }
  if (radius <= EPS) {
    return {
      intersection,
      dir1,
      dir2,
      t1: intersection,
      t2: intersection,
      arc: null,
    };
  }
  const tanHalf = Math.tan(angle / 2);
  if (Math.abs(tanHalf) < EPS) return null;
  const offset = radius * tanHalf;

  const t1 = { x: intersection.x + dir1.x * offset, y: intersection.y + dir1.y * offset };
  const t2 = { x: intersection.x + dir2.x * offset, y: intersection.y + dir2.y * offset };
  const bisector = normalizeVector({ x: dir1.x + dir2.x, y: dir1.y + dir2.y });
  const centerDist = radius / Math.sin(angle / 2);
  const center = { x: intersection.x + bisector.x * centerDist, y: intersection.y + bisector.y * centerDist };

  const startAngle = Math.atan2(t1.y - center.y, t1.x - center.x);
  const endAngle = Math.atan2(t2.y - center.y, t2.x - center.x);
  const cross = dir1.x * dir2.y - dir1.y * dir2.x;
  const ccw = cross > 0;

  return {
    intersection,
    dir1,
    dir2,
    t1,
    t2,
    arc: { type: "arc", center, radius, startAngle, endAngle, ccw },
  };
}

function moveLineEndpoint(line, intersection, dir, target) {
  const v1 = { x: line.p1.x - intersection.x, y: line.p1.y - intersection.y };
  const v2 = { x: line.p2.x - intersection.x, y: line.p2.y - intersection.y };
  if (dot(v1, dir) > dot(v2, dir)) {
    line.p1 = target;
  } else {
    line.p2 = target;
  }
}

function applyAxisConstraints(point, base) {
  if (!base) return point;
  if (state.axisLock === "x") {
    return { x: point.x, y: base.y };
  }
  if (state.axisLock === "y") {
    return { x: base.x, y: point.y };
  }
  if (state.ortho) {
    const dx = point.x - base.x;
    const dy = point.y - base.y;
    if (Math.abs(dx) >= Math.abs(dy)) {
      return { x: point.x, y: base.y };
    }
    return { x: base.x, y: point.y };
  }
  if (state.polar.enabled && Number.isFinite(state.polar.step) && state.polar.step > 0) {
    const dx = point.x - base.x;
    const dy = point.y - base.y;
    const radius = Math.hypot(dx, dy);
    if (radius < EPS) return point;
    const angle = Math.atan2(dy, dx);
    const stepRad = (state.polar.step * Math.PI) / 180;
    const snappedAngle = Math.round(angle / stepRad) * stepRad;
    return {
      x: base.x + Math.cos(snappedAngle) * radius,
      y: base.y + Math.sin(snappedAngle) * radius,
    };
  }
  return point;
}

function updatePointerFromEvent(event) {
  if (typeof event.clientX !== "number" || typeof event.clientY !== "number") {
    return false;
  }
  const rect = canvas.getBoundingClientRect();
  state.pointer.screen = { x: event.clientX - rect.left, y: event.clientY - rect.top };
  state.pointer.world = screenToWorld(state.pointer.screen);
  state.pointer.has = isFinitePoint(state.pointer.world);
  state.pointer.movedAt = performance.now();
  return true;
}

function midpoint(a, b) {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

function getNearestEdge(rawWorld, threshold) {
  let best = null;
  for (const entity of state.entities) {
    if (!isLayerVisible(entity)) continue;
    if (entity.type === "line") {
      const result = distToSegment(rawWorld, entity.p1, entity.p2);
      if (result.dist < threshold && (!best || result.dist < best.dist)) {
        const dir = normalizeVector({ x: entity.p2.x - entity.p1.x, y: entity.p2.y - entity.p1.y });
        best = { point: result.proj, dir, dist: result.dist };
      }
    } else if (entity.type === "polyline") {
      for (let i = 0; i < entity.points.length - 1; i += 1) {
        const a = entity.points[i];
        const b = entity.points[i + 1];
        const result = distToSegment(rawWorld, a, b);
        if (result.dist < threshold && (!best || result.dist < best.dist)) {
          const dir = normalizeVector({ x: b.x - a.x, y: b.y - a.y });
          best = { point: result.proj, dir, dist: result.dist };
        }
      }
    } else if (entity.type === "xline") {
      const result = distToLine(rawWorld, entity.point, {
        x: entity.point.x + entity.dir.x,
        y: entity.point.y + entity.dir.y,
      });
      if (result.dist < threshold && (!best || result.dist < best.dist)) {
        const dir = normalizeVector(entity.dir);
        best = { point: result.proj, dir, dist: result.dist };
      }
    } else if (entity.type === "arc") {
      const angle = Math.atan2(rawWorld.y - entity.center.y, rawWorld.x - entity.center.x);
      if (!isAngleBetween(entity.startAngle, entity.endAngle, angle, entity.ccw)) {
        continue;
      }
      const point = {
        x: entity.center.x + Math.cos(angle) * entity.radius,
        y: entity.center.y + Math.sin(angle) * entity.radius,
      };
      const dist = distance(rawWorld, point);
      if (dist < threshold && (!best || dist < best.dist)) {
        const dir = normalizeVector({ x: -Math.sin(angle), y: Math.cos(angle) });
        best = { point, dir, dist };
      }
    } else if (entity.type === "circle") {
      const angle = Math.atan2(rawWorld.y - entity.center.y, rawWorld.x - entity.center.x);
      const point = {
        x: entity.center.x + Math.cos(angle) * entity.radius,
        y: entity.center.y + Math.sin(angle) * entity.radius,
      };
      const dist = distance(rawWorld, point);
      if (dist < threshold && (!best || dist < best.dist)) {
        const dir = normalizeVector({ x: -Math.sin(angle), y: Math.cos(angle) });
        best = { point, dir, dist };
      }
    }
  }
  return best;
}

function getNearestEdgeForInference(rawWorld, threshold, command) {
  let best = getNearestEdge(rawWorld, threshold);
  if (command?.name !== "PENCIL") return best;

  const considerLine = (a, b) => {
    const result = distToSegment(rawWorld, a, b);
    if (result.dist < threshold && (!best || result.dist < best.dist)) {
      const dir = normalizeVector({ x: b.x - a.x, y: b.y - a.y });
      best = { point: result.proj, dir, dist: result.dist };
    }
  };

  const considerArc = (arc) => {
    const angle = Math.atan2(rawWorld.y - arc.center.y, rawWorld.x - arc.center.x);
    if (!isAngleBetween(arc.startAngle, arc.endAngle, angle, arc.ccw)) return;
    const point = {
      x: arc.center.x + Math.cos(angle) * arc.radius,
      y: arc.center.y + Math.sin(angle) * arc.radius,
    };
    const dist = distance(rawWorld, point);
    if (dist < threshold && (!best || dist < best.dist)) {
      const dir = normalizeVector({ x: -Math.sin(angle), y: Math.cos(angle) });
      best = { point, dir, dist };
    }
  };

  const segments = command.data?.segments || [];
  for (const segment of segments) {
    if (segment.type === "line") {
      considerLine(segment.start, segment.end);
    } else if (segment.type === "arc") {
      considerArc(segment);
    }
  }

  if (command.data?.current && command.data?.preview && !command.data?.arcMode) {
    considerLine(command.data.current, command.data.preview);
  }
  if (command.data?.previewArc) {
    considerArc(command.data.previewArc);
  }

  return best;
}

function getPencilEdgeProjection(rawWorld, threshold, command) {
  let best = null;
  const considerLine = (start, end, meta) => {
    const result = distToSegment(rawWorld, start, end);
    if (result.dist < threshold && (!best || result.dist < best.dist)) {
      best = {
        point: result.proj,
        dist: result.dist,
        type: "EDGE",
        ...meta,
      };
    }
  };
  const considerArc = (arc, meta) => {
    const angle = Math.atan2(rawWorld.y - arc.center.y, rawWorld.x - arc.center.x);
    if (!isAngleBetween(arc.startAngle, arc.endAngle, angle, arc.ccw)) return;
    const point = {
      x: arc.center.x + Math.cos(angle) * arc.radius,
      y: arc.center.y + Math.sin(angle) * arc.radius,
    };
    const dist = distance(rawWorld, point);
    if (dist < threshold && (!best || dist < best.dist)) {
      best = {
        point,
        dist,
        type: "EDGE",
        angle,
        ...meta,
      };
    }
  };

  for (const entity of state.entities) {
    if (!isLayerVisible(entity)) continue;
    if (entity.type === "line") {
      considerLine(entity.p1, entity.p2, { entity, segmentIndex: null, source: "entity" });
    } else if (entity.type === "polyline") {
      for (let i = 0; i < entity.points.length - 1; i += 1) {
        considerLine(entity.points[i], entity.points[i + 1], { entity, segmentIndex: i, source: "entity" });
      }
    } else if (entity.type === "arc") {
      considerArc(entity, { entity, segmentIndex: null, source: "entity" });
    } else if (entity.type === "circle") {
      const angle = Math.atan2(rawWorld.y - entity.center.y, rawWorld.x - entity.center.x);
      const point = {
        x: entity.center.x + Math.cos(angle) * entity.radius,
        y: entity.center.y + Math.sin(angle) * entity.radius,
      };
      const dist = distance(rawWorld, point);
      if (dist < threshold && (!best || dist < best.dist)) {
        best = {
          point,
          dist,
          type: "EDGE",
          angle,
          entity,
          segmentIndex: null,
          source: "entity",
        };
      }
    }
  }

  const segments = command?.data?.segments || [];
  for (let i = 0; i < segments.length; i += 1) {
    const segment = segments[i];
    if (segment.type === "line") {
      considerLine(segment.start, segment.end, { entity: segment, segmentIndex: i, source: "pencil" });
    } else if (segment.type === "arc") {
      considerArc(segment, { entity: segment, segmentIndex: i, source: "pencil" });
    }
  }

  return best;
}

function collectPencilMidCandidates(rawWorld, threshold, command) {
  const candidates = [];
  const segments = command?.data?.segments || [];
  for (let i = 0; i < segments.length; i += 1) {
    const segment = segments[i];
    if (segment.type === "line") {
      const mid = midpoint(segment.start, segment.end);
      const dist = distance(rawWorld, mid);
      if (dist < threshold) {
        candidates.push({ point: mid, dist, segmentIndex: i, source: "pencil" });
      }
    } else if (segment.type === "arc") {
      const sweep = arcSweepRadians(segment);
      const midAngle = segment.startAngle + sweep / 2;
      const mid = {
        x: segment.center.x + Math.cos(midAngle) * segment.radius,
        y: segment.center.y + Math.sin(midAngle) * segment.radius,
      };
      const dist = distance(rawWorld, mid);
      if (dist < threshold) {
        candidates.push({ point: mid, dist, segmentIndex: i, source: "pencil", angle: midAngle });
      }
    }
  }
  if (command?.data?.current && command?.data?.preview && !command?.data?.arcMode) {
    const mid = midpoint(command.data.current, command.data.preview);
    const dist = distance(rawWorld, mid);
    if (dist < threshold) {
      candidates.push({ point: mid, dist, segmentIndex: null, source: "pencil-preview" });
    }
  }
  return candidates;
}

function clearInference() {
  state.inference.line = null;
  state.inference.label = null;
  state.inference.strength = 0;
  state.inference.hitPoint = null;
  state.inference.hitType = null;
}

function clearInferenceAnchors() {
  state.inference.hoverPoint = null;
  state.inference.hoverAt = 0;
  state.inference.anchor = null;
  state.inference.lockLine = null;
  state.inference.edgeHover = null;
}

function collectInferenceCandidates(rawWorld, worldThreshold, command) {
  const candidatesByType = collectBasicCandidates(
    rawWorld,
    worldThreshold,
    {
      END: true,
      MID: true,
      CENTER: true,
      QUADRANT: true,
      INTERSECTION: true,
      PERP: false,
      PARALLEL: false,
      TANGENT: false,
      NEAREST: false,
      GRID: false,
    }
  );

  const intersections = collectIntersectionCandidates(rawWorld, worldThreshold);
  for (const candidate of intersections) {
    addCandidate(candidatesByType, "INTERSECTION", candidate.point, candidate.dist);
  }

  const addPointCandidate = (type, point) => {
    const dist = distance(rawWorld, point);
    if (dist < worldThreshold) {
      addCandidate(candidatesByType, type, point, dist);
    }
  };

  if (command?.name === "PENCIL") {
    const segments = command.data?.segments || [];
    for (const segment of segments) {
      if (segment.type === "line") {
        addPointCandidate("END", segment.start);
        addPointCandidate("END", segment.end);
        addPointCandidate("MID", midpoint(segment.start, segment.end));
      } else if (segment.type === "arc") {
        const startPoint = {
          x: segment.center.x + Math.cos(segment.startAngle) * segment.radius,
          y: segment.center.y + Math.sin(segment.startAngle) * segment.radius,
        };
        const endPoint = {
          x: segment.center.x + Math.cos(segment.endAngle) * segment.radius,
          y: segment.center.y + Math.sin(segment.endAngle) * segment.radius,
        };
        addPointCandidate("END", startPoint);
        addPointCandidate("END", endPoint);
        addPointCandidate("CENTER", segment.center);
      }
    }
    if (command.data?.current && command.data?.preview && !command.data?.arcMode) {
      addPointCandidate("END", command.data.current);
      addPointCandidate("END", command.data.preview);
      addPointCandidate("MID", midpoint(command.data.current, command.data.preview));
    }
    if (command.data?.previewArc) {
      const arc = command.data.previewArc;
      const startPoint = {
        x: arc.center.x + Math.cos(arc.startAngle) * arc.radius,
        y: arc.center.y + Math.sin(arc.startAngle) * arc.radius,
      };
      const endPoint = {
        x: arc.center.x + Math.cos(arc.endAngle) * arc.radius,
        y: arc.center.y + Math.sin(arc.endAngle) * arc.radius,
      };
      addPointCandidate("END", startPoint);
      addPointCandidate("END", endPoint);
      addPointCandidate("CENTER", arc.center);
    }
  }

  return candidatesByType;
}

function pickNearestInferenceCandidate(candidatesByType, priority) {
  for (const type of priority) {
    const list = candidatesByType[type];
    if (!list || !list.length) continue;
    let best = list[0];
    for (const candidate of list) {
      if (candidate.dist < best.dist) {
        best = candidate;
      }
    }
    return { candidate: best, type };
  }
  return { candidate: null, type: null };
}

function collectInferenceSegments(command) {
  const segments = [];
  const addSegment = (a, b) => {
    if (!a || !b) return;
    segments.push({ a, b });
  };

  for (const entity of state.entities) {
    if (!isLayerVisible(entity)) continue;
    if (entity.type === "line") {
      addSegment(entity.p1, entity.p2);
    } else if (entity.type === "polyline") {
      for (let i = 0; i < entity.points.length - 1; i += 1) {
        addSegment(entity.points[i], entity.points[i + 1]);
      }
    }
  }

  if (command?.name === "PENCIL") {
    const pencilSegments = command.data?.segments || [];
    for (const segment of pencilSegments) {
      if (segment.type === "line") {
        addSegment(segment.start, segment.end);
      }
    }
    if (command.data?.current && command.data?.preview && !command.data?.arcMode) {
      addSegment(command.data.current, command.data.preview);
    }
  }

  return segments;
}

function collectAlignmentPoints(command) {
  const points = [];
  const addPoint = (point) => {
    if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return;
    points.push(point);
  };
  const addLinePoints = (a, b) => {
    if (!a || !b) return;
    addPoint(a);
    addPoint(b);
    addPoint(midpoint(a, b));
  };

  for (const entity of state.entities) {
    if (!isLayerVisible(entity)) continue;
    if (entity.type === "line") {
      addLinePoints(entity.p1, entity.p2);
    } else if (entity.type === "polyline") {
      for (const point of entity.points) {
        addPoint(point);
      }
      for (let i = 0; i < entity.points.length - 1; i += 1) {
        addPoint(midpoint(entity.points[i], entity.points[i + 1]));
      }
    } else if (entity.type === "arc") {
      const startPoint = {
        x: entity.center.x + Math.cos(entity.startAngle) * entity.radius,
        y: entity.center.y + Math.sin(entity.startAngle) * entity.radius,
      };
      const endPoint = {
        x: entity.center.x + Math.cos(entity.endAngle) * entity.radius,
        y: entity.center.y + Math.sin(entity.endAngle) * entity.radius,
      };
      addPoint(startPoint);
      addPoint(endPoint);
      addPoint(entity.center);
    } else if (entity.type === "circle") {
      addPoint(entity.center);
    }
  }

  if (command?.name === "PENCIL") {
    const segments = command.data?.segments || [];
    for (const segment of segments) {
      if (segment.type === "line") {
        addLinePoints(segment.start, segment.end);
      } else if (segment.type === "arc") {
        const startPoint = {
          x: segment.center.x + Math.cos(segment.startAngle) * segment.radius,
          y: segment.center.y + Math.sin(segment.startAngle) * segment.radius,
        };
        const endPoint = {
          x: segment.center.x + Math.cos(segment.endAngle) * segment.radius,
          y: segment.center.y + Math.sin(segment.endAngle) * segment.radius,
        };
        addPoint(startPoint);
        addPoint(endPoint);
        addPoint(segment.center);
      }
    }
    if (command.data?.current && command.data?.preview && !command.data?.arcMode) {
      addLinePoints(command.data.current, command.data.preview);
    }
    if (command.data?.previewArc) {
      const arc = command.data.previewArc;
      const startPoint = {
        x: arc.center.x + Math.cos(arc.startAngle) * arc.radius,
        y: arc.center.y + Math.sin(arc.startAngle) * arc.radius,
      };
      const endPoint = {
        x: arc.center.x + Math.cos(arc.endAngle) * arc.radius,
        y: arc.center.y + Math.sin(arc.endAngle) * arc.radius,
      };
      addPoint(startPoint);
      addPoint(endPoint);
      addPoint(arc.center);
    }
  }

  return points;
}

function findGuideIntersection(rawWorld, guideLine, worldThreshold, command) {
  const segments = collectInferenceSegments(command);
  if (!segments.length) return null;
  const start = guideLine.point;
  const dir = guideLine.dir;
  const lineEnd = { x: start.x + dir.x, y: start.y + dir.y };
  const toCursor = { x: rawWorld.x - start.x, y: rawWorld.y - start.y };
  const cursorAlong = toCursor.x * dir.x + toCursor.y * dir.y;
  const sign = cursorAlong >= 0 ? 1 : -1;
  let best = null;
  for (const segment of segments) {
    const hit = lineIntersection(start, lineEnd, segment.a, segment.b);
    if (!hit) continue;
    const segDist = distToSegment(hit, segment.a, segment.b);
    if (segDist.dist > worldThreshold * 0.5) continue;
    const along = (hit.x - start.x) * dir.x + (hit.y - start.y) * dir.y;
    if (sign >= 0 && along < worldThreshold * 0.1) continue;
    if (sign < 0 && along > -worldThreshold * 0.1) continue;
    const distToCursor = distance(hit, rawWorld);
    if (!best || distToCursor < best.distToCursor) {
      best = { point: hit, distToCursor };
    }
  }
  return best;
}

function findGuideAlignedPoint(rawWorld, guideLine, worldThreshold, command) {
  const points = collectAlignmentPoints(command);
  if (!points.length) return null;
  const start = guideLine.point;
  const dir = normalizeVector(guideLine.dir);
  const minAlong = worldThreshold * 0.1;
  const hintRange = worldThreshold * 5;
  let best = null;

  for (const point of points) {
    if (distance(point, start) <= worldThreshold * 0.25) continue;
    const toPoint = { x: point.x - start.x, y: point.y - start.y };
    const along = toPoint.x * dir.x + toPoint.y * dir.y;
    if (Math.abs(along) < minAlong) continue;
    const proj = { x: start.x + dir.x * along, y: start.y + dir.y * along };
    const distToCursor = distance(proj, rawWorld);
    if (distToCursor > hintRange) continue;
    if (!best || distToCursor < best.distToCursor) {
      best = { point: proj, distToCursor };
    }
  }

  return best;
}

function findGuideColinearHit(rawWorld, guideLine, worldThreshold, command) {
  const segments = collectInferenceSegments(command);
  if (!segments.length) return null;
  const dir = normalizeVector(guideLine.dir);
  const angleTol = (4 * Math.PI) / 180;
  const lineRef = { x: guideLine.point.x + dir.x, y: guideLine.point.y + dir.y };
  let best = null;

  for (const segment of segments) {
    const segDir = normalizeVector({ x: segment.b.x - segment.a.x, y: segment.b.y - segment.a.y });
    const dot = clamp(Math.abs(segDir.x * dir.x + segDir.y * dir.y), -1, 1);
    const angle = Math.acos(dot);
    if (angle > angleTol) continue;
    const lineDist = distToLine(segment.a, guideLine.point, lineRef).dist;
    if (lineDist > worldThreshold * 0.35) continue;
    const proj = distToLine(rawWorld, segment.a, segment.b).proj;
    const distToCursor = distance(proj, rawWorld);
    if (!best || distToCursor < best.distToCursor) {
      best = { point: proj, distToCursor };
    }
  }

  return best;
}

function updateInferenceAnchor(rawWorld, base, edgeInfo, worldThreshold) {
  if (!state.command || !base) {
    clearInferenceAnchors();
    return;
  }

  if (edgeInfo && edgeInfo.dist <= worldThreshold) {
    state.inference.edgeHover = {
      point: { ...edgeInfo.point },
      dir: normalizeVector(edgeInfo.dir),
    };
  } else {
    state.inference.edgeHover = null;
  }

  const candidatesByType = collectInferenceCandidates(rawWorld, worldThreshold, state.command);
  const selection = pickNearestInferenceCandidate(candidatesByType, INFERENCE_POINT_PRIORITY);
  let anchor = null;
  if (selection.candidate) {
    anchor = {
      point: { ...selection.candidate.point },
      type: selection.type,
      dir: null,
    };
  } else if (edgeInfo && edgeInfo.dist <= worldThreshold) {
    anchor = {
      point: { ...edgeInfo.point },
      type: "EDGE",
      dir: normalizeVector(edgeInfo.dir),
    };
  }

  if (anchor && edgeInfo && edgeInfo.dir && distance(anchor.point, edgeInfo.point) <= worldThreshold * 1.5) {
    anchor.dir = normalizeVector(edgeInfo.dir);
  }

  if (!anchor) {
    if (!state.inference.anchor) {
      state.inference.hoverPoint = null;
      state.inference.hoverAt = 0;
    }
    return;
  }

  const now = performance.now();
  if (
    !state.inference.hoverPoint ||
    distance(state.inference.hoverPoint.point, anchor.point) > worldThreshold * 0.5 ||
    state.inference.hoverPoint.type !== anchor.type
  ) {
    state.inference.hoverPoint = { point: anchor.point, type: anchor.type };
    state.inference.hoverAt = now;
  }

  const hoverDelay = 0;
  if (now - state.inference.hoverAt >= hoverDelay) {
    state.inference.anchor = anchor;
  }
}

function addInferenceLine(lines, point, dir, label, priority) {
  const n = normalizeVector(dir);
  if (!Number.isFinite(n.x) || !Number.isFinite(n.y)) return;
  if (Math.hypot(n.x, n.y) < EPS) return;
  lines.push({ point, dir: n, label, priority });
}

function applySketchupInference(rawWorld, base, edgeInfo, worldThreshold) {
  clearInference();
  if (!base) return null;

  const lineTolVisual = worldThreshold * 4;
  const lineTolSnap = worldThreshold * 1.5;
  const angleTolVisual = (12 * Math.PI) / 180;
  const angleTolSnap = (7 * Math.PI) / 180;

  const lock = state.inference.lockLine;
  if (lock) {
    const result = distToLine(rawWorld, lock.point, {
      x: lock.point.x + lock.dir.x,
      y: lock.point.y + lock.dir.y,
    });
    if (result.dist <= lineTolSnap) {
      state.inference.line = { point: lock.point, dir: lock.dir };
      state.inference.label = lock.label || "LOCK";
      state.inference.strength = 1;
      return result.proj;
    }
  }

  const lines = [];
  const anchor = state.inference.anchor;
  if (anchor) {
    addInferenceLine(lines, anchor.point, { x: 1, y: 0 }, "TRACK H", 0);
    addInferenceLine(lines, anchor.point, { x: 0, y: 1 }, "TRACK V", 0);
    if (anchor.dir) {
      addInferenceLine(lines, anchor.point, anchor.dir, "TRACK PAR", 0);
      addInferenceLine(lines, anchor.point, { x: -anchor.dir.y, y: anchor.dir.x }, "TRACK PERP", 0);
    }
  }

  if (edgeInfo?.dir) {
    addInferenceLine(lines, base, edgeInfo.dir, "PAR", 1);
    addInferenceLine(lines, base, { x: -edgeInfo.dir.y, y: edgeInfo.dir.x }, "PERP", 1);
  }

  addInferenceLine(lines, base, { x: 1, y: 0 }, "H", 2);
  addInferenceLine(lines, base, { x: 0, y: 1 }, "V", 2);

  const angleGuides = [45, 135];
  for (const deg of angleGuides) {
    const rad = (deg * Math.PI) / 180;
    addInferenceLine(lines, base, { x: Math.cos(rad), y: Math.sin(rad) }, `${deg}°`, 4);
  }

  if (state.command?.name === "PENCIL") {
    const segments = state.command.data?.segments || [];
    if (segments.length) {
      const last = segments[segments.length - 1];
      if (last.type === "line") {
        addInferenceLine(
          lines,
          base,
          { x: last.end.x - last.start.x, y: last.end.y - last.start.y },
          "LAST",
          3
        );
      }
    }
  }

  const vec = { x: rawWorld.x - base.x, y: rawWorld.y - base.y };
  const len = Math.hypot(vec.x, vec.y);
  if (len < EPS) return null;

  let best = null;
  for (const line of lines) {
    const dot = clamp((vec.x * line.dir.x + vec.y * line.dir.y) / len, -1, 1);
    const angle = Math.acos(Math.abs(dot));
    if (angle > angleTolVisual) continue;
    const result = distToLine(rawWorld, line.point, {
      x: line.point.x + line.dir.x,
      y: line.point.y + line.dir.y,
    });
    if (result.dist > lineTolVisual) continue;
    if (
      !best ||
      line.priority < best.priority ||
      (line.priority === best.priority && angle < best.angle) ||
      (line.priority === best.priority && Math.abs(angle - best.angle) < 1e-6 && result.dist < best.dist)
    ) {
      best = {
        point: result.proj,
        dist: result.dist,
        angle,
        line,
      };
    }
  }

  if (!best) return null;
  state.inference.line = { point: best.line.point, dir: best.line.dir };
  state.inference.label = best.line.label;
  state.inference.strength = clamp(1 - best.dist / lineTolVisual, 0, 1);
  const canSnapLine = best.dist <= lineTolSnap && best.angle <= angleTolSnap;
  const hits = [];
  const intersectionHit = findGuideIntersection(rawWorld, best.line, worldThreshold, state.command);
  if (intersectionHit) {
    hits.push({ ...intersectionHit, type: "INTERSECT" });
  }
  const alignHit = findGuideAlignedPoint(rawWorld, best.line, worldThreshold, state.command);
  if (alignHit) {
    hits.push({ ...alignHit, type: "ALIGN" });
  }
  const colinearHit = findGuideColinearHit(rawWorld, best.line, worldThreshold, state.command);
  if (colinearHit) {
    hits.push({ ...colinearHit, type: "COLINEAR" });
  }
  if (hits.length) {
    hits.sort((a, b) => a.distToCursor - b.distToCursor);
    const hit = hits[0];
    const isAlign = hit.type === "ALIGN";
    const isColinear = hit.type === "COLINEAR";
    const hintRange = worldThreshold * (isAlign ? 5 : isColinear ? 4 : 6);
    const snapRange = worldThreshold * (isAlign ? 1.25 : isColinear ? 1.1 : 2);
    if (hit.distToCursor <= hintRange) {
      state.inference.hitPoint = hit.point;
      state.inference.hitType = hit.type;
    } else {
      state.inference.hitPoint = null;
      state.inference.hitType = null;
    }
    if (hit.distToCursor <= snapRange) {
      return hit.point;
    }
  }
  if (state.modifiers.shift && !state.inference.lockLine) {
    state.inference.lockLine = {
      point: { ...best.line.point },
      dir: { ...best.line.dir },
      label: best.line.label,
    };
  }
  if (canSnapLine) {
    return best.point;
  }
  return null;
}

function collectTangentCandidates(rawWorld, base, threshold) {
  const candidates = [];
  if (!base) return candidates;
  for (const entity of state.entities) {
    if (!isLayerVisible(entity)) continue;
    if (entity.type !== "circle" && entity.type !== "arc") continue;
    const center = entity.center;
    const radius = entity.radius;
    const d = distance(base, center);
    if (d <= radius + EPS) continue;
    const baseAngle = Math.atan2(base.y - center.y, base.x - center.x);
    const ratio = clamp(radius / d, -1, 1);
    const theta = Math.acos(ratio);
    const angles = [baseAngle + theta, baseAngle - theta];
    for (const angle of angles) {
      if (entity.type === "arc" && !isAngleBetween(entity.startAngle, entity.endAngle, angle, entity.ccw)) {
        continue;
      }
      const point = {
        x: center.x + Math.cos(angle) * radius,
        y: center.y + Math.sin(angle) * radius,
      };
      const dist = distance(rawWorld, point);
      if (dist < threshold) {
        candidates.push({ point, dist });
      }
    }
  }
  return candidates;
}

function selectSnapCandidate(candidatesByType, rawWorld, threshold, priority = SNAP_PRIORITY) {
  for (const type of priority) {
    const list = candidatesByType[type];
    if (!list || !list.length) continue;
    const sorted = list.slice().sort((a, b) => a.dist - b.dist);
    const cycle = state.snapCycle;
    const hasCycle =
      cycle &&
      cycle.type === type &&
      cycle.list?.length === sorted.length &&
      distance(rawWorld, cycle.pointer) < threshold * 0.5;
    let index = 0;
    if (hasCycle) {
      index = clamp(cycle.index || 0, 0, sorted.length - 1);
    }
    state.snapCycle = {
      type,
      list: sorted,
      index,
      pointer: { ...rawWorld },
    };
    return { candidate: sorted[index], type };
  }
  state.snapCycle = null;
  return { candidate: null, type: null };
}

function snapPoint(rawWorld, base) {
  let snapped = { ...rawWorld };
  let snapType = null;
  let snapMeta = null;
  clearInference();

  const pixelThreshold = 10;
  const worldThreshold = pixelThreshold / state.view.scale;
  const pencilMode = state.command?.name === "PENCIL";
  const edgeInfo = getNearestEdgeForInference(rawWorld, worldThreshold, state.command);

  const inferenceThreshold = worldThreshold * 2;
  const inferenceEdgeInfo = getNearestEdgeForInference(rawWorld, inferenceThreshold, state.command);
  updateInferenceAnchor(rawWorld, base, inferenceEdgeInfo, inferenceThreshold);

  if (state.snap.enabled) {
    const mask = state.osnapOverride || state.osnap;
    const candidatesByType = collectBasicCandidates(rawWorld, worldThreshold, mask);

    if (state.snap.basePoint) {
      const d = distance(rawWorld, state.snap.basePoint);
      if (d < worldThreshold) {
        addCandidate(candidatesByType, "BASE", state.snap.basePoint, d);
      }
    }

    if (mask.GRID) {
      const gridPoint = {
        x: Math.round(snapped.x / state.grid.spacing) * state.grid.spacing,
        y: Math.round(snapped.y / state.grid.spacing) * state.grid.spacing,
      };
      const d = distance(rawWorld, gridPoint);
      if (d < worldThreshold) {
        addCandidate(candidatesByType, "GRID", gridPoint, d);
      }
    }

    if (mask.INTERSECTION) {
      const intersections = collectIntersectionCandidates(rawWorld, worldThreshold);
      for (const candidate of intersections) {
        addCandidate(candidatesByType, "INTERSECTION", candidate.point, candidate.dist);
      }
      if (
        (state.command?.name === "COMPASS" || state.command?.name === "PIE") &&
        state.command.data?.center &&
        state.command.data?.radius
      ) {
        const arcHits = collectCompassIntersectionCandidates(
          state.command.data.center,
          state.command.data.radius,
          rawWorld,
          worldThreshold
        );
        for (const candidate of arcHits) {
          addCandidate(candidatesByType, "INTERSECTION", candidate.point, candidate.dist);
        }
      }
    }

    if (mask.NEAREST) {
      const nearest = collectNearestCandidates(rawWorld, worldThreshold);
      for (const candidate of nearest) {
        addCandidate(candidatesByType, "NEAREST", candidate.point, candidate.dist);
      }
    }

    if (pencilMode) {
      const edge = getPencilEdgeProjection(rawWorld, worldThreshold, state.command);
      if (edge) {
        addCandidate(candidatesByType, "EDGE", edge.point, edge.dist, edge);
      }
    }
    if (pencilMode && mask.MID) {
      const mids = collectPencilMidCandidates(rawWorld, worldThreshold, state.command);
      for (const candidate of mids) {
        addCandidate(candidatesByType, "MID", candidate.point, candidate.dist, candidate);
      }
    }

    if ((mask.PERP || mask.PARALLEL) && base && edgeInfo?.dir) {
      if (mask.PARALLEL) {
        const result = distToLine(rawWorld, base, {
          x: base.x + edgeInfo.dir.x,
          y: base.y + edgeInfo.dir.y,
        });
        if (result.dist < worldThreshold) {
          addCandidate(candidatesByType, "PARALLEL", result.proj, result.dist);
        }
      }
      if (mask.PERP) {
        const perp = { x: -edgeInfo.dir.y, y: edgeInfo.dir.x };
        const result = distToLine(rawWorld, base, { x: base.x + perp.x, y: base.y + perp.y });
        if (result.dist < worldThreshold) {
          addCandidate(candidatesByType, "PERP", result.proj, result.dist);
        }
      }
    }

    if (mask.TANGENT && base) {
      const tangents = collectTangentCandidates(rawWorld, base, worldThreshold);
      for (const candidate of tangents) {
        addCandidate(candidatesByType, "TANGENT", candidate.point, candidate.dist);
      }
    }

    const selection = selectSnapCandidate(
      candidatesByType,
      rawWorld,
      worldThreshold,
      pencilMode ? PENCIL_SNAP_PRIORITY : SNAP_PRIORITY
    );
    if (selection.candidate) {
      snapped = { ...selection.candidate.point };
      snapType = selection.type;
      snapMeta = selection.candidate;
    }
  } else {
    state.snapMarker = null;
  }

  const inferenceAllowed = base && !state.modifiers.ctrl;
  if (inferenceAllowed) {
    const inferred = applySketchupInference(rawWorld, base, edgeInfo, worldThreshold);
    if (inferred && (!snapType || snapType === "EDGE")) {
      snapped = { ...inferred };
      snapType = "INFER";
    }
  }

  if (base) {
    snapped = applyAxisConstraints(snapped, base);
  }

  state.snapMarker = snapType
    ? { point: snapped, type: snapType, entity: snapMeta?.entity || null, segmentIndex: snapMeta?.segmentIndex, source: snapMeta?.source, angle: snapMeta?.angle }
    : null;
  return snapped;
}

function cycleSnapCandidate(direction) {
  if (!state.snap.enabled) return;
  if (!state.snapCycle || !state.snapCycle.list || state.snapCycle.list.length < 2) return;
  const count = state.snapCycle.list.length;
  state.snapCycle.index = (state.snapCycle.index + direction + count) % count;
  const base = getCommandBase(state.command);
  if (state.pointer.has) {
    snapPoint(state.pointer.world, base);
  }
}

function formatNumber(value) {
  return Number.parseFloat(value.toFixed(6)).toString();
}

function formatUnit(value) {
  if (!Number.isFinite(value)) return "--";
  return `${value.toFixed(3)}${state.settings.units}`;
}

function formatArea(value) {
  if (!Number.isFinite(value)) return "--";
  return `${value.toFixed(3)}${state.settings.units}2`;
}

function updatePrecisionLog(entry) {
  state.precisionLog.unshift(entry);
  state.precisionLog = state.precisionLog.slice(0, 5);
  precisionLogEl.innerHTML = state.precisionLog.map((item) => `<div>${item}</div>`).join("");
}

function setPrecisionLive(text) {
  if (!precisionLiveEl) return;
  precisionLiveEl.textContent = text || "";
}

function ensureLayer(name) {
  if (!state.layers[name]) {
    state.layers[name] = { name, visible: true };
    state.layerDirty = true;
  }
}

function setActiveLayer(name) {
  ensureLayer(name);
  state.activeLayer = name;
  state.layerDirty = true;
}

function toggleLayerVisibility(name) {
  const layer = state.layers[name];
  if (!layer) return;
  layer.visible = !layer.visible;
  state.layerDirty = true;
}

function renderLayerList() {
  const names = Object.keys(state.layers).sort();
  layerListEl.innerHTML = "";
  for (const name of names) {
    const layer = state.layers[name];
    const item = document.createElement("div");
    item.className = `layer-item${name === state.activeLayer ? " active" : ""}`;
    item.dataset.layer = name;

    const label = document.createElement("span");
    label.className = "layer-label";
    label.textContent = name;

    const vis = document.createElement("span");
    vis.className = `layer-visibility${layer.visible ? "" : " hidden"}`;
    vis.textContent = layer.visible ? "ON" : "OFF";
    vis.dataset.layer = name;
    vis.dataset.action = "toggle";

    const actions = document.createElement("div");
    actions.className = "layer-actions";

    const moveBtn = document.createElement("button");
    moveBtn.className = "layer-btn";
    moveBtn.textContent = "MOVE";
    moveBtn.dataset.layer = name;
    moveBtn.dataset.action = "move";

    const delBtn = document.createElement("button");
    delBtn.className = "layer-btn";
    delBtn.textContent = "DEL";
    delBtn.dataset.layer = name;
    delBtn.dataset.action = "delete";
    if (name === "0") {
      delBtn.disabled = true;
    }

    actions.appendChild(moveBtn);
    actions.appendChild(delBtn);

    item.appendChild(label);
    item.appendChild(vis);
    item.appendChild(actions);
    layerListEl.appendChild(item);
  }
}

function setStatus(text) {
  cmdStatus.textContent = text;
}

function setLiveMeasure(text) {
  state.liveMeasure = text;
}

function updateLiveMeasure(command, point) {
  if (!command || !point) {
    setLiveMeasure(null);
    setPrecisionLive("");
    return;
  }
  if (command.name === "LINE" && command.data.start) {
    const len = distance(command.data.start, point);
    setLiveMeasure(`LEN ${formatUnit(len)}`);
    return;
  }
  if ((command.name === "PLINE" || command.name === "PENCIL") && command.data.current) {
    const seg = distance(command.data.current, point);
    let total = segmentsTotalLength(command.data.segments || []);
    if (command.data.arcMode && command.data.arcStep === 1 && command.data.previewArc) {
      total += arcLength(command.data.previewArc);
      setLiveMeasure(`ARC ${formatUnit(arcLength(command.data.previewArc))} | TOT ${formatUnit(total)}`);
      return;
    }
    total += seg;
    setLiveMeasure(`SEG ${formatUnit(seg)} | TOT ${formatUnit(total)}`);
    return;
  }
  if (command.name === "COMPASS" && command.data.center) {
    if (!command.data.start) {
      const radius = distance(command.data.center, point);
      setLiveMeasure(`R ${formatUnit(radius)}`);
      setPrecisionLive("");
      return;
    }
    const radius = command.data.radius || distance(command.data.center, command.data.start);
    const sweep = command.data.sweep || 0;
    const sweepDeg = (Math.abs(sweep) * 180) / Math.PI;
    const dir = sweep < 0 ? "-" : "+";
    setLiveMeasure(`R ${formatUnit(radius)} A ${dir}${sweepDeg.toFixed(1)}deg`);
    setPrecisionLive(`ARC ${dir}${sweepDeg.toFixed(1)}deg`);
    return;
  }
  if (command.name === "PIE" && command.data.center) {
    if (!command.data.start) {
      const radius = distance(command.data.center, point);
      setLiveMeasure(`R ${formatUnit(radius)}`);
      setPrecisionLive("");
      return;
    }
    const radius = command.data.radius || distance(command.data.center, command.data.start);
    const sweep = command.data.sweep || 0;
    const sweepDeg = (Math.abs(sweep) * 180) / Math.PI;
    const dir = sweep < 0 ? "-" : "+";
    setLiveMeasure(`R ${formatUnit(radius)} A ${dir}${sweepDeg.toFixed(1)}deg`);
    setPrecisionLive(`ARC ${dir}${sweepDeg.toFixed(1)}deg`);
    return;
  }
  if (command.name === "ARC" && command.data.start && command.data.end) {
    const circle = circleFrom3Points(command.data.start, point, command.data.end);
    if (circle) {
      setLiveMeasure(`R ${formatUnit(circle.radius)}`);
      return;
    }
  }
  if (command.name === "ARC3" && command.data.start && command.data.mid) {
    const circle = circleFrom3Points(command.data.start, command.data.mid, point);
    if (circle) {
      setLiveMeasure(`R ${formatUnit(circle.radius)}`);
      return;
    }
  }
  if (command.name === "CIRCLE" && command.data.center) {
    const radius = distance(command.data.center, point);
    setLiveMeasure(`R ${formatUnit(radius)}`);
    return;
  }
  if (command.name === "RECT" && command.data.start) {
    const width = Math.abs(point.x - command.data.start.x);
    const height = Math.abs(point.y - command.data.start.y);
    setLiveMeasure(`W ${formatUnit(width)} H ${formatUnit(height)}`);
    return;
  }
  if (command.name === "MOVE" && command.data.base) {
    const len = distance(command.data.base, point);
    setLiveMeasure(`MOVE ${formatUnit(len)}`);
    return;
  }
  if (command.name === "SCALE" && command.data.base && command.data.ref) {
    const refDist = distance(command.data.base, command.data.ref);
    const newDist = distance(command.data.base, point);
    const factor = refDist < EPS ? 1 : newDist / refDist;
    setLiveMeasure(`SCALE ${formatNumber(factor)}x`);
    return;
  }
  setLiveMeasure(null);
  setPrecisionLive("");
}

function renderCommandSuggestions(filter) {
  const rawValue = (filter || "").toUpperCase();
  const value = rawValue.startsWith("/") ? rawValue.slice(1) : rawValue;
  const list = COMMAND_LIST.filter((cmd) => (value ? cmd.startsWith(value) : true));
  state.commandHints.list = list;
  if (value !== state.commandHints.filter) {
    state.commandHints.activeIndex = list.length ? 0 : -1;
  } else if (state.commandHints.activeIndex >= list.length) {
    state.commandHints.activeIndex = list.length ? 0 : -1;
  }
  state.commandHints.filter = value;
  cmdSuggestionsEl.innerHTML = "";
  for (let i = 0; i < list.length; i += 1) {
    const item = document.createElement("div");
    item.className = `cmd-suggestion${i === state.commandHints.activeIndex ? " active" : ""}`;
    item.textContent = list[i];
    item.dataset.index = String(i);
    cmdSuggestionsEl.appendChild(item);
  }
  if (list.length) {
    cmdSuggestionsEl.classList.add("visible");
  } else {
    cmdSuggestionsEl.classList.remove("visible");
  }
}

function applySuggestion(index) {
  if (index < 0 || index >= state.commandHints.list.length) return;
  cmdInput.value = state.commandHints.list[index];
  renderCommandSuggestions(cmdInput.value);
}

function hideSuggestions() {
  cmdSuggestionsEl.classList.remove("visible");
}

function buildOsnapMask(keys) {
  const mask = {};
  for (const key of OSNAP_KEYS) {
    mask[key] = keys.includes(key);
  }
  return mask;
}

function updateOsnapOverride() {
  const { shift, ctrl, alt } = state.modifiers;
  let override = null;
  if (ctrl && shift) {
    override = buildOsnapMask(["INTERSECTION"]);
  } else if (ctrl && alt) {
    override = buildOsnapMask(["NEAREST"]);
  } else if (alt && shift) {
    override = buildOsnapMask(["CENTER", "QUADRANT"]);
  } else if (ctrl) {
    override = buildOsnapMask(["GRID"]);
  } else if (alt) {
    override = buildOsnapMask(["PERP", "PARALLEL"]);
  }
  state.osnapOverride = override;
  updateHud();
}

function renderSnapBar() {
  if (!snapBarEl) return;
  const mask = state.osnapOverride || state.osnap;
  snapBarEl.classList.toggle("override", Boolean(state.osnapOverride));
  snapBarEl.classList.toggle("disabled", !state.snap.enabled);
  const buttons = snapBarEl.querySelectorAll("button");
  for (const button of buttons) {
    const key = button.dataset.snap;
    if (!key || !(key in mask)) continue;
    button.classList.toggle("active", Boolean(mask[key]));
  }
}

function renderPrecisionLogToggle() {
  if (!logToggleEl) return;
  logToggleEl.textContent = state.ui.logVisible ? "LOG v" : "LOG >";
  precisionLogEl.classList.toggle("hidden", !state.ui.logVisible);
}

function updateHud() {
  hudMode.textContent = state.command ? state.command.name : "IDLE";
  if (!state.snap.enabled) {
    hudSnap.textContent = "OFF";
  } else {
    const mask = state.osnapOverride || state.osnap;
    const snapTokens = [];
    if (mask.INTERSECTION) snapTokens.push("INT");
    if (mask.END) snapTokens.push("END");
    if (mask.MID) snapTokens.push("MID");
    if (mask.CENTER) snapTokens.push("CENTER");
    if (mask.QUADRANT) snapTokens.push("QUAD");
    if (mask.PERP) snapTokens.push("PERP");
    if (mask.PARALLEL) snapTokens.push("PAR");
    if (mask.TANGENT) snapTokens.push("TAN");
    if (mask.NEAREST) snapTokens.push("NEAR");
    if (mask.GRID) snapTokens.push("GRID");
    if (state.snap.basePoint) snapTokens.push("BASE");
    hudSnap.textContent = `${state.osnapOverride ? "OVR " : ""}${snapTokens.join("+") || "ON"}`;
  }
  let axisLabel = "FREE";
  if (state.axisLock) {
    axisLabel = state.axisLock.toUpperCase();
  } else if (state.ortho) {
    axisLabel = "ORTHO";
  } else if (state.polar.enabled) {
    axisLabel = `POLAR ${state.polar.step}`;
  }
  hudAxis.textContent = axisLabel;
  hudGrid.textContent = formatNumber(state.grid.spacing);
  hudLayer.textContent = state.activeLayer;
  hudUnits.textContent = state.settings.units.toUpperCase();
  hudAutosave.textContent = state.settings.autosave ? "ON" : "OFF";
  const selectionInfo = computeSelectionInfo();
  if (state.liveMeasure) {
    hudLive.textContent = state.liveMeasure;
  } else if (!state.command && selectionInfo) {
    hudLive.textContent = `AREA ${formatArea(selectionInfo.area)} PERIM ${formatUnit(selectionInfo.perimeter)}`;
  } else {
    hudLive.textContent = "--";
  }
  hudZoom.textContent = `${formatNumber(state.view.scale / 60)}x`;
  if (state.layerDirty) {
    renderLayerList();
    state.layerDirty = false;
  }
  renderSnapBar();
  renderPrecisionLogToggle();
}

function addEntity(entity) {
  if (!entity.layer) {
    entity.layer = state.activeLayer;
  }
  ensureLayer(entity.layer);
  entity.id = state.nextId++;
  state.entities.push(entity);
}

function getEntityById(id) {
  return state.entities.find((entity) => entity.id === id);
}

function isLayerVisible(entity) {
  const layer = state.layers[entity.layer || "0"];
  return layer ? layer.visible : true;
}

function clearSelection() {
  state.selection.clear();
}

function toggleSelection(id, additive) {
  if (!additive) {
    state.selection.clear();
  }
  if (state.selection.has(id)) {
    state.selection.delete(id);
  } else {
    state.selection.add(id);
  }
}

function computeSelectionInfo() {
  if (!state.selection.size) {
    state.selectionInfo = null;
    state.selectionInfoSignature = "";
    return null;
  }
  const ids = [...state.selection].sort((a, b) => a - b);
  const { loops, circles } = collectRegionLoops(state.entities, state.selection);
  let regions = loops.length + circles.length;
  let area = 0;
  let perimeter = 0;
  for (const loop of loops) {
    const metrics = computeLoopMetrics(loop);
    area += metrics.area;
    perimeter += metrics.perimeter;
  }
  for (const circle of circles) {
    area += Math.PI * circle.radius * circle.radius;
    perimeter += Math.PI * 2 * circle.radius;
  }
  const signature = `${ids.join(",")}|${regions}|${area.toFixed(6)}|${perimeter.toFixed(6)}`;
  if (signature !== state.selectionInfoSignature) {
    state.selectionInfoSignature = signature;
    state.selectionInfo = regions ? { regions, area, perimeter } : null;
    if (state.selectionInfo) {
      updatePrecisionLog(
        `REGION ${regions} AREA ${formatArea(area)} PERIM ${formatUnit(perimeter)}`
      );
    }
  }
  return state.selectionInfo;
}

function pickEntity(worldPoint) {
  const threshold = 8 / state.view.scale;
  let best = null;
  for (const entity of state.entities) {
    if (!isLayerVisible(entity)) continue;
    if (entity.type === "line") {
      const result = distToSegment(worldPoint, entity.p1, entity.p2);
      if (result.dist < threshold && (!best || result.dist < best.dist)) {
        best = { entity, dist: result.dist, hit: result.proj };
      }
    } else if (entity.type === "polyline") {
      for (let i = 0; i < entity.points.length - 1; i += 1) {
        const result = distToSegment(worldPoint, entity.points[i], entity.points[i + 1]);
        if (result.dist < threshold && (!best || result.dist < best.dist)) {
          best = { entity, dist: result.dist, hit: result.proj, segmentIndex: i };
        }
      }
    } else if (entity.type === "xline") {
      const result = distToLine(worldPoint, entity.point, {
        x: entity.point.x + entity.dir.x,
        y: entity.point.y + entity.dir.y,
      });
      if (result.dist < threshold && (!best || result.dist < best.dist)) {
        best = { entity, dist: result.dist, hit: result.proj };
      }
    } else if (entity.type === "arc") {
      const dist = distToArc(worldPoint, entity);
      if (dist < threshold && (!best || dist < best.dist)) {
        const angle = Math.atan2(worldPoint.y - entity.center.y, worldPoint.x - entity.center.x);
        const proj = {
          x: entity.center.x + Math.cos(angle) * entity.radius,
          y: entity.center.y + Math.sin(angle) * entity.radius,
        };
        best = { entity, dist, hit: proj };
      }
    } else if (entity.type === "circle") {
      const angle = Math.atan2(worldPoint.y - entity.center.y, worldPoint.x - entity.center.x);
      const proj = {
        x: entity.center.x + Math.cos(angle) * entity.radius,
        y: entity.center.y + Math.sin(angle) * entity.radius,
      };
      const dist = Math.abs(distance(worldPoint, proj));
      if (dist < threshold && (!best || dist < best.dist)) {
        best = { entity, dist, hit: proj };
      }
    }
  }
  return best;
}

function getLineFromHit(hit) {
  if (!hit) return null;
  if (hit.entity.type === "line") {
    return { entity: hit.entity, p1: hit.entity.p1, p2: hit.entity.p2, segmentIndex: null };
  }
  if (hit.entity.type === "polyline" && hit.segmentIndex !== undefined) {
    const idx = hit.segmentIndex;
    return {
      entity: hit.entity,
      p1: hit.entity.points[idx],
      p2: hit.entity.points[idx + 1],
      segmentIndex: idx,
    };
  }
  return null;
}

function buildGuideFromLine(line, point, perpendicular) {
  if (!line) return null;
  const dir = normalizeVector({ x: line.p2.x - line.p1.x, y: line.p2.y - line.p1.y });
  if (Math.hypot(dir.x, dir.y) < EPS) return null;
  const guideDir = perpendicular ? { x: -dir.y, y: dir.x } : dir;
  return {
    type: "xline",
    point: { ...point },
    dir: guideDir,
    layer: line.entity?.layer || state.activeLayer,
  };
}

function updateHitEndpoint(hit, intersection, pickPoint) {
  if (!hit) return false;
  if (hit.entity.type === "line") {
    const pickDistP1 = distance(pickPoint, hit.entity.p1);
    const pickDistP2 = distance(pickPoint, hit.entity.p2);
    if (pickDistP1 < pickDistP2) {
      hit.entity.p1 = intersection;
    } else {
      hit.entity.p2 = intersection;
    }
    return true;
  }
  if (hit.entity.type === "polyline" && hit.segmentIndex !== undefined) {
    const idx = hit.segmentIndex;
    const p1 = hit.entity.points[idx];
    const p2 = hit.entity.points[idx + 1];
    const pickDistP1 = distance(pickPoint, p1);
    const pickDistP2 = distance(pickPoint, p2);
    if (pickDistP1 < pickDistP2) {
      hit.entity.points[idx] = intersection;
    } else {
      hit.entity.points[idx + 1] = intersection;
    }
    return true;
  }
  return false;
}

function updateHitEndpointByDirection(hit, intersection, dir, target) {
  if (!hit) return false;
  if (hit.entity.type === "line") {
    moveLineEndpoint(hit.entity, intersection, dir, target);
    return true;
  }
  if (hit.entity.type === "polyline" && hit.segmentIndex !== undefined) {
    const idx = hit.segmentIndex;
    const p1 = hit.entity.points[idx];
    const p2 = hit.entity.points[idx + 1];
    const v1 = { x: p1.x - intersection.x, y: p1.y - intersection.y };
    const v2 = { x: p2.x - intersection.x, y: p2.y - intersection.y };
    if (dot(v1, dir) > dot(v2, dir)) {
      hit.entity.points[idx] = target;
    } else {
      hit.entity.points[idx + 1] = target;
    }
    return true;
  }
  return false;
}

function getBoundaryPoints(boundary) {
  if (!boundary) return null;
  if (boundary.p1 && boundary.p2) {
    return [boundary.p1, boundary.p2];
  }
  if (boundary.type === "line") {
    return [boundary.p1, boundary.p2];
  }
  if (boundary.type === "xline") {
    return [boundary.point, { x: boundary.point.x + boundary.dir.x, y: boundary.point.y + boundary.dir.y }];
  }
  return null;
}

function getRectBounds(a, b) {
  return {
    minX: Math.min(a.x, b.x),
    maxX: Math.max(a.x, b.x),
    minY: Math.min(a.y, b.y),
    maxY: Math.max(a.y, b.y),
  };
}

function rectContainsPoint(rect, point) {
  return point.x >= rect.minX && point.x <= rect.maxX && point.y >= rect.minY && point.y <= rect.maxY;
}

function segmentIntersectsRect(a, b, rect) {
  if (rectContainsPoint(rect, a) || rectContainsPoint(rect, b)) return true;
  const r1 = { x: rect.minX, y: rect.minY };
  const r2 = { x: rect.maxX, y: rect.minY };
  const r3 = { x: rect.maxX, y: rect.maxY };
  const r4 = { x: rect.minX, y: rect.maxY };
  const edges = [
    [r1, r2],
    [r2, r3],
    [r3, r4],
    [r4, r1],
  ];
  for (const [p1, p2] of edges) {
    const inter = lineIntersection(a, b, p1, p2);
    if (!inter) continue;
    if (pointOnSegment(inter, a, b) && pointOnSegment(inter, p1, p2)) {
      return true;
    }
  }
  return false;
}

function removePolylineSegment(entity, segmentIndex) {
  const points = entity.points;
  if (!points || points.length < 2) return [];
  const closed = isClosedPolyline(points);
  if (!closed) {
    const first = points.slice(0, segmentIndex + 1);
    const second = points.slice(segmentIndex + 1);
    const result = [];
    if (first.length >= 2) result.push(first);
    if (second.length >= 2) result.push(second);
    return result;
  }
  const core = points.slice(0, -1);
  const before = core.slice(0, segmentIndex + 1);
  const after = core.slice(segmentIndex + 1);
  const combined = after.concat(before);
  if (combined.length >= 2) {
    return [combined];
  }
  return [];
}

function removeEntity(entity) {
  state.entities = state.entities.filter((item) => item.id !== entity.id);
  state.selection.delete(entity.id);
}

function collectSegmentIntersectionsForErase(segment, excludeEntity, excludeSegmentIndex) {
  const intersections = [];
  const segments = collectLineSegments();
  for (const other of segments) {
    if (other.entity === excludeEntity && other.segmentIndex === excludeSegmentIndex) continue;
    const inter = lineIntersection(segment.start, segment.end, other.a, other.b);
    if (!inter) continue;
    if (!pointOnSegment(inter, segment.start, segment.end)) continue;
    if (!pointOnSegment(inter, other.a, other.b)) continue;
    intersections.push({ t: segmentParam(segment.start, segment.end, inter), point: inter });
  }
  for (const entity of state.entities) {
    if (!isLayerVisible(entity)) continue;
    if (entity.type !== "xline") continue;
    if (entity === excludeEntity) continue;
    const inter = lineIntersection(
      segment.start,
      segment.end,
      entity.point,
      { x: entity.point.x + entity.dir.x, y: entity.point.y + entity.dir.y }
    );
    if (!inter) continue;
    if (!pointOnSegment(inter, segment.start, segment.end)) continue;
    intersections.push({ t: segmentParam(segment.start, segment.end, inter), point: inter });
  }
  const circles = collectCircleArcs();
  for (const circle of circles) {
    if (circle.entity === excludeEntity) continue;
    const hits = lineCircleIntersections(segment.start, segment.end, circle.center, circle.radius);
    for (const hit of hits) {
      if (hit.t < -1e-6 || hit.t > 1 + 1e-6) continue;
      if (circle.type === "arc" && !pointOnArc(hit.point, circle)) continue;
      intersections.push({ t: hit.t, point: hit.point });
    }
  }
  return intersections;
}

function getEraseInterval(segment, hitPoint, preserveOnly) {
  const clickT = clamp(segmentParam(segment.start, segment.end, hitPoint), 0, 1);
  const intersections = collectSegmentIntersectionsForErase(segment, segment.entity, segment.segmentIndex);
  const ts = intersections
    .map((hit) => hit.t)
    .filter((t) => t > 1e-6 && t < 1 - 1e-6);
  if (preserveOnly && ts.length === 0) {
    return null;
  }
  ts.push(0, 1);
  ts.sort((a, b) => a - b);
  let start = 0;
  let end = 1;
  for (let i = 0; i < ts.length - 1; i += 1) {
    if (clickT >= ts[i] - 1e-6 && clickT <= ts[i + 1] + 1e-6) {
      start = ts[i];
      end = ts[i + 1];
      break;
    }
  }
  if (end - start < 1e-6) return null;
  return { start, end };
}

function eraseLineSegment(entity, segmentIndex, interval) {
  const p1 = segmentIndex === null ? entity.p1 : entity.points[segmentIndex];
  const p2 = segmentIndex === null ? entity.p2 : entity.points[segmentIndex + 1];
  if (!p1 || !p2) return 0;
  const cutStart = {
    x: p1.x + (p2.x - p1.x) * interval.start,
    y: p1.y + (p2.y - p1.y) * interval.start,
  };
  const cutEnd = {
    x: p1.x + (p2.x - p1.x) * interval.end,
    y: p1.y + (p2.y - p1.y) * interval.end,
  };
  if (entity.type === "line") {
    removeEntity(entity);
    let created = 0;
    if (!pointsClose(p1, cutStart)) {
      addEntity({ type: "line", p1, p2: cutStart, layer: entity.layer });
      created += 1;
    }
    if (!pointsClose(cutEnd, p2)) {
      addEntity({ type: "line", p1: cutEnd, p2, layer: entity.layer });
      created += 1;
    }
    return created > 0 ? 1 : 0;
  }
  if (entity.type === "polyline") {
    const closed = isClosedPolyline(entity.points);
    const core = closed ? entity.points.slice(0, -1) : entity.points.slice();
    if (!core.length) return 0;
    if (!closed) {
      const before = entity.points.slice(0, segmentIndex + 1);
      const after = entity.points.slice(segmentIndex + 1);
      const first = interval.start > 0 ? before.slice(0, -1).concat([cutStart]) : before;
      const second = interval.end < 1 ? [cutEnd].concat(after.slice(1)) : after;
      removeEntity(entity);
      let created = 0;
      if (first.length >= 2) {
        addEntity({ type: "polyline", points: first, layer: entity.layer });
        created += 1;
      }
      if (second.length >= 2) {
        addEntity({ type: "polyline", points: second, layer: entity.layer });
        created += 1;
      }
      return created > 0 ? 1 : 0;
    }
    const count = core.length;
    const startIdx = (segmentIndex + 1) % count;
    const ordered = [];
    for (let i = 0; i < count; i += 1) {
      ordered.push({ ...core[(startIdx + i) % count] });
    }
    if (interval.end < 1) {
      ordered[0] = cutEnd;
    }
    if (interval.start > 0) {
      ordered[ordered.length - 1] = cutStart;
    }
    const pruned = [];
    for (const point of ordered) {
      if (!pruned.length || !pointsClose(pruned[pruned.length - 1], point)) {
        pruned.push(point);
      }
    }
    removeEntity(entity);
    if (pruned.length >= 2) {
      addEntity({ type: "polyline", points: pruned, layer: entity.layer });
      return 1;
    }
    return 0;
  }
  return 0;
}

function collectArcIntersectionsForErase(entity) {
  const intersections = [];
  const segments = collectLineSegments();
  for (const segment of segments) {
    if (segment.entity === entity) continue;
    const hits = lineCircleIntersections(segment.a, segment.b, entity.center, entity.radius);
    for (const hit of hits) {
      if (hit.t < -1e-6 || hit.t > 1 + 1e-6) continue;
      if (entity.type === "arc" && !pointOnArc(hit.point, entity)) continue;
      const angle = Math.atan2(hit.point.y - entity.center.y, hit.point.x - entity.center.x);
      const t = entity.type === "circle"
        ? normalizeAngle(angle) / (Math.PI * 2)
        : arcParamFromAngle(entity, angle);
      if (t === null) continue;
      intersections.push({ t });
    }
  }
  const circles = collectCircleArcs();
  for (const circle of circles) {
    if (circle.entity === entity) continue;
    const points = circleCircleIntersections(entity.center, entity.radius, circle.center, circle.radius);
    for (const point of points) {
      if (entity.type === "arc" && !pointOnArc(point, entity)) continue;
      if (circle.type === "arc" && !pointOnArc(point, circle)) continue;
      const angle = Math.atan2(point.y - entity.center.y, point.x - entity.center.x);
      const t = entity.type === "circle"
        ? normalizeAngle(angle) / (Math.PI * 2)
        : arcParamFromAngle(entity, angle);
      if (t === null) continue;
      intersections.push({ t });
    }
  }
  return intersections;
}

function getArcEraseInterval(entity, hitPoint, preserveOnly) {
  const angle = Math.atan2(hitPoint.y - entity.center.y, hitPoint.x - entity.center.x);
  const clickT = entity.type === "circle"
    ? normalizeAngle(angle) / (Math.PI * 2)
    : arcParamFromAngle(entity, angle);
  if (clickT === null) return null;
  const intersections = collectArcIntersectionsForErase(entity);
  const ts = intersections.map((hit) => hit.t).filter((t) => t > 1e-6 && t < 1 - 1e-6);
  if (preserveOnly && ts.length === 0) return null;
  ts.push(0, 1);
  ts.sort((a, b) => a - b);
  let start = 0;
  let end = 1;
  for (let i = 0; i < ts.length - 1; i += 1) {
    if (clickT >= ts[i] - 1e-6 && clickT <= ts[i + 1] + 1e-6) {
      start = ts[i];
      end = ts[i + 1];
      break;
    }
  }
  if (end - start < 1e-6) return null;
  return { start, end };
}

function arcSegmentFromInterval(entity, interval) {
  const arc = entity.type === "circle"
    ? {
        center: entity.center,
        radius: entity.radius,
        startAngle: 0,
        endAngle: Math.PI * 2,
        ccw: true,
      }
    : entity;
  const sweep = entity.type === "circle" ? Math.PI * 2 : arcSweepRadians(arc);
  const startAngle = arc.startAngle + sweep * interval.start;
  const endAngle = arc.startAngle + sweep * interval.end;
  return { center: arc.center, radius: arc.radius, startAngle, endAngle, ccw: arc.ccw };
}

function eraseArcSegment(entity, interval) {
  const sweep = entity.type === "circle" ? Math.PI * 2 : arcSweepRadians(entity);
  const total = Math.abs(sweep);
  if (total < EPS) return 0;
  if (interval.start <= 1e-6 && interval.end >= 1 - 1e-6) {
    removeEntity(entity);
    return 1;
  }
  const segments = entity.type === "circle"
    ? buildCircleSegments(entity, [interval.start, interval.end])
    : buildArcSegments(entity, [interval.start, interval.end]);
  if (!segments.length) return 0;
  const kept = [];
  if (interval.start > 0) {
    const keep = segments[0];
    if (keep) kept.push(keep);
  }
  if (interval.end < 1) {
    const keep = segments[segments.length - 1];
    if (keep) kept.push(keep);
  }
  removeEntity(entity);
  for (const keep of kept) {
    addEntity(keep);
  }
  return kept.length ? 1 : 0;
}

function getEntityEndpoints(entity) {
  if (entity.type === "line") return [entity.p1, entity.p2];
  if (entity.type === "arc") return [arcEndpoint(entity, true), arcEndpoint(entity, false)];
  if (entity.type === "polyline") return [entity.points[0], entity.points[entity.points.length - 1]];
  return null;
}

function eraseChainFromEntity(entity) {
  const toRemove = new Set();
  const queue = [entity];
  while (queue.length) {
    const current = queue.pop();
    if (!current || toRemove.has(current)) continue;
    toRemove.add(current);
    const endpoints = getEntityEndpoints(current);
    if (!endpoints) continue;
    for (const candidate of state.entities) {
      if (toRemove.has(candidate)) continue;
      const candidateEndpoints = getEntityEndpoints(candidate);
      if (!candidateEndpoints) continue;
      for (const a of endpoints) {
        for (const b of candidateEndpoints) {
          if (pointsClose(a, b, 1e-5)) {
            queue.push(candidate);
            break;
          }
        }
      }
    }
  }
  if (!toRemove.size) return 0;
  state.entities = state.entities.filter((entityItem) => !toRemove.has(entityItem));
  for (const removed of toRemove) {
    if (removed.id) {
      state.selection.delete(removed.id);
    }
  }
  return toRemove.size;
}

function trimHitWithBoundary(hit, pickPoint, boundary) {
  const hitLine = getLineFromHit(hit);
  if (!hitLine) return false;
  const boundaryPoints = getBoundaryPoints(boundary);
  if (!boundaryPoints) return false;
  const inter = lineIntersection(hitLine.p1, hitLine.p2, boundaryPoints[0], boundaryPoints[1]);
  if (!inter) return false;
  if (!pointOnSegment(inter, hitLine.p1, hitLine.p2)) return false;
  return updateHitEndpoint(hit, inter, pickPoint);
}

function findClosestIntersectionForSegment(line, pickPoint) {
  if (!line) return null;
  let best = null;
  const segments = collectLineSegments();
  for (const segment of segments) {
    if (segment.entity === line.entity) continue;
    const inter = lineIntersection(line.p1, line.p2, segment.a, segment.b);
    if (!inter) continue;
    if (!pointOnSegment(inter, line.p1, line.p2)) continue;
    if (!pointOnSegment(inter, segment.a, segment.b)) continue;
    const dist = distance(pickPoint, inter);
    if (!best || dist < best.dist) {
      best = { point: inter, dist };
    }
  }
  for (const entity of state.entities) {
    if (!isLayerVisible(entity)) continue;
    if (entity.type !== "xline") continue;
    const inter = lineIntersection(
      line.p1,
      line.p2,
      entity.point,
      { x: entity.point.x + entity.dir.x, y: entity.point.y + entity.dir.y }
    );
    if (!inter) continue;
    if (!pointOnSegment(inter, line.p1, line.p2)) continue;
    const dist = distance(pickPoint, inter);
    if (!best || dist < best.dist) {
      best = { point: inter, dist };
    }
  }
  const circles = collectCircleArcs();
  for (const circle of circles) {
    if (circle.entity === line.entity) continue;
    const hits = lineCircleIntersections(line.p1, line.p2, circle.center, circle.radius);
    for (const hit of hits) {
      if (hit.t < -1e-6 || hit.t > 1 + 1e-6) continue;
      if (circle.type === "arc" && !pointOnArc(hit.point, circle)) continue;
      const dist = distance(pickPoint, hit.point);
      if (!best || dist < best.dist) {
        best = { point: hit.point, dist };
      }
    }
  }
  return best;
}

function snapshotSelection() {
  const snapshot = new Map();
  for (const id of state.selection) {
    const entity = getEntityById(id);
    if (!entity) continue;
    snapshot.set(id, JSON.parse(JSON.stringify(entity)));
  }
  return snapshot;
}

function restoreSnapshot(snapshot) {
  for (const [id, value] of snapshot.entries()) {
    const entity = getEntityById(id);
    if (!entity) continue;
    Object.assign(entity, JSON.parse(JSON.stringify(value)));
  }
}

function applyTranslation(snapshot, delta) {
  for (const id of state.selection) {
    const original = snapshot.get(id);
    const entity = getEntityById(id);
    if (!original || !entity) continue;
    if (entity.type === "line") {
      entity.p1 = { x: original.p1.x + delta.x, y: original.p1.y + delta.y };
      entity.p2 = { x: original.p2.x + delta.x, y: original.p2.y + delta.y };
    } else if (entity.type === "polyline") {
      entity.points = original.points.map((pt) => ({ x: pt.x + delta.x, y: pt.y + delta.y }));
    } else if (entity.type === "xline") {
      entity.point = { x: original.point.x + delta.x, y: original.point.y + delta.y };
    } else if (entity.type === "dim") {
      entity.p1 = { x: original.p1.x + delta.x, y: original.p1.y + delta.y };
      entity.p2 = { x: original.p2.x + delta.x, y: original.p2.y + delta.y };
      entity.offset = { x: original.offset.x + delta.x, y: original.offset.y + delta.y };
    } else if (entity.type === "arc") {
      entity.center = { x: original.center.x + delta.x, y: original.center.y + delta.y };
    } else if (entity.type === "circle") {
      entity.center = { x: original.center.x + delta.x, y: original.center.y + delta.y };
    }
  }
}

function applyScale(snapshot, base, factor) {
  for (const id of state.selection) {
    const original = snapshot.get(id);
    const entity = getEntityById(id);
    if (!original || !entity) continue;
    const scalePoint = (pt) => ({
      x: base.x + (pt.x - base.x) * factor,
      y: base.y + (pt.y - base.y) * factor,
    });

    if (entity.type === "line") {
      entity.p1 = scalePoint(original.p1);
      entity.p2 = scalePoint(original.p2);
    } else if (entity.type === "polyline") {
      entity.points = original.points.map(scalePoint);
    } else if (entity.type === "xline") {
      entity.point = scalePoint(original.point);
    } else if (entity.type === "dim") {
      entity.p1 = scalePoint(original.p1);
      entity.p2 = scalePoint(original.p2);
      entity.offset = scalePoint(original.offset);
    } else if (entity.type === "arc") {
      entity.center = scalePoint(original.center);
      entity.radius = original.radius * factor;
    } else if (entity.type === "circle") {
      entity.center = scalePoint(original.center);
      entity.radius = original.radius * factor;
    }
  }
}

function isDoubleKey(key) {
  const now = performance.now();
  const last = state.lastKeyTime.get(key) || 0;
  state.lastKeyTime.set(key, now);
  return now - last < 320;
}

const offsetHandler = {
  start(command) {
    command.step = 0;
    command.data = { target: null, distance: null, preview: null, mode: command.name };
    setStatus(`${command.name}: pick line or polyline`);
  },
  pointerDown(command, point) {
    if (command.step === 0) {
      const hit = pickEntity(point);
      if (!hit) return;
      if (hit.entity.type !== "line" && hit.entity.type !== "polyline") return;
      command.data.target = hit.entity;
      command.step = 1;
      setStatus(`${command.name}: enter distance`);
      return;
    }
    if (command.step === 2) {
      const nextEntity = buildOffsetEntity(command.data.target, command.data.distance, point, command.data.mode);
      if (nextEntity) {
        addEntity(nextEntity);
        updatePrecisionLog(`${command.data.mode} ${formatUnit(command.data.distance)}`);
        command.data.changed = true;
      }
      finishCommand();
    }
  },
  pointerMove(command, point) {
    if (command.step !== 2) return;
    if (!command.data.target || command.data.distance === null) return;
    command.data.preview = buildOffsetEntity(command.data.target, command.data.distance, point, command.data.mode);
  },
  input(command, value) {
    if (command.step !== 1) return false;
    const distanceValue = parseNumberToken(value);
    if (distanceValue === null) return false;
    const dist = Math.abs(distanceValue);
    if (dist < EPS) return true;
    command.data.distance = dist;
    const isInsetOutset = command.data.mode === "INSET" || command.data.mode === "OUTSET";
    if (isInsetOutset && command.data.target?.type === "polyline" && isClosedPolyline(command.data.target.points)) {
      const nextEntity = buildOffsetEntity(command.data.target, dist, null, command.data.mode);
      if (nextEntity) {
        addEntity(nextEntity);
        updatePrecisionLog(`${command.data.mode} ${formatUnit(dist)}`);
        command.data.changed = true;
      }
      finishCommand();
      return true;
    }
    command.step = 2;
    setStatus(`${command.data.mode}: pick side`);
    return true;
  },
  finish(command) {
    command.data.preview = null;
    setStatus("READY");
  },
};

const arrayHandler = {
  start(command) {
    command.step = 0;
    command.data = { base: null, previewOffset: null, count: 2 };
    if (state.selection.size) {
      command.step = 1;
      setStatus("ARRAY: pick base point");
    } else {
      setStatus("ARRAY: pick entity");
    }
  },
  pointerDown(command, point) {
    if (command.step === 0) {
      const hit = pickEntity(point);
      if (!hit) return;
      clearSelection();
      state.selection.add(hit.entity.id);
      command.step = 1;
      setStatus("ARRAY: pick base point");
      return;
    }
    if (command.step === 1) {
      command.data.base = point;
      command.step = 2;
      setStatus("ARRAY: pick offset or type count");
      return;
    }
    if (command.step === 2 && command.data.base) {
      const offset = { x: point.x - command.data.base.x, y: point.y - command.data.base.y };
      if (Math.hypot(offset.x, offset.y) < EPS) return;
      const clones = buildArrayEntities(getSelectedEntities(), offset, command.data.count);
      if (clones.length) {
        for (const clone of clones) {
          addEntity(clone);
        }
        updatePrecisionLog(`ARRAY ${command.data.count}`);
        command.data.changed = true;
      }
      finishCommand();
    }
  },
  pointerMove(command, point) {
    if (command.step !== 2 || !command.data.base) return;
    command.data.previewOffset = { x: point.x - command.data.base.x, y: point.y - command.data.base.y };
  },
  input(command, value) {
    if (command.step < 1) return false;
    const trimmed = value.trim();
    if (!trimmed) return false;
    if (!/[,<@]/.test(trimmed)) {
      const countValue = parseNumberToken(trimmed);
      if (countValue !== null) {
        const count = Math.max(2, Math.round(countValue));
        command.data.count = count;
        setStatus(`ARRAY: count ${count}, pick offset`);
        return true;
      }
    }
    if (command.step === 2 && command.data.base) {
      const base = command.data.base;
      const dir = { x: state.pointer.world.x - base.x, y: state.pointer.world.y - base.y };
      const point = parseCoordinateInput(trimmed, base, dir);
      if (point) {
        const offset = { x: point.x - base.x, y: point.y - base.y };
        if (Math.hypot(offset.x, offset.y) < EPS) return true;
        const clones = buildArrayEntities(getSelectedEntities(), offset, command.data.count);
        if (clones.length) {
          for (const clone of clones) {
            addEntity(clone);
          }
          updatePrecisionLog(`ARRAY ${command.data.count}`);
          command.data.changed = true;
        }
        finishCommand();
        return true;
      }
    }
    return false;
  },
  finish(command) {
    command.data.previewOffset = null;
    setStatus("READY");
  },
};

function createGuideHandler(mode, perpendicular) {
  return {
    start(command) {
      command.step = 0;
      command.data = { line: null, preview: null };
      setStatus(`${mode}: pick line or segment`);
    },
    pointerDown(command, point) {
      if (command.step === 0) {
        const hit = pickEntity(point);
        const line = getLineFromHit(hit);
        if (!line) return;
        command.data.line = line;
        command.step = 1;
        setStatus(`${mode}: pick point`);
        return;
      }
      if (command.step === 1) {
        const guide = buildGuideFromLine(command.data.line, point, perpendicular);
        if (guide) {
          addEntity(guide);
          updatePrecisionLog(`${mode} GUIDE`);
          command.data.changed = true;
        }
        finishCommand();
      }
    },
    pointerMove(command, point) {
      if (command.step !== 1 || !command.data.line) return;
      command.data.preview = buildGuideFromLine(command.data.line, point, perpendicular);
    },
    finish(command) {
      command.data.preview = null;
      setStatus("READY");
    },
  };
}

const parallelHandler = createGuideHandler("PARALLEL", false);
const perpHandler = createGuideHandler("PERP", true);

function updateArcSweep(command, point) {
  const center = command.data.center;
  if (!center || !point) return;
  const angle = Math.atan2(point.y - center.y, point.x - center.x);
  let startAngle = command.data.startAngle;
  if (!Number.isFinite(startAngle)) {
    startAngle = angle;
    command.data.startAngle = startAngle;
  }
  if (!Number.isFinite(command.data.lastAngle)) {
    command.data.lastAngle = startAngle;
  }
  if (!Number.isFinite(command.data.accumulatedDelta)) {
    command.data.accumulatedDelta = 0;
  }
  const delta = normalizeDeltaAngle(angle - command.data.lastAngle);
  command.data.accumulatedDelta += delta;
  command.data.lastAngle = angle;
  const dir = command.data.arcDir ?? 1;
  let sweep = dir * command.data.accumulatedDelta;
  const sweepAbs = Math.abs(sweep);
  const snapTol = (1.5 * Math.PI) / 180;
  const snapAngles = [0, 45, 90, 135, 180, 270, 360];
  for (const deg of snapAngles) {
    const rad = (deg * Math.PI) / 180;
    if (Math.abs(sweepAbs - rad) <= snapTol) {
      sweep = dir * rad;
      break;
    }
  }
  command.data.sweep = sweep;
  command.data.endAngle = startAngle + sweep;
  if (command.data.radius) {
    command.data.previewEnd = {
      x: center.x + Math.cos(command.data.endAngle) * command.data.radius,
      y: center.y + Math.sin(command.data.endAngle) * command.data.radius,
    };
  }
}

const pencilHandler = {
  start(command) {
    command.step = 0;
    command.data = {
      start: null,
      current: null,
      segments: [],
      preview: null,
      previewArc: null,
      arcMode: false,
      arcStep: 0,
      arcEnd: null,
      closePreview: false,
      forceClose: false,
    };
    setStatus("PENCIL: pick start point");
  },
  pointerDown(command, point) {
    const edgeMeta = state.snapMarker?.type === "EDGE" ? state.snapMarker : null;
    const midMeta = state.snapMarker?.type === "MID" ? state.snapMarker : null;
    if (edgeMeta) {
      if (edgeMeta.source === "entity") {
        splitEntityAtPoint(edgeMeta);
      } else if (edgeMeta.source === "pencil") {
        splitPencilSegment(command, edgeMeta);
      }
    } else if (midMeta && midMeta.source === "pencil") {
      splitPencilSegment(command, midMeta);
    }
    if (command.step === 0) {
      command.data.start = point;
      command.data.current = point;
      command.step = 1;
      if (command.data.arcMode) {
        setStatus("PENCIL ARC: pick end point");
      } else {
        setStatus("PENCIL: pick next point, Enter to finish");
      }
      return;
    }
    if (command.step !== 1) return;
    const start = command.data.start;
    const current = command.data.current;
    if (!start || !current) return;
    if (command.data.arcMode) {
      if (command.data.arcStep === 0) {
        command.data.arcEnd = point;
        command.data.arcStep = 1;
        setStatus("PENCIL ARC: pick bulge point");
        return;
      }
      if (command.data.arcStep === 1) {
        const arcEnd = command.data.arcEnd;
        if (!arcEnd) return;
        const circle = circleFrom3Points(current, point, arcEnd);
        if (circle) {
          const startAngle = Math.atan2(current.y - circle.center.y, current.x - circle.center.x);
          const midAngle = Math.atan2(point.y - circle.center.y, point.x - circle.center.x);
          const endAngle = Math.atan2(arcEnd.y - circle.center.y, arcEnd.x - circle.center.x);
          const ccw = isAngleBetween(startAngle, endAngle, midAngle, true);
          command.data.segments.push({
            type: "arc",
            center: circle.center,
            radius: circle.radius,
            startAngle,
            endAngle,
            ccw,
          });
        } else {
          command.data.segments.push({ type: "line", start: current, end: arcEnd });
        }
        command.data.current = arcEnd;
        command.data.arcStep = 0;
        command.data.arcEnd = null;
        command.data.previewArc = null;
        if (command.data.arcMode) {
          setStatus("PENCIL ARC: pick end point");
        } else {
          setStatus("PENCIL: pick next point, Enter to finish");
        }
        return;
      }
      return;
    }
    const closeThreshold = getPencilCloseTolerance(command);
    let target = point;
    let shouldClose = false;
    if (command.data.segments.length >= 2 && distance(point, start) <= closeThreshold) {
      target = start;
      shouldClose = true;
    }
    const intersections = collectSegmentIntersections(current, target);
    if (applySegmentSplits(intersections)) {
      command.data.changed = true;
    }
    const inserts = intersections
      .filter((hit) => hit.t > 1e-6 && hit.t < 1 - 1e-6)
      .sort((a, b) => a.t - b.t);
    let prev = current;
    for (const hit of inserts) {
      const nextPoint = { ...hit.point };
      if (!pointsClose(prev, nextPoint)) {
        command.data.segments.push({ type: "line", start: prev, end: nextPoint });
      }
      prev = nextPoint;
    }
    if (!pointsClose(prev, target)) {
      command.data.segments.push({ type: "line", start: prev, end: target });
    }
    command.data.current = target;
    command.data.closePreview = false;
    if (shouldClose) {
      finishCommand();
    }
  },
  pointerMove(command, point) {
    if (command.step === 1) {
      if (command.data.arcMode && command.data.arcStep === 1 && command.data.arcEnd) {
        const circle = circleFrom3Points(command.data.current, point, command.data.arcEnd);
        if (circle) {
          const startAngle = Math.atan2(
            command.data.current.y - circle.center.y,
            command.data.current.x - circle.center.x
          );
          const midAngle = Math.atan2(point.y - circle.center.y, point.x - circle.center.x);
          const endAngle = Math.atan2(
            command.data.arcEnd.y - circle.center.y,
            command.data.arcEnd.x - circle.center.x
          );
          const ccw = isAngleBetween(startAngle, endAngle, midAngle, true);
          command.data.previewArc = {
            center: circle.center,
            radius: circle.radius,
            startAngle,
            endAngle,
            ccw,
          };
        } else {
          command.data.previewArc = null;
        }
        command.data.preview = point;
      } else {
        command.data.preview = point;
      }
      command.data.closePreview = false;
      if (!command.data.arcMode && command.data.start && command.data.segments.length >= 2) {
        const closeThreshold = getPencilCloseTolerance(command);
        if (distance(point, command.data.start) <= closeThreshold) {
          command.data.closePreview = true;
        }
      }
    }
  },
  finish(command) {
    const segments = command.data.segments || [];
    if (
      command.data.forceClose &&
      segments.length >= 2 &&
      command.data.start &&
      command.data.current &&
      !pointsClose(command.data.start, command.data.current)
    ) {
      segments.push({ type: "line", start: command.data.current, end: command.data.start });
      command.data.current = command.data.start;
    }
    const total = segmentsTotalLength(segments);
    if (segments.length) {
      let polyPoints = [];
      for (const segment of segments) {
        if (segment.type === "line") {
          if (!polyPoints.length) {
            polyPoints.push({ ...segment.start });
          } else if (!pointsClose(polyPoints[polyPoints.length - 1], segment.start)) {
            polyPoints.push({ ...segment.start });
          }
          polyPoints.push({ ...segment.end });
          continue;
        }
        if (polyPoints.length >= 2) {
          addEntity({ type: "polyline", points: polyPoints });
          polyPoints = [];
        }
        if (segment.type === "arc") {
          addEntity({
            type: "arc",
            center: segment.center,
            radius: segment.radius,
            startAngle: segment.startAngle,
            endAngle: segment.endAngle,
            ccw: segment.ccw,
          });
        }
      }
      if (polyPoints.length >= 2) {
        addEntity({ type: "polyline", points: polyPoints });
      }
      updatePrecisionLog(`PENCIL ${formatUnit(total)}`);
      command.data.changed = true;
    }
    command.data.preview = null;
    command.data.previewArc = null;
    setStatus("READY");
  },
};

const commandHandlers = {
  LINE: {
    start(command) {
      command.step = 0;
      command.data = {};
      setStatus("LINE: pick start point");
    },
    pointerDown(command, point) {
      if (command.step === 0) {
        command.data.start = point;
        command.step = 1;
        setStatus("LINE: pick next point");
      } else if (command.step === 1) {
        addEntity({ type: "line", p1: command.data.start, p2: point });
        updatePrecisionLog(`LINE ${formatUnit(distance(command.data.start, point))}`);
        command.data.changed = true;
        finishCommand();
      }
    },
    pointerMove(command, point) {
      if (command.step === 1) {
        command.data.preview = point;
      }
    },
    finish(command) {
      command.data.preview = null;
      setStatus("READY");
    },
  },
  PENCIL: pencilHandler,
  PLINE: pencilHandler,
  COMPASS: {
    start(command) {
      command.step = 0;
      command.data = { sweep: 0, arcDir: null };
      setStatus("COMPASS ARC: pick center point");
    },
    pointerDown(command, point) {
      if (command.step === 0) {
        command.data.center = point;
        command.step = 1;
        setStatus("COMPASS ARC: pick radius/start point");
      } else if (command.step === 1) {
        const radius = distance(command.data.center, point);
        if (radius > EPS) {
          command.data.start = point;
          command.data.radius = radius;
          command.data.startAngle = Math.atan2(
            command.data.start.y - command.data.center.y,
            command.data.start.x - command.data.center.x
          );
          command.data.lastAngle = command.data.startAngle;
          command.data.accumulatedDelta = 0;
          command.data.arcDir = command.data.arcDir ?? 1;
          command.data.sweep = 0;
          command.data.endAngle = command.data.startAngle;
          command.data.previewEnd = point;
          command.step = 2;
          setStatus("COMPASS ARC: pick end point or type angle");
        } else {
          updatePrecisionLog("COMPASS ARC: RADIUS TOO SMALL");
        }
      } else if (command.step === 2) {
        const center = command.data.center;
        const radius = command.data.radius || distance(center, command.data.start);
        if (radius > EPS) {
          updateArcSweep(command, point);
          const sweep = command.data.sweep || 0;
          const sweepAbs = Math.abs(sweep);
          if (sweepAbs >= Math.PI * 2 - 1e-6) {
            addEntity({ type: "circle", center, radius });
            updatePrecisionLog(`CIRCLE R ${formatUnit(radius)}`);
            command.data.changed = true;
            finishCommand();
            return;
          }
          if (sweepAbs < 1e-6) {
            finishCommand();
            return;
          }
          const startAngle = command.data.startAngle;
          const endAngle = startAngle + sweep;
          const ccw = sweep >= 0;
          addEntity({
            type: "arc",
            center,
            radius,
            startAngle,
            endAngle,
            ccw,
          });
          const sign = sweep < 0 ? "-" : "+";
          updatePrecisionLog(`COMPASS ARC A ${sign}${((sweepAbs * 180) / Math.PI).toFixed(1)}deg R ${formatUnit(radius)}`);
          command.data.changed = true;
        }
        finishCommand();
      }
    },
    pointerMove(command, point) {
      if (command.step === 1) {
        command.data.preview = point;
      } else if (command.step === 2) {
        updateArcSweep(command, point);
      }
    },
    input(command, value) {
      if (command.step !== 2) return false;
      const tokens = value.trim().split(/\s+/);
      const absolute = tokens.some((token) => ["A", "ABS", "ANGLE"].includes(token.toUpperCase()));
      const angleToken = tokens.find((token) => !["A", "ABS", "ANGLE"].includes(token.toUpperCase()));
      const rawToken = angleToken || value.trim();
      const hasSign = rawToken.startsWith("+") || rawToken.startsWith("-");
      const angle = parseAngleToken(rawToken);
      if (angle === null) return false;
      const center = command.data.center;
      const start = command.data.start;
      if (!center || !start) return false;
      const radius = command.data.radius || distance(center, start);
      if (radius <= EPS) return true;
      const startAngle = command.data.startAngle;
      let sweep = 0;
      if (absolute) {
        const endAngle = normalizeAngle((angle * Math.PI) / 180);
        const ccwSweep = normalizeAngle(endAngle - startAngle);
        const cwSweep = -normalizeAngle(startAngle - endAngle);
        sweep = command.data.arcDir === -1 ? cwSweep : ccwSweep;
      } else {
        sweep = (angle * Math.PI) / 180;
        if (!hasSign && command.data.arcDir === -1) {
          sweep = -Math.abs(sweep);
        }
      }
      const sweepAbs = Math.abs(sweep);
      if (sweepAbs >= Math.PI * 2 - 1e-6) {
        addEntity({ type: "circle", center, radius });
        updatePrecisionLog(`CIRCLE R ${formatUnit(radius)}`);
        command.data.changed = true;
        finishCommand();
        return true;
      }
      if (sweepAbs < 1e-6) {
        finishCommand();
        return true;
      }
      const endAngle = startAngle + sweep;
      const ccw = sweep >= 0;
      addEntity({
        type: "arc",
        center,
        radius,
        startAngle,
        endAngle,
        ccw,
      });
      const sign = sweep < 0 ? "-" : "+";
      updatePrecisionLog(`COMPASS ARC A ${sign}${((sweepAbs * 180) / Math.PI).toFixed(1)}deg R ${formatUnit(radius)}`);
      command.data.changed = true;
      finishCommand();
      return true;
    },
    finish(command) {
      command.data.preview = null;
      command.data.previewEnd = null;
      setStatus("READY");
    },
  },
  ARC: {
    start(command) {
      command.step = 0;
      command.data = {};
      setStatus("ARC: pick start point");
    },
    pointerDown(command, point) {
      if (command.step === 0) {
        command.data.start = point;
        command.step = 1;
        setStatus("ARC: pick end point");
      } else if (command.step === 1) {
        command.data.end = point;
        command.step = 2;
        setStatus("ARC: pick bulge point");
      } else if (command.step === 2) {
        const circle = circleFrom3Points(command.data.start, point, command.data.end);
        if (circle) {
          const startAngle = Math.atan2(command.data.start.y - circle.center.y, command.data.start.x - circle.center.x);
          const midAngle = Math.atan2(point.y - circle.center.y, point.x - circle.center.x);
          const endAngle = Math.atan2(command.data.end.y - circle.center.y, command.data.end.x - circle.center.x);
          const ccw = isAngleBetween(startAngle, endAngle, midAngle, true);
          addEntity({
            type: "arc",
            center: circle.center,
            radius: circle.radius,
            startAngle,
            endAngle,
            ccw,
          });
          updatePrecisionLog(`ARC R ${formatUnit(circle.radius)}`);
          command.data.changed = true;
        }
        finishCommand();
      }
    },
    pointerMove(command, point) {
      if (command.step === 1) {
        command.data.preview = point;
      } else if (command.step === 2) {
        command.data.previewEnd = point;
      }
    },
    finish(command) {
      command.data.preview = null;
      command.data.previewEnd = null;
      setStatus("READY");
    },
  },
  ARC3: {
    start(command) {
      command.step = 0;
      command.data = {};
      setStatus("ARC3: pick start point");
    },
    pointerDown(command, point) {
      if (command.step === 0) {
        command.data.start = point;
        command.step = 1;
        setStatus("ARC3: pick mid point");
      } else if (command.step === 1) {
        command.data.mid = point;
        command.step = 2;
        setStatus("ARC3: pick end point");
      } else if (command.step === 2) {
        const circle = circleFrom3Points(command.data.start, command.data.mid, point);
        if (circle) {
          const startAngle = Math.atan2(
            command.data.start.y - circle.center.y,
            command.data.start.x - circle.center.x
          );
          const midAngle = Math.atan2(command.data.mid.y - circle.center.y, command.data.mid.x - circle.center.x);
          const endAngle = Math.atan2(point.y - circle.center.y, point.x - circle.center.x);
          const ccw = isAngleBetween(startAngle, endAngle, midAngle, true);
          addEntity({
            type: "arc",
            center: circle.center,
            radius: circle.radius,
            startAngle,
            endAngle,
            ccw,
          });
          updatePrecisionLog(`ARC3 R ${formatUnit(circle.radius)}`);
          command.data.changed = true;
        }
        finishCommand();
      }
    },
    pointerMove(command, point) {
      if (command.step === 1 || command.step === 2) {
        command.data.preview = point;
      }
    },
    finish(command) {
      command.data.preview = null;
      setStatus("READY");
    },
  },
  PIE: {
    start(command) {
      command.step = 0;
      command.data = { sweep: 0, arcDir: null };
      setStatus("PIE ARC: pick center point");
    },
    pointerDown(command, point) {
      if (command.step === 0) {
        command.data.center = point;
        command.step = 1;
        setStatus("PIE ARC: pick radius/start point");
      } else if (command.step === 1) {
        const radius = distance(command.data.center, point);
        if (radius > EPS) {
          command.data.start = point;
          command.data.radius = radius;
          command.data.startAngle = Math.atan2(
            command.data.start.y - command.data.center.y,
            command.data.start.x - command.data.center.x
          );
          command.data.lastAngle = command.data.startAngle;
          command.data.accumulatedDelta = 0;
          command.data.arcDir = command.data.arcDir ?? 1;
          command.data.sweep = 0;
          command.data.endAngle = command.data.startAngle;
          command.data.previewEnd = point;
          command.step = 2;
          setStatus("PIE ARC: pick end point or type angle");
        } else {
          updatePrecisionLog("PIE ARC: RADIUS TOO SMALL");
        }
      } else if (command.step === 2) {
        const center = command.data.center;
        const radius = command.data.radius || distance(center, command.data.start);
        if (radius > EPS) {
          updateArcSweep(command, point);
          const sweep = command.data.sweep || 0;
          const sweepAbs = Math.abs(sweep);
          if (sweepAbs >= Math.PI * 2 - 1e-6) {
            addEntity({ type: "circle", center, radius });
            updatePrecisionLog(`CIRCLE R ${formatUnit(radius)}`);
            command.data.changed = true;
            finishCommand();
            return;
          }
          if (sweepAbs < 1e-6) {
            finishCommand();
            return;
          }
          const startAngle = command.data.startAngle;
          const endAngle = startAngle + sweep;
          const ccw = sweep >= 0;
          addEntity({
            type: "arc",
            center,
            radius,
            startAngle,
            endAngle,
            ccw,
          });
          addEntity({ type: "line", p1: center, p2: command.data.start, layer: state.activeLayer });
          const endPoint = {
            x: center.x + Math.cos(endAngle) * radius,
            y: center.y + Math.sin(endAngle) * radius,
          };
          addEntity({ type: "line", p1: center, p2: endPoint, layer: state.activeLayer });
          const sign = sweep < 0 ? "-" : "+";
          updatePrecisionLog(`PIE ARC A ${sign}${((sweepAbs * 180) / Math.PI).toFixed(1)}deg R ${formatUnit(radius)}`);
          command.data.changed = true;
        }
        finishCommand();
      }
    },
    pointerMove(command, point) {
      if (command.step === 1) {
        command.data.preview = point;
      } else if (command.step === 2) {
        updateArcSweep(command, point);
      }
    },
    input(command, value) {
      if (command.step !== 2) return false;
      const tokens = value.trim().split(/\\s+/);
      const absolute = tokens.some((token) => ["A", "ABS", "ANGLE"].includes(token.toUpperCase()));
      const angleToken = tokens.find((token) => !["A", "ABS", "ANGLE"].includes(token.toUpperCase()));
      const rawToken = angleToken || value.trim();
      const hasSign = rawToken.startsWith("+") || rawToken.startsWith("-");
      const angle = parseAngleToken(rawToken);
      if (angle === null) return false;
      const center = command.data.center;
      const start = command.data.start;
      if (!center || !start) return false;
      const radius = command.data.radius || distance(center, start);
      if (radius <= EPS) return true;
      const startAngle = command.data.startAngle;
      let sweep = 0;
      if (absolute) {
        const endAngleAbs = normalizeAngle((angle * Math.PI) / 180);
        const ccwSweep = normalizeAngle(endAngleAbs - startAngle);
        const cwSweep = -normalizeAngle(startAngle - endAngleAbs);
        sweep = command.data.arcDir === -1 ? cwSweep : ccwSweep;
      } else {
        sweep = (angle * Math.PI) / 180;
        if (!hasSign && command.data.arcDir === -1) {
          sweep = -Math.abs(sweep);
        }
      }
      const sweepAbs = Math.abs(sweep);
      if (sweepAbs >= Math.PI * 2 - 1e-6) {
        addEntity({ type: "circle", center, radius });
        updatePrecisionLog(`CIRCLE R ${formatUnit(radius)}`);
        command.data.changed = true;
        finishCommand();
        return true;
      }
      if (sweepAbs < 1e-6) {
        finishCommand();
        return true;
      }
      const endAngle = startAngle + sweep;
      const ccw = sweep >= 0;
      addEntity({
        type: "arc",
        center,
        radius,
        startAngle,
        endAngle,
        ccw,
      });
      addEntity({ type: "line", p1: center, p2: start, layer: state.activeLayer });
      const endPoint = {
        x: center.x + Math.cos(endAngle) * radius,
        y: center.y + Math.sin(endAngle) * radius,
      };
      addEntity({ type: "line", p1: center, p2: endPoint, layer: state.activeLayer });
      const sign = sweep < 0 ? "-" : "+";
      updatePrecisionLog(`PIE ARC A ${sign}${((Math.abs(sweep) * 180) / Math.PI).toFixed(1)}deg R ${formatUnit(radius)}`);
      command.data.changed = true;
      finishCommand();
      return true;
    },
    finish(command) {
      command.data.preview = null;
      setStatus("READY");
    },
  },
  CIRCLE: {
    start(command) {
      command.step = 0;
      command.data = {};
      setStatus("CIRCLE: pick center point");
    },
    pointerDown(command, point) {
      if (command.step === 0) {
        command.data.center = point;
        command.step = 1;
        setStatus("CIRCLE: pick radius");
      } else if (command.step === 1) {
        const radius = distance(command.data.center, point);
        if (radius > EPS) {
          addEntity({ type: "circle", center: command.data.center, radius });
          updatePrecisionLog(`CIRCLE R ${formatUnit(radius)}`);
          command.data.changed = true;
        }
        finishCommand();
      }
    },
    pointerMove(command, point) {
      if (command.step === 1) {
        command.data.preview = point;
      }
    },
    finish(command) {
      command.data.preview = null;
      setStatus("READY");
    },
  },
  RECT: {
    start(command) {
      command.step = 0;
      command.data = {};
      setStatus("RECT: pick first corner");
    },
    pointerDown(command, point) {
      if (command.step === 0) {
        command.data.start = point;
        command.step = 1;
        setStatus("RECT: pick opposite corner");
      } else if (command.step === 1) {
        const a = command.data.start;
        const b = point;
        const rectPoints = [
          { x: a.x, y: a.y },
          { x: b.x, y: a.y },
          { x: b.x, y: b.y },
          { x: a.x, y: b.y },
          { x: a.x, y: a.y },
        ];
        addEntity({ type: "polyline", points: rectPoints });
        updatePrecisionLog("RECT");
        command.data.changed = true;
        finishCommand();
      }
    },
    pointerMove(command, point) {
      if (command.step === 1) {
        command.data.preview = point;
      }
    },
    finish(command) {
      command.data.preview = null;
      setStatus("READY");
    },
  },
  XLINE: {
    start(command) {
      command.step = 0;
      command.data = {};
      setStatus("XLINE: pick first point");
    },
    pointerDown(command, point) {
      if (command.step === 0) {
        command.data.start = point;
        command.step = 1;
        setStatus("XLINE: pick second point");
      } else if (command.step === 1) {
        const dir = { x: point.x - command.data.start.x, y: point.y - command.data.start.y };
        if (Math.hypot(dir.x, dir.y) > EPS) {
          const len = Math.hypot(dir.x, dir.y);
          addEntity({ type: "xline", point: command.data.start, dir: { x: dir.x / len, y: dir.y / len } });
        }
        command.data = {};
        command.step = 0;
        setStatus("XLINE: pick first point");
      }
    },
    pointerMove(command, point) {
      if (command.step === 1) {
        command.data.preview = point;
      }
    },
    finish(command) {
      command.data.preview = null;
      setStatus("READY");
    },
  },
  MOVE: {
    start(command) {
      command.step = state.selection.size === 0 ? 0 : 1;
      command.data = { snapshot: null, base: null };
      setStatus(command.step === 0 ? "MOVE: select objects" : "MOVE: pick base point");
    },
    pointerDown(command, point) {
      if (command.step === 0) {
        const hit = pickEntity(point);
        if (hit) {
          toggleSelection(hit.entity.id, false);
          command.step = 1;
          setStatus("MOVE: pick base point");
        }
        return;
      }

      if (command.step === 1) {
        command.data.base = point;
        command.data.snapshot = snapshotSelection();
        command.step = 2;
        setStatus("MOVE: pick target point");
        return;
      }

      if (command.step === 2) {
        const delta = { x: point.x - command.data.base.x, y: point.y - command.data.base.y };
        applyTranslation(command.data.snapshot, delta);
        command.data.changed = true;
        commandHandlers.MOVE.finish(command);
      }
    },
    pointerMove(command, point) {
      if (command.step === 2) {
        const delta = { x: point.x - command.data.base.x, y: point.y - command.data.base.y };
        restoreSnapshot(command.data.snapshot);
        applyTranslation(command.data.snapshot, delta);
      }
    },
    finish(command) {
      command.data.snapshot = null;
      setStatus("READY");
    },
  },
  SCALE: {
    start(command) {
      command.step = state.selection.size === 0 ? 0 : 1;
      command.data = { snapshot: null, base: null, ref: null };
      setStatus(command.step === 0 ? "SCALE: select objects" : "SCALE: pick base point");
    },
    pointerDown(command, point) {
      if (command.step === 0) {
        const hit = pickEntity(point);
        if (hit) {
          toggleSelection(hit.entity.id, false);
          command.step = 1;
          setStatus("SCALE: pick base point");
        }
        return;
      }

      if (command.step === 1) {
        command.data.base = point;
        command.step = 2;
        setStatus("SCALE: pick reference point");
        return;
      }

      if (command.step === 2) {
        command.data.ref = point;
        command.data.snapshot = snapshotSelection();
        command.step = 3;
        setStatus("SCALE: pick target point");
        return;
      }

      if (command.step === 3) {
        const base = command.data.base;
        const refDist = distance(base, command.data.ref);
        const newDist = distance(base, point);
        const factor = refDist < EPS ? 1 : newDist / refDist;
        applyScale(command.data.snapshot, base, factor);
        command.data.changed = true;
        commandHandlers.SCALE.finish(command);
      }
    },
    pointerMove(command, point) {
      if (command.step === 3) {
        const base = command.data.base;
        const refDist = distance(base, command.data.ref);
        const newDist = distance(base, point);
        const factor = refDist < EPS ? 1 : newDist / refDist;
        restoreSnapshot(command.data.snapshot);
        applyScale(command.data.snapshot, base, factor);
      }
    },
    finish(command) {
      command.data.snapshot = null;
      setStatus("READY");
    },
  },
  VSLIDE: {
    start(command) {
      command.step = 0;
      command.data = { target: null, slideInfo: null };
      setStatus("VSLIDE: pick vertex (type distance)");
    },
    pointerDown(command, point) {
      if (command.step === 0) {
        const target = findSlideTarget(point);
        if (target) {
          command.data.target = target;
          command.step = 1;
          command.data.slideInfo = getSlideInfo(target, point);
          setStatus("VSLIDE: slide along edge or type distance");
        }
        return;
      }

      if (command.step === 1) {
        commandHandlers.VSLIDE.finish(command);
      }
    },
    pointerMove(command, point) {
      if (command.step !== 1) return;
      const target = command.data.target;
      if (!target) return;
      if (target.type === "polyline") {
        command.data.slideInfo = slideVertex(target, point);
      } else if (target.type === "line") {
        command.data.slideInfo = slideLineEndpoint(target, point);
      }
      command.data.changed = true;
    },
    input(command, value) {
      if (command.step !== 1) return false;
      const distanceValue = parseNumberToken(value);
      if (distanceValue === null) return false;
      const target = command.data.target;
      if (!target) return false;
      const info = command.data.slideInfo || getSlideInfo(target, state.pointer.world);
      if (!info) return false;
      if (applySlideDistance(target, info, distanceValue)) {
        command.data.changed = true;
        commandHandlers.VSLIDE.finish(command);
        return true;
      }
      return false;
    },
    finish(command) {
      command.data.slideInfo = null;
      setStatus("READY");
    },
  },
  OFFSET: offsetHandler,
  INSET: offsetHandler,
  OUTSET: offsetHandler,
  ARRAY: arrayHandler,
  PARALLEL: parallelHandler,
  PERP: perpHandler,
  ERASE: {
    start(command) {
      command.step = 0;
      command.data = { dragStart: null, dragEnd: null, dragging: false, clickHit: null, previewHit: null };
      setStatus("ERASE: click or drag to erase");
    },
    pointerDown(command, point) {
      command.data.dragStart = point;
      command.data.dragEnd = point;
      command.data.dragging = true;
      command.data.clickHit = pickEntity(point);
    },
    pointerMove(command, point) {
      if (command.data.dragging) {
        command.data.dragEnd = point;
        return;
      }
      command.data.previewHit = pickEntity(point);
    },
    pointerUp(command, point) {
      if (!command.data.dragging) return;
      const start = command.data.dragStart;
      const end = command.data.dragEnd;
      command.data.dragging = false;
      command.data.dragStart = null;
      command.data.dragEnd = null;
      const clickHit = command.data.clickHit;
      command.data.clickHit = null;
      if (!start || !end) return;
      const dragDist = distance(start, end);
      const threshold = 6 / state.view.scale;
      if (dragDist < threshold) {
        const hit = clickHit || pickEntity(point);
        if (!hit) return;
        if (state.modifiers.alt) {
          const removed = eraseChainFromEntity(hit.entity);
          if (removed) {
            command.data.changed = true;
            updatePrecisionLog(`ERASE ${removed}`);
          }
          return;
        }
        if (hit.entity.type === "arc" || hit.entity.type === "circle") {
          const interval = getArcEraseInterval(hit.entity, hit.hit || point, state.modifiers.shift);
          if (interval) {
            if (eraseArcSegment(hit.entity, interval)) {
              command.data.changed = true;
              updatePrecisionLog("ERASE");
            }
          }
          return;
        }
        const line = getLineFromHit(hit);
        if (!line) return;
        const interval = getEraseInterval(
          { start: line.p1, end: line.p2, entity: line.entity, segmentIndex: line.segmentIndex },
          point,
          state.modifiers.shift
        );
        if (interval) {
          const erased = eraseLineSegment(line.entity, line.segmentIndex, interval);
          if (erased) {
            command.data.changed = true;
            updatePrecisionLog("ERASE");
          }
        }
        return;
      }
      const rect = getRectBounds(start, end);
      const center = { x: (rect.minX + rect.maxX) / 2, y: (rect.minY + rect.maxY) / 2 };
      if (state.modifiers.alt) {
        const toRemove = new Set();
        const segments = collectLineSegments();
        for (const segment of segments) {
          if (segmentIntersectsRect(segment.a, segment.b, rect)) {
            toRemove.add(segment.entity);
          }
        }
        for (const entity of state.entities) {
          if (!isLayerVisible(entity)) continue;
          if (entity.type === "arc" || entity.type === "circle") {
            const radius = entity.radius || 0;
            const minX = entity.center.x - radius;
            const maxX = entity.center.x + radius;
            const minY = entity.center.y - radius;
            const maxY = entity.center.y + radius;
            if (maxX >= rect.minX && minX <= rect.maxX && maxY >= rect.minY && minY <= rect.maxY) {
              toRemove.add(entity);
            }
          }
        }
        if (toRemove.size) {
          state.entities = state.entities.filter((entity) => !toRemove.has(entity));
          for (const removed of toRemove) {
            if (removed.id) {
              state.selection.delete(removed.id);
            }
          }
          command.data.changed = true;
          updatePrecisionLog(`ERASE ${toRemove.size}`);
        }
        return;
      }
      let erased = 0;
      const segments = collectLineSegments();
      for (const segment of segments) {
        if (!segmentIntersectsRect(segment.a, segment.b, rect)) continue;
        const interval = getEraseInterval(
          { start: segment.a, end: segment.b, entity: segment.entity, segmentIndex: segment.segmentIndex },
          center,
          state.modifiers.shift
        );
        if (!interval) continue;
        const removed = eraseLineSegment(segment.entity, segment.segmentIndex, interval);
        if (removed) {
          erased += 1;
        }
      }
      for (const entity of state.entities) {
        if (!isLayerVisible(entity)) continue;
        if (entity.type !== "arc" && entity.type !== "circle") continue;
        const radius = entity.radius || 0;
        const minX = entity.center.x - radius;
        const maxX = entity.center.x + radius;
        const minY = entity.center.y - radius;
        const maxY = entity.center.y + radius;
        if (maxX < rect.minX || minX > rect.maxX || maxY < rect.minY || minY > rect.maxY) {
          continue;
        }
        const interval = getArcEraseInterval(entity, center, state.modifiers.shift);
        if (!interval) continue;
        const removed = eraseArcSegment(entity, interval);
        if (removed) {
          erased += 1;
        }
      }
      if (erased) {
        command.data.changed = true;
        updatePrecisionLog(`ERASE ${erased}`);
      }
    },
    finish(command) {
      command.data.previewHit = null;
      setStatus("READY");
    },
  },
  TRIM: {
    start(command) {
      command.step = 0;
      command.data = { boundary: null, dragStart: null, dragEnd: null, dragging: false, clickHit: null };
      setStatus("TRIM: click or drag to trim");
    },
    pointerDown(command, point) {
      const hit = pickEntity(point);
      if (command.step === 0 && state.modifiers.shift && hit) {
        if (hit.entity.type === "xline") {
          command.data.boundary = hit.entity;
        } else {
          const line = getLineFromHit(hit);
          if (line) {
            command.data.boundary = line;
          }
        }
        if (command.data.boundary) {
          command.step = 1;
          setStatus("TRIM: boundary set, click or drag to trim");
          return;
        }
      }
      command.data.dragStart = point;
      command.data.dragEnd = point;
      command.data.dragging = true;
      command.data.clickHit = hit;
    },
    pointerMove(command, point) {
      if (command.data.dragging) {
        command.data.dragEnd = point;
      }
    },
    pointerUp(command, point) {
      if (!command.data.dragging) return;
      const boundary = command.data.boundary;
      const start = command.data.dragStart;
      const end = command.data.dragEnd;
      command.data.dragging = false;
      command.data.dragStart = null;
      command.data.dragEnd = null;
      const clickHit = command.data.clickHit;
      command.data.clickHit = null;
      if (!start || !end) return;
      const dragDist = distance(start, end);
      const threshold = 6 / state.view.scale;
      if (dragDist < threshold) {
        const hit = clickHit || pickEntity(point);
        if (!hit) return;
        if (boundary) {
          if (trimHitWithBoundary(hit, point, boundary)) {
            command.data.changed = true;
            updatePrecisionLog("TRIM");
          }
          return;
        }
        const line = getLineFromHit(hit);
        if (!line) return;
        const best = findClosestIntersectionForSegment(line, point);
        if (best && best.dist <= threshold * 2) {
          updateHitEndpoint(hit, best.point, point);
          command.data.changed = true;
          updatePrecisionLog("TRIM");
          return;
        }
        if (hit.entity.type === "xline" || hit.entity.type === "line" || hit.entity.type === "polyline") {
          command.data.boundary = hit.entity.type === "xline" ? hit.entity : line;
          command.step = 1;
          setStatus("TRIM: boundary set, click or drag to trim");
        }
        return;
      }
      const rect = getRectBounds(start, end);
      const center = { x: (rect.minX + rect.maxX) / 2, y: (rect.minY + rect.maxY) / 2 };
      let trimmed = 0;
      const segments = collectLineSegments();
      for (const segment of segments) {
        if (boundary && segment.entity === boundary) continue;
        if (!segmentIntersectsRect(segment.a, segment.b, rect)) continue;
        const hit = { entity: segment.entity, segmentIndex: segment.segmentIndex };
        if (boundary) {
          if (trimHitWithBoundary(hit, center, boundary)) {
            trimmed += 1;
          }
        } else {
          const best = findClosestIntersectionForSegment(segment, center);
          if (best) {
            updateHitEndpoint(hit, best.point, center);
            trimmed += 1;
          }
        }
      }
      if (trimmed) {
        command.data.changed = true;
        updatePrecisionLog(`TRIM ${trimmed}`);
      }
    },
    finish(command) {
      setStatus("READY");
    },
  },
  EXTEND: {
    start(command) {
      command.step = 0;
      command.data = { boundary: null };
      setStatus("EXTEND: pick boundary line");
    },
    pointerDown(command, point) {
      if (command.step === 0) {
        const hit = pickEntity(point);
        if (hit && (hit.entity.type === "line" || hit.entity.type === "xline")) {
          command.data.boundary = hit.entity;
          command.step = 1;
          setStatus("EXTEND: pick line to extend");
        }
        return;
      }

      if (command.step === 1) {
        const hit = pickEntity(point);
        const hitLine = getLineFromHit(hit);
        if (!hitLine) return;
        const boundary = command.data.boundary;
        const boundaryPoints = boundary.type === "line"
          ? [boundary.p1, boundary.p2]
          : [boundary.point, { x: boundary.point.x + boundary.dir.x, y: boundary.point.y + boundary.dir.y }];
        const inter = lineIntersection(hitLine.p1, hitLine.p2, boundaryPoints[0], boundaryPoints[1]);
        if (!inter) return;
        updateHitEndpoint(hit, inter, point);
        command.data.changed = true;
        commandHandlers.EXTEND.finish(command);
      }
    },
    finish(command) {
      setStatus("READY");
    },
  },
  FILLET: {
    start(command) {
      command.step = 0;
      command.data = { lineA: null, hitA: null };
      setStatus(`FILLET: pick first line or type R (R=${formatUnit(state.filletRadius)})`);
    },
    pointerDown(command, point) {
      if (command.step === 0) {
        const hit = pickEntity(point);
        const hitLine = getLineFromHit(hit);
        if (hitLine) {
          command.data.lineA = hitLine;
          command.data.hitA = hit;
          command.step = 1;
          setStatus("FILLET: pick second line");
        } else {
          updatePrecisionLog("FILLET: SELECT LINE");
        }
        return;
      }
      if (command.step === 1) {
        const hit = pickEntity(point);
        const hitLine = getLineFromHit(hit);
        if (hitLine) {
          if (hit.entity === command.data.hitA?.entity && hit.segmentIndex === command.data.hitA?.segmentIndex) {
            updatePrecisionLog("FILLET: SAME LINE");
            return;
          }
          const result = applyFillet(command.data.lineA, hitLine, command.data.hitA, hit, state.filletRadius);
          if (result) {
            updateHitEndpointByDirection(command.data.hitA, result.intersection, result.dir1, result.t1);
            updateHitEndpointByDirection(hit, result.intersection, result.dir2, result.t2);
            if (result.arc) {
              addEntity({ ...result.arc, layer: command.data.hitA?.entity?.layer || state.activeLayer });
              updatePrecisionLog(`FILLET R ${formatUnit(result.arc.radius)}`);
            }
            command.data.changed = true;
          } else {
            updatePrecisionLog("FILLET: NO INTERSECTION");
          }
          finishCommand();
        }
      }
    },
    finish(command) {
      command.data = {};
      setStatus("READY");
    },
  },
  JOIN: {
    start(command) {
      command.step = 0;
      command.data = {};
      if (state.selection.size) {
        const result = joinSelectedEntities();
        if (result.joined) {
          updatePrecisionLog(`JOIN ${result.joined}`);
          command.data.changed = true;
        } else {
          updatePrecisionLog("JOIN: NOTHING");
        }
        finishCommand();
        return;
      }
      setStatus("JOIN: select lines/poly, Enter to apply");
    },
    pointerDown(command, point) {
      const hit = pickEntity(point);
      if (hit) {
        toggleSelection(hit.entity.id, true);
      }
    },
    finish(command) {
      if (!state.selection.size) {
        setStatus("READY");
        return;
      }
      const result = joinSelectedEntities();
      if (result.joined) {
        updatePrecisionLog(`JOIN ${result.joined}`);
        command.data.changed = true;
      } else {
        updatePrecisionLog("JOIN: NOTHING");
      }
      setStatus("READY");
    },
  },
  CLOSE: {
    start(command) {
      command.step = 0;
      command.data = {};
      if (state.selection.size) {
        let closed = 0;
        for (const entity of getSelectedEntities()) {
          if (entity.type !== "polyline") continue;
          if (!isClosedPolyline(entity.points)) {
            entity.points = closePolyline(entity.points, 0);
            closed += 1;
          }
        }
        if (closed) {
          updatePrecisionLog(`CLOSE ${closed}`);
          command.data.changed = true;
        } else {
          updatePrecisionLog("CLOSE: NOTHING");
        }
        finishCommand();
        return;
      }
      setStatus("CLOSE: pick polyline");
    },
    pointerDown(command, point) {
      const hit = pickEntity(point);
      if (!hit || hit.entity.type !== "polyline") {
        updatePrecisionLog("CLOSE: SELECT POLYLINE");
        return;
      }
      if (!isClosedPolyline(hit.entity.points)) {
        hit.entity.points = closePolyline(hit.entity.points, 0);
        updatePrecisionLog("CLOSE");
        command.data.changed = true;
      } else {
        updatePrecisionLog("CLOSE: ALREADY");
      }
    },
    finish(command) {
      setStatus("READY");
    },
  },
  AREA: {
    start(command) {
      command.step = 0;
      command.data = { target: null, area: 0 };
      setStatus("AREA: pick closed polyline");
    },
    pointerDown(command, point) {
      if (command.step === 0) {
        const hit = pickEntity(point);
        if (!hit || hit.entity.type !== "polyline") {
          updatePrecisionLog("AREA: SELECT POLYLINE");
          return;
        }
        let points = hit.entity.points;
        if (!isClosedPolyline(points) && pointsClose(points[0], points[points.length - 1], 1e-4)) {
          points = closePolyline(points, 1e-4);
        }
        if (!isClosedPolyline(points)) {
          updatePrecisionLog("AREA: POLYLINE NOT CLOSED");
          return;
        }
        const area = polylineArea(points);
        command.data.target = hit.entity;
        command.data.area = area;
        updatePrecisionLog(`AREA ${formatArea(area)}`);
        command.step = 1;
        setStatus("AREA: pick label point or Enter to finish");
        return;
      }
      if (command.step === 1) {
        addEntity({ type: "arealabel", point, area: command.data.area });
        updatePrecisionLog(`AREA LABEL ${formatArea(command.data.area)}`);
        command.data.changed = true;
        finishCommand();
      }
    },
    finish(command) {
      setStatus("READY");
    },
  },
  DIM: {
    start(command) {
      command.step = 0;
      command.data = { p1: null, p2: null };
      setStatus("DIM: pick first point");
    },
    pointerDown(command, point) {
      if (command.step === 0) {
        command.data.p1 = point;
        command.step = 1;
        setStatus("DIM: pick second point");
      } else if (command.step === 1) {
        command.data.p2 = point;
        command.step = 2;
        setStatus("DIM: pick offset point");
      } else if (command.step === 2) {
        const offset = point;
        addEntity({ type: "dim", p1: command.data.p1, p2: command.data.p2, offset });
        const len = distance(command.data.p1, command.data.p2);
        updatePrecisionLog(`DIM ${formatUnit(len)}`);
        command.data.changed = true;
        commandHandlers.DIM.finish(command);
      }
    },
    pointerMove(command, point) {
      if (command.step === 2) {
        command.data.preview = point;
      }
    },
    finish(command) {
      setStatus("READY");
    },
  },
  MEASURE: {
    start(command) {
      command.step = 0;
      command.data = {};
      setStatus("MEASURE: pick first point");
    },
    pointerDown(command, point) {
      if (command.step === 0) {
        command.data.p1 = point;
        command.step = 1;
        setStatus("MEASURE: pick second point");
      } else if (command.step === 1) {
        const len = distance(command.data.p1, point);
        updatePrecisionLog(`MEASURE ${formatUnit(len)}`);
        commandHandlers.MEASURE.finish(command);
      }
    },
    pointerMove(command, point) {
      if (command.step === 1) {
        command.data.preview = point;
      }
    },
    finish(command) {
      setStatus("READY");
    },
  },
};

function normalizeCommand(text) {
  let raw = text.trim().toUpperCase();
  if (raw.startsWith("/")) {
    raw = raw.slice(1);
  }
  if (!raw) return null;
  const aliases = {
    P: "PENCIL",
    PEN: "PENCIL",
    PENCIL: "PENCIL",
    PL: "PENCIL",
    PLINE: "PENCIL",
    POLYLINE: "PENCIL",
    ARC: "ARC",
    A: "ARC",
    ARC2: "ARC",
    A2: "ARC",
    ARCTWO: "ARC",
    COMPASS: "COMPASS",
    ARCC: "COMPASS",
    ARC1: "COMPASS",
    CENARC: "COMPASS",
    CENTERARC: "COMPASS",
    ARC3: "ARC3",
    A3: "ARC3",
    ARCTHREE: "ARC3",
    PIE: "PIE",
    PIEARC: "PIE",
    CIRCLE: "CIRCLE",
    C: "CIRCLE",
    RECT: "RECT",
    RECTANGLE: "RECT",
    GUIDE: "XLINE",
    CONSTRUCTION: "XLINE",
    PARALLEL: "PARALLEL",
    PAR: "PARALLEL",
    PERP: "PERP",
    G: "MOVE",
    MOVE: "MOVE",
    S: "SCALE",
    SC: "SCALE",
    SCALE: "SCALE",
    GG: "VSLIDE",
    VSLIDE: "VSLIDE",
    ERASE: "ERASE",
    ERASER: "ERASE",
    E: "ERASE",
    TRIM: "TRIM",
    EXTEND: "EXTEND",
    EX: "EXTEND",
    FILLET: "FILLET",
    F: "FILLET",
    OFFSET: "OFFSET",
    O: "OFFSET",
    INSET: "INSET",
    OUTSET: "OUTSET",
    ARRAY: "ARRAY",
    AR: "ARRAY",
    JOIN: "JOIN",
    J: "JOIN",
    DIM: "DIM",
    DIMALIGNED: "DIM",
    AREA: "AREA",
    ARE: "AREA",
    CLOSE: "CLOSE",
    PCLOSE: "CLOSE",
    CLOSEPLINE: "CLOSE",
    MEASURE: "MEASURE",
    RULER: "MEASURE",
    XLINE: "XLINE",
    XL: "XLINE",
    POLAR: "POLAR",
    UNDO: "UNDO",
    U: "UNDO",
    REDO: "REDO",
    SAVE: "SAVE",
    LOAD: "LOAD",
    OPEN: "LOAD",
    NEW: "NEW",
    AUTOSAVE: "AUTOSAVE",
    DXFIN: "DXFIN",
    DXFOUT: "DXFOUT",
    OSNAP: "OSNAP",
    SNAP: "OSNAP",
    HELP: "HELP",
    TOOLBAR: "TOOLBAR",
    TB: "TOOLBAR",
  };
  return aliases[raw] || null;
}

function normalizeLayerName(text) {
  const name = text.trim();
  if (!name) return "0";
  return name.toUpperCase();
}

function parseNumberToken(token) {
  if (!token) return null;
  const cleaned = token.trim().toLowerCase().replace(/m$/, "");
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

function parseAngleToken(token) {
  if (!token) return null;
  const cleaned = token.trim().toLowerCase().replace(/(deg|d|o)$/i, "");
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

function parseCoordinateInput(text, base, direction) {
  const raw = text.trim();
  if (!raw) return null;
  const absoluteMatch = raw.match(/^(-?[0-9]*\\.?[0-9]+)\\s*,\\s*(-?[0-9]*\\.?[0-9]+)$/);
  if (absoluteMatch) {
    return { x: Number(absoluteMatch[1]), y: Number(absoluteMatch[2]) };
  }

  const relativeMatch = raw.match(/^@\\s*(-?[0-9]*\\.?[0-9]+)\\s*,\\s*(-?[0-9]*\\.?[0-9]+)$/);
  if (relativeMatch) {
    const dx = Number(relativeMatch[1]);
    const dy = Number(relativeMatch[2]);
    const origin = base || { x: 0, y: 0 };
    return { x: origin.x + dx, y: origin.y + dy };
  }

  const polarMatch = raw.match(/^@?\\s*(-?[0-9]*\\.?[0-9]+)\\s*<\\s*(-?[0-9]*\\.?[0-9]+)$/);
  if (polarMatch) {
    const len = Number(polarMatch[1]);
    const angle = (Number(polarMatch[2]) * Math.PI) / 180;
    const origin = base || { x: 0, y: 0 };
    return { x: origin.x + Math.cos(angle) * len, y: origin.y + Math.sin(angle) * len };
  }

  const single = parseNumberToken(raw);
  if (single !== null) {
    const origin = base || { x: 0, y: 0 };
    let dir = direction;
    if (!dir || Math.hypot(dir.x, dir.y) < EPS) {
      if (state.axisLock === "x") {
        dir = { x: 1, y: 0 };
      } else if (state.axisLock === "y") {
        dir = { x: 0, y: 1 };
      } else {
        dir = { x: 1, y: 0 };
      }
    }
    const n = normalizeVector(dir);
    return { x: origin.x + n.x * single, y: origin.y + n.y * single };
  }

  return null;
}

function cloneStateSnapshot() {
  const serialized = JSON.stringify(serializeState());
  return { serialized, data: JSON.parse(serialized) };
}

function commitHistory() {
  const snapshot = cloneStateSnapshot();
  if (snapshot.serialized === state.history.lastSerialized) return;
  state.history.undo.push(snapshot.data);
  state.history.lastSerialized = snapshot.serialized;
  if (state.history.undo.length > state.history.limit) {
    state.history.undo.shift();
  }
  state.history.redo = [];
}

function resetHistory() {
  state.history.undo = [];
  state.history.redo = [];
  state.history.lastSerialized = "";
  commitHistory();
}

function undo() {
  if (state.history.undo.length <= 1) return;
  const current = state.history.undo.pop();
  state.history.redo.push(current);
  const previous = state.history.undo[state.history.undo.length - 1];
  loadState(previous, { silent: true, keepHistory: true });
  state.history.lastSerialized = JSON.stringify(previous);
  updatePrecisionLog("UNDO");
}

function redo() {
  if (!state.history.redo.length) return;
  const next = state.history.redo.pop();
  state.history.undo.push(next);
  loadState(next, { silent: true, keepHistory: true });
  state.history.lastSerialized = JSON.stringify(next);
  updatePrecisionLog("REDO");
}

function startCommand(name) {
  const cmd = normalizeCommand(name);
  if (!cmd || !commandHandlers[cmd]) {
    setStatus("UNKNOWN COMMAND");
    return;
  }
  if (state.command) {
    finishCommand();
  }
  clearInference();
  clearInferenceAnchors();
  state.command = { name: cmd, step: 0, data: {} };
  state.lastCommandName = cmd;
  commandHandlers[cmd].start(state.command);
  updateHud();
}

function getCommandBase(command) {
  if (!command) return null;
  const { name, data } = command;
  if (name === "LINE") return data.start || null;
  if (name === "PLINE" || name === "PENCIL") return data.current || null;
  if (name === "XLINE") return data.start || null;
  if (name === "COMPASS") return data.center || null;
  if (name === "PIE") return data.center || null;
  if (name === "ARC") return data.end || data.start || null;
  if (name === "ARC3") return data.mid || data.start || null;
  if (name === "CIRCLE") return data.center || null;
  if (name === "RECT") return data.start || null;
  if (name === "MOVE") return data.base || null;
  if (name === "SCALE") return data.base || null;
  if (name === "DIM") return data.p1 || data.p2 || null;
  if (name === "MEASURE") return data.p1 || null;
  if (name === "ARRAY") return data.base || null;
  if (name === "VSLIDE") return null;
  return null;
}

function finishCommand() {
  if (!state.command) return;
  const handler = commandHandlers[state.command.name];
  if (handler && handler.finish) {
    handler.finish(state.command);
  }
  setLiveMeasure(null);
  if (state.command.data?.changed) {
    commitHistory();
  }
  state.command = null;
  clearInference();
  clearInferenceAnchors();
  updateHud();
}

function cancelCommand() {
  if (!state.command) {
    clearInference();
    clearInferenceAnchors();
    setStatus("READY");
    updateHud();
    return;
  }
  if (state.command.data?.snapshot) {
    restoreSnapshot(state.command.data.snapshot);
  }
  state.command = null;
  state.axisLock = null;
  state.snapMarker = null;
  clearInference();
  clearInferenceAnchors();
  setLiveMeasure(null);
  setStatus("CANCELLED");
  updateHud();
}

function handleLayerCommand(args) {
  if (!args.length) {
    updatePrecisionLog(`LAYER ${state.activeLayer}`);
    return;
  }
  const op = args[0].toUpperCase();
  if (op === "LIST") {
    const names = Object.keys(state.layers).sort().join(", ") || "NONE";
    updatePrecisionLog(`LAYERS ${names}`);
    return;
  }
  if (op === "ON" || op === "OFF") {
    const target = normalizeLayerName(args[1] || state.activeLayer);
    ensureLayer(target);
    state.layers[target].visible = op === "ON";
    state.layerDirty = true;
    return;
  }
  if (op === "SET") {
    const target = normalizeLayerName(args[1] || state.activeLayer);
    setActiveLayer(target);
    updatePrecisionLog(`LAYER ${target}`);
    return;
  }
  const target = normalizeLayerName(args[0]);
  setActiveLayer(target);
  updatePrecisionLog(`LAYER ${target}`);
}

function serializeState() {
  return {
    version: 1,
    entities: state.entities,
    layers: state.layers,
    activeLayer: state.activeLayer,
    grid: state.grid,
    snap: {
      enabled: state.snap.enabled,
      basePoint: state.snap.basePoint,
    },
    osnap: state.osnap,
    polar: state.polar,
    view: state.view,
    settings: state.settings,
    filletRadius: state.filletRadius,
    ui: state.ui,
  };
}

function resetScene() {
  state.entities = [];
  state.selection.clear();
  state.nextId = 1;
  state.layers = { "0": { name: "0", visible: true } };
  state.activeLayer = "0";
  state.layerDirty = true;
}

function loadState(payload, options = {}) {
  if (!payload || typeof payload !== "object") return;
  resetScene();
  if (Array.isArray(payload.entities)) {
    for (const entity of payload.entities) {
      addEntity(entity);
    }
  }
  if (payload.layers && typeof payload.layers === "object") {
    state.layers = payload.layers;
    state.layerDirty = true;
  }
  if (payload.activeLayer) {
    state.activeLayer = payload.activeLayer;
  }
  if (payload.grid) {
    state.grid.spacing = payload.grid.spacing ?? state.grid.spacing;
    state.grid.visible = payload.grid.visible ?? state.grid.visible;
  }
  if (payload.snap) {
    state.snap.enabled = payload.snap.enabled ?? state.snap.enabled;
    state.snap.basePoint = payload.snap.basePoint ?? state.snap.basePoint;
  }
  if (payload.osnap) {
    state.osnap = { ...state.osnap, ...payload.osnap };
  }
  if (payload.polar) {
    state.polar.enabled = payload.polar.enabled ?? state.polar.enabled;
    state.polar.step = payload.polar.step ?? state.polar.step;
  }
  if (payload.view) {
    state.view.origin = payload.view.origin || state.view.origin;
    state.view.scale = payload.view.scale || state.view.scale;
  }
  if (payload.settings) {
    state.settings.units = payload.settings.units || state.settings.units;
    state.settings.autosave = payload.settings.autosave ?? state.settings.autosave;
    state.settings.autosaveInterval = payload.settings.autosaveInterval || state.settings.autosaveInterval;
  }
  if (payload.ui) {
    state.ui.toolbarVisible = payload.ui.toolbarVisible ?? state.ui.toolbarVisible;
    state.ui.logVisible = payload.ui.logVisible ?? state.ui.logVisible;
    toolbarEl.classList.toggle("hidden", !state.ui.toolbarVisible);
    precisionLogEl.classList.toggle("hidden", !state.ui.logVisible);
  }
  if (payload.filletRadius !== undefined) {
    state.filletRadius = payload.filletRadius;
  }
  if (!options.keepHistory) {
    resetHistory();
  }
  if (!options.silent) {
    updatePrecisionLog("SESSION RESTORED");
  }
}

function getTauriApi() {
  if (typeof window === "undefined") return null;
  return window.__TAURI__ || null;
}

async function saveWithTauri(content, options) {
  const tauri = getTauriApi();
  if (!tauri?.dialog?.save || !tauri?.fs?.writeFile) return false;
  const path = await tauri.dialog.save(options);
  if (!path) return false;
  await tauri.fs.writeFile({ path, contents: content });
  return true;
}

async function openWithTauri(options) {
  const tauri = getTauriApi();
  if (!tauri?.dialog?.open || !tauri?.fs?.readTextFile) return null;
  const path = await tauri.dialog.open(options);
  if (!path || typeof path !== "string") return null;
  const text = await tauri.fs.readTextFile(path);
  return { path, text };
}

async function exportJson() {
  const content = JSON.stringify(serializeState(), null, 2);
  const saved = await saveWithTauri(content, {
    defaultPath: `cad-session-${Date.now()}.json`,
    filters: [{ name: "CAD Session", extensions: ["json"] }],
  });
  if (!saved) {
    const blob = new Blob([content], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `cad-session-${Date.now()}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }
  updatePrecisionLog("SAVE JSON");
}

async function importJsonWithTauri(clear) {
  const opened = await openWithTauri({
    filters: [{ name: "CAD Session", extensions: ["json"] }],
  });
  if (!opened) return false;
  try {
    const payload = JSON.parse(opened.text);
    loadState(payload, { silent: true });
    if (clear) {
      updatePrecisionLog("LOAD JSON");
    }
  } catch (error) {
    console.warn("JSON load failed", error);
    updatePrecisionLog("LOAD FAILED");
  }
  return true;
}

async function importDxfWithTauri(clear) {
  const opened = await openWithTauri({
    filters: [{ name: "DXF", extensions: ["dxf"] }],
  });
  if (!opened) return false;
  try {
    const entities = parseDxf(opened.text);
    importEntities(entities, { clear });
  } catch (error) {
    console.warn("DXF load failed", error);
    updatePrecisionLog("DXF IN FAILED");
  }
  return true;
}

function saveAutosave() {
  if (!state.settings.autosave) return;
  localStorage.setItem(AUTOSAVE_KEY, JSON.stringify(serializeState()));
}

function saveSettings() {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(state.settings));
}

function loadSettings() {
  const raw = localStorage.getItem(SETTINGS_KEY);
  if (!raw) return;
  try {
    const settings = JSON.parse(raw);
    state.settings.units = settings.units || state.settings.units;
    state.settings.autosave = settings.autosave ?? state.settings.autosave;
    state.settings.autosaveInterval = settings.autosaveInterval || state.settings.autosaveInterval;
  } catch (error) {
    console.warn("Settings load failed", error);
  }
}

function loadAutosave() {
  const raw = localStorage.getItem(AUTOSAVE_KEY);
  if (!raw) return;
  try {
    const payload = JSON.parse(raw);
    loadState(payload);
  } catch (error) {
    console.warn("Autosave load failed", error);
  }
}

function handleAutosaveCommand(args) {
  if (!args.length) {
    updatePrecisionLog(`AUTOSAVE ${state.settings.autosave ? "ON" : "OFF"}`);
    return;
  }
  const value = args[0].toUpperCase();
  if (value === "ON") {
    state.settings.autosave = true;
    startAutosaveTimer();
    saveSettings();
    updatePrecisionLog("AUTOSAVE ON");
    return;
  }
  if (value === "OFF") {
    state.settings.autosave = false;
    stopAutosaveTimer();
    saveSettings();
    updatePrecisionLog("AUTOSAVE OFF");
    return;
  }
  const interval = parseNumberToken(value);
  if (interval !== null) {
    state.settings.autosaveInterval = Math.max(5, Math.floor(interval));
    startAutosaveTimer();
    saveSettings();
    updatePrecisionLog(`AUTOSAVE ${state.settings.autosaveInterval}s`);
  }
}

function toggleToolbar() {
  state.ui.toolbarVisible = !state.ui.toolbarVisible;
  toolbarEl.classList.toggle("hidden", !state.ui.toolbarVisible);
}

function handlePolarCommand(args) {
  if (!args.length) {
    updatePrecisionLog(`POLAR ${state.polar.enabled ? "ON" : "OFF"} ${state.polar.step}deg`);
    updateHud();
    return;
  }
  const value = args[0].toUpperCase();
  if (value === "ON") {
    state.polar.enabled = true;
    updatePrecisionLog(`POLAR ON ${state.polar.step}deg`);
    updateHud();
    return;
  }
  if (value === "OFF") {
    state.polar.enabled = false;
    updatePrecisionLog("POLAR OFF");
    updateHud();
    return;
  }
  const step = parseAngleToken(value);
  if (step !== null) {
    if (step <= 0) {
      state.polar.enabled = false;
      updatePrecisionLog("POLAR OFF");
      updateHud();
      return;
    }
    state.polar.step = step;
    state.polar.enabled = true;
    updatePrecisionLog(`POLAR ${state.polar.step}deg`);
    updateHud();
  }
}

function handleHelpCommand() {
  updatePrecisionLog("HELP: SEE MANUAL.MD");
  setStatus("HELP: see MANUAL.md");
}

function normalizeOsnapToken(token) {
  const key = token.toUpperCase();
  if (["END", "ENDPOINT", "VERTEX"].includes(key)) return "END";
  if (["MID", "MIDPOINT", "MIDDLE"].includes(key)) return "MID";
  if (["CENTER", "CEN"].includes(key)) return "CENTER";
  if (["QUAD", "QUADRANT", "QUADRANTS"].includes(key)) return "QUADRANT";
  if (["INT", "INTERSECTION"].includes(key)) return "INTERSECTION";
  if (["PERP", "PERPENDICULAR"].includes(key)) return "PERP";
  if (["PAR", "PARALLEL"].includes(key)) return "PARALLEL";
  if (["TAN", "TANGENT"].includes(key)) return "TANGENT";
  if (["NEAR", "NEAREST", "EDGE"].includes(key)) return "NEAREST";
  if (["GRID"].includes(key)) return "GRID";
  return null;
}

function handleOsnapCommand(args) {
  if (!args.length) {
    const active = OSNAP_KEYS.filter((key) => state.osnap[key]);
    updatePrecisionLog(`OSNAP ${state.snap.enabled ? "ON" : "OFF"} ${active.join("+") || "NONE"}`);
    return;
  }
  const tokens = args.map((token) => token.toUpperCase());
  if (tokens.includes("OFF")) {
    state.snap.enabled = false;
  }
  if (tokens.includes("ON")) {
    state.snap.enabled = true;
  }
  if (tokens.includes("RESET")) {
    state.osnap = { ...OSNAP_DEFAULTS };
    updateHud();
    return;
  }
  if (tokens.includes("ALL")) {
    state.snap.enabled = true;
    for (const key of OSNAP_KEYS) {
      state.osnap[key] = true;
    }
    updateHud();
    return;
  }
  if (tokens.includes("NONE")) {
    for (const key of OSNAP_KEYS) {
      state.osnap[key] = false;
    }
    updateHud();
    return;
  }
  for (const raw of tokens) {
    if (["ON", "OFF", "ALL", "NONE", "RESET"].includes(raw)) continue;
    let token = raw;
    let op = null;
    if (token.startsWith("+") || token.startsWith("-")) {
      op = token[0];
      token = token.slice(1);
    }
    const key = normalizeOsnapToken(token);
    if (!key) continue;
    if (op === "+") {
      state.osnap[key] = true;
    } else if (op === "-") {
      state.osnap[key] = false;
    } else {
      state.osnap[key] = !state.osnap[key];
    }
  }
  updateHud();
}

function startAutosaveTimer() {
  stopAutosaveTimer();
  if (!state.settings.autosave) return;
  state.autosaveTimer = window.setInterval(() => {
    saveAutosave();
  }, state.settings.autosaveInterval * 1000);
}

function stopAutosaveTimer() {
  if (state.autosaveTimer) {
    clearInterval(state.autosaveTimer);
    state.autosaveTimer = null;
  }
}

function buildDxf(entities) {
  const lines = [];
  const push = (code, value) => {
    lines.push(String(code));
    lines.push(String(value));
  };
  push(0, "SECTION");
  push(2, "ENTITIES");
  let dimSkipped = 0;
  for (const entity of entities) {
    const layer = entity.layer || "0";
    if (entity.type === "line") {
      push(0, "LINE");
      push(8, layer);
      push(10, formatNumber(entity.p1.x));
      push(20, formatNumber(entity.p1.y));
      push(30, 0);
      push(11, formatNumber(entity.p2.x));
      push(21, formatNumber(entity.p2.y));
      push(31, 0);
    } else if (entity.type === "polyline") {
      push(0, "LWPOLYLINE");
      push(8, layer);
      push(90, entity.points.length);
      push(70, 0);
      for (const point of entity.points) {
        push(10, formatNumber(point.x));
        push(20, formatNumber(point.y));
      }
    } else if (entity.type === "xline") {
      const len = 1000;
      const p1 = { x: entity.point.x - entity.dir.x * len, y: entity.point.y - entity.dir.y * len };
      const p2 = { x: entity.point.x + entity.dir.x * len, y: entity.point.y + entity.dir.y * len };
      push(0, "LINE");
      push(8, layer);
      push(10, formatNumber(p1.x));
      push(20, formatNumber(p1.y));
      push(30, 0);
      push(11, formatNumber(p2.x));
      push(21, formatNumber(p2.y));
      push(31, 0);
    } else if (entity.type === "arc") {
      push(0, "ARC");
      push(8, layer);
      push(10, formatNumber(entity.center.x));
      push(20, formatNumber(entity.center.y));
      push(30, 0);
      push(40, formatNumber(entity.radius));
      let startDeg = (entity.startAngle * 180) / Math.PI;
      let endDeg = (entity.endAngle * 180) / Math.PI;
      if (!entity.ccw) {
        const temp = startDeg;
        startDeg = endDeg;
        endDeg = temp;
      }
      push(50, formatNumber(startDeg));
      push(51, formatNumber(endDeg));
    } else if (entity.type === "circle") {
      push(0, "CIRCLE");
      push(8, layer);
      push(10, formatNumber(entity.center.x));
      push(20, formatNumber(entity.center.y));
      push(30, 0);
      push(40, formatNumber(entity.radius));
    } else if (entity.type === "dim") {
      dimSkipped += 1;
      push(0, "LINE");
      push(8, layer);
      push(10, formatNumber(entity.p1.x));
      push(20, formatNumber(entity.p1.y));
      push(30, 0);
      push(11, formatNumber(entity.p2.x));
      push(21, formatNumber(entity.p2.y));
      push(31, 0);
    }
  }
  push(0, "ENDSEC");
  push(0, "EOF");
  return { content: lines.join("\n"), dimSkipped };
}

async function exportDxf() {
  const { content, dimSkipped } = buildDxf(state.entities);
  const saved = await saveWithTauri(content, {
    defaultPath: `cad-export-${Date.now()}.dxf`,
    filters: [{ name: "DXF", extensions: ["dxf"] }],
  });
  if (!saved) {
    const blob = new Blob([content], { type: "application/dxf" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `cad-export-${Date.now()}.dxf`;
    link.click();
    URL.revokeObjectURL(url);
  }
  updatePrecisionLog(`DXF OUT ${state.entities.length}`);
  if (dimSkipped) {
    updatePrecisionLog(`DXF DIM AS LINE ${dimSkipped}`);
  }
}

function parseDxf(text) {
  const rawLines = text.split(/\r?\n/);
  const pairs = [];
  for (let i = 0; i < rawLines.length - 1; i += 2) {
    const code = rawLines[i].trim();
    const value = rawLines[i + 1].trim();
    if (!code) continue;
    pairs.push([code, value]);
  }

  const entities = [];
  let idx = 0;
  while (idx < pairs.length) {
    const [code, value] = pairs[idx];
    if (code !== "0") {
      idx += 1;
      continue;
    }
    if (value === "LINE") {
      const entity = { type: "line", p1: { x: 0, y: 0 }, p2: { x: 0, y: 0 }, layer: "0" };
      idx += 1;
      while (idx < pairs.length) {
        const [c, v] = pairs[idx];
        if (c === "0") break;
        if (c === "8") entity.layer = normalizeLayerName(v);
        if (c === "10") entity.p1.x = Number(v);
        if (c === "20") entity.p1.y = Number(v);
        if (c === "11") entity.p2.x = Number(v);
        if (c === "21") entity.p2.y = Number(v);
        idx += 1;
      }
      entities.push(entity);
      continue;
    }
    if (value === "LWPOLYLINE") {
      const entity = { type: "polyline", points: [], layer: "0" };
      let pendingX = null;
      idx += 1;
      while (idx < pairs.length) {
        const [c, v] = pairs[idx];
        if (c === "0") break;
        if (c === "8") entity.layer = normalizeLayerName(v);
        if (c === "10") pendingX = Number(v);
        if (c === "20" && pendingX !== null) {
          entity.points.push({ x: pendingX, y: Number(v) });
          pendingX = null;
        }
        idx += 1;
      }
      if (entity.points.length >= 2) {
        entities.push(entity);
      }
      continue;
    }
    if (value === "ARC") {
      const entity = { type: "arc", center: { x: 0, y: 0 }, radius: 0, startAngle: 0, endAngle: 0, ccw: true, layer: "0" };
      idx += 1;
      while (idx < pairs.length) {
        const [c, v] = pairs[idx];
        if (c === "0") break;
        if (c === "8") entity.layer = normalizeLayerName(v);
        if (c === "10") entity.center.x = Number(v);
        if (c === "20") entity.center.y = Number(v);
        if (c === "40") entity.radius = Number(v);
        if (c === "50") entity.startAngle = (Number(v) * Math.PI) / 180;
        if (c === "51") entity.endAngle = (Number(v) * Math.PI) / 180;
        idx += 1;
      }
      entities.push(entity);
      continue;
    }
    if (value === "CIRCLE") {
      const entity = { type: "circle", center: { x: 0, y: 0 }, radius: 0, layer: "0" };
      idx += 1;
      while (idx < pairs.length) {
        const [c, v] = pairs[idx];
        if (c === "0") break;
        if (c === "8") entity.layer = normalizeLayerName(v);
        if (c === "10") entity.center.x = Number(v);
        if (c === "20") entity.center.y = Number(v);
        if (c === "40") entity.radius = Number(v);
        idx += 1;
      }
      entities.push(entity);
      continue;
    }
    idx += 1;
  }
  return entities;
}

function importEntities(entities, options = {}) {
  if (options.clear) {
    resetScene();
  }
  for (const entity of entities) {
    addEntity(entity);
  }
  updatePrecisionLog(`DXF IN ${entities.length}`);
  commitHistory();
}

function handlePointerDown(event) {
  if (event.button === 2) {
    if (state.command) {
      finishCommand();
    }
    cmdInput.blur();
    return;
  }
  if (event.button !== 0) return;
  if (state.panning.active) return;
  updatePointerFromEvent(event);
  const worldPoint = snapPoint(state.pointer.world, getCommandBase(state.command));
  if (state.command) {
    const handler = commandHandlers[state.command.name];
    if (handler?.pointerDown) {
      handler.pointerDown(state.command, worldPoint);
    }
    clearInferenceAnchors();
    updateLiveMeasure(state.command, worldPoint);
    return;
  }
  const hit = pickEntity(worldPoint);
  if (hit) {
    toggleSelection(hit.entity.id, event.shiftKey);
  } else if (!event.shiftKey) {
    clearSelection();
  }
}

function handlePointerMove(event) {
  if (!updatePointerFromEvent(event)) {
    return;
  }

  let didPan = false;
  if (state.panning.active && state.panning.startScreen) {
    const dx = state.pointer.screen.x - state.panning.startScreen.x;
    const dy = state.pointer.screen.y - state.panning.startScreen.y;
    state.view.origin.x = state.panning.startOrigin.x + dx;
    state.view.origin.y = state.panning.startOrigin.y + dy;
    didPan = true;
  }

  if (state.command) {
    const worldPoint = snapPoint(state.pointer.world, getCommandBase(state.command));
    const handler = commandHandlers[state.command.name];
    if (handler?.pointerMove) {
      handler.pointerMove(state.command, worldPoint);
    }
    updateLiveMeasure(state.command, worldPoint);
  } else {
    snapPoint(state.pointer.world, null);
    updateLiveMeasure(null, null);
  }

  if (didPan) {
    updateHud();
  }
}

function handlePointerUp(event) {
  state.panning.active = false;
  if (event) {
    updatePointerFromEvent(event);
  }
  if (state.command) {
    const handler = commandHandlers[state.command.name];
    if (handler?.pointerUp) {
      const worldPoint = snapPoint(state.pointer.world, getCommandBase(state.command));
      handler.pointerUp(state.command, worldPoint);
      updateLiveMeasure(state.command, worldPoint);
    }
  }
}

function handleWheel(event) {
  updatePointerFromEvent(event);
  const zoomFactor = event.deltaY < 0 ? 1.1 : 0.9;
  const prevScale = state.view.scale;
  const newScale = clamp(prevScale * zoomFactor, 10, 600);
  const mouseWorld = screenToWorld(state.pointer.screen);
  state.view.scale = newScale;
  state.view.origin.x = state.pointer.screen.x - mouseWorld.x * newScale;
  state.view.origin.y = state.pointer.screen.y + mouseWorld.y * newScale;
  updateHud();
}

function handleKeyDown(event) {
  if (event.key === "Shift") {
    state.modifiers.shift = true;
    updateOsnapOverride();
    if (state.command && state.inference.line && !state.inference.lockLine) {
      state.inference.lockLine = {
        point: { ...state.inference.line.point },
        dir: { ...state.inference.line.dir },
        label: state.inference.label,
      };
    }
  }
  if (event.key === "Control") {
    state.modifiers.ctrl = true;
    updateOsnapOverride();
  }
  if (event.key === "Alt") {
    state.modifiers.alt = true;
    updateOsnapOverride();
  }

  if (event.target === cmdInput) {
    if (event.key === "Escape") {
      cmdInput.value = "";
      cmdInput.blur();
    }
    return;
  }

  if (event.key === "Escape") {
    cancelCommand();
    return;
  }

  if (state.command?.name === "PENCIL" && event.key.toLowerCase() === "a") {
    const data = state.command.data;
    data.arcMode = !data.arcMode;
    data.arcStep = 0;
    data.arcEnd = null;
    data.previewArc = null;
    updatePrecisionLog(`PENCIL ARC ${data.arcMode ? "ON" : "OFF"}`);
    if (data.arcMode) {
      setStatus(state.command.step === 0 ? "PENCIL: pick start point" : "PENCIL ARC: pick end point");
    } else {
      setStatus(state.command.step === 0 ? "PENCIL: pick start point" : "PENCIL: pick next point, Enter to finish");
    }
    return;
  }

  if (event.key === "Tab") {
    event.preventDefault();
    cycleSnapCandidate(event.shiftKey ? -1 : 1);
    return;
  }

  if ((event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === "z") {
    undo();
    return;
  }

  if ((event.ctrlKey || event.metaKey) && (event.key.toLowerCase() === "y" || (event.shiftKey && event.key.toLowerCase() === "z"))) {
    redo();
    return;
  }

  if (event.code === "Space") {
    state.panning.active = true;
    state.panning.startScreen = { ...state.pointer.screen };
    state.panning.startOrigin = { ...state.view.origin };
    return;
  }

  if (event.key.toLowerCase() === "g") {
    if (isDoubleKey("g")) {
      startCommand("GG");
    } else {
      startCommand("G");
    }
    return;
  }

  if (event.key.toLowerCase() === "s") {
    startCommand("S");
    return;
  }

  if (event.key.toLowerCase() === "x") {
    state.axisLock = state.axisLock === "x" ? null : "x";
    updateHud();
    return;
  }

  if (event.key === "ArrowRight") {
    state.axisLock = "x";
    updateHud();
    return;
  }

  if (event.key.toLowerCase() === "y") {
    state.axisLock = state.axisLock === "y" ? null : "y";
    updateHud();
    return;
  }

  if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
    state.axisLock = "y";
    updateHud();
    return;
  }

  if (event.key === "ArrowDown") {
    state.axisLock = null;
    updateHud();
    return;
  }

  if (event.key.toLowerCase() === "z") {
    state.axisLock = null;
    updateHud();
    return;
  }

  if (event.key === "F8") {
    state.ortho = !state.ortho;
    updateHud();
    return;
  }

  if (event.key === "F3") {
    state.osnap.GRID = !state.osnap.GRID;
    updateHud();
    return;
  }

  if (event.key === "F7") {
    state.grid.visible = !state.grid.visible;
    updateHud();
    return;
  }

  if (event.key.toLowerCase() === "t") {
    toggleToolbar();
    return;
  }

  if (event.key.toLowerCase() === "b") {
    if (state.snap.basePoint) {
      state.snap.basePoint = null;
      updatePrecisionLog("BASE CLEAR");
    } else if (state.pointer.has) {
      const snapped = snapPoint(state.pointer.world, null);
      state.snap.basePoint = { ...snapped };
      updatePrecisionLog(`BASE ${formatNumber(state.snap.basePoint.x)},${formatNumber(state.snap.basePoint.y)}`);
    }
    updateHud();
    return;
  }

  if (
    (state.command?.name === "COMPASS" || state.command?.name === "PIE") &&
    state.command.step === 2 &&
    (event.key === "+" || event.key === "-")
  ) {
    state.command.data.arcDir = event.key === "-" ? -1 : 1;
    if (state.pointer.has) {
      const base = getCommandBase(state.command);
      const worldPoint = snapPoint(state.pointer.world, base);
      updateArcSweep(state.command, worldPoint);
    }
    const label = state.command.name === "PIE" ? "PIE ARC" : "COMPASS ARC";
    updatePrecisionLog(`${label} DIR ${state.command.data.arcDir === 1 ? "+" : "-"}`);
    return;
  }

  if (event.key === "Delete" || event.key === "Backspace") {
    if (state.selection.size) {
      state.entities = state.entities.filter((entity) => !state.selection.has(entity.id));
      clearSelection();
      commitHistory();
    }
    return;
  }

  if (event.key === "Enter") {
    if (state.command) {
      if (state.command.name === "PENCIL" && event.shiftKey) {
        state.command.data.forceClose = true;
      }
      finishCommand();
    } else if (state.lastCommandName) {
      startCommand(state.lastCommandName);
    }
    cmdInput.blur();
  }

  if (!event.ctrlKey && !event.metaKey && !event.altKey && event.key.length === 1) {
    if (document.activeElement !== cmdInput) {
      cmdInput.value = event.key.toUpperCase();
      state.commandHints.prefill = cmdInput.value;
      cmdInput.focus();
      renderCommandSuggestions(cmdInput.value);
      event.preventDefault();
      event.stopPropagation();
      return;
    }
  }
}

function handleKeyUp(event) {
  if (event.code === "Space") {
    state.panning.active = false;
  }
  if (event.key === "Shift") {
    state.modifiers.shift = false;
    state.inference.lockLine = null;
    updateOsnapOverride();
  }
  if (event.key === "Control") {
    state.modifiers.ctrl = false;
    updateOsnapOverride();
  }
  if (event.key === "Alt") {
    state.modifiers.alt = false;
    updateOsnapOverride();
  }
}

async function handleCommandSubmit(event) {
  event.preventDefault();
  let value = cmdInput.value.trim();
  cmdInput.value = "";
  hideSuggestions();
  if (!value) {
    if (state.command) {
      finishCommand();
    } else if (state.lastCommandName) {
      startCommand(state.lastCommandName);
    }
    cmdInput.blur();
    return;
  }

  if (state.command) {
    if (state.command.name === "FILLET" && value.toUpperCase().startsWith("R")) {
      const tokens = value.split(/\s+/);
      const radiusToken = tokens.find((token) => token.toUpperCase() !== "R");
      if (radiusToken) {
        const radius = parseNumberToken(radiusToken);
        if (radius !== null) {
          state.filletRadius = Math.max(0, radius);
          updatePrecisionLog(`FILLET R ${formatUnit(state.filletRadius)}`);
          setStatus(`FILLET: pick first line (R=${formatUnit(state.filletRadius)})`);
        }
      }
      return;
    }
    const handler = commandHandlers[state.command.name];
    if (handler?.input) {
      const handled = handler.input(state.command, value);
      if (handled) {
        return;
      }
    }
    const base = getCommandBase(state.command) || state.pointer.world;
    const dir = base ? { x: state.pointer.world.x - base.x, y: state.pointer.world.y - base.y } : null;
    const point = parseCoordinateInput(value, base, dir);
    if (point) {
      if (handler?.pointerDown) {
        handler.pointerDown(state.command, point);
      }
      return;
    }
  }
  const tokens = value.split(/\s+/);
  let head = tokens[0].toUpperCase();
  if (!normalizeCommand(head)) {
    const matches = COMMAND_LIST.filter((cmd) => cmd.startsWith(head));
    if (matches.length === 1) {
      head = matches[0];
      value = [head, ...tokens.slice(1)].join(" ");
    }
  }
  const resolvedTokens = value.split(/\s+/);
  head = resolvedTokens[0].toUpperCase();
  if (head.startsWith("/")) {
    head = head.slice(1);
  }
  if (head === "LAYER") {
    handleLayerCommand(resolvedTokens.slice(1));
    return;
  }
  if (head === "UNDO") {
    undo();
    return;
  }
  if (head === "REDO") {
    redo();
    return;
  }
  if (head === "FILLET") {
    const radiusToken = resolvedTokens.find((token) => token.toUpperCase() !== "FILLET" && token.toUpperCase() !== "R");
    if (radiusToken) {
      const radius = parseNumberToken(radiusToken);
      if (radius !== null) {
        state.filletRadius = Math.max(0, radius);
        updatePrecisionLog(`FILLET R ${formatUnit(state.filletRadius)}`);
      }
    }
    startCommand("FILLET");
    return;
  }
  if (head === "DXFOUT" || head === "EXPORT") {
    await exportDxf();
    return;
  }
  if (head === "DXFIN" || head === "IMPORT") {
    const wantsClear = resolvedTokens.slice(1).some((token) => token.toUpperCase() === "CLEAR");
    const handled = await importDxfWithTauri(wantsClear);
    if (!handled) {
      fileInput.dataset.mode = "dxf";
      fileInput.dataset.clear = wantsClear ? "1" : "0";
      fileInput.click();
    }
    return;
  }
  if (head === "SAVE") {
    await exportJson();
    return;
  }
  if (head === "LOAD" || head === "OPEN") {
    const handled = await importJsonWithTauri(true);
    if (!handled) {
      fileInput.dataset.mode = "json";
      fileInput.dataset.clear = "1";
      fileInput.click();
    }
    return;
  }
  if (head === "NEW") {
    importEntities([], { clear: true });
    updatePrecisionLog("NEW");
    return;
  }
  if (head === "OSNAP" || head === "SNAP") {
    handleOsnapCommand(resolvedTokens.slice(1));
    return;
  }
  if (head === "POLAR") {
    handlePolarCommand(resolvedTokens.slice(1));
    return;
  }
  if (head === "HELP") {
    handleHelpCommand();
    return;
  }
  if (head === "TOOLBAR" || head === "TB") {
    toggleToolbar();
    return;
  }
  if (head === "AUTOSAVE") {
    handleAutosaveCommand(resolvedTokens.slice(1));
    return;
  }
  const normalized = normalizeCommand(head);
  if (normalized) {
    startCommand(normalized);
    return;
  }
  setStatus("UNKNOWN COMMAND");
}

function findSlideTarget(point) {
  const threshold = 10 / state.view.scale;
  let best = null;
  for (const entity of state.entities) {
    if (!isLayerVisible(entity)) continue;
    if (entity.type === "polyline") {
      for (let i = 0; i < entity.points.length; i += 1) {
        const d = distance(point, entity.points[i]);
        if (d < threshold && (!best || d < best.dist)) {
          best = {
            type: "polyline",
            entity,
            index: i,
            dist: d,
            origin: { ...entity.points[i] },
            prev: entity.points[i - 1] ? { ...entity.points[i - 1] } : null,
            next: entity.points[i + 1] ? { ...entity.points[i + 1] } : null,
          };
        }
      }
    } else if (entity.type === "line") {
      const d1 = distance(point, entity.p1);
      const d2 = distance(point, entity.p2);
      if (d1 < threshold && (!best || d1 < best.dist)) {
        best = {
          type: "line",
          entity,
          endpoint: "p1",
          dist: d1,
          origin: { ...entity.p1 },
          other: { ...entity.p2 },
        };
      }
      if (d2 < threshold && (!best || d2 < best.dist)) {
        best = {
          type: "line",
          entity,
          endpoint: "p2",
          dist: d2,
          origin: { ...entity.p2 },
          other: { ...entity.p1 },
        };
      }
    }
  }
  return best;
}

function getSlideInfo(target, point) {
  if (!target) return null;
  if (target.type === "line") {
    const origin = target.origin || (target.endpoint === "p1" ? target.entity.p1 : target.entity.p2);
    const other = target.other || (target.endpoint === "p1" ? target.entity.p2 : target.entity.p1);
    const dir = normalizeVector({ x: other.x - origin.x, y: other.y - origin.y });
    return { origin, dir, segmentStart: origin, segmentEnd: other };
  }
  if (target.type === "polyline") {
    const origin = target.origin || target.entity.points[target.index];
    const prev = target.prev || target.entity.points[target.index - 1] || null;
    const next = target.next || target.entity.points[target.index + 1] || null;
    if (!prev && !next) return null;
    const pick = point || origin;
    let segmentStart = null;
    let segmentEnd = null;
    if (prev && next) {
      const dPrev = distToSegment(pick, origin, prev).dist;
      const dNext = distToSegment(pick, origin, next).dist;
      if (dPrev <= dNext) {
        segmentStart = origin;
        segmentEnd = prev;
      } else {
        segmentStart = origin;
        segmentEnd = next;
      }
    } else if (prev) {
      segmentStart = origin;
      segmentEnd = prev;
    } else if (next) {
      segmentStart = origin;
      segmentEnd = next;
    }
    if (!segmentStart || !segmentEnd) return null;
    const dir = normalizeVector({ x: segmentEnd.x - segmentStart.x, y: segmentEnd.y - segmentStart.y });
    return { origin, dir, segmentStart, segmentEnd };
  }
  return null;
}

function slideVertex(target, point) {
  const { entity, index } = target;
  if (!entity || entity.type !== "polyline") return null;
  const info = getSlideInfo(target, point);
  if (!info) return null;
  const result = distToLine(point, info.segmentStart, info.segmentEnd);
  entity.points[index] = result.proj;
  return info;
}

function slideLineEndpoint(target, point) {
  if (!target || target.type !== "line") return null;
  const line = target.entity;
  const info = getSlideInfo(target, point);
  if (!info) return null;
  const result = distToLine(point, info.segmentStart, info.segmentEnd);
  if (target.endpoint === "p1") {
    line.p1 = result.proj;
  } else {
    line.p2 = result.proj;
  }
  return info;
}

function applySlideDistance(target, info, distanceValue) {
  if (!target || !info || !Number.isFinite(distanceValue)) return false;
  if (Math.hypot(info.dir.x, info.dir.y) < EPS) return false;
  const nextPoint = {
    x: info.origin.x + info.dir.x * distanceValue,
    y: info.origin.y + info.dir.y * distanceValue,
  };
  if (target.type === "polyline") {
    target.entity.points[target.index] = nextPoint;
    return true;
  }
  if (target.type === "line") {
    if (target.endpoint === "p1") {
      target.entity.p1 = nextPoint;
    } else {
      target.entity.p2 = nextPoint;
    }
    return true;
  }
  return false;
}

function isClosedPolyline(points) {
  if (points.length < 3) return false;
  return distance(points[0], points[points.length - 1]) < 1e-6;
}

function closePolyline(points, tolerance = 1e-6) {
  if (points.length < 3) return points;
  if (distance(points[0], points[points.length - 1]) < tolerance) {
    const closed = [...points];
    closed[closed.length - 1] = { ...closed[0] };
    return closed;
  }
  return [...points, { ...points[0] }];
}

function polylineArea(points) {
  const closed = isClosedPolyline(points) ? points : closePolyline(points);
  if (closed.length < 4) return 0;
  let sum = 0;
  for (let i = 0; i < closed.length - 1; i += 1) {
    const p1 = closed[i];
    const p2 = closed[i + 1];
    sum += p1.x * p2.y - p2.x * p1.y;
  }
  return Math.abs(sum) / 2;
}

function polylinePerimeter(points) {
  if (!points || points.length < 2) return 0;
  let total = 0;
  for (let i = 0; i < points.length - 1; i += 1) {
    total += distance(points[i], points[i + 1]);
  }
  return total;
}

function arcSweepRadians(arc) {
  const start = normalizeAngle(arc.startAngle);
  const end = normalizeAngle(arc.endAngle);
  if (arc.ccw) {
    return normalizeAngle(end - start);
  }
  return -normalizeAngle(start - end);
}

function arcLength(arc) {
  return Math.abs(arcSweepRadians(arc)) * arc.radius;
}

function segmentLength(segment) {
  if (!segment) return 0;
  if (segment.type === "line") {
    return distance(segment.start, segment.end);
  }
  if (segment.type === "arc") {
    return arcLength(segment);
  }
  return 0;
}

function segmentsTotalLength(segments) {
  if (!segments) return 0;
  let total = 0;
  for (const segment of segments) {
    total += segmentLength(segment);
  }
  return total;
}

function getPencilCloseTolerance(command) {
  const pixelThreshold = 10;
  const snapTolerance = pixelThreshold / state.view.scale;
  const segments = command.data.segments || [];
  const avg = segments.length ? segmentsTotalLength(segments) / segments.length : state.grid.spacing;
  return Math.max(0.02 * avg, 0.5 * snapTolerance);
}

function pointsClose(a, b, tolerance = 1e-5) {
  return distance(a, b) <= tolerance;
}

function arcParamFromAngle(arc, angle) {
  if (!isAngleBetween(arc.startAngle, arc.endAngle, angle, arc.ccw)) return null;
  const sweep = arcSweepRadians(arc);
  const total = Math.abs(sweep);
  if (total < EPS) return null;
  const delta = arc.ccw ? normalizeAngle(angle - arc.startAngle) : normalizeAngle(arc.startAngle - angle);
  if (delta > total + 1e-6) return null;
  return delta / total;
}

function uniqueSorted(values, tolerance = 1e-6) {
  const sorted = values.slice().sort((a, b) => a - b);
  const unique = [];
  for (const value of sorted) {
    if (!unique.length || Math.abs(value - unique[unique.length - 1]) > tolerance) {
      unique.push(value);
    }
  }
  return unique;
}

function buildArcSegments(entity, params) {
  const sweep = arcSweepRadians(entity);
  const total = Math.abs(sweep);
  if (total < EPS) return [];
  const filtered = uniqueSorted(params).filter((t) => t > 1e-6 && t < 1 - 1e-6);
  if (!filtered.length) return [];
  const arcs = [];
  let last = 0;
  for (const t of filtered) {
    if (t - last < 1e-6) continue;
    const startAngle = entity.startAngle + sweep * last;
    const endAngle = entity.startAngle + sweep * t;
    if (Math.abs(sweep * (t - last)) > 1e-6) {
      arcs.push({
        type: "arc",
        center: entity.center,
        radius: entity.radius,
        startAngle,
        endAngle,
        ccw: entity.ccw,
        layer: entity.layer,
      });
    }
    last = t;
  }
  const finalDelta = 1 - last;
  if (finalDelta > 1e-6) {
    const startAngle = entity.startAngle + sweep * last;
    const endAngle = entity.startAngle + sweep;
    if (Math.abs(sweep * finalDelta) > 1e-6) {
      arcs.push({
        type: "arc",
        center: entity.center,
        radius: entity.radius,
        startAngle,
        endAngle,
        ccw: entity.ccw,
        layer: entity.layer,
      });
    }
  }
  return arcs;
}

function buildCircleSegments(entity, params) {
  const sweep = Math.PI * 2;
  const filtered = uniqueSorted(params).filter((t) => t > 1e-6 && t < 1 - 1e-6);
  if (!filtered.length) return [];
  const arcs = [];
  let last = 0;
  for (const t of filtered) {
    if (t - last < 1e-6) continue;
    arcs.push({
      type: "arc",
      center: entity.center,
      radius: entity.radius,
      startAngle: sweep * last,
      endAngle: sweep * t,
      ccw: true,
      layer: entity.layer,
    });
    last = t;
  }
  const finalDelta = 1 - last;
  if (finalDelta > 1e-6) {
    arcs.push({
      type: "arc",
      center: entity.center,
      radius: entity.radius,
      startAngle: sweep * last,
      endAngle: sweep,
      ccw: true,
      layer: entity.layer,
    });
  }
  return arcs;
}

function applySegmentSplits(intersections) {
  if (!intersections.length) return false;
  const toRemove = new Set();
  const toAdd = [];
  const polyMap = new Map();
  const arcMap = new Map();
  const circleMap = new Map();
  let didSplit = false;

  for (const hit of intersections) {
    const entity = hit.entity;
    if (!entity) continue;
    if (entity.type === "line") {
      if (pointsClose(hit.point, entity.p1) || pointsClose(hit.point, entity.p2)) continue;
      if (toRemove.has(entity)) continue;
      toRemove.add(entity);
      state.selection.delete(entity.id);
      toAdd.push({ type: "line", p1: entity.p1, p2: hit.point, layer: entity.layer });
      toAdd.push({ type: "line", p1: hit.point, p2: entity.p2, layer: entity.layer });
      didSplit = true;
    } else if (entity.type === "polyline") {
      const idx = hit.segmentIndex;
      const p1 = entity.points[idx];
      const p2 = entity.points[idx + 1];
      if (!p1 || !p2) continue;
      if (pointsClose(hit.point, p1) || pointsClose(hit.point, p2)) continue;
      let list = polyMap.get(entity);
      if (!list) {
        list = [];
        polyMap.set(entity, list);
      }
      list.push({ segmentIndex: idx, point: hit.point, t: hit.segT });
      didSplit = true;
    } else if (entity.type === "arc") {
      const angle = hit.segAngle ?? Math.atan2(hit.point.y - entity.center.y, hit.point.x - entity.center.x);
      const t = arcParamFromAngle(entity, angle);
      if (t === null) continue;
      let list = arcMap.get(entity);
      if (!list) {
        list = [];
        arcMap.set(entity, list);
      }
      list.push(t);
      didSplit = true;
    } else if (entity.type === "circle") {
      const angle = hit.segAngle ?? Math.atan2(hit.point.y - entity.center.y, hit.point.x - entity.center.x);
      const t = normalizeAngle(angle) / (Math.PI * 2);
      let list = circleMap.get(entity);
      if (!list) {
        list = [];
        circleMap.set(entity, list);
      }
      list.push(t);
      didSplit = true;
    }
  }

  for (const [entity, splits] of polyMap.entries()) {
    const perSegment = new Map();
    for (const split of splits) {
      if (!perSegment.has(split.segmentIndex)) {
        perSegment.set(split.segmentIndex, []);
      }
      perSegment.get(split.segmentIndex).push(split);
    }
    const original = entity.points;
    const updated = [];
    for (let i = 0; i < original.length - 1; i += 1) {
      const a = original[i];
      const b = original[i + 1];
      updated.push(a);
      const segSplits = perSegment.get(i);
      if (segSplits) {
        segSplits.sort((x, y) => x.t - y.t);
        for (const split of segSplits) {
          if (pointsClose(split.point, a) || pointsClose(split.point, b)) continue;
          if (!pointsClose(updated[updated.length - 1], split.point)) {
            updated.push({ ...split.point });
          }
        }
      }
    }
    if (original.length) {
      const last = original[original.length - 1];
      if (!updated.length || !pointsClose(updated[updated.length - 1], last)) {
        updated.push(last);
      }
    }
    entity.points = updated;
  }

  for (const [entity, params] of arcMap.entries()) {
    const arcs = buildArcSegments(entity, params);
    if (!arcs.length) continue;
    toRemove.add(entity);
    for (const arc of arcs) {
      toAdd.push(arc);
    }
  }

  for (const [entity, params] of circleMap.entries()) {
    const arcs = buildCircleSegments(entity, params);
    if (!arcs.length) continue;
    toRemove.add(entity);
    for (const arc of arcs) {
      toAdd.push(arc);
    }
  }

  if (toRemove.size) {
    for (const entity of toRemove) {
      if (entity.id) {
        state.selection.delete(entity.id);
      }
    }
    state.entities = state.entities.filter((entity) => !toRemove.has(entity));
    for (const entity of toAdd) {
      addEntity(entity);
    }
  }

  return didSplit;
}

function splitArcAtPoint(entity, point) {
  const angle = Math.atan2(point.y - entity.center.y, point.x - entity.center.x);
  const t = arcParamFromAngle(entity, angle);
  if (t === null) return false;
  const arcs = buildArcSegments(entity, [t]);
  if (!arcs.length) return false;
  removeEntity(entity);
  for (const arc of arcs) {
    addEntity(arc);
  }
  return true;
}

function splitCircleAtPoint(entity, point) {
  const angle = Math.atan2(point.y - entity.center.y, point.x - entity.center.x);
  const t = normalizeAngle(angle) / (Math.PI * 2);
  const arcs = buildCircleSegments(entity, [t]);
  if (!arcs.length) return false;
  removeEntity(entity);
  for (const arc of arcs) {
    addEntity(arc);
  }
  return true;
}

function splitEntityAtPoint(meta) {
  if (!meta || !meta.entity) return false;
  const entity = meta.entity;
  if (meta.source === "pencil") return false;
  if (entity.type === "line") {
    if (pointsClose(meta.point, entity.p1) || pointsClose(meta.point, entity.p2)) return false;
    return applySegmentSplits([{ entity, point: meta.point, segmentIndex: null, segT: segmentParam(entity.p1, entity.p2, meta.point) }]);
  }
  if (entity.type === "polyline") {
    if (meta.segmentIndex === null || meta.segmentIndex === undefined) return false;
    const p1 = entity.points[meta.segmentIndex];
    const p2 = entity.points[meta.segmentIndex + 1];
    if (!p1 || !p2) return false;
    if (pointsClose(meta.point, p1) || pointsClose(meta.point, p2)) return false;
    return applySegmentSplits([
      {
        entity,
        point: meta.point,
        segmentIndex: meta.segmentIndex,
        segT: segmentParam(p1, p2, meta.point),
      },
    ]);
  }
  if (entity.type === "arc") {
    return splitArcAtPoint(entity, meta.point);
  }
  if (entity.type === "circle") {
    return splitCircleAtPoint(entity, meta.point);
  }
  return false;
}

function splitPencilSegment(command, meta) {
  if (!command || !meta || meta.source !== "pencil") return false;
  const segments = command.data.segments;
  if (!segments || meta.segmentIndex === null || meta.segmentIndex === undefined) return false;
  const segment = segments[meta.segmentIndex];
  if (!segment) return false;
  if (segment.type === "line") {
    if (pointsClose(meta.point, segment.start) || pointsClose(meta.point, segment.end)) return false;
    const first = { type: "line", start: segment.start, end: meta.point };
    const second = { type: "line", start: meta.point, end: segment.end };
    segments.splice(meta.segmentIndex, 1, first, second);
    return true;
  }
  if (segment.type === "arc") {
    const angle = meta.angle ?? Math.atan2(meta.point.y - segment.center.y, meta.point.x - segment.center.x);
    if (!isAngleBetween(segment.startAngle, segment.endAngle, angle, segment.ccw)) return false;
    const startPoint = {
      x: segment.center.x + Math.cos(segment.startAngle) * segment.radius,
      y: segment.center.y + Math.sin(segment.startAngle) * segment.radius,
    };
    const endPoint = {
      x: segment.center.x + Math.cos(segment.endAngle) * segment.radius,
      y: segment.center.y + Math.sin(segment.endAngle) * segment.radius,
    };
    if (pointsClose(meta.point, startPoint) || pointsClose(meta.point, endPoint)) return false;
    const first = {
      type: "arc",
      center: segment.center,
      radius: segment.radius,
      startAngle: segment.startAngle,
      endAngle: angle,
      ccw: segment.ccw,
    };
    const second = {
      type: "arc",
      center: segment.center,
      radius: segment.radius,
      startAngle: angle,
      endAngle: segment.endAngle,
      ccw: segment.ccw,
    };
    segments.splice(meta.segmentIndex, 1, first, second);
    return true;
  }
  return false;
}

function buildJoinChains(entities) {
  const chains = [];
  for (const entity of entities) {
    if (entity.type === "line") {
      chains.push({ points: [{ ...entity.p1 }, { ...entity.p2 }], entities: [entity] });
    } else if (entity.type === "polyline") {
      chains.push({ points: entity.points.map((p) => ({ ...p })), entities: [entity] });
    }
  }
  const merged = [];
  while (chains.length) {
    const chain = chains.pop();
    let didMerge = true;
    while (didMerge) {
      didMerge = false;
      for (let i = chains.length - 1; i >= 0; i -= 1) {
        const candidate = chains[i];
        const start = chain.points[0];
        const end = chain.points[chain.points.length - 1];
        const cStart = candidate.points[0];
        const cEnd = candidate.points[candidate.points.length - 1];
        if (pointsClose(end, cStart)) {
          chain.points = chain.points.concat(candidate.points.slice(1));
        } else if (pointsClose(end, cEnd)) {
          chain.points = chain.points.concat(candidate.points.slice(0, -1).reverse());
        } else if (pointsClose(start, cEnd)) {
          chain.points = candidate.points.concat(chain.points.slice(1));
        } else if (pointsClose(start, cStart)) {
          chain.points = candidate.points.slice().reverse().concat(chain.points.slice(1));
        } else {
          continue;
        }
        chain.entities = chain.entities.concat(candidate.entities);
        chains.splice(i, 1);
        didMerge = true;
        break;
      }
    }
    merged.push(chain);
  }
  return { merged };
}

function joinSelectedEntities() {
  const selected = getSelectedEntities();
  if (!selected.length) return { joined: 0 };
  const { merged } = buildJoinChains(selected);
  let created = 0;
  for (const chain of merged) {
    if (chain.points.length < 2) continue;
    let points = chain.points.slice();
    if (points.length >= 3 && pointsClose(points[0], points[points.length - 1])) {
      points = closePolyline(points);
    }
    addEntity({ type: "polyline", points, layer: chain.entities[0]?.layer || state.activeLayer });
    created += 1;
  }
  state.entities = state.entities.filter((entity) => !state.selection.has(entity.id));
  clearSelection();
  return { joined: created };
}
function getPolylineCentroid(points) {
  const core = isClosedPolyline(points) ? points.slice(0, -1) : points;
  if (!core.length) return { x: 0, y: 0 };
  let sumX = 0;
  let sumY = 0;
  for (const point of core) {
    sumX += point.x;
    sumY += point.y;
  }
  return { x: sumX / core.length, y: sumY / core.length };
}

function getOffsetSignFromPoint(p1, p2, sidePoint) {
  if (!sidePoint) return 1;
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const cross = dx * (sidePoint.y - p1.y) - dy * (sidePoint.x - p1.x);
  return cross >= 0 ? 1 : -1;
}

function getPolylineOffsetSign(points, sidePoint) {
  if (!sidePoint) return 1;
  const core = isClosedPolyline(points) ? points.slice(0, -1) : points;
  if (core.length < 2) return 1;
  let best = null;
  let bestSign = 1;
  const limit = isClosedPolyline(points) ? core.length : core.length - 1;
  for (let i = 0; i < limit; i += 1) {
    const a = core[i];
    const b = isClosedPolyline(points) && i === core.length - 1 ? core[0] : core[i + 1];
    const result = distToSegment(sidePoint, a, b);
    if (!best || result.dist < best.dist) {
      best = result;
      bestSign = getOffsetSignFromPoint(a, b, sidePoint);
    }
  }
  return bestSign;
}

function getInsetOutsetSign(points, mode) {
  if (mode !== "INSET" && mode !== "OUTSET") return null;
  if (!isClosedPolyline(points)) return null;
  const core = points.slice(0, -1);
  if (core.length < 2) return null;
  const centroid = getPolylineCentroid(points);
  const a = core[0];
  const b = core[1];
  const dir = normalizeVector({ x: b.x - a.x, y: b.y - a.y });
  const normal = { x: -dir.y, y: dir.x };
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const toCenter = { x: centroid.x - mid.x, y: centroid.y - mid.y };
  const inwardSign = dot(normal, toCenter) >= 0 ? 1 : -1;
  return mode === "INSET" ? inwardSign : -inwardSign;
}

function offsetLinePoints(p1, p2, distanceValue, sign) {
  const dir = normalizeVector({ x: p2.x - p1.x, y: p2.y - p1.y });
  if (Math.hypot(dir.x, dir.y) < EPS) return null;
  const normal = { x: -dir.y, y: dir.x };
  const offset = {
    x: normal.x * distanceValue * sign,
    y: normal.y * distanceValue * sign,
  };
  return {
    p1: { x: p1.x + offset.x, y: p1.y + offset.y },
    p2: { x: p2.x + offset.x, y: p2.y + offset.y },
  };
}

function offsetPolyline(points, distanceValue, sign) {
  const closed = isClosedPolyline(points);
  const core = closed ? points.slice(0, -1) : points;
  if (core.length < 2) return null;
  const segments = [];
  const count = core.length;
  const limit = closed ? count : count - 1;
  for (let i = 0; i < limit; i += 1) {
    const a = core[i];
    const b = closed && i === count - 1 ? core[0] : core[i + 1];
    const dir = normalizeVector({ x: b.x - a.x, y: b.y - a.y });
    if (Math.hypot(dir.x, dir.y) < EPS) continue;
    const normal = { x: -dir.y, y: dir.x };
    const offset = {
      x: normal.x * distanceValue * sign,
      y: normal.y * distanceValue * sign,
    };
    segments.push({
      a: { x: a.x + offset.x, y: a.y + offset.y },
      b: { x: b.x + offset.x, y: b.y + offset.y },
    });
  }
  if (!segments.length) return null;

  const newPoints = [];
  if (closed) {
    for (let i = 0; i < segments.length; i += 1) {
      const prev = segments[(i - 1 + segments.length) % segments.length];
      const curr = segments[i];
      const inter = lineIntersection(prev.a, prev.b, curr.a, curr.b);
      newPoints.push(inter || curr.a);
    }
    newPoints.push({ ...newPoints[0] });
  } else {
    newPoints.push({ ...segments[0].a });
    for (let i = 1; i < segments.length; i += 1) {
      const prev = segments[i - 1];
      const curr = segments[i];
      const inter = lineIntersection(prev.a, prev.b, curr.a, curr.b);
      newPoints.push(inter || curr.a);
    }
    newPoints.push({ ...segments[segments.length - 1].b });
  }
  return newPoints;
}

function buildOffsetEntity(entity, distanceValue, sidePoint, mode = "OFFSET") {
  if (!entity || !Number.isFinite(distanceValue)) return null;
  const distanceAbs = Math.abs(distanceValue);
  if (distanceAbs < EPS) return null;
  if (entity.type === "line") {
    const sign = getOffsetSignFromPoint(entity.p1, entity.p2, sidePoint);
    const offset = offsetLinePoints(entity.p1, entity.p2, distanceAbs, sign);
    if (!offset) return null;
    return { type: "line", p1: offset.p1, p2: offset.p2, layer: entity.layer };
  }
  if (entity.type === "polyline") {
    let sign = getPolylineOffsetSign(entity.points, sidePoint);
    const modeSign = getInsetOutsetSign(entity.points, mode);
    if (modeSign !== null) {
      sign = modeSign;
    }
    const points = offsetPolyline(entity.points, distanceAbs, sign);
    if (!points || points.length < 2) return null;
    return { type: "polyline", points, layer: entity.layer };
  }
  return null;
}

function getSelectedEntities() {
  return state.entities.filter((entity) => state.selection.has(entity.id));
}

function cloneEntity(entity) {
  const clone = JSON.parse(JSON.stringify(entity));
  delete clone.id;
  return clone;
}

function translateEntity(entity, delta) {
  if (entity.type === "line") {
    entity.p1 = { x: entity.p1.x + delta.x, y: entity.p1.y + delta.y };
    entity.p2 = { x: entity.p2.x + delta.x, y: entity.p2.y + delta.y };
  } else if (entity.type === "polyline") {
    entity.points = entity.points.map((point) => ({
      x: point.x + delta.x,
      y: point.y + delta.y,
    }));
  } else if (entity.type === "xline") {
    entity.point = { x: entity.point.x + delta.x, y: entity.point.y + delta.y };
  } else if (entity.type === "dim") {
    entity.p1 = { x: entity.p1.x + delta.x, y: entity.p1.y + delta.y };
    entity.p2 = { x: entity.p2.x + delta.x, y: entity.p2.y + delta.y };
    entity.offset = { x: entity.offset.x + delta.x, y: entity.offset.y + delta.y };
  } else if (entity.type === "arc") {
    entity.center = { x: entity.center.x + delta.x, y: entity.center.y + delta.y };
  } else if (entity.type === "circle") {
    entity.center = { x: entity.center.x + delta.x, y: entity.center.y + delta.y };
  }
  return entity;
}

function buildArrayEntities(entities, offset, count) {
  if (!entities.length || count < 2) return [];
  const clones = [];
  for (let i = 1; i < count; i += 1) {
    const delta = { x: offset.x * i, y: offset.y * i };
    for (const entity of entities) {
      const clone = cloneEntity(entity);
      translateEntity(clone, delta);
      clones.push(clone);
    }
  }
  return clones;
}

function renderGrid() {
  if (!state.grid.visible) return;
  const { spacing } = state.grid;
  if (!spacing) return;
  const topLeft = screenToWorld({ x: 0, y: 0 });
  const bottomRight = screenToWorld({ x: canvas.clientWidth, y: canvas.clientHeight });

  const minX = Math.floor(topLeft.x / spacing) * spacing;
  const maxX = Math.ceil(bottomRight.x / spacing) * spacing;
  const minY = Math.floor(bottomRight.y / spacing) * spacing;
  const maxY = Math.ceil(topLeft.y / spacing) * spacing;

  ctx.save();
  ctx.strokeStyle = "rgba(61,245,180,0.08)";
  ctx.lineWidth = 1;
  for (let x = minX; x <= maxX; x += spacing) {
    const a = worldToScreen({ x, y: minY });
    const b = worldToScreen({ x, y: maxY });
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  for (let y = minY; y <= maxY; y += spacing) {
    const a = worldToScreen({ x: minX, y });
    const b = worldToScreen({ x: maxX, y });
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  ctx.restore();
}

function renderGridGL() {
  if (!glRenderer || !state.grid.visible) return;
  const { spacing } = state.grid;
  if (!spacing) return;
  const topLeft = screenToWorld({ x: 0, y: 0 });
  const bottomRight = screenToWorld({ x: canvas.clientWidth, y: canvas.clientHeight });

  const minX = Math.floor(topLeft.x / spacing) * spacing;
  const maxX = Math.ceil(bottomRight.x / spacing) * spacing;
  const minY = Math.floor(bottomRight.y / spacing) * spacing;
  const maxY = Math.ceil(topLeft.y / spacing) * spacing;
  const color = glRenderer.colors.grid;
  const width = 1;

  for (let x = minX; x <= maxX; x += spacing) {
    glRenderer.addLine({ x, y: minY }, { x, y: maxY }, color, width);
  }
  for (let y = minY; y <= maxY; y += spacing) {
    glRenderer.addLine({ x: minX, y }, { x: maxX, y }, color, width);
  }
}

function renderEntities() {
  for (const entity of state.entities) {
    if (!isLayerVisible(entity)) continue;
    const isSelected = state.selection.has(entity.id);
    if (entity.type === "line") {
      drawLine(entity.p1, entity.p2, isSelected);
    } else if (entity.type === "polyline") {
      drawPolyline(entity.points, isSelected);
    } else if (entity.type === "xline") {
      drawXLine(entity.point, entity.dir, isSelected);
    } else if (entity.type === "dim") {
      drawDimension(entity);
    } else if (entity.type === "arc") {
      drawArc(entity, isSelected);
    } else if (entity.type === "circle") {
      drawCircle(entity, isSelected);
    } else if (entity.type === "arealabel") {
      drawAreaLabel(entity);
    }
  }
}

function renderEntitiesGL() {
  if (!glRenderer) return;
  for (const entity of state.entities) {
    if (!isLayerVisible(entity)) continue;
    const isSelected = state.selection.has(entity.id);
    const color = isSelected ? glRenderer.colors.selected : glRenderer.colors.normal;
    const width = isSelected ? 2 : 1;
    if (entity.type === "line") {
      glRenderer.addLine(entity.p1, entity.p2, color, width);
    } else if (entity.type === "polyline") {
      glRenderer.addPolyline(entity.points, color, width);
    } else if (entity.type === "arc") {
      glRenderer.addArc(entity, color, width);
    } else if (entity.type === "circle") {
      glRenderer.addCircle(entity, color, width);
    }
  }
}

function renderEntitiesOverlay() {
  for (const entity of state.entities) {
    if (!isLayerVisible(entity)) continue;
    const isSelected = state.selection.has(entity.id);
    if (entity.type === "xline") {
      drawXLine(entity.point, entity.dir, isSelected);
    } else if (entity.type === "dim") {
      drawDimension(entity);
    } else if (entity.type === "arealabel") {
      drawAreaLabel(entity);
    }
  }
}

function drawLine(a, b, selected) {
  const a2 = worldToScreen(a);
  const b2 = worldToScreen(b);
  ctx.save();
  ctx.strokeStyle = selected ? "#3df5b4" : "#8fb5a6";
  ctx.lineWidth = selected ? 2 : 1.2;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(a2.x, a2.y);
  ctx.lineTo(b2.x, b2.y);
  ctx.stroke();
  ctx.restore();
}

function drawPolyline(points, selected, fillClosed = false) {
  if (points.length < 2) return;
  const closed = fillClosed && isClosedPolyline(points);
  ctx.save();
  ctx.strokeStyle = selected ? "#3df5b4" : "#8fb5a6";
  ctx.lineWidth = selected ? 2 : 1.2;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  const start = worldToScreen(points[0]);
  ctx.moveTo(start.x, start.y);
  for (let i = 1; i < points.length; i += 1) {
    const p = worldToScreen(points[i]);
    ctx.lineTo(p.x, p.y);
  }
  if (closed) {
    ctx.fillStyle = "rgba(61,245,180,0.06)";
    ctx.fill();
  }
  ctx.stroke();
  ctx.restore();
}

function drawGhostEntity(entity) {
  ctx.save();
  ctx.globalAlpha = 0.45;
  ctx.setLineDash([6, 6]);
  if (entity.type === "line") {
    drawLine(entity.p1, entity.p2, false);
  } else if (entity.type === "polyline") {
    drawPolyline(entity.points, false, false);
  } else if (entity.type === "xline") {
    drawXLine(entity.point, entity.dir, false);
  } else if (entity.type === "dim") {
    drawDimension(entity);
  } else if (entity.type === "arc") {
    drawArc(entity, false);
  } else if (entity.type === "circle") {
    drawCircle(entity, false, false);
  }
  ctx.restore();
}

function drawXLine(point, dir, selected) {
  const length = 5000;
  const a = { x: point.x - dir.x * length, y: point.y - dir.y * length };
  const b = { x: point.x + dir.x * length, y: point.y + dir.y * length };
  const a2 = worldToScreen(a);
  const b2 = worldToScreen(b);
  ctx.save();
  ctx.setLineDash([6, 6]);
  ctx.strokeStyle = selected ? "#3df5b4" : "rgba(143,181,166,0.7)";
  ctx.lineWidth = selected ? 1.6 : 1;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(a2.x, a2.y);
  ctx.lineTo(b2.x, b2.y);
  ctx.stroke();
  ctx.restore();
}

function drawArc(entity, selected) {
  const center = worldToScreen(entity.center);
  const scale = state.view.scale;
  ctx.save();
  ctx.strokeStyle = selected ? "#3df5b4" : "#8fb5a6";
  ctx.lineWidth = selected ? 2 : 1.2;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.arc(
    center.x,
    center.y,
    entity.radius * scale,
    -entity.startAngle,
    -entity.endAngle,
    entity.ccw
  );
  ctx.stroke();
  ctx.restore();
}

function drawCircle(entity, selected, fillClosed = false) {
  const center = worldToScreen(entity.center);
  const scale = state.view.scale;
  ctx.save();
  ctx.strokeStyle = selected ? "#3df5b4" : "#8fb5a6";
  ctx.lineWidth = selected ? 2 : 1.2;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.arc(center.x, center.y, entity.radius * scale, 0, Math.PI * 2);
  if (fillClosed) {
    ctx.fillStyle = "rgba(61,245,180,0.06)";
    ctx.fill();
  }
  ctx.stroke();
  ctx.restore();
}

function drawDimension(entity) {
  const { p1, p2, offset } = entity;
  const baseDir = { x: p2.x - p1.x, y: p2.y - p1.y };
  const len = Math.hypot(baseDir.x, baseDir.y);
  if (len < EPS) return;
  const normal = { x: -baseDir.y / len, y: baseDir.x / len };
  const offsetDist = ((offset.x - p1.x) * normal.x + (offset.y - p1.y) * normal.y) || 0.2;

  const d1 = { x: p1.x + normal.x * offsetDist, y: p1.y + normal.y * offsetDist };
  const d2 = { x: p2.x + normal.x * offsetDist, y: p2.y + normal.y * offsetDist };

  const p1s = worldToScreen(p1);
  const p2s = worldToScreen(p2);
  const d1s = worldToScreen(d1);
  const d2s = worldToScreen(d2);

  ctx.save();
  ctx.strokeStyle = "#f5c542";
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 3]);
  ctx.beginPath();
  ctx.moveTo(p1s.x, p1s.y);
  ctx.lineTo(d1s.x, d1s.y);
  ctx.moveTo(p2s.x, p2s.y);
  ctx.lineTo(d2s.x, d2s.y);
  ctx.stroke();

  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.moveTo(d1s.x, d1s.y);
  ctx.lineTo(d2s.x, d2s.y);
  ctx.stroke();

  const dir = normalizeVector({ x: d2s.x - d1s.x, y: d2s.y - d1s.y });
  const perp = { x: -dir.y, y: dir.x };
  const tickDir = normalizeVector({ x: dir.x + perp.x, y: dir.y + perp.y });
  const tickSize = 10;
  const tickHalf = tickSize / 2;
  ctx.beginPath();
  ctx.moveTo(d1s.x - tickDir.x * tickHalf, d1s.y - tickDir.y * tickHalf);
  ctx.lineTo(d1s.x + tickDir.x * tickHalf, d1s.y + tickDir.y * tickHalf);
  ctx.moveTo(d2s.x - tickDir.x * tickHalf, d2s.y - tickDir.y * tickHalf);
  ctx.lineTo(d2s.x + tickDir.x * tickHalf, d2s.y + tickDir.y * tickHalf);
  ctx.stroke();
  ctx.restore();

  const textPoint = { x: (d1.x + d2.x) / 2, y: (d1.y + d2.y) / 2 };
  const textScreen = worldToScreen(textPoint);
  const lineAngle = Math.atan2(d2s.y - d1s.y, d2s.x - d1s.x);
  let textAngle = lineAngle;
  if (textAngle > Math.PI / 2 || textAngle < -Math.PI / 2) {
    textAngle += Math.PI;
  }
  ctx.save();
  ctx.translate(textScreen.x, textScreen.y);
  ctx.rotate(textAngle);
  ctx.fillStyle = "#f5c542";
  ctx.font = "12px \"Share Tech Mono\", monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(formatUnit(len), 0, -8);
  ctx.restore();
}

function drawAreaLabel(entity) {
  const point = worldToScreen(entity.point);
  ctx.save();
  ctx.fillStyle = "#f5c542";
  ctx.font = "12px \"Share Tech Mono\", monospace";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(`AREA ${formatArea(entity.area)}`, point.x + 8, point.y);
  ctx.restore();
}

function drawPreview() {
  if (!state.command) return;
  const { name, data } = state.command;
  if (name === "LINE" && data.start && data.preview) {
    drawLine(data.start, data.preview, true);
  }
  if (name === "PENCIL") {
    if (data.segments?.length) {
      for (const segment of data.segments) {
        if (segment.type === "line") {
          drawLine(segment.start, segment.end, true);
        } else if (segment.type === "arc") {
          drawArc(segment, true);
        }
      }
    }
    if (data.current && data.preview && (!data.arcMode || data.arcStep === 0)) {
      drawLine(data.current, data.preview, true);
    } else if (data.previewArc) {
      drawArc(data.previewArc, true);
    }
    if (data.closePreview && data.start && state.pointer.has) {
      const pos = state.pointer.screen;
      ctx.save();
      ctx.fillStyle = "#f5c542";
      ctx.font = "11px \"Share Tech Mono\", monospace";
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText("CLOSE LOOP", pos.x + 12, pos.y + 10);
      ctx.restore();
    }
    if (data.arcMode && state.pointer.has) {
      const label = data.arcStep === 1 ? "ARC BULGE" : "ARC END";
      const pos = state.pointer.screen;
      ctx.save();
      ctx.fillStyle = "#f5c542";
      ctx.font = "11px \"Share Tech Mono\", monospace";
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(label, pos.x + 12, pos.y - 12);
      ctx.restore();
    }
  }
  if (name === "PLINE" && data.points && data.preview) {
    drawPolyline([...data.points, data.preview], true, false);
  }
  if (name === "XLINE" && data.start && data.preview) {
    const dir = { x: data.preview.x - data.start.x, y: data.preview.y - data.start.y };
    const len = Math.hypot(dir.x, dir.y);
    if (len > EPS) {
      drawXLine(data.start, { x: dir.x / len, y: dir.y / len }, true);
    }
  }
  if (name === "COMPASS") {
    if (data.center && data.start && data.previewEnd) {
      const center = data.center;
      const radius = data.radius || distance(center, data.start);
      if (radius > EPS) {
        const startAngle = data.startAngle ?? Math.atan2(data.start.y - center.y, data.start.x - center.x);
        const endAngle = data.endAngle ?? Math.atan2(data.previewEnd.y - center.y, data.previewEnd.x - center.x);
        const sweep = data.sweep ?? normalizeDeltaAngle(endAngle - startAngle);
        const sweepAbs = Math.abs(sweep);
        if (sweepAbs >= Math.PI * 2 - 1e-6) {
          drawCircle({ center, radius }, true, false);
        } else if (sweepAbs > 1e-6) {
          const ccw = sweep >= 0;
          drawArc({ center, radius, startAngle, endAngle, ccw }, true);
        } else {
          drawLine(center, data.start, true);
        }
      }
    } else if (data.center && data.preview && !data.start) {
      drawLine(data.center, data.preview, true);
    } else if (data.center && data.start) {
      drawLine(data.center, data.start, true);
    }
  }
  if (name === "PIE") {
    if (data.center && data.start && data.previewEnd) {
      const center = data.center;
      const radius = data.radius || distance(center, data.start);
      if (radius > EPS) {
        const startAngle = data.startAngle ?? Math.atan2(data.start.y - center.y, data.start.x - center.x);
        const endAngle = data.endAngle ?? Math.atan2(data.previewEnd.y - center.y, data.previewEnd.x - center.x);
        const sweep = data.sweep ?? normalizeDeltaAngle(endAngle - startAngle);
        const sweepAbs = Math.abs(sweep);
        if (sweepAbs >= Math.PI * 2 - 1e-6) {
          drawCircle({ center, radius }, true, false);
        } else if (sweepAbs > 1e-6) {
          const ccw = sweep >= 0;
          drawArc({ center, radius, startAngle, endAngle, ccw }, true);
          drawLine(center, data.start, true);
          const endPoint = {
            x: center.x + Math.cos(endAngle) * radius,
            y: center.y + Math.sin(endAngle) * radius,
          };
          drawLine(center, endPoint, true);
        } else {
          drawLine(center, data.start, true);
        }
      }
    } else if (data.center && data.preview && !data.start) {
      drawLine(data.center, data.preview, true);
    } else if (data.center && data.start) {
      drawLine(data.center, data.start, true);
    }
  }
  if (name === "ARC") {
    if (data.start && data.end && data.previewEnd) {
      const circle = circleFrom3Points(data.start, data.previewEnd, data.end);
      if (circle) {
        const startAngle = Math.atan2(data.start.y - circle.center.y, data.start.x - circle.center.x);
        const midAngle = Math.atan2(data.previewEnd.y - circle.center.y, data.previewEnd.x - circle.center.x);
        const endAngle = Math.atan2(data.end.y - circle.center.y, data.end.x - circle.center.x);
        const ccw = isAngleBetween(startAngle, endAngle, midAngle, true);
        drawArc({ center: circle.center, radius: circle.radius, startAngle, endAngle, ccw }, true);
      }
    } else if (data.start && data.preview) {
      drawLine(data.start, data.preview, true);
    } else if (data.start && data.end) {
      drawLine(data.start, data.end, true);
    }
  }
  if (name === "ARC3") {
    if (data.start && data.mid && data.preview) {
      const circle = circleFrom3Points(data.start, data.mid, data.preview);
      if (circle) {
        const startAngle = Math.atan2(data.start.y - circle.center.y, data.start.x - circle.center.x);
        const midAngle = Math.atan2(data.mid.y - circle.center.y, data.mid.x - circle.center.x);
        const endAngle = Math.atan2(data.preview.y - circle.center.y, data.preview.x - circle.center.x);
        const ccw = isAngleBetween(startAngle, endAngle, midAngle, true);
        drawArc({ center: circle.center, radius: circle.radius, startAngle, endAngle, ccw }, true);
      }
    } else if (data.start && data.preview) {
      drawLine(data.start, data.preview, true);
    } else if (data.start && data.mid) {
      drawLine(data.start, data.mid, true);
    }
  }
  if (name === "ERASE") {
    if (data.dragging && data.dragStart && data.dragEnd) {
      drawSelectionRect(data.dragStart, data.dragEnd);
    }
    const hit = data.previewHit;
    if (hit) {
      const line = getLineFromHit(hit);
      if (line && state.pointer.has) {
        const interval = getEraseInterval(
          { start: line.p1, end: line.p2, entity: line.entity, segmentIndex: line.segmentIndex },
          state.pointer.world,
          state.modifiers.shift
        );
        if (interval) {
          const cutStart = {
            x: line.p1.x + (line.p2.x - line.p1.x) * interval.start,
            y: line.p1.y + (line.p2.y - line.p1.y) * interval.start,
          };
          const cutEnd = {
            x: line.p1.x + (line.p2.x - line.p1.x) * interval.end,
            y: line.p1.y + (line.p2.y - line.p1.y) * interval.end,
          };
          const a = worldToScreen(cutStart);
          const b = worldToScreen(cutEnd);
          ctx.save();
          ctx.strokeStyle = "rgba(255,138,138,0.9)";
          ctx.lineWidth = 2;
          ctx.setLineDash([6, 4]);
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
          ctx.restore();
        }
      } else if ((hit.entity.type === "arc" || hit.entity.type === "circle") && state.pointer.has) {
        const interval = getArcEraseInterval(hit.entity, state.pointer.world, state.modifiers.shift);
        if (interval) {
          const arc = arcSegmentFromInterval(hit.entity, interval);
          const center = worldToScreen(arc.center);
          ctx.save();
          ctx.strokeStyle = "rgba(255,138,138,0.9)";
          ctx.lineWidth = 2;
          ctx.setLineDash([6, 4]);
          ctx.beginPath();
          ctx.arc(
            center.x,
            center.y,
            arc.radius * state.view.scale,
            -arc.startAngle,
            -arc.endAngle,
            arc.ccw
          );
          ctx.stroke();
          ctx.restore();
        }
      }
    }
  }
  if (name === "CIRCLE" && data.center && data.preview) {
    const radius = distance(data.center, data.preview);
    drawArc({ center: data.center, radius, startAngle: 0, endAngle: Math.PI * 2, ccw: true }, true);
  }
  if (name === "RECT" && data.start && data.preview) {
    const a = data.start;
    const b = data.preview;
    drawPolyline(
      [
        { x: a.x, y: a.y },
        { x: b.x, y: a.y },
        { x: b.x, y: b.y },
        { x: a.x, y: b.y },
        { x: a.x, y: a.y },
      ],
      true
    );
  }
  if (name === "DIM" && data.p1 && data.p2 && data.preview) {
    drawDimension({ p1: data.p1, p2: data.p2, offset: data.preview });
  }
  if (name === "MEASURE" && data.p1 && data.preview) {
    drawLine(data.p1, data.preview, true);
  }
  if ((name === "OFFSET" || name === "INSET" || name === "OUTSET") && data.preview) {
    drawGhostEntity(data.preview);
  }
  if (name === "ARRAY" && data.base && data.previewOffset && data.count >= 2) {
    const entities = buildArrayEntities(getSelectedEntities(), data.previewOffset, data.count);
    for (const entity of entities) {
      drawGhostEntity(entity);
    }
  }
  if ((name === "PARALLEL" || name === "PERP") && data.preview) {
    drawGhostEntity(data.preview);
  }
  if (name === "TRIM" && data.dragging && data.dragStart && data.dragEnd) {
    drawSelectionRect(data.dragStart, data.dragEnd);
  }
}

function drawInferenceGuides() {
  const line = state.inference.line;
  if (!line) return;
  const length = 5000;
  const strength = clamp(state.inference.strength || 0, 0.2, 0.9);
  ctx.save();
  ctx.strokeStyle = `rgba(61,245,180,${0.2 + strength * 0.5})`;
  ctx.lineWidth = 1;
  ctx.setLineDash([6, 6]);
  const a = {
    x: line.point.x - line.dir.x * length,
    y: line.point.y - line.dir.y * length,
  };
  const b = {
    x: line.point.x + line.dir.x * length,
    y: line.point.y + line.dir.y * length,
  };
  const a2 = worldToScreen(a);
  const b2 = worldToScreen(b);
  ctx.beginPath();
  ctx.moveTo(a2.x, a2.y);
  ctx.lineTo(b2.x, b2.y);
  ctx.stroke();
  if (state.inference.label && state.pointer.has) {
    const pos = state.pointer.screen;
    ctx.fillStyle = `rgba(61,245,180,${0.5 + strength * 0.4})`;
    ctx.font = "10px \"Share Tech Mono\", monospace";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(state.inference.label, pos.x + 10, pos.y - 12);
  }
  if (state.inference.anchor) {
    const anchorScreen = worldToScreen(state.inference.anchor.point);
    ctx.fillStyle = "rgba(255, 200, 120, 0.2)";
    ctx.strokeStyle = "rgba(255, 200, 120, 0.8)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(anchorScreen.x, anchorScreen.y, 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  if (state.inference.edgeHover) {
    const edgeScreen = worldToScreen(state.inference.edgeHover.point);
    ctx.strokeStyle = "rgba(95, 255, 210, 0.8)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(edgeScreen.x, edgeScreen.y, 3.5, 0, Math.PI * 2);
    ctx.stroke();
  }
  if (state.inference.hitPoint) {
    const hitScreen = worldToScreen(state.inference.hitPoint);
    ctx.fillStyle = "rgba(255, 200, 120, 0.25)";
    ctx.strokeStyle = "rgba(255, 200, 120, 0.9)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(hitScreen.x, hitScreen.y, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  if (state.pointer.has) {
    const proj = distToLine(state.pointer.world, line.point, {
      x: line.point.x + line.dir.x,
      y: line.point.y + line.dir.y,
    }).proj;
    const projScreen = worldToScreen(proj);
    const highlight = Boolean(state.inference.hitPoint);
    ctx.fillStyle = highlight ? "rgba(255, 200, 120, 0.2)" : "rgba(95, 255, 210, 0.2)";
    ctx.strokeStyle = highlight ? "rgba(255, 200, 120, 0.9)" : "rgba(95, 255, 210, 0.8)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(projScreen.x, projScreen.y, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function drawSnapMarker() {
  if (!state.snapMarker) return;
  if (!isFinitePoint(state.snapMarker.point)) {
    state.snapMarker = null;
    return;
  }
  const screen = worldToScreen(state.snapMarker.point);
  ctx.save();
  switch (state.snapMarker.type) {
    case "GRID":
      ctx.strokeStyle = "#3df5b4";
      break;
    case "BASE":
      ctx.strokeStyle = "#58b6ff";
      break;
    case "NEAREST":
      ctx.strokeStyle = "#8ad7ff";
      break;
    case "EDGE":
      ctx.strokeStyle = "#a9f7d0";
      break;
    case "CENTER":
    case "QUADRANT":
      ctx.strokeStyle = "#f5c542";
      break;
    case "INTERSECTION":
      ctx.strokeStyle = "#ff8a8a";
      break;
    case "PERP":
    case "PARALLEL":
      ctx.strokeStyle = "#8ad7ff";
      break;
    case "TANGENT":
      ctx.strokeStyle = "#f5a35b";
      break;
    case "INFER":
      ctx.strokeStyle = "rgba(61,245,180,0.5)";
      break;
    default:
      ctx.strokeStyle = "#3df5b4";
      break;
  }
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(screen.x, screen.y, 6, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawBaseMarker() {
  if (!state.snap.basePoint) return;
  if (!isFinitePoint(state.snap.basePoint)) return;
  const screen = worldToScreen(state.snap.basePoint);
  ctx.save();
  ctx.strokeStyle = "#58b6ff";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(screen.x - 6, screen.y);
  ctx.lineTo(screen.x + 6, screen.y);
  ctx.moveTo(screen.x, screen.y - 6);
  ctx.lineTo(screen.x, screen.y + 6);
  ctx.stroke();
  ctx.restore();
}

function drawSelectionRect(start, end) {
  const a = worldToScreen(start);
  const b = worldToScreen(end);
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  const w = Math.abs(a.x - b.x);
  const h = Math.abs(a.y - b.y);
  ctx.save();
  ctx.strokeStyle = "rgba(61,245,180,0.6)";
  ctx.setLineDash([6, 4]);
  ctx.lineWidth = 1;
  ctx.strokeRect(x, y, w, h);
  ctx.restore();
}

function drawRegionFills() {
  const { loops, circles } = collectRegionLoops(state.entities, null);
  if (!loops.length && !circles.length) return;
  ctx.save();
  ctx.fillStyle = "rgba(61,245,180,0.06)";
  for (const loop of loops) {
    if (!loop.length) continue;
    ctx.beginPath();
    const first = loop[0];
    const startPoint =
      first.type === "line"
        ? first.start
        : {
            x: first.center.x + Math.cos(first.startAngle) * first.radius,
            y: first.center.y + Math.sin(first.startAngle) * first.radius,
          };
    const startScreen = worldToScreen(startPoint);
    ctx.moveTo(startScreen.x, startScreen.y);
    for (const segment of loop) {
      if (segment.type === "line") {
        const end = worldToScreen(segment.end);
        ctx.lineTo(end.x, end.y);
      } else if (segment.type === "arc") {
        const center = worldToScreen(segment.center);
        const radius = segment.radius * state.view.scale;
        ctx.arc(center.x, center.y, radius, -segment.startAngle, -segment.endAngle, segment.ccw);
      }
    }
    ctx.closePath();
    ctx.fill();
  }
  for (const circle of circles) {
    const center = worldToScreen(circle.center);
    ctx.beginPath();
    ctx.arc(center.x, center.y, circle.radius * state.view.scale, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function appendPoint(points, point) {
  if (!points.length || !pointsClose(points[points.length - 1], point)) {
    points.push({ ...point });
  }
}

function loopToPoints(loop) {
  if (!loop.length) return [];
  const points = [];
  const first = loop[0];
  const startPoint =
    first.type === "line"
      ? first.start
      : {
          x: first.center.x + Math.cos(first.startAngle) * first.radius,
          y: first.center.y + Math.sin(first.startAngle) * first.radius,
        };
  appendPoint(points, startPoint);
  const segmentWorld = 12 / state.view.scale;
  for (const segment of loop) {
    if (segment.type === "line") {
      appendPoint(points, segment.end);
      continue;
    }
    const sweep = segment.ccw
      ? normalizeAngle(segment.endAngle - segment.startAngle)
      : -normalizeAngle(segment.startAngle - segment.endAngle);
    const arcLen = Math.abs(sweep) * segment.radius;
    const steps = Math.max(6, Math.ceil(arcLen / segmentWorld));
    for (let i = 1; i <= steps; i += 1) {
      const t = i / steps;
      const angle = segment.startAngle + sweep * t;
      appendPoint(points, {
        x: segment.center.x + Math.cos(angle) * segment.radius,
        y: segment.center.y + Math.sin(angle) * segment.radius,
      });
    }
  }
  if (points.length > 2 && pointsClose(points[0], points[points.length - 1])) {
    points.pop();
  }
  return points;
}

function polygonArea(points) {
  let area = 0;
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    area += a.x * b.y - b.x * a.y;
  }
  return area / 2;
}

function pointInTriangle(p, a, b, c) {
  const v0 = { x: c.x - a.x, y: c.y - a.y };
  const v1 = { x: b.x - a.x, y: b.y - a.y };
  const v2 = { x: p.x - a.x, y: p.y - a.y };
  const dot00 = v0.x * v0.x + v0.y * v0.y;
  const dot01 = v0.x * v1.x + v0.y * v1.y;
  const dot02 = v0.x * v2.x + v0.y * v2.y;
  const dot11 = v1.x * v1.x + v1.y * v1.y;
  const dot12 = v1.x * v2.x + v1.y * v2.y;
  const denom = dot00 * dot11 - dot01 * dot01;
  if (Math.abs(denom) < 1e-12) return false;
  const invDenom = 1 / denom;
  const u = (dot11 * dot02 - dot01 * dot12) * invDenom;
  const v = (dot00 * dot12 - dot01 * dot02) * invDenom;
  return u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6;
}

function triangulatePolygon(points) {
  if (points.length < 3) return [];
  const pts = points.map((p) => ({ ...p }));
  if (polygonArea(pts) < 0) {
    pts.reverse();
  }
  const indices = pts.map((_, i) => i);
  const triangles = [];
  let guard = 0;
  while (indices.length > 2 && guard < 10000) {
    let earFound = false;
    for (let i = 0; i < indices.length; i += 1) {
      const prev = indices[(i - 1 + indices.length) % indices.length];
      const curr = indices[i];
      const next = indices[(i + 1) % indices.length];
      const a = pts[prev];
      const b = pts[curr];
      const c = pts[next];
      const cross = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
      if (cross <= 1e-10) continue;
      let contains = false;
      for (let j = 0; j < indices.length; j += 1) {
        const idx = indices[j];
        if (idx === prev || idx === curr || idx === next) continue;
        if (pointInTriangle(pts[idx], a, b, c)) {
          contains = true;
          break;
        }
      }
      if (contains) continue;
      triangles.push([a, b, c]);
      indices.splice(i, 1);
      earFound = true;
      break;
    }
    if (!earFound) break;
    guard += 1;
  }
  return triangles;
}

function renderRegionFillsGL() {
  if (!glRenderer) return;
  const { loops, circles } = collectRegionLoops(state.entities, null);
  if (!loops.length && !circles.length) return;
  const fillColor = [0.239, 0.961, 0.706, 0.06];
  for (const loop of loops) {
    const points = loopToPoints(loop);
    if (points.length < 3) continue;
    const triangles = triangulatePolygon(points);
    for (const tri of triangles) {
      glRenderer.addTriangle(tri[0], tri[1], tri[2], fillColor);
    }
  }
  for (const circle of circles) {
    const segments = Math.max(24, Math.ceil((Math.PI * 2 * circle.radius * state.view.scale) / 12));
    const pts = [];
    for (let i = 0; i < segments; i += 1) {
      const angle = (i / segments) * Math.PI * 2;
      pts.push({
        x: circle.center.x + Math.cos(angle) * circle.radius,
        y: circle.center.y + Math.sin(angle) * circle.radius,
      });
    }
    for (let i = 0; i < pts.length; i += 1) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      glRenderer.addTriangle(circle.center, a, b, fillColor);
    }
  }
}

function render() {
  try {
    if (!isFiniteNumber(state.view.scale) || state.view.scale <= 0) {
      state.view.scale = 60;
    }
    if (!isFinitePoint(state.view.origin)) {
      state.view.origin = { x: canvas.clientWidth / 2, y: canvas.clientHeight / 2 };
    }
    if (state.pointer.has && !isFinitePoint(state.pointer.world)) {
      state.pointer.has = false;
    }
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!state.command && state.pointer.has) {
      snapPoint(state.pointer.world, null);
    }
    if (glRenderer) {
      glRenderer.setView(state.view, window.devicePixelRatio || 1);
      glRenderer.beginFrame();
      renderGridGL();
      renderRegionFillsGL();
      renderEntitiesGL();
      glRenderer.flush();
    } else {
      renderGrid();
      drawRegionFills();
      renderEntities();
    }
    if (glRenderer) {
      renderEntitiesOverlay();
    }
    drawInferenceGuides();
    drawPreview();
    drawBaseMarker();
    drawSnapMarker();
    updateHud();
  } catch (error) {
    console.error("Render error", error);
  } finally {
    requestAnimationFrame(render);
  }
}

async function init() {
  await initRenderer();
  if (glCanvas) {
    glCanvas.style.display = glRenderer ? "block" : "none";
  }
  resizeCanvas();
  window.addEventListener("resize", resizeCanvas);
  canvas.addEventListener("pointerdown", handlePointerDown);
  document.addEventListener("pointermove", handlePointerMove, { capture: true });
  document.addEventListener("mousemove", handlePointerMove, { capture: true });
  canvas.addEventListener("pointerup", handlePointerUp);
  canvas.addEventListener("contextmenu", (event) => event.preventDefault());
  canvas.addEventListener("wheel", handleWheel, { passive: true });
  window.addEventListener("keydown", handleKeyDown);
  window.addEventListener("keyup", handleKeyUp);
  window.addEventListener("beforeunload", () => {
    saveAutosave();
  });
  layerListEl.addEventListener("click", (event) => {
    const target = event.target;
    const layer = target.dataset.layer || target.closest(".layer-item")?.dataset.layer;
    if (!layer) return;
    if (target.dataset.action === "toggle") {
      toggleLayerVisibility(layer);
      updatePrecisionLog(`LAYER ${layer} ${state.layers[layer].visible ? "ON" : "OFF"}`);
    } else if (target.dataset.action === "move") {
      if (!state.selection.size) {
        updatePrecisionLog("MOVE: NO SELECTION");
        return;
      }
      for (const id of state.selection) {
        const entity = getEntityById(id);
        if (entity) {
          entity.layer = layer;
        }
      }
      ensureLayer(layer);
      state.layerDirty = true;
      commitHistory();
      updatePrecisionLog(`LAYER MOVE ${layer}`);
    } else if (target.dataset.action === "delete") {
      if (layer === "0") return;
      const ok = window.confirm(`Delete layer "${layer}"? Entities will move to layer 0.`);
      if (!ok) return;
      for (const entity of state.entities) {
        if (entity.layer === layer) {
          entity.layer = "0";
        }
      }
      delete state.layers[layer];
      if (state.activeLayer === layer) {
        state.activeLayer = "0";
      }
      state.layerDirty = true;
      commitHistory();
      updatePrecisionLog(`LAYER DEL ${layer}`);
    } else {
      setActiveLayer(layer);
      updatePrecisionLog(`LAYER ${layer}`);
    }
  });
  fileInput.addEventListener("change", async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const mode = fileInput.dataset.mode || "";
    const ext = file.name.split(".").pop()?.toLowerCase();
    if (mode === "json" || ext === "json") {
      try {
        const payload = JSON.parse(text);
        loadState(payload);
      } catch (error) {
        console.error("Failed to load JSON", error);
      }
    } else {
      const entities = parseDxf(text);
      importEntities(entities, { clear: fileInput.dataset.clear === "1" });
    }
    fileInput.value = "";
  });
  cmdInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      void handleCommandSubmit(event);
    }
    if (event.key === "Tab") {
      event.preventDefault();
      if (state.commandHints.list.length) {
        const dir = event.shiftKey ? -1 : 1;
        state.commandHints.activeIndex =
          (state.commandHints.activeIndex + dir + state.commandHints.list.length) % state.commandHints.list.length;
        applySuggestion(state.commandHints.activeIndex);
      }
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (state.commandHints.list.length) {
        state.commandHints.activeIndex = (state.commandHints.activeIndex + 1) % state.commandHints.list.length;
        renderCommandSuggestions(cmdInput.value);
      }
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      if (state.commandHints.list.length) {
        state.commandHints.activeIndex =
          (state.commandHints.activeIndex - 1 + state.commandHints.list.length) % state.commandHints.list.length;
        renderCommandSuggestions(cmdInput.value);
      }
    }
    if (event.key === "Escape") {
      cmdInput.value = "";
      hideSuggestions();
      cmdInput.blur();
    }
    if (!event.ctrlKey && !event.metaKey && !event.altKey && event.key.length === 1) {
      renderCommandSuggestions(cmdInput.value + event.key.toUpperCase());
    }
  });
  cmdInput.addEventListener("input", () => {
    if (state.commandHints.prefill && cmdInput.value.length === 2) {
      const a = cmdInput.value[0];
      const b = cmdInput.value[1];
      if (a === b && a === state.commandHints.prefill) {
        cmdInput.value = a;
      }
    }
    state.commandHints.prefill = null;
    renderCommandSuggestions(cmdInput.value);
  });
  cmdInput.addEventListener("blur", () => {
    setStatus("READY");
    hideSuggestions();
  });
  cmdInput.addEventListener("focus", () => {
    setStatus("COMMAND");
    renderCommandSuggestions(cmdInput.value);
  });
  cmdSuggestionsEl.addEventListener("click", (event) => {
    const target = event.target.closest(".cmd-suggestion");
    if (!target) return;
    const index = Number(target.dataset.index);
    applySuggestion(index);
    cmdInput.focus();
  });
  toolbarEl.addEventListener("click", async (event) => {
    const target = event.target.closest("button");
    if (!target) return;
    const cmd = target.dataset.cmd;
    const action = target.dataset.action;
    if (cmd) {
      startCommand(cmd);
      return;
    }
    if (action === "snap") {
      state.snap.enabled = !state.snap.enabled;
      updateHud();
    } else if (action === "grid") {
      state.grid.visible = !state.grid.visible;
      updateHud();
    } else if (action === "undo") {
      undo();
    } else if (action === "redo") {
      redo();
    } else if (action === "save") {
      await exportJson();
    } else if (action === "load") {
      const handled = await importJsonWithTauri(true);
      if (!handled) {
        fileInput.dataset.mode = "json";
        fileInput.dataset.clear = "1";
        fileInput.click();
      }
    } else if (action === "toggle") {
      toggleToolbar();
    }
  });
  if (snapBarEl) {
    snapBarEl.addEventListener("click", (event) => {
      const target = event.target.closest("button[data-snap]");
      if (!target) return;
      const key = target.dataset.snap;
      if (!key || !(key in state.osnap)) return;
      state.osnap[key] = !state.osnap[key];
      state.snap.enabled = true;
      updateHud();
    });
  }
  if (logToggleEl) {
    logToggleEl.addEventListener("click", () => {
      state.ui.logVisible = !state.ui.logVisible;
      updateHud();
    });
  }
  initKernel().then((result) => {
    updatePrecisionLog(`KERNEL ${result.source.toUpperCase()}`);
  });
  loadSettings();
  loadAutosave();
  if (!state.history.undo.length) {
    resetHistory();
  }
  startAutosaveTimer();
  updateHud();
  render();
  if (rendererMode !== "canvas") {
    updatePrecisionLog(`RENDER ${rendererMode.toUpperCase()}`);
  } else {
    updatePrecisionLog("RENDER CANVAS2D");
  }
}

void init();

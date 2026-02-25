const jsKernel = {
  distance(a, b) {
    const dx = a.x - b.x;
    const dy = a.y - b.y;
    return Math.hypot(dx, dy);
  },
  distToSegment(point, a, b) {
    const abx = b.x - a.x;
    const aby = b.y - a.y;
    const apx = point.x - a.x;
    const apy = point.y - a.y;
    const abLenSq = abx * abx + aby * aby;
    const t = abLenSq < 1e-12 ? 0 : Math.max(0, Math.min(1, (apx * abx + apy * aby) / abLenSq));
    const proj = { x: a.x + t * abx, y: a.y + t * aby };
    return { dist: jsKernel.distance(point, proj), t, proj };
  },
  distToLine(point, a, b) {
    const abx = b.x - a.x;
    const aby = b.y - a.y;
    const apx = point.x - a.x;
    const apy = point.y - a.y;
    const abLenSq = abx * abx + aby * aby;
    const t = abLenSq < 1e-12 ? 0 : (apx * abx + apy * aby) / abLenSq;
    const proj = { x: a.x + t * abx, y: a.y + t * aby };
    return { dist: jsKernel.distance(point, proj), t, proj };
  },
  lineIntersection(a1, a2, b1, b2) {
    const dax = a2.x - a1.x;
    const day = a2.y - a1.y;
    const dbx = b2.x - b1.x;
    const dby = b2.y - b1.y;
    const denom = dax * dby - day * dbx;
    if (Math.abs(denom) < 1e-12) return null;
    const s = ((a1.x - b1.x) * dby - (a1.y - b1.y) * dbx) / denom;
    return { x: a1.x + s * dax, y: a1.y + s * day };
  },
};

export const kernel = { ...jsKernel };

export async function initKernel() {
  try {
    const wasm = await import("./wasm/cad_geom.js");
    if (typeof wasm.default === "function") {
      await wasm.default();
    }
    if (typeof wasm.Point === "function") {
      const toPoint = (p) => new wasm.Point(p.x, p.y);
      const fromPoint = (p) => (p ? { x: p.x, y: p.y } : null);

      if (typeof wasm.distance === "function") {
        kernel.distance = (a, b) => wasm.distance(toPoint(a), toPoint(b));
      }
      if (typeof wasm.dist_to_segment === "function") {
        kernel.distToSegment = (point, a, b) => {
          const result = wasm.dist_to_segment(toPoint(point), toPoint(a), toPoint(b));
          return { dist: result.dist, t: result.t, proj: fromPoint(result.proj) };
        };
      }
      if (typeof wasm.dist_to_line === "function") {
        kernel.distToLine = (point, a, b) => {
          const result = wasm.dist_to_line(toPoint(point), toPoint(a), toPoint(b));
          return { dist: result.dist, t: result.t, proj: fromPoint(result.proj) };
        };
      }
      if (typeof wasm.line_intersection === "function") {
        kernel.lineIntersection = (a1, a2, b1, b2) => fromPoint(wasm.line_intersection(toPoint(a1), toPoint(a2), toPoint(b1), toPoint(b2)));
      }
    }
    return { source: "wasm" };
  } catch (error) {
    return { source: "js" };
  }
}

function clipFromScreen(x, y, width, height) {
  return {
    x: (x / width) * 2 - 1,
    y: 1 - (y / height) * 2,
  };
}

function lineQuad(screenA, screenB, widthPx) {
  const dx = screenB.x - screenA.x;
  const dy = screenB.y - screenA.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return null;
  const nx = -dy / len;
  const ny = dx / len;
  const half = widthPx / 2;
  return {
    a: { x: screenA.x + nx * half, y: screenA.y + ny * half },
    b: { x: screenA.x - nx * half, y: screenA.y - ny * half },
    c: { x: screenB.x - nx * half, y: screenB.y - ny * half },
    d: { x: screenB.x + nx * half, y: screenB.y + ny * half },
  };
}

function hexToRgba(hex, alpha = 1) {
  const value = hex.replace("#", "");
  const num = parseInt(value, 16);
  const r = ((num >> 16) & 255) / 255;
  const g = ((num >> 8) & 255) / 255;
  const b = (num & 255) / 255;
  return [r, g, b, alpha];
}

function normalizeAngle(angle) {
  let a = angle % (Math.PI * 2);
  if (a < 0) a += Math.PI * 2;
  return a;
}

export async function createWebGPURenderer(canvas) {
  if (!navigator.gpu) return null;
  const adapter = await navigator.gpu.requestAdapter();
  if (!adapter) return null;
  const device = await adapter.requestDevice();
  const context = canvas.getContext("webgpu");
  if (!context) return null;
  const format = navigator.gpu.getPreferredCanvasFormat();
  context.configure({ device, format, alphaMode: "premultiplied" });

  const shaderModule = device.createShaderModule({
    code: `
      struct VertexOut {
        @builtin(position) position : vec4<f32>,
        @location(0) color : vec4<f32>,
      };

      @vertex
      fn vs_main(
        @location(0) pos: vec2<f32>,
        @location(1) color: vec4<f32>
      ) -> VertexOut {
        var out: VertexOut;
        out.position = vec4<f32>(pos, 0.0, 1.0);
        out.color = color;
        return out;
      }

      @fragment
      fn fs_main(in: VertexOut) -> @location(0) vec4<f32> {
        return in.color;
      }
    `,
  });

  const pipeline = device.createRenderPipeline({
    layout: "auto",
    vertex: {
      module: shaderModule,
      entryPoint: "vs_main",
      buffers: [
        {
          arrayStride: 6 * 4,
          attributes: [
            { shaderLocation: 0, offset: 0, format: "float32x2" },
            { shaderLocation: 1, offset: 8, format: "float32x4" },
          ],
        },
      ],
    },
    fragment: {
      module: shaderModule,
      entryPoint: "fs_main",
      targets: [{ format }],
    },
    primitive: {
      topology: "triangle-list",
    },
  });

  let viewScale = 1;
  let viewOrigin = { x: 0, y: 0 };
  let pixelRatio = 1;
  const vertices = [];

  const renderer = {
    setView(view, ratio) {
      viewScale = view.scale;
      viewOrigin = { x: view.origin.x, y: view.origin.y };
      if (ratio) pixelRatio = ratio;
    },
    resize(width, height, ratio) {
      canvas.width = width;
      canvas.height = height;
      if (ratio) pixelRatio = ratio;
      context.configure({ device, format, alphaMode: "premultiplied" });
    },
    beginFrame() {
      vertices.length = 0;
    },
    addLine(a, b, color, width) {
      const screenA = {
        x: (a.x * viewScale + viewOrigin.x) * pixelRatio,
        y: (-a.y * viewScale + viewOrigin.y) * pixelRatio,
      };
      const screenB = {
        x: (b.x * viewScale + viewOrigin.x) * pixelRatio,
        y: (-b.y * viewScale + viewOrigin.y) * pixelRatio,
      };
      const quad = lineQuad(screenA, screenB, width * pixelRatio);
      if (!quad) return;
      const aClip = clipFromScreen(quad.a.x, quad.a.y, canvas.width, canvas.height);
      const bClip = clipFromScreen(quad.b.x, quad.b.y, canvas.width, canvas.height);
      const cClip = clipFromScreen(quad.c.x, quad.c.y, canvas.width, canvas.height);
      const dClip = clipFromScreen(quad.d.x, quad.d.y, canvas.width, canvas.height);
      const push = (p) => {
        vertices.push(p.x, p.y, color[0], color[1], color[2], color[3]);
      };
      push(aClip);
      push(bClip);
      push(cClip);
      push(aClip);
      push(cClip);
      push(dClip);
    },
    addTriangle(a, b, c, color) {
      const screenA = {
        x: (a.x * viewScale + viewOrigin.x) * pixelRatio,
        y: (-a.y * viewScale + viewOrigin.y) * pixelRatio,
      };
      const screenB = {
        x: (b.x * viewScale + viewOrigin.x) * pixelRatio,
        y: (-b.y * viewScale + viewOrigin.y) * pixelRatio,
      };
      const screenC = {
        x: (c.x * viewScale + viewOrigin.x) * pixelRatio,
        y: (-c.y * viewScale + viewOrigin.y) * pixelRatio,
      };
      const aClip = clipFromScreen(screenA.x, screenA.y, canvas.width, canvas.height);
      const bClip = clipFromScreen(screenB.x, screenB.y, canvas.width, canvas.height);
      const cClip = clipFromScreen(screenC.x, screenC.y, canvas.width, canvas.height);
      const push = (p) => {
        vertices.push(p.x, p.y, color[0], color[1], color[2], color[3]);
      };
      push(aClip);
      push(bClip);
      push(cClip);
    },
    addPolyline(points, color, width) {
      for (let i = 0; i < points.length - 1; i += 1) {
        renderer.addLine(points[i], points[i + 1], color, width);
      }
    },
    addArc(entity, color, width) {
      const center = entity.center;
      const radius = entity.radius;
      if (!radius || !Number.isFinite(radius)) return;
      const startAngle = entity.startAngle ?? 0;
      const endAngle = entity.endAngle ?? Math.PI * 2;
      const ccw = entity.ccw !== false;
      const sweep = ccw
        ? normalizeAngle(endAngle - startAngle)
        : -normalizeAngle(startAngle - endAngle);
      if (Math.abs(sweep) < 1e-6) return;
      const arcLen = Math.abs(sweep) * radius * viewScale;
      const segments = Math.max(12, Math.ceil(arcLen / 12));
      let prev = {
        x: center.x + Math.cos(startAngle) * radius,
        y: center.y + Math.sin(startAngle) * radius,
      };
      for (let i = 1; i <= segments; i += 1) {
        const t = i / segments;
        const angle = startAngle + sweep * t;
        const next = {
          x: center.x + Math.cos(angle) * radius,
          y: center.y + Math.sin(angle) * radius,
        };
        renderer.addLine(prev, next, color, width);
        prev = next;
      }
    },
    addCircle(entity, color, width) {
      renderer.addArc(
        {
          center: entity.center,
          radius: entity.radius,
          startAngle: 0,
          endAngle: Math.PI * 2,
          ccw: true,
        },
        color,
        width
      );
    },
    flush() {
      if (!vertices.length) return;
      const vertexBuffer = device.createBuffer({
        size: vertices.length * 4,
        usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
      });
      device.queue.writeBuffer(vertexBuffer, 0, new Float32Array(vertices));
      const encoder = device.createCommandEncoder();
      const pass = encoder.beginRenderPass({
        colorAttachments: [
          {
            view: context.getCurrentTexture().createView(),
            clearValue: { r: 0, g: 0, b: 0, a: 0 },
            loadOp: "clear",
            storeOp: "store",
          },
        ],
      });
      pass.setPipeline(pipeline);
      pass.setVertexBuffer(0, vertexBuffer);
      pass.draw(vertices.length / 6, 1, 0, 0);
      pass.end();
      device.queue.submit([encoder.finish()]);
    },
    colors: {
      normal: hexToRgba("#8fb5a6", 1),
      selected: hexToRgba("#3df5b4", 1),
      grid: hexToRgba("#3df5b4", 0.08),
      gridStrong: hexToRgba("#3df5b4", 0.18),
    },
  };

  return renderer;
}

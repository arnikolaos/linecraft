const DEFAULT_CLEAR = [0, 0, 0, 0];

function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(info || "Shader compile failed");
  }
  return shader;
}

function createProgram(gl, vsSource, fsSource) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSource);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSource);
  const program = gl.createProgram();
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(program);
    gl.deleteProgram(program);
    throw new Error(info || "Program link failed");
  }
  return program;
}

function hexToRgba(hex, alpha = 1) {
  const value = hex.replace("#", "");
  const num = parseInt(value, 16);
  const r = ((num >> 16) & 255) / 255;
  const g = ((num >> 8) & 255) / 255;
  const b = (num & 255) / 255;
  return [r, g, b, alpha];
}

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

export function createWebGLRenderer(canvas) {
  const gl = canvas.getContext("webgl2", { antialias: true, premultipliedAlpha: false });
  if (!gl) return null;

  const vsSource = `#version 300 es
    in vec2 a_pos;
    in vec4 a_color;
    out vec4 v_color;
    void main() {
      v_color = a_color;
      gl_Position = vec4(a_pos, 0.0, 1.0);
    }
  `;

  const fsSource = `#version 300 es
    precision mediump float;
    in vec4 v_color;
    out vec4 outColor;
    void main() {
      outColor = v_color;
    }
  `;

  const program = createProgram(gl, vsSource, fsSource);
  const vao = gl.createVertexArray();
  const buffer = gl.createBuffer();
  const stride = 6 * Float32Array.BYTES_PER_ELEMENT;

  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  const aPos = gl.getAttribLocation(program, "a_pos");
  const aColor = gl.getAttribLocation(program, "a_color");
  gl.enableVertexAttribArray(aPos);
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, stride, 0);
  gl.enableVertexAttribArray(aColor);
  gl.vertexAttribPointer(aColor, 4, gl.FLOAT, false, stride, 2 * Float32Array.BYTES_PER_ELEMENT);
  gl.bindVertexArray(null);

  gl.useProgram(program);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

  const vertices = [];
  let viewScale = 1;
  let viewOrigin = { x: 0, y: 0 };
  let pixelRatio = 1;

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
    },
    beginFrame() {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(DEFAULT_CLEAR[0], DEFAULT_CLEAR[1], DEFAULT_CLEAR[2], DEFAULT_CLEAR[3]);
      gl.clear(gl.COLOR_BUFFER_BIT);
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
      gl.useProgram(program);
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertices), gl.DYNAMIC_DRAW);
      gl.drawArrays(gl.TRIANGLES, 0, vertices.length / 6);
      gl.bindVertexArray(null);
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

function normalizeAngle(angle) {
  let a = angle % (Math.PI * 2);
  if (a < 0) a += Math.PI * 2;
  return a;
}

import { eulerMat3, SLAB, TORUS } from "./scene";
import { FRAG, VERT } from "./shaders";

/** Plain WebGL2, no library: the island is about 5 kB gzip. Returns null when anything fails (the poster stays). */
export interface Hero3DHandle {
  dispose(): void;
  setVisible(v: boolean): void;
  setTheme(): void;
}

const MIN_SCALE = 0.5;

const parseHex = (v: string): [number, number, number] | null => {
  const m = /^#([0-9a-f]{6})$/i.exec(v.trim());
  if (!m) return null;
  const n = Number.parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => (c / 255) ** 2.2) as [number, number, number];
};
const token = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name);
const isDark = () => {
  const bg = parseHex(token("--ada-bg"));
  return !!bg && bg[0] + bg[1] + bg[2] < 0.5;
};

export function startHero3D(canvas: HTMLCanvasElement, onLost: () => void): Hero3DHandle | null {
  const gl = canvas.getContext("webgl2", {
    alpha: true,
    premultipliedAlpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: "low-power",
  });
  if (!gl) return null;
  const sh = (type: number, src: string) => {
    const s = gl.createShader(type) as WebGLShader;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
  };
  const vs = sh(gl.VERTEX_SHADER, VERT);
  const fs = sh(gl.FRAGMENT_SHADER, FRAG);
  if (!vs || !fs) return null;
  const prog = gl.createProgram() as WebGLProgram;
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  // biome-ignore lint/correctness/useHookAtTopLevel: WebGL's gl.useProgram, not a React hook
  gl.useProgram(prog);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, "p");
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  // biome-ignore lint/correctness/noComponentHookFactories: uniform-location helper, not a hook
  const U = (n: string) => gl.getUniformLocation(prog, n);
  const uRes = U("uRes");
  const uView = U("uView");
  const uDark = U("uDark");
  const uTeal = U("uTeal");
  const uAmber = U("uAmber");
  gl.uniformMatrix3fv(U("uSlabRot"), false, eulerMat3(...SLAB.rot));
  gl.uniformMatrix3fv(U("uTorusRot"), false, eulerMat3(...TORUS.rot));
  gl.clearColor(0, 0, 0, 0);

  const applyTheme = () => {
    gl.uniform1f(uDark, isDark() ? 1 : 0);
    gl.uniform3fv(uTeal, parseHex(token("--ada-brand")) ?? [0.1, 0.4, 0.5]);
    gl.uniform3fv(uAmber, parseHex(token("--ada-accent")) ?? [0.9, 0.5, 0.1]);
  };
  applyTheme();

  // size: canvas is square, CSS size from layout; backing store = css * min(dpr, 2) * adaptive scale
  let scale = 1;
  let cssW = canvas.clientWidth || 320;
  const resize = () => {
    cssW = canvas.clientWidth || cssW;
    const px = Math.max(64, Math.round(cssW * Math.min(window.devicePixelRatio || 1, 2) * scale));
    if (canvas.width !== px) {
      canvas.width = canvas.height = px;
      gl.viewport(0, 0, px, px);
      gl.uniform2f(uRes, px, px);
    }
  };
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  resize();

  // pointer / gyro parallax, smoothed
  let tx = 0;
  let ty = 0;
  let cx = 0;
  let cy = 0;
  const onPointer = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    tx = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width - 0.5) * 2));
    ty = Math.max(-1, Math.min(1, ((e.clientY - r.top) / r.height - 0.5) * 2));
  };
  const onTilt = (e: DeviceOrientationEvent) => {
    if (e.gamma == null || e.beta == null) return;
    tx = Math.max(-1, Math.min(1, e.gamma / 30));
    ty = Math.max(-1, Math.min(1, (e.beta - 45) / 30));
  };
  window.addEventListener("pointermove", onPointer, { passive: true });
  window.addEventListener("deviceorientation", onTilt, { passive: true });

  let visible = true;
  let raf = 0;
  let last = 0;
  let acc = 0;
  let frames = 0;
  let half = false;
  let tick = 0;
  let disposed = false;
  const t0 = performance.now();
  const view = new Float32Array(9);
  const frame = (now: number) => {
    raf = 0;
    if (disposed || !visible) return;
    raf = requestAnimationFrame(frame);
    if (half && tick++ & 1) return; // 30 fps mode
    const dt = now - last;
    last = now;
    // adaptive quality: every 24 frames compare the mean frame time with the budget
    if (dt > 0 && dt < 250) {
      acc += dt;
      if (frames === 7 && acc / 7 > 120) return bail(); // software GL or a very weak GPU: the still is better
      if (++frames === 24) {
        const mean = acc / frames / (half ? 2 : 1);
        if (mean > 45 && scale <= MIN_SCALE && half) return bail();
        if (mean > 24 && scale > MIN_SCALE) scale = Math.max(MIN_SCALE, scale - 0.15);
        else if (mean > 24) half = true;
        else if (mean < 11 && scale < 1) scale = Math.min(1, scale + 0.1);
        acc = frames = 0;
        resize();
      }
    }
    cx += (tx - cx) * 0.06;
    cy += (ty - cy) * 0.06;
    const s = (now - t0) / 1000;
    const yaw = Math.sin(s * 0.35) * 0.16 + cx * 0.22;
    const pitch = Math.sin(s * 0.27 + 1.3) * 0.08 + cy * 0.14;
    const [cyw, syw, cp, sp] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch)];
    // R = Ry(yaw) * Rx(pitch), column-major
    view.set([cyw, 0, -syw, syw * sp, cp, cyw * sp, syw * cp, -sp, cyw * cp]);
    gl.uniformMatrix3fv(uView, false, view);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  const run = () => {
    if (!raf && visible && !disposed) {
      last = performance.now();
      raf = requestAnimationFrame(frame);
    }
  };
  const bail = () => {
    dispose();
    onLost();
  };
  const lost = (e: Event) => {
    e.preventDefault();
    bail();
  };
  canvas.addEventListener("webglcontextlost", lost);
  const dispose = () => {
    disposed = true;
    cancelAnimationFrame(raf);
    ro.disconnect();
    window.removeEventListener("pointermove", onPointer);
    window.removeEventListener("deviceorientation", onTilt);
    canvas.removeEventListener("webglcontextlost", lost);
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  };
  run();
  return {
    dispose,
    setVisible(v) {
      visible = v;
      if (v) run();
    },
    setTheme: applyTheme,
  };
}

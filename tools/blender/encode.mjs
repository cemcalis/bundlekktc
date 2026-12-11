#!/usr/bin/env node
// Encodes Blender PNG renders into the web/mobile assets. Transparent: WebP (alpha) + palette PNG fallback (ffmpeg's
// libsvtav1 cannot write an AVIF alpha plane). Opaque: AVIF + WebP + JPEG. Loops: WebM VP9 alpha, HEVC alpha MOV, animated WebP (img2webp).
// Needs ffmpeg (libsvtav1, libvpx-vp9, hevc_videotoolbox) and cwebp (brew install ffmpeg webp). No npm deps.
//   node tools/blender/encode.mjs stills|loops|shapes|store
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const R = process.env.ADA_3D_OUT ?? join(ROOT, ".tmp", "visual-3d", "renders");
const WEB = join(ROOT, "apps/web/public/3d");
const MOB = join(ROOT, "apps/mobile/assets/3d");
const STORE = join(ROOT, "tools/blender/renders/store");
const T = join(ROOT, ".tmp", "visual-3d", "work");
for (const d of [WEB, MOB, T]) mkdirSync(d, { recursive: true });
const sh = (cmd, args) => {
  try {
    execFileSync(cmd, args, { stdio: ["ignore", "ignore", "pipe"] });
  } catch (e) {
    throw new Error(`${cmd} failed: ${String(e.stderr ?? e.message).split("\n").filter((l) => !l.startsWith("Svt") && !l.startsWith("---")).slice(0, 6).join("\n")}`);
  }
};
const kb = (f) => Math.round(statSync(f).size / 1024);
const report = [];
const log = (f) => report.push(`${f.replace(`${ROOT}/`, "")}  ${kb(f)} KB`);

/** scale a PNG (keeps alpha) */
// alpha floor: Cycles' shadow catcher leaves a faint (about 4%) veil over the whole frame; cut it so no box shows on the page
const FLOOR = "format=rgba,lut=a='clip((val-14)*1.06\\,0\\,255)'";
const scale = (src, w, dst, floor = true) => sh("ffmpeg", ["-loglevel", "error", "-y", "-i", src, "-vf", `scale=${w}:-1:flags=lanczos${floor ? `,${FLOOR}` : ""}`, dst]);

function webp(src, dst, { q = 80, alpha = true } = {}) {
  sh("cwebp", ["-quiet", "-q", String(q), "-alpha_q", "85", "-m", "6", "-sharp_yuv", "-exact", ...(alpha ? [] : ["-noalpha"]), src, "-o", dst]);
}
function avif(src, dst, { crf = 34, alpha = true } = {}) {
  const fc = alpha ? "[0:v]format=rgba,split[c][ac];[ac]alphaextract[a]" : "[0:v]format=rgb24[c]";
  const maps = alpha ? ["-map", "[c]", "-map", "[a]"] : ["-map", "[c]"];
  sh("ffmpeg", ["-loglevel", "error", "-y", "-i", src, "-filter_complex", fc, ...maps, "-c:v", "libsvtav1", "-crf", String(crf), "-preset", "4", "-pix_fmt", "yuv420p", "-f", "avif", dst]);
}
function png(src, dst) {
  sh("ffmpeg", ["-loglevel", "error", "-y", "-i", src, "-vf", "split[a][b];[a]palettegen=reserve_transparent=1:max_colors=96[p];[b][p]paletteuse=dither=bayer:bayer_scale=3", dst]);
}
/** pick the smallest quality that fits the budget */
function fit(make, dst, budgetKb, steps) {
  for (const s of steps) {
    make(s);
    if (kb(dst) <= budgetKb) return;
  }
}
function pair(src, base, w, budget = 118, alpha = true) {
  const tmp = join(T, `${base.split("/").pop()}-${w}.png`);
  scale(src, w, tmp, alpha);
  fit((q) => webp(tmp, `${base}.webp`, { q, alpha }), `${base}.webp`, budget, [82, 74, 66, 58]);
  log(`${base}.webp`);
  if (!alpha) {
    fit((c) => avif(tmp, `${base}.avif`, { crf: c, alpha }), `${base}.avif`, budget, [34, 40, 46, 52]);
    log(`${base}.avif`);
  }
  return tmp;
}

const mode = process.argv[2];
if (mode === "stills") {
  for (const v of ["light", "dark"]) {
    const m = join(R, `mark-${v}-still.png`);
    if (existsSync(m))
      for (const [x, w] of [[1, 320], [2, 640], [3, 960]]) {
        const t = pair(m, join(WEB, `mark-${v}-${x}x`), w);
        if (x === 2) {
          scale(m, 640, join(T, `m-${v}.png`));
          webp(join(T, `m-${v}.png`), join(MOB, `mark-${v}.webp`), { q: 80 });
          log(join(MOB, `mark-${v}.webp`));
        }
        if (x === 1) {
          png(t, join(WEB, `mark-${v}-1x.png`));
          log(join(WEB, `mark-${v}-1x.png`));
        }
      }
    const h = join(R, `hero-${v}.png`);
    if (existsSync(h))
      for (const w of [360, 720]) {
        const t = pair(h, join(WEB, `hero-${v}-${w}`), w);
        if (w === 360) {
          png(t, join(WEB, `hero-${v}-360.png`));
          log(join(WEB, `hero-${v}-360.png`));
        }
      }
  }
} else if (mode === "shapes") {
  mkdirSync(join(WEB, "shapes"), { recursive: true });
  for (let n = 1; n <= 6; n++)
    for (const v of ["light", "dark"]) {
      const s = join(R, `shape-${n}-${v}.png`);
      if (!existsSync(s)) continue;
      const base = join(WEB, "shapes", `shape-${n}-${v}`);
      pair(s, base, 1200, 118, false);
      scale(s, 1200, join(T, `s${n}${v}.png`));
      sh("ffmpeg", ["-loglevel", "error", "-y", "-i", s, "-q:v", "4", `${base}.jpg`]); // JPEG fallback for the API's resvg/satori path
      log(`${base}.jpg`);
    }
} else if (mode === "loops") {
  for (const v of ["light", "dark"]) {
    const dir = join(R, `mark-loop-${v}`);
    if (!existsSync(dir)) continue;
    const inp = ["-framerate", "30", "-i", join(dir, "f%03d.png")];
    const o = (f) => join(WEB, f);
    // VP9 + alpha (Chrome, Firefox, Android), HEVC + alpha (Safari, iOS, store listings), animated WebP (expo-image on native)
    sh("ffmpeg", ["-loglevel", "error", "-y", ...inp, "-vf", `crop=480:360,${FLOOR}`, "-c:v", "libvpx-vp9", "-pix_fmt", "yuva420p", "-b:v", "0", "-crf", "40", "-auto-alt-ref", "0", "-an", o(`mark-loop-${v}.webm`)]);
    sh("ffmpeg", ["-loglevel", "error", "-y", ...inp, "-vf", `crop=480:360,${FLOOR}`, "-c:v", "hevc_videotoolbox", "-alpha_quality", "0.6", "-b:v", "350k", "-tag:v", "hvc1", "-pix_fmt", "bgra", "-an", o(`mark-loop-${v}.mov`)]);
    const fr = join(T, `loop-${v}`);
    rmSync(fr, { recursive: true, force: true });
    mkdirSync(fr, { recursive: true });
    sh("ffmpeg", ["-loglevel", "error", "-y", ...inp, "-vf", `crop=480:360,scale=360:-1:flags=lanczos,${FLOOR}`, "-r", "15", join(fr, "f%03d.png")]);
    const frames = readdirSync(fr).filter((x) => x.endsWith(".png")).sort().map((x) => join(fr, x));
    sh("img2webp", ["-loop", "0", "-d", "67", "-lossy", "-q", "55", "-m", "6", ...frames, "-o", join(MOB, `mark-loop-${v}.webp`)]);
    for (const f of [o(`mark-loop-${v}.webm`), o(`mark-loop-${v}.mov`), join(MOB, `mark-loop-${v}.webp`)]) log(f);
  }
} else if (mode === "store") {
  for (const plat of ["ios", "android", "feature"])
    for (const f of readdirSync(R).filter((x) => x.startsWith(`store-${plat}-`) && !x.includes("preview"))) {
      mkdirSync(join(STORE, plat), { recursive: true });
      // opaque RGB PNG (App Store rejects alpha)
      const dst = join(STORE, plat, f);
      sh("ffmpeg", ["-loglevel", "error", "-y", "-i", join(R, f), "-pix_fmt", "rgb24", dst]);
      log(dst);
    }
} else {
  console.error("usage: encode.mjs stills|shapes|loops|store");
  process.exit(1);
}
console.log(report.join("\n"));
writeFileSync(join(T, `encode-${mode}.txt`), report.join("\n"));

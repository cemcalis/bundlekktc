import { BOUND_RADIUS, CAMERA_Z, TAN_HALF_FOV } from "./scene";

export const VERT = `#version 300 es
in vec2 p;
void main(){ gl_Position = vec4(p, 0., 1.); }`;

/**
 * Ray-marched glass: three signed-distance shapes, one refractive pass per pixel (enter, march through the body,
 * exit, sample a procedural studio), absorption tint, Schlick reflection and a little dispersion.
 * Premultiplied alpha output so the page shows through (pure white / pure black themes).
 */
export const FRAG = `#version 300 es
precision highp float;
uniform vec2 uRes;
uniform mat3 uView;      // cluster rotation (idle drift + pointer parallax); the studio stays fixed in the world
uniform mat3 uSlabRot, uTorusRot;
uniform float uDark;
uniform vec3 uTeal, uAmber;   // linear tints, from the theme tokens
out vec4 o;

const float CAM = ${CAMERA_Z.toFixed(1)};
const float TAN = ${TAN_HALF_FOV.toFixed(5)};
const float BOUND = ${BOUND_RADIUS.toFixed(1)};

float sdSlab(vec3 q){ vec3 d = abs(q) - vec3(0.75, 0.5, 0.14) + 0.12; return length(max(d, 0.)) + min(max(d.x, max(d.y, d.z)), 0.) - 0.12; }
float sdSphere(vec3 q){ return length(q) - 0.62; }
float sdTorus(vec3 q){ return length(vec2(length(q.xy) - 0.85, q.z)) - 0.17; }

// returns distance; id of the nearest shape in m (0 slab, 1 sphere, 2 torus)
float map(vec3 p, out float m){
  float a = sdSlab(uSlabRot * (p - vec3(-0.2, 0., 0.)));
  float b = sdSphere(p - vec3(0.95, -0.35, 0.35));
  float c = sdTorus(uTorusRot * (p - vec3(0.1, 0.5, -0.1)));
  m = 0.; float d = a;
  if (b < d) { d = b; m = 1.; }
  if (c < d) { d = c; m = 2.; }
  return d;
}
float dist(vec3 p){ float m; return map(p, m); }
vec3 nrm(vec3 p){
  vec2 e = vec2(0.0015, 0.);
  return normalize(vec3(dist(p + e.xyy) - dist(p - e.xyy), dist(p + e.yxy) - dist(p - e.yxy), dist(p + e.yyx) - dist(p - e.yyx)));
}

float box(float v, float lo, float hi, float soft){ return smoothstep(lo - soft, lo, v) * (1. - smoothstep(hi, hi + soft, v)); }
// Procedural studio in world space: a soft top box, two tall strips, black flags beside the subject (they give glass its
// dark edges, like a product-photo setup), a back panel to shine through, a floor bounce. Light = white cove, dark = black room.
vec3 studio(vec3 d){
  float az = atan(d.x, d.z), el = asin(clamp(d.y, -1., 1.));
  float key = box(az, -0.8, 0.8, 0.35) * box(el, 0.5, 1.25, 0.3);
  float strip = (box(az, 0.85, 1.35, 0.14) + box(az, -1.35, -0.85, 0.14)) * box(el, -0.7, 0.9, 0.25);
  float flag = (box(az, 0.55, 0.9, 0.12) + box(az, -0.9, -0.55, 0.12)) * box(el, -0.5, 0.7, 0.2);
  float floorB = smoothstep(0., -0.9, el) * 0.25;
  float back = smoothstep(2.15, 2.5, abs(az)) * box(el, -0.55, 0.75, 0.3);
  float base = mix(0.66 + 0.14 * smoothstep(-0.6, 0.8, el), 0.02, uDark) * (1. - flag * 0.92);
  float lights = (key * 1.1 + strip * 1.7) * mix(0.55, 3.6, uDark) + floorB * mix(0.5, 0.08, uDark) + back * mix(0.25, 0.2, uDark);
  return vec3(base + lights);
}

// glass colour: the theme token, lifted a little in linear light so thin glass stays clear instead of going muddy
vec3 tint(float m){ return clamp(m < 0.5 ? uTeal * mix(2.4, 1., uDark) : (m < 1.5 ? uAmber * mix(1.35, 1., uDark) : vec3(1.)), 0.002, 1.); }

void main(){
  vec2 uv = (gl_FragCoord.xy * 2. - uRes) / uRes.y;
  vec3 ro = vec3(0., 0., CAM);
  vec3 rd = normalize(vec3(uv * TAN, -1.));
  mat3 vi = transpose(uView);   // into cluster space
  ro = vi * ro; rd = vi * rd;
  float b = dot(ro, rd), c = dot(ro, ro) - BOUND * BOUND, h = b * b - c;
  if (h < 0.) { o = vec4(0.); return; }
  float t = max(-b - sqrt(h), 0.), tEnd = -b + sqrt(h), md = 1e9; float m = 0.;
  bool hit = false;
  for (int i = 0; i < 64; i++){
    float d = map(ro + rd * t, m);
    md = min(md, d / max(t, 1.));
    if (d < 0.002) { hit = true; break; }
    t += d;
    if (t > tEnd) break;
  }
  float px = 1.6 * TAN / uRes.y;
  float a = hit ? 1. : 1. - smoothstep(0., px, md);   // cheap silhouette anti-aliasing
  if (a <= 0.) { o = vec4(0.); return; }
  vec3 p = ro + rd * t;
  vec3 n = nrm(p);
  float id = m;
  float cosT = clamp(dot(-rd, n), 0., 1.);
  float fres = 0.04 + 0.96 * pow(1. - cosT, 5.);
  vec3 refl = studio(uView * reflect(rd, n));
  // refract in, march the interior (sdf is negative there), refract out
  vec3 ri = refract(rd, n, 1. / 1.5);
  vec3 q = p - n * 0.01; float ti = 0.02, mi;
  for (int i = 0; i < 30; i++){
    float d = -map(q + ri * ti, mi);
    if (d < 0.004) break;
    ti += d;
  }
  vec3 qx = q + ri * ti;
  vec3 nx = -nrm(qx);
  vec3 col = vec3(0.);
  vec3 iors = vec3(1.5, 1.512, 1.526);   // a little dispersion
  for (int k = 0; k < 3; k++){
    vec3 ro2 = refract(ri, nx, iors[k]);
    if (dot(ro2, ro2) < 0.01) ro2 = reflect(ri, nx);   // total internal reflection
    col[k] = studio(uView * ro2)[k];
  }
  vec3 trans = col * pow(tint(id), vec3(ti * (id < 0.5 ? mix(1.7, 3.2, uDark) : (id < 1.5 ? mix(0.9, 1.5, uDark) : 0.))));
  vec3 c2 = mix(trans, refl, fres);
  c2 = mix(c2, c2 * 0.82, smoothstep(0.55, 1., 1. - cosT) * (1. - uDark));   // soft edge so it reads on pure white
  c2 = pow(max(c2, 0.), vec3(1. / 2.2));
  o = vec4(c2 * a, a);
}`;

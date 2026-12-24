// The printing press. Everything in the game goes through here and comes out as a hand-coloured woodcut.
//
//   1. The scene is drawn into two buffers: watercolour wash + carved ink, and a number for every surface.
//   2. Wherever two surfaces meet, a contour is grown from the seam, as wide as a knife would have left it.
//   3. Wash and ink are laid over a real sheet of 1561 rag paper, a little out of register with each other.
//
// Colours are *transmittance*: 1 is blank paper, anything less is what the pigment takes away. They are authored
// and output as plain display values, with no colour-space conversion anywhere.
import * as THREE from 'three'
import type { RGB } from './util.ts'

/** Pigments measured on the Zürich impression of the broadsheet. */
export const WASH = {
  paper: [1, 1, 1],
  salmon: [0.855, 0.69, 0.61],
  blue: [0.61, 0.71, 0.83],
  ochre: [0.83, 0.77, 0.6],
  brown: [0.54, 0.47, 0.46],
  green: [0.74, 0.81, 0.53],
  moss: [0.64, 0.72, 0.47],
  peach: [0.93, 0.8, 0.66],
  taupe: [0.826, 0.8, 0.76],
  rust: [0.72, 0.45, 0.33],
  lead: [0.86, 0.53, 0.43],
  slate: [0.62, 0.66, 0.72],
  wood: [0.81, 0.71, 0.61],
  straw: [0.93, 0.83, 0.56],
} satisfies Record<string, RGB>
export type WashName = keyof typeof WASH

/** From the north and high up: near enough to the sun that shadows fall towards anyone looking at it. */
const LIGHT = new THREE.Vector3(-0.24, 0.85, -0.47).normalize()

const uniforms = {
  uTime: { value: 0 },
  uSunDir: { value: LIGHT },
  uShadow: { value: null as THREE.Texture | null },
  uShadowMatrix: { value: new THREE.Matrix4() },
  uShadowTexel: { value: 1 / 2048 },
  uRes: { value: new THREE.Vector2(1, 1) },
  uHatchPx: { value: 9 },
  uDark: { value: 0 },
}

const NOISE = /* glsl */ `
float hash21(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
             mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
}
`

const GBUFFER = /* glsl */ `
layout(location = 0) out vec4 gWash; // wash, carved ink
layout(location = 1) out vec4 gId;   // thing, face, line weight, kind (1 = cut in 3D, 0.5 = blank sky, 0 = Glaser's own print)
`

// ---------- Solid things ----------

const SOLID_VERTEX = /* glsl */ `
in vec4 aWash;
in vec4 aId;
in vec2 aUv;
out vec3 vWorld;
out vec3 vNormal;
out vec4 vWash;
out vec2 vShade;
out vec2 vUv;
flat out vec2 vId;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  vNormal = mat3(modelMatrix) * normal;
  vWash = aWash;
  vId = aId.xy;
  vShade = aId.zw;
  vUv = aUv;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`

const SOLID_FRAGMENT = /* glsl */ `
precision highp sampler2DShadow;
uniform sampler2DShadow uShadow;
uniform mat4 uShadowMatrix;
uniform float uShadowTexel;
uniform vec3 uSunDir;
uniform float uHatchPx;
uniform float uDark;
in vec3 vWorld;
in vec3 vNormal;
in vec4 vWash;
in vec2 vShade;
in vec2 vUv;
flat in vec2 vId;
${GBUFFER}
${NOISE}

float sunlight(vec3 p, vec3 n) {
  vec3 q = (uShadowMatrix * vec4(p + n * 0.12, 1.0)).xyz;
  if (any(lessThan(q, vec3(0.0))) || any(greaterThan(q, vec3(1.0)))) return 1.0;
  float s = 0.0;
  for (int i = 0; i < 4; i++)
    s += texture(uShadow, vec3(q.xy + (vec2(i & 1, i >> 1) * 2.0 - 1.0) * uShadowTexel * 1.5, q.z - 0.0006));
  return s / 4.0;
}

// Parallel strokes cut into the surface: x runs along them, y across, in metres. Going into the distance every
// second stroke tapers out, so they never crowd together. Tone sets how fat they are, as it does for a knife.
float swell(float x, float gap, float h) {
  float q = fract(x / (gap * (17.0 + 12.0 * h)) + h * 31.0);
  return smoothstep(0.0, 0.1, q) * smoothstep(1.0, 0.72, q);
}
float hatch(vec2 uv, float tone) {
  uv.y += (vnoise(uv * vec2(2.1, 3.0)) - 0.5) * 0.03 + (vnoise(uv * vec2(0.45, 0.6) + 7.0) - 0.5) * 0.09;
  float w = length(vec2(dFdx(uv.y), dFdy(uv.y)));
  float lod = max(log2(max(w * uHatchPx, 1e-5) / 0.045), 0.0);
  float level = floor(lod), f = lod - level;
  float gap = 0.045 * exp2(level);
  float t = uv.y / gap;
  float line = floor(t + 0.5);
  // a stroke keeps its own character at every distance it survives to
  float h = hash21(vec2(mod(line * exp2(level), 4096.0), 3.0));
  float body = mix(mix(swell(uv.x, gap, h), swell(uv.x, gap * 2.0, h), f), 1.0, smoothstep(0.35, 0.95, tone));
  float fat = clamp(tone * (0.66 + 0.22 * h), 0.0, 0.86) * body;
  fat *= 1.0 - mod(line, 2.0) * smoothstep(0.3, 1.0, f);
  // two thin strokes in the space of one weigh as much as the one that replaces them
  return clamp((fat * 0.5 - abs(t - line)) * gap / max(w, 1e-5) + 0.5, 0.0, 1.0) * smoothstep(0.03, 0.12, fat);
}

void main() {
  vec3 n = normalize(gl_FrontFacing ? vNormal : -vNormal);
  float facing = dot(n, uSunDir);
  float lit = smoothstep(-0.12, 0.34, facing);
  if (lit > 0.0) lit *= sunlight(vWorld, n);
  lit *= 1.0 - uDark;
  float tone = clamp(vShade.y * 1.6 - 0.24 + (1.0 - lit) * 0.36 + uDark * 0.08, 0.0, 1.0);
  tone = max(tone, vShade.y > 0.985 ? 1.0 : 0.0);
  float ink = vShade.y > 0.985 ? 1.0 : hatch(vUv, tone);

  vec3 wash = vWash.rgb;
  vec2 cloud = vUv * 0.42 + vId * 37.0;
  float pool = vnoise(cloud) * 0.6 + vnoise(cloud * 2.7) * 0.4;
  // old red lead over a printed tile pattern, half of it flaked away
  if (vWash.a > 0.0) {
    float flake = smoothstep(0.42, 0.62, vnoise(vUv * 2.6 + 9.0) * 0.6 + vnoise(vUv * 7.3) * 0.4);
    wash = mix(wash, vec3(0.6, 0.56, 0.58), flake * vWash.a * 0.75);
  }
  wash = pow(wash, vec3(0.72 + 0.62 * pool + 0.22 * (1.0 - lit)));

  gWash = vec4(wash, ink);
  gId = vec4(vId, vShade.x, 1.0);
}
`

export function solidMaterial(side: THREE.Side = THREE.FrontSide) {
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms,
    vertexShader: SOLID_VERTEX,
    fragmentShader: SOLID_FRAGMENT,
    side,
  })
}

// ---------- Carved strokes ----------

// One stroke of the knife: from A to B, bowed through a control point, lying in the plane with normal N.
const STROKE_VERTEX = /* glsl */ `
in vec3 iA;
in vec3 iB;
in vec3 iC;
in vec3 iN;
in vec4 iW; // widths, seed, shyness
uniform vec2 uRes;
out float vAcross;
out float vAlong;
flat out vec4 vPen; // half width px, length / width, seed, strength
void main() {
  float t = position.x, s = position.y;
  vec3 p = mix(mix(iA, iC, t), mix(iC, iB, t), t);
  vec3 dir = normalize(mix(iC - iA, iB - iC, t) + 1e-6);
  vec3 side = normalize(cross(iN, dir) + 1e-6);
  vec3 chord = normalize(iB - iA + 1e-6);
  p += iN * (0.008 + distance(cameraPosition, p) * 0.0011);
  float w = mix(iW.x, iW.y, t) * 0.5;
  mat4 view = projectionMatrix * viewMatrix;
  vec4 c0 = view * vec4(p, 1.0);
  vec4 c1 = view * vec4(p + dir * w, 1.0);
  vec4 c2 = view * vec4(p + side * w, 1.0);
  vec3 offset = vec3(0.0);
  float wide = 0.62, strength = 0.0;
  if (min(c0.w, min(c1.w, c2.w)) > 0.05) {
    // half a stroke's width in pixels, along the line and across it, as the surface it lies on is seen from here
    vec2 along = (c1.xy / c1.w - c0.xy / c0.w) * uRes * 0.5;
    vec2 across = (c2.xy / c2.w - c0.xy / c0.w) * uRes * 0.5;
    float turn = along.x * across.y - along.y * across.x;
    float far = max(length(along), 1e-4);
    // whether a stroke is worth printing is decided for the whole of it, by the way it runs from end to end
    float whole = length(along * dot(chord, dir) + across * dot(chord, side));
    strength = smoothstep(0.17 + iW.w * 0.62, 0.23 + iW.w * 0.74, abs(turn) / max(whole, 1e-4));
    float px = abs(turn) / far;
    // on the ground a line keeps an even weight whichever way it runs; nobody cuts a paving stone in perspective
    float even = sqrt(abs(turn));
    px = mix(px, max(even, mix(px, even, 0.6)), smoothstep(0.75, 0.95, abs(iN.y)));
    wide = clamp(px, 0.62, 40.0);
    // widened square to the line as it is drawn, but without leaving the surface; where it is too fine it closes up on itself
    if (strength > 0.0 && abs(turn) > 1e-6) {
      offset = (side * far - dir * dot(along, across) / far) * (w * (wide + 1.0) / turn);
      offset *= min(1.0, 40.0 * w / max(length(offset), 1e-5));
    }
  }
  vAcross = s * (1.0 + 1.0 / wide);
  vAlong = t;
  vPen = vec4(wide, length(iB - iA) / max(iW.x + iW.y, 1e-3), iW.z, strength);
  gl_Position = view * vec4(p + offset * s, 1.0);
}
`

const STROKE_FRAGMENT = /* glsl */ `
in float vAcross;
in float vAlong;
flat in vec4 vPen;
${GBUFFER}
${NOISE}
void main() {
  // ink is never grey: a stroke that is getting too fine to print is cut shorter, down to nothing
  float middle = mix(0.25 + 0.5 * vPen.z, 0.5, vPen.w);
  float ends = (0.5 * vPen.w - abs(vAlong - middle)) * vPen.y * 4.0;
  if (ends <= 0.0) discard;
  float body = sqrt(clamp(ends * (2.0 - min(ends, 1.0)), 0.0, 1.0));
  body *= 0.82 + 0.36 * vnoise(vec2(vAlong * vPen.y * 1.4 + vPen.z * 91.0, vPen.z * 57.0));
  gWash = vec4(0.0, 0.0, 0.0, clamp((body - abs(vAcross)) * vPen.x + 0.5, 0.0, 1.0));
  gId = vec4(0.0);
}
`

export function strokeMaterial() {
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms,
    vertexShader: STROKE_VERTEX,
    fragmentShader: STROKE_FRAGMENT,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
    // only ever adds ink: colour is left alone, coverage keeps the darkest
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    blendEquationAlpha: THREE.MaxEquation,
    blendSrcAlpha: THREE.OneFactor,
    blendDstAlpha: THREE.OneFactor,
  })
}

// ---------- Pieces of the original print ----------

const CUTOUT_VERTEX = /* glsl */ `
out vec2 vUv;
flat out float vOther;
#ifdef FLOCK
in vec4 iRect;
in float iOther;
#else
uniform vec4 uRect;
#endif
void main() {
#ifdef FLOCK
  vUv = iRect.xy + uv * iRect.zw;
  vOther = iOther;
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
#else
  vUv = uRect.xy + uv * uRect.zw;
  vOther = 0.0;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
#endif
}
`

const CUTOUT_FRAGMENT = /* glsl */ `
uniform sampler2D tPrint;
uniform mat3 uSwap;
uniform float uBlack;
uniform float uShaded;
uniform float uDark;
uniform vec4 uGrown; // middle on the sheet, how far out it is printed, height of the sheet for a width of 1
in vec2 vUv;
flat in float vOther;
${GBUFFER}
void main() {
  vec4 t = texture(tPrint, vUv);
  // the scissors left a rim of blank paper; without it a piece meets whatever is behind it with its own line
  float white = smoothstep(0.78, 0.94, min(t.r, min(t.g, t.b)));
  float a = t.a * (1.0 - white * (1.0 - smoothstep(0.62, 0.97, textureLod(tPrint, vUv, 3.0).a)));
  if (uGrown.z > 0.0) {
    vec2 out_ = (vUv - uGrown.xy) * vec2(1.0, uGrown.w);
    a *= smoothstep(uGrown.z, uGrown.z - 0.012, length(out_));
  }
  if (a < 0.06) discard;
  vec3 c = clamp(uSwap * (vOther > 0.5 ? t.bgr : t.rgb), 0.0, 1.0);
  // four and a half centuries have greyed his ink; close to, it has to hold its own against fresh cutting
  c = mix(c, vec3(0.2, 0.2, 0.215), smoothstep(0.52, 0.32, max(t.r, max(t.g, t.b))) * uBlack);
  c *= mix(vec3(1.0), vec3(0.5, 0.56, 0.72), uDark * uShaded);
  gWash = vec4(c, a);
  gId = vec4(0.0, 0.0, 0.0, 1.0);
}
`

export interface CutoutOptions {
  /** u0, v0, width, height in the atlas; a negative width mirrors the piece. Left out for a flock, where every piece has its own. */
  rect?: THREE.Vector4
  /** Swaps pigments round, so one block can print a blue coat and a red one. */
  swap?: THREE.Matrix3
  depthWrite?: boolean
  /** 0..1, how far the old ink is brought back to full black. */
  black?: number
  /** 1 if night falls on it, 0 if it hangs in the sky and shines. */
  shaded?: number
}

export function cutoutMaterial(map: THREE.Texture, { rect, swap, depthWrite = false, black = 0.35, shaded = 0 }: CutoutOptions) {
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    defines: rect ? {} : { FLOCK: '' },
    uniforms: {
      tPrint: { value: map },
      uRect: { value: rect ?? new THREE.Vector4() },
      uSwap: { value: swap ?? new THREE.Matrix3() },
      uBlack: { value: black },
      uShaded: { value: shaded },
      uDark: uniforms.uDark,
      uGrown: { value: new THREE.Vector4() },
    },
    vertexShader: CUTOUT_VERTEX,
    fragmentShader: CUTOUT_FRAGMENT,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite,
    // lies over whatever was printed there before, ink included
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.SrcAlphaFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
  })
}

// ---------- The press ----------

const FULLSCREEN = /* glsl */ `
out vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`

// Finds the seams between surfaces, and how wide a line each deserves.
const SEAM = /* glsl */ `
uniform sampler2D tId;
uniform highp sampler2D tDepth;
uniform vec2 uInverseZ;
uniform mat4 uUnproject;
uniform vec2 uRes;
uniform float uLine;
layout(location = 0) out vec4 seam;
${NOISE}
float nearness(ivec2 p) { return uInverseZ.x - texelFetch(tDepth, p, 0).r * uInverseZ.y; }
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), last = ivec2(uRes) - 1;
  vec4 here = texelFetch(tId, p, 0);
  float zh = nearness(p);
  float best = 0.0;
  vec2 where = vec2(0.0);
  for (int i = 0; i < 4; i++) {
    ivec2 d = i == 0 ? ivec2(1, 0) : i == 1 ? ivec2(-1, 0) : i == 2 ? ivec2(0, 1) : ivec2(0, -1);
    ivec2 q = clamp(p + d, ivec2(0), last), o = clamp(p - d, ivec2(0), last);
    vec4 there = texelFetch(tId, q, 0);
    float zt = nearness(q), zo = nearness(o), z = max(zh, zt);
    bool thing = abs(here.r - there.r) > 0.002;
    bool face = abs(here.g - there.g) > 0.002;
    // 1/depth is straight across any flat surface, so a kink in it means one thing in front of another
    float step_ = abs(zt - zh);
    bool ridge = step_ > abs(zo - zh) && abs(zt + zo - 2.0 * zh) > 0.035 * z;
    if (!thing && !face && !ridge) continue;
    float apart = step_ / z;
    float weight = apart < 0.012 ? min(here.b, there.b) : zh > zt ? here.b : there.b;
    weight *= 2.0 * (thing ? 1.05 : face ? 0.86 : 0.9) * (1.0 + 0.38 * smoothstep(0.15, 0.8, apart));
    if (weight <= 0.01) continue;
    float dist = 1.0 / z;
    if (!thing) weight *= mix(1.0, 0.62, smoothstep(30.0, 150.0, dist));
    float w = uLine * weight * pow(max(dist, 1.0), -0.34);
    if (w > best) { best = w; where = vec2(d) * 0.5; }
  }
  if (best <= 0.0) { seam = vec4(0.0); return; }
  // the hand never holds quite the same pressure; fixed to the world so it does not crawl
  vec4 w4 = uUnproject * vec4((gl_FragCoord.xy + where) / uRes * 2.0 - 1.0, texelFetch(tDepth, p, 0).r * 2.0 - 1.0, 1.0);
  vec3 world = w4.xyz / w4.w;
  float scale = exp2(floor(log2(max(zh, 1e-4)) + 0.5)) * 13.0;
  float press = vnoise(vec2(world.x + world.y * 0.37, world.z - world.y * 0.71) * scale);
  best *= 0.66 + 0.72 * press;
  seam = vec4((where * 8.0 + 128.0) / 255.0, clamp(best * 28.0 / 255.0, 0.0, 1.0), 1.0);
}
`

// Which 8-pixel tiles have a seam in them or next to them. Most of a page is bare, and needs no looking for lines.
const TILE = 8
const TILES = /* glsl */ `
uniform sampler2D tSeam;
layout(location = 0) out vec4 busy;
void main() {
  // each reading is the average of four pixels, so sixteen of them see the whole tile
  vec2 p = floor(gl_FragCoord.xy) * ${TILE}.0 + 1.0, size = vec2(textureSize(tSeam, 0));
  float any = 0.0;
  for (int i = 0; i < 16; i++) any += textureLod(tSeam, (p + vec2(i & 3, i >> 2) * 2.0) / size, 0.0).a;
  busy = vec4(step(0.1, any));
}
`
const NEARBY = /* glsl */ `
uniform sampler2D tTiles;
layout(location = 0) out vec4 busy;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), last = textureSize(tTiles, 0) - 1;
  busy = vec4(0.0);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++)
    busy = max(busy, texelFetch(tTiles, clamp(p + ivec2(x, y), ivec2(0), last), 0));
}
`

// Spreads each seam outwards so every pixel knows the nearest one (jump flooding, seven pixels far).
const SPREAD = /* glsl */ `
uniform sampler2D tSeam;
uniform sampler2D tBusy;
uniform int uStep;
uniform vec2 uRes;
layout(location = 0) out vec4 seam;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), last = ivec2(uRes) - 1;
  float best = 1e3;
  seam = vec4(0.0);
  if (texelFetch(tBusy, p / ${TILE}, 0).r < 0.5) return;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    ivec2 o = ivec2(x, y) * uStep;
    ivec2 q = p + o;
    if (any(lessThan(q, ivec2(0))) || any(greaterThan(q, last))) continue;
    vec4 t = texelFetch(tSeam, q, 0);
    if (t.a < 0.5) continue;
    vec2 off = vec2(o) + (t.xy * 255.0 - 128.0) / 8.0;
    float reach = length(off) - t.z * 255.0 / 28.0;
    if (reach < best && max(abs(off.x), abs(off.y)) < 15.0) {
      best = reach;
      seam = vec4((off * 8.0 + 128.0) / 255.0, t.z, 1.0);
    }
  }
}
`

// What varies slowly over the page and never changes: how far the colours slipped, and where the paper has browned.
const DRIFT = /* glsl */ `
uniform vec2 uRes;
uniform float uScale;
in vec2 vUv;
layout(location = 0) out vec4 drift;
${NOISE}
void main() {
  vec2 px = vUv * uRes;
  float stain = vnoise(vUv * vec2(3.1, 2.3) + 4.0) * 0.6 + vnoise(vUv * vec2(9.0, 7.0)) * 0.4;
  drift = vec4(vnoise(px / uScale / 70.0), vnoise(px / uScale / 70.0 + 40.0), stain, 1.0);
}
`

const PRINT = /* glsl */ `
uniform sampler2D tWash;
uniform sampler2D tId;
uniform sampler2D tSeam;
uniform highp sampler2D tDepth;
uniform sampler2D tPaper;
uniform sampler2D tDrift;
uniform vec2 uRes;
uniform vec2 uInverseZ;
uniform float uScale;     // pixels per 1/900 of the picture height
uniform float uPaperPx;
uniform vec3 uPaper;
uniform vec3 uInk;
uniform float uFadeIn;
uniform float uFlash;
uniform float uDark;      // 1 before dawn, 0 by day
uniform vec3 uSunRay;     // from the walker's eye to the sun
uniform vec3 uEye;
uniform mat4 uUnproject;
uniform vec2 uMargin;     // pixels left blank above and below the picture, for the text
in vec2 vUv;
layout(location = 0) out vec4 colour;
${NOISE}
void main() {
  vec2 px = gl_FragCoord.xy;
  ivec2 p = ivec2(px);
  vec3 sheet = texture(tPaper, px / uPaperPx).rgb / 0.784;
  float tooth = dot(sheet, vec3(0.3333)) - 1.0;
  float fine = texture(tPaper, px / uPaperPx * 1.93 + 0.37).g / 0.784 - 1.0;

  vec4 drift = texture(tDrift, vUv);

  vec4 g = texelFetch(tWash, p, 0);
  float kind = texelFetch(tId, p, 0).a;
  float dist = 1.0 / max(uInverseZ.x - texelFetch(tDepth, p, 0).r * uInverseZ.y, 1e-5);

  // The colours were brushed on afterwards, by eye and in a hurry: they never quite meet the lines.
  vec3 wash = g.rgb;
  if (kind > 0.25) {
    vec2 slip = vec2(2.4, -1.9) + (drift.xy - 0.5) * 5.0;
    vec2 q = (px + slip * uScale) / uRes;
    wash = texture(tId, q).a > 0.25 ? texture(tWash, q).rgb : kind > 0.75 ? wash : vec3(1.0);
  }
  float far = kind > 0.75 ? smoothstep(70.0, 380.0, dist) : 0.0;
  wash = mix(wash, vec3(1.0), far * 0.45);

  // contour
  vec4 s = texelFetch(tSeam, p, 0);
  float line = 0.0, gap = 20.0;
  if (s.a > 0.5) {
    gap = length(s.xy * 255.0 - 128.0) / 8.0;
    line = clamp(s.z * 255.0 / 28.0 - gap + (fine * 3.2 + tooth * 2.0) * min(uScale, 1.6) + 0.5, 0.0, 1.0);
  }

  // pigment settles in the hollows of the paper and dries darker along an edge
  float body = 1.0 - min(wash.r, min(wash.g, wash.b));
  if (kind > 0.25) wash = pow(wash, vec3(1.0 - tooth * 3.4 + 0.3 * smoothstep(6.0, 1.0, gap / uScale) * step(0.04, body)));

  float ink = max(line, g.a * mix(1.0, 0.72, far));
  // a dry block leaves the high fibres bare
  ink *= 1.0 - 0.55 * smoothstep(0.03, 0.12, fine + tooth * 0.5);

  // Before dawn: the block is cut full of level lines and the blue goes on thick. Light spreads from where the sun comes up.
  if (uDark > 0.0) {
    vec4 far4 = uUnproject * vec4(px / uRes * 2.0 - 1.0, 1.0, 1.0);
    vec3 ray = normalize(far4.xyz / far4.w - uEye);
    float glow = smoothstep(0.35, 1.0, dot(ray, uSunRay));
    float day = 1.0 - uDark;
    float deep = clamp(uDark * 1.25 - glow * glow * day * 1.5 - (1.0 - smoothstep(-0.05, 0.45, ray.y)) * 0.22, 0.0, 1.0);
    float level = asin(clamp(ray.y, -1.0, 1.0)) / 0.0165 + (vnoise(ray.xz * 7.0) - 0.5) * 1.6 + (vnoise(ray.xz * 31.0) - 0.5) * 0.35;
    float thin = max(fwidth(level), 1e-4);
    if (texelFetch(tDepth, p, 0).r >= 1.0) {
      float open = smoothstep(0.05, 0.5, kind);
      vec3 sky = mix(vec3(1.0), vec3(0.4, 0.48, 0.64), deep);
      sky *= mix(vec3(1.0), vec3(1.0, 0.74, 0.6), clamp(4.0 * uDark * day * glow, 0.0, 1.0) * 0.85);
      wash = mix(wash, sky, open);
      float fat = deep * (0.52 + 0.3 * vnoise(vec2(ray.x * 5.0 + floor(level) * 3.7, ray.z * 5.0 + floor(level)))) * smoothstep(0.05, 0.3, deep);
      ink = max(ink, clamp((fat * 0.5 - abs(fract(level) - 0.5)) / thin + 0.5, 0.0, 1.0) * open * step(0.02, fat));
    } else if (kind > 0.75) {
      wash *= mix(vec3(1.0), vec3(0.5, 0.56, 0.72), uDark * (1.0 - 0.35 * glow * day));
    }
  }

  // the first pull: black first, colour after
  if (uFadeIn < 1.0) {
    float bloom = vnoise(px / uScale / 46.0) * 0.55 + vnoise(px / uScale / 11.0) * 0.2;
    ink *= smoothstep(bloom, bloom + 0.22, uFadeIn * 1.35);
    wash = mix(vec3(1.0), wash, smoothstep(bloom + 0.2, bloom + 0.75, uFadeIn * 1.6));
  }

  // the block's own frame, and the bare margin outside it
  vec2 edge = min(px - vec2(0.0, uMargin.y), uRes - vec2(0.0, uMargin.x) - px) / uScale;
  float rim = min(edge.x, edge.y);
  if (rim < 30.0) {
    rim += (vnoise(px / uScale / 38.0) - 0.5) * 3.0 + fine * 9.0;
    float inside = smoothstep(9.5, 10.5, rim);
    float frame = inside * (1.0 - smoothstep(17.0, 18.0, rim));
    wash = mix(vec3(1.0), wash, inside);
    ink = max(ink * inside, frame * (1.0 - 0.5 * smoothstep(0.03, 0.1, fine)));
  }

  vec3 ground = uPaper * mix(vec3(1.0), sheet, 0.52);
  float corner = smoothstep(0.42, 0.95, length((vUv - 0.5) * vec2(1.05, 1.2)));
  ground *= mix(vec3(1.0), vec3(0.93, 0.9, 0.83), clamp((drift.b - 0.45) * 0.5 + corner * 0.8, 0.0, 1.0));

  vec3 c = mix(ground * wash, ground * uInk, ink);
  c = mix(c, ground * vec3(1.06, 0.93, 0.76), uFlash * (1.0 - ink * 0.6));
  colour = vec4(c, 1.0);
}
`

export interface PressOptions {
  renderer: THREE.WebGLRenderer
  paper: THREE.Texture
}

export class Press {
  readonly finish = { uFadeIn: { value: 0 }, uFlash: { value: 0 }, uMargin: { value: new THREE.Vector2() }, uDark: uniforms.uDark, uSunRay: { value: new THREE.Vector3(0, 0, -1) } }
  private readonly gl: WebGL2RenderingContext
  private readonly plate: THREE.WebGLRenderTarget
  private readonly seams: THREE.WebGLRenderTarget[]
  private readonly tiles: THREE.WebGLRenderTarget[]
  private readonly drift = new THREE.WebGLRenderTarget(512, 512, { depthBuffer: false })
  private readonly quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2))
  private readonly stage = new THREE.Scene()
  private readonly flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private readonly seam: THREE.ShaderMaterial
  private readonly tile: THREE.ShaderMaterial
  private readonly nearby: THREE.ShaderMaterial
  private readonly spread: THREE.ShaderMaterial
  private readonly drifting: THREE.ShaderMaterial
  private readonly print: THREE.ShaderMaterial
  private readonly renderer: THREE.WebGLRenderer

  constructor({ renderer, paper }: PressOptions) {
    this.renderer = renderer
    this.gl = renderer.getContext() as WebGL2RenderingContext
    this.plate = new THREE.WebGLRenderTarget(1, 1, { count: 2, depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType) })
    this.plate.textures[1].minFilter = this.plate.textures[1].magFilter = THREE.NearestFilter
    const sharp = () => new THREE.WebGLRenderTarget(1, 1, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false })
    this.seams = [sharp(), sharp()]
    this.tiles = [sharp(), sharp()]
    this.seams[0].texture.minFilter = this.seams[0].texture.magFilter = THREE.LinearFilter
    paper.wrapS = paper.wrapT = THREE.RepeatWrapping
    const pass = (fragmentShader: string, extra: Record<string, THREE.IUniform>) =>
      new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        uniforms: { uRes: uniforms.uRes, ...extra },
        vertexShader: FULLSCREEN,
        fragmentShader,
        depthTest: false,
        depthWrite: false,
      })
    const tId = { value: this.plate.textures[1] }
    const tDepth = { value: this.plate.depthTexture }
    const uInverseZ = { value: new THREE.Vector2() }
    this.seam = pass(SEAM, { tId, tDepth, uInverseZ, uUnproject: { value: new THREE.Matrix4() }, uLine: { value: 4 } })
    this.tile = pass(TILES, { tSeam: { value: this.seams[0].texture } })
    this.nearby = pass(NEARBY, { tTiles: { value: this.tiles[0].texture } })
    this.spread = pass(SPREAD, { tSeam: { value: null }, tBusy: { value: this.tiles[1].texture }, uStep: { value: 4 } })
    const uScale = { value: 1 }
    this.drifting = pass(DRIFT, { uScale })
    this.print = pass(PRINT, {
      uUnproject: this.seam.uniforms.uUnproject,
      uEye: { value: new THREE.Vector3() },
      tWash: { value: this.plate.textures[0] },
      tId,
      tDepth,
      uInverseZ,
      tSeam: { value: null },
      tPaper: { value: paper },
      tDrift: { value: this.drift.texture },
      uScale,
      uPaperPx: { value: 1024 },
      uPaper: { value: new THREE.Vector3(0.925, 0.855, 0.74) },
      uInk: { value: new THREE.Vector3(0.2, 0.2, 0.215) },
      ...this.finish,
    })
    this.stage.add(this.quad)
    this.quad.frustumCulled = false
  }

  /** Size of the picture in real pixels. */
  setSize(width: number, height: number) {
    this.plate.setSize(width, height)
    this.seams.forEach((s) => s.setSize(width, height))
    this.tiles.forEach((t) => t.setSize(Math.ceil(width / TILE), Math.ceil(height / TILE)))
    uniforms.uRes.value.set(width, height)
    const scale = Math.max(Math.min(height, width * 0.75) / 900, 0.6)
    uniforms.uHatchPx.value = 8.6 * scale
    this.seam.uniforms.uLine.value = 3.9 * scale
    this.print.uniforms.uScale.value = scale
    this.print.uniforms.uPaperPx.value = 1024 * Math.max(scale, 0.8)
    this.pass(this.drifting, this.drift)
  }

  /** The sun does not move, so its shadows are cut once and kept. */
  cutShadows(scene: THREE.Scene, box: THREE.Box3, size: number) {
    const target = new THREE.WebGLRenderTarget(size, size, { depthTexture: new THREE.DepthTexture(size, size, THREE.UnsignedIntType) })
    const depth = target.depthTexture!
    depth.compareFunction = THREE.LessEqualCompare
    depth.minFilter = depth.magFilter = THREE.LinearFilter
    const centre = box.getCenter(new THREE.Vector3())
    const camera = new THREE.OrthographicCamera()
    camera.up.set(0, 0, -1)
    camera.position.copy(centre).addScaledVector(LIGHT, 200)
    camera.lookAt(centre)
    camera.updateMatrixWorld()
    const seen = new THREE.Box3()
    for (let i = 0; i < 8; i++) {
      const corner = new THREE.Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z)
      seen.expandByPoint(corner.applyMatrix4(camera.matrixWorldInverse))
    }
    Object.assign(camera, { left: seen.min.x, right: seen.max.x, bottom: seen.min.y, top: seen.max.y, near: 1, far: -seen.min.z + 5 })
    camera.updateProjectionMatrix()

    const hidden: THREE.Object3D[] = []
    scene.traverse((o) => {
      if ((o as THREE.Mesh).isMesh && !o.userData.casts && o.visible) {
        o.visible = false
        hidden.push(o)
      }
    })
    const plain = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, colorWrite: false })
    scene.overrideMaterial = plain
    this.renderer.setRenderTarget(target)
    this.renderer.clear()
    this.renderer.render(scene, camera)
    this.renderer.setRenderTarget(null)
    scene.overrideMaterial = null
    plain.dispose()
    hidden.forEach((o) => (o.visible = true))

    uniforms.uShadow.value = depth
    uniforms.uShadowTexel.value = 1 / size
    uniforms.uShadowMatrix.value
      .set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
      .multiply(camera.projectionMatrix)
      .multiply(camera.matrixWorldInverse)
  }

  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    const { renderer, gl } = this
    camera.updateMatrixWorld()
    const near = 1 / camera.near
    const far = 1 / camera.far
    this.seam.uniforms.uInverseZ.value.set(near, near - far)
    this.seam.uniforms.uUnproject.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).invert()

    this.print.uniforms.uEye.value.copy(camera.position)

    renderer.setRenderTarget(this.plate)
    renderer.state.buffers.color.setMask(true)
    renderer.state.buffers.depth.setMask(true)
    gl.clearBufferfv(gl.COLOR, 0, [1, 1, 1, 0])
    gl.clearBufferfv(gl.COLOR, 1, [0, 0, 0, 0.5])
    gl.clearBufferfi(gl.DEPTH_STENCIL, 0, 1, 0)
    renderer.render(scene, camera)

    this.pass(this.seam, this.seams[0])
    this.pass(this.tile, this.tiles[0])
    this.pass(this.nearby, this.tiles[1])
    let from = 0
    for (const step of [4, 2, 1]) {
      this.spread.uniforms.tSeam.value = this.seams[from].texture
      this.spread.uniforms.uStep.value = step
      this.pass(this.spread, this.seams[1 - from])
      from = 1 - from
    }
    this.print.uniforms.tSeam.value = this.seams[from].texture
    this.pass(this.print, null)
  }

  private pass(material: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null) {
    this.quad.material = material
    this.renderer.setRenderTarget(target)
    this.renderer.render(this.stage, this.flat)
  }
}

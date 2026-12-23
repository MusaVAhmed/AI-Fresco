// World-space instanced dab renderer, adapted from remorses/castle-valley for
// Hans Glaser's 1561 hand-tinted Nuremberg woodcut.
import * as THREE from 'three'
import { BRUSH_COLUMNS, BRUSH_ROWS, createBrushSheet } from './brush.ts'

export const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x))
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
export function smooth(a: number, b: number, x: number) {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

export function mulberry(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function hash2(x: number, y: number) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

export function noise(x: number, y: number) {
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  let fx = x - ix
  let fy = y - iy
  fx = fx * fx * (3 - 2 * fx)
  fy = fy * fy * (3 - 2 * fy)
  return lerp(lerp(hash2(ix, iy), hash2(ix + 1, iy), fx), lerp(hash2(ix, iy + 1), hash2(ix + 1, iy + 1), fx), fy)
}

export function fbm(x: number, y: number, octaves = 4) {
  let amp = 0.5
  let sum = 0
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise(x, y)
    x = x * 2.03 + 17.1
    y = y * 2.03 + 9.7
    amp *= 0.5
  }
  return sum
}

// ---------- 1561 Hand-Tinted Woodcut Palette ----------

export const TONES = 6
export type Vec3 = [number, number, number]
export type RGB = Vec3

/** Raw sRGB 0..1 without Three.js linear conversion shift. */
export function hex(color: string): RGB {
  const n = parseInt(color.slice(1), 16)
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}

export const RAMPS = {
  grass: ['#393b25', '#4b5230', '#60693b', '#767d48', '#909158', '#aba46a'].map(hex),
  meadow: ['#4c4d2e', '#63643b', '#7c7849', '#998d59', '#b6a46e', '#cfba84'].map(hex),
  path: ['#6d5d47', '#867255', '#9e8867', '#b69f7a', '#ccb790', '#e0cfa9'].map(hex),
  stone: ['#3b3228', '#54483a', '#70624f', '#8e7e66', '#ad9d82', '#cbbba0'].map(hex),
  timber: ['#231912', '#35271c', '#4a3626', '#614833', '#7a5c42', '#957355'].map(hex),
  plaster: ['#7f6f58', '#9a896e', '#b4a385', '#cbb999', '#dfceb0', '#efe1c5'].map(hex),
  roof: ['#45221b', '#5e2b20', '#7b3626', '#9a432e', '#b5563b', '#cc704d'].map(hex),
  slate: ['#252830', '#343a47', '#475060', '#5e6879', '#788292', '#98a0ac'].map(hex),
  canopy: ['#1d2419', '#283321', '#38462c', '#4a5a36', '#606e41', '#7a834e'].map(hex),
  conifer: ['#171e19', '#212b22', '#2e3c2d', '#3e4d38', '#505f44', '#667452'].map(hex),
  banner: ['#5a1c17', '#7b251d', '#9e3226', '#bc4333', '#d45a42', '#e47a57'].map(hex),
  gold: ['#755321', '#9c7129', '#c49236', '#dfb34c', '#efd070', '#fae69e'].map(hex),
  hill: ['#5e584e', '#746c5c', '#8f846d', '#ab9d81', '#c7b898', '#dfcfad'].map(hex),
  smoke: ['#2b2621', '#423c35', '#5e574e', '#7e766b', '#a39a8c', '#cbc2b2'].map(hex),
  ink: ['#17120d', '#221b14', '#30261d', '#403428', '#524334', '#695744'].map(hex),
}

export type RampName = keyof typeof RAMPS

export function mixColor(a: RGB, b: RGB, t: number): RGB {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]
}

export function tone(name: RampName, t: number): RGB {
  const ramp = RAMPS[name]
  const f = clamp(t * TONES - 0.5, 0, TONES - 1)
  const i = Math.min(TONES - 2, Math.floor(f))
  return mixColor(ramp[i], ramp[i + 1], smooth(0.28, 0.72, f - i))
}

// Low rising dawn sun from the east (-Z / +X side)
export const LIGHT_DIR = new THREE.Vector3(0.45, 0.42, -0.78).normalize()
export const lightOn = (nx: number, ny: number, nz: number) =>
  (nx * LIGHT_DIR.x + ny * LIGHT_DIR.y + nz * LIGHT_DIR.z) * 0.5 + 0.5

const tShade: { value: THREE.Texture | null } = { value: null }

export const shared = {
  uTime: { value: 0 },
  uPixel: { value: 0.001 },
  uRef: { value: 4 },
  uImpasto: { value: 0.85 },
  uWind: { value: new THREE.Vector2(0.88, 0.47).normalize() },
  tBrush: { value: createBrushSheet() },
  uFine: { value: new THREE.Vector3(1.1, 3.0, 0.65) },
  uDepthStep: { value: 8e-6 },
  tShade,
  uShadeMatrix: { value: new THREE.Matrix4() },
  uSunDir: { value: LIGHT_DIR },
  // Cool slate-sepia shade, warm apricot-gold dawn light
  uShadeMul: { value: new THREE.Vector3(0.68, 0.63, 0.67) },
  uShadeAdd: { value: new THREE.Vector3(0.03, 0.024, 0.035) },
  uSunMul: { value: new THREE.Vector3(1.1, 1.01, 0.86) },
  // Warm parchment-rose dawn haze
  uHaze: { value: new THREE.Vector3(...hex('#d9b68c')) },
  uHazeDensity: { value: 0.0042 },
  uHazeMost: { value: 0.78 },
}

const AIR = /* glsl */ `
uniform sampler2D tShade;
uniform mat4 uShadeMatrix;
uniform vec3 uSunDir;
uniform vec3 uShadeMul;
uniform vec3 uShadeAdd;
uniform vec3 uSunMul;
uniform vec3 uHaze;
uniform float uHazeDensity;
uniform float uHazeMost;
uniform float uTakeShade;
uniform float uMist;

float sunAt(vec3 world) {
  vec4 t = uShadeMatrix * vec4(world + uSunDir * 0.55, 1.0);
  if (t.x <= 0.0 || t.x >= 1.0 || t.y <= 0.0 || t.y >= 1.0 || t.z >= 1.0) return 1.0;
  return step(t.z - 0.0005, texture2D(tShade, t.xy).r);
}
vec3 lit(vec3 c, vec3 world) {
  float sun = mix(1.0 - uTakeShade, 1.0, sunAt(world));
  return mix(c * uShadeMul + uShadeAdd, c * mix(vec3(1.0), uSunMul, uTakeShade), sun);
}
vec3 hazed(vec3 c, vec3 world) {
  return mix(c, uHaze, uMist * min(uHazeMost, 1.0 - exp(-distance(world, cameraPosition) * uHazeDensity)));
}
`

export interface Air {
  shade?: number
  mist?: boolean
}

const airUniforms = ({ shade = 1, mist = true }: Air) => ({
  uTakeShade: { value: shade },
  uMist: { value: mist ? 1 : 0 },
})

const SHADE_SIZE = 2048
export const CASTER_LAYER = 1
const TO_TEXTURE = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)

export function bakeShade({
  renderer,
  scene,
  center,
  half,
}: {
  renderer: THREE.WebGLRenderer
  scene: THREE.Scene
  center: THREE.Vector3
  half: number
}) {
  const target = new THREE.WebGLRenderTarget(SHADE_SIZE, SHADE_SIZE, { depthBuffer: true, generateMipmaps: false })
  target.depthTexture = new THREE.DepthTexture(SHADE_SIZE, SHADE_SIZE, THREE.UnsignedIntType)
  const back = half * 2
  const sun = new THREE.OrthographicCamera(-half, half, half, -half, 1, back * 2.5)
  sun.position.copy(center).addScaledVector(LIGHT_DIR, back)
  sun.lookAt(center)
  sun.updateMatrixWorld(true)
  sun.layers.set(CASTER_LAYER)
  scene.overrideMaterial = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })
  renderer.setRenderTarget(target)
  renderer.clear()
  renderer.render(scene, sun)
  renderer.setRenderTarget(null)
  scene.overrideMaterial = null
  shared.tShade.value = target.depthTexture
  shared.uShadeMatrix.value.copy(TO_TEXTURE).multiply(sun.projectionMatrix).multiply(sun.matrixWorldInverse)
}

const WIND = /* glsl */ `
uniform vec2 uWind;
float gustAt(vec2 xz) {
  float along = dot(xz, uWind);
  float across = dot(xz, vec2(-uWind.y, uWind.x));
  float band = sin(along * 0.08 - uTime * 1.4 + 2.0 * sin(across * 0.05));
  float squall = sin(along * 0.27 - uTime * 3.1 + across * 0.14);
  return clamp(0.5 + 0.38 * band + 0.2 * squall, 0.0, 1.0);
}
`

const DAB_VERTEX = /* glsl */ `
attribute vec3 aPos;
attribute vec4 aData;   // across, along (metres), rank, wind carry
attribute vec4 aDir;    // direction, w: pull toward eye
attribute vec4 aNormal; // surface normal, w: 1 for lying dab
attribute vec4 aColor;  // a: marks code + foot pin
uniform float uPixel;
uniform float uRef;
uniform float uTime;
uniform float uSway;
uniform float uGust;
uniform float uSalt;
uniform float uJitter;
uniform vec2 uMin;
uniform vec2 uMax;
uniform vec3 uFine;
uniform float uDepthStep;
varying vec2 vUv;
varying vec3 vC1;
varying vec3 vC2;
varying vec4 vAxis;
varying float vFine;
const float TAU = 6.28318530718;
${AIR}
${WIND}
vec4 hash4(float n) {
  vec4 q = fract(vec4(n) * vec4(0.1031, 0.1030, 0.0973, 0.1099));
  q += dot(q, q.wzxy + 33.33);
  return fract((q.xxyz + q.yzzw) * q.zywx);
}
vec3 jitter(vec3 c, vec3 r, float amount) {
  float a = (r.y - 0.5) * 0.65 * amount;
  vec3 k = vec3(0.57735);
  c = c * cos(a) + cross(k, c) * sin(a) + k * dot(k, c) * (1.0 - cos(a));
  float g = dot(c, vec3(0.3, 0.59, 0.11));
  c = mix(vec3(g), c, 1.0 + (r.z - 0.5) * 0.45 * amount);
  return max(c * (1.0 + (r.x - 0.5) * 0.4 * amount), 0.0);
}
void main() {
  vec4 r = hash4(float(gl_InstanceID) * 1.37 + uSalt);
  float code = floor(aColor.a * 255.0 + 0.5);
  float foot = step(128.0, code);
  code -= foot * 128.0;
  float first = floor(code / 16.0);
  float count = code - first * 16.0;

  vec3 dir = mat3(modelMatrix) * aDir.xyz;
  vec3 normal = mat3(modelMatrix) * aNormal.xyz;
  vec3 pinned = aPos;
  if (uSway + uGust > 0.0 && aData.w > 0.0) {
    float phase = dot(aPos, vec3(1.3, 0.7, 1.1));
    float gust = gustAt(aPos.xz);
    vec3 flutter = vec3(sin(uTime * 2.2 + phase), 0.45 * sin(uTime * 3.0 + phase * 1.3), 0.55 * sin(uTime * 1.8 + phase * 0.7));
    vec3 wind = (vec3(uWind.x, 0.0, uWind.y) * uGust * gust + flutter * uSway * (0.4 + gust)) * aData.w;
    if (foot > 0.5) dir += wind * 2.6;
    else pinned += wind;
  }
  vec4 world = modelMatrix * vec4(pinned, 1.0);
  vec4 vc = viewMatrix * world;
  float depth = -vc.z;
  if (depth < 0.08) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float px = length(vc.xyz) * uPixel * uRef;
  vec2 size = max(aData.xy, uMin * px);
  float cover = size.x * size.y / (aData.x * aData.y);
  float alive = 1.0 - smoothstep(0.8, 1.2, aData.z * cover) * smoothstep(1.0, 1.3, cover);
  if (alive <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  if (uMax.x > 0.0) size = min(size, uMax * px);
  vec2 half_ = size * 0.5 * alive;
  vFine = smoothstep(uFine.x, uFine.y, size.x / px);
  float broken = uJitter * mix(uFine.z, 1.0, vFine);

  vec2 across, along;
  if (aNormal.w > 0.5) {
    vec3 n = normalize(normal);
    vec3 A = dir - n * dot(dir, n);
    A = dot(A, A) > 1e-6 ? normalize(A) : normalize(cross(n, abs(n.x) > 0.9 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0)));
    vec3 a = mat3(viewMatrix) * A * half_.y;
    vec3 b = mat3(viewMatrix) * cross(n, A) * half_.x;
    vec2 sa = a.xy + vc.xy * a.z / depth;
    vec2 sb = b.xy + vc.xy * b.z / depth;
    float la = length(sa), lb = length(sb);
    float thin = abs(sa.x * sb.y - sa.y * sb.x) / max(max(la, lb), 1e-6);
    float need = uMin.x * 0.5 * px * alive;
    if (thin < need) {
      if (la > lb) {
        vec2 perp = vec2(-sa.y, sa.x) / max(la, 1e-6);
        b.xy += perp * (dot(sb, perp) < 0.0 ? -1.0 : 1.0) * (need - thin);
      } else {
        vec2 perp = vec2(-sb.y, sb.x) / max(lb, 1e-6);
        a.xy += perp * (dot(sa, perp) < 0.0 ? -1.0 : 1.0) * (need - thin);
      }
    }
    vc.xyz += a * position.y + b * position.x;
    along = normalize(sa + 1e-6);
    across = normalize(sb + 1e-6);
  } else {
    if (dot(normal, normal) > 0.25 && dot(normal, cameraPosition - world.xyz) < 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    vec3 vd = mat3(viewMatrix) * normalize(dir);
    float flatness = length(vd.xy);
    along = flatness > 1e-4 ? vd.xy / flatness : vec2(0.0, 1.0);
    along = normalize(mix(vec2(cos(r.x * TAU), sin(r.x * TAU)), along, smoothstep(0.08, 0.4, flatness)));
    across = vec2(along.y, -along.x);
    vc.xyz *= 1.0 - clamp(aDir.w * max(half_.x, half_.y) * (0.6 + 0.8 * r.y) / depth, -0.3, 0.3);
    vc.xy += across * position.x * half_.x + along * (position.y + foot) * half_.y;
  }
  gl_Position = projectionMatrix * vc;
  if (aNormal.w > 0.5) gl_Position.z -= (0.3 + r.y) * uDepthStep * gl_Position.w;

  float cell = first + floor(r.z * count * 0.999);
  float flip = r.w > 0.5 ? -1.0 : 1.0;
  float end_ = foot < 0.5 && fract(r.x * 7.13) > 0.5 ? -1.0 : 1.0;
  vec2 q = vec2(position.x * flip, position.y * end_) * 0.5 + 0.5;
  vUv = (vec2(mod(cell, ${BRUSH_COLUMNS}.0), floor(cell / ${BRUSH_COLUMNS}.0)) + q) / vec2(${BRUSH_COLUMNS}.0, ${BRUSH_ROWS}.0);
  vec3 c = jitter(lit(aColor.rgb, (modelMatrix * vec4(aPos, 1.0)).xyz), r.yzw, broken);
  c *= mix(1.04, 1.0, vFine);
  vC1 = hazed(c, world.xyz);
  vC2 = hazed(mix(c, jitter(c * 1.15 + 0.015, r.wxy, broken), vFine), world.xyz);
  vAxis = vec4(across * flip, along * end_);
}
`

const DAB_FRAGMENT = /* glsl */ `
uniform sampler2D tBrush;
uniform float uImpasto;
varying vec2 vUv;
varying vec3 vC1;
varying vec3 vC2;
varying vec4 vAxis;
varying float vFine;
void main() {
  vec4 t = texture2D(tBrush, vUv);
  float paint = mix(t.a, t.g, vFine);
  float cover = clamp((paint - 0.45) / max(fwidth(paint), 1e-4) + 0.5, 0.0, 1.0);
  if (cover <= 0.0) discard;
  vec2 e = vec2(1.5 / 512.0, 0.0);
  float hu = texture2D(tBrush, vUv + e.xy).r - texture2D(tBrush, vUv - e.xy).r;
  float hv = texture2D(tBrush, vUv + e.yx).r - texture2D(tBrush, vUv - e.yx).r;
  vec2 g = vAxis.xy * hu + vAxis.zw * hv;
  float rake = (0.5 * g.x - 0.7 * g.y) * smoothstep(0.5, 0.9, t.g);
  vec3 col = mix(vC1, vC2, smoothstep(0.5, 0.78, t.b));
  col *= mix(1.0, mix(0.92, 1.06, t.r), vFine);
  col *= 1.0 + rake * 0.9 * uImpasto * vFine;
  gl_FragColor = vec4(col, cover);
}
`

const marks = (first: number, count: number) => first * 16 + count
export const MARKS = {
  any: marks(0, 8),
  gouge: marks(0, 2),
  hatch: marks(2, 1),
  curved: marks(3, 1),
  pressed: marks(4, 2),
  blades: marks(0, 3),
}
const FOOT = 128

export interface DabStyle extends Air {
  min?: [number, number]
  max?: [number, number]
  sway?: number
  gust?: number
  jitter?: number
  salt?: number
  layered?: boolean
}

export class Dabs {
  private pos: number[] = []
  private data: number[] = []
  private dir: number[] = []
  private normal: number[] = []
  private color: number[] = []
  private rand: () => number

  constructor(seed = 1) {
    this.rand = mulberry(seed)
  }

  get count() {
    return this.pos.length / 3
  }

  face({
    at,
    dir,
    size,
    color,
    marks: m = MARKS.any,
    foot = false,
    bend = 0,
    lift = 0.25,
    normal = [0, 0, 0],
  }: {
    at: Vec3
    dir: Vec3
    size: [number, number]
    color: RGB
    marks?: number
    foot?: boolean
    bend?: number
    lift?: number
    normal?: Vec3
  }) {
    this.pos.push(at[0], at[1], at[2])
    this.data.push(size[0], size[1], this.rand(), bend)
    this.dir.push(dir[0], dir[1], dir[2], lift)
    this.normal.push(normal[0], normal[1], normal[2], 0)
    this.color.push(color[0], color[1], color[2], (m + (foot ? FOOT : 0)) / 255)
  }

  lie({
    at,
    normal,
    dir,
    size,
    color,
    marks: m = MARKS.gouge,
  }: {
    at: Vec3
    normal: Vec3
    dir: Vec3
    size: [number, number]
    color: RGB
    marks?: number
  }) {
    this.pos.push(at[0], at[1], at[2])
    this.data.push(size[0], size[1], this.rand(), 0)
    this.dir.push(dir[0], dir[1], dir[2], 0)
    this.normal.push(normal[0], normal[1], normal[2], 1)
    this.color.push(color[0], color[1], color[2], m / 255)
  }

  build(style: DabStyle = {}): THREE.Mesh | null {
    if (!this.count) return null
    const base = new THREE.PlaneGeometry(2, 2)
    const geo = new THREE.InstancedBufferGeometry()
    geo.index = base.index
    geo.attributes.position = base.attributes.position
    geo.instanceCount = this.count
    geo.setAttribute('aPos', new THREE.InstancedBufferAttribute(new Float32Array(this.pos), 3))
    geo.setAttribute('aData', new THREE.InstancedBufferAttribute(new Float32Array(this.data), 4))
    geo.setAttribute('aDir', new THREE.InstancedBufferAttribute(new Float32Array(this.dir), 4))
    geo.setAttribute('aNormal', new THREE.InstancedBufferAttribute(new Float32Array(this.normal), 4))
    geo.setAttribute('aColor', new THREE.InstancedBufferAttribute(new Float32Array(this.color), 4))
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 800)

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        ...shared,
        ...airUniforms(style),
        uMin: { value: new THREE.Vector2(...(style.min ?? [1.1, 2.0])) },
        uMax: { value: new THREE.Vector2(...(style.max ?? [0, 0])) },
        uSway: { value: style.sway ?? 0 },
        uGust: { value: style.gust ?? 0 },
        uJitter: { value: style.jitter ?? 0.55 },
        uSalt: { value: style.salt ?? 0 },
      },
      vertexShader: DAB_VERTEX,
      fragmentShader: DAB_FRAGMENT,
      transparent: !!style.layered,
      depthWrite: !style.layered,
      alphaToCoverage: !style.layered,
      side: THREE.DoubleSide,
    })
    const mesh = new THREE.Mesh(geo, mat)
    mesh.frustumCulled = false
    return mesh
  }
}

// ---------- Underpainting ----------

const UNDER_VERTEX = /* glsl */ `
attribute vec3 color;
varying vec3 vColor;
varying vec3 vWorld;
void main() {
  vColor = color;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`

const UNDER_FRAGMENT = /* glsl */ `
varying vec3 vColor;
varying vec3 vWorld;
${AIR}
void main() {
  vec3 c = hazed(lit(vColor, vWorld), vWorld);
  gl_FragColor = vec4(c, 1.0);
}
`

export class Under {
  private pos: number[] = []
  private col: number[] = []

  push(position: ArrayLike<number>, color: ArrayLike<number>) {
    for (let i = 0; i < position.length; i++) this.pos.push(position[i])
    for (let i = 0; i < color.length; i++) this.col.push(color[i])
  }

  build(air: Air = {}): THREE.Mesh | null {
    if (!this.pos.length) return null
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3))
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3))
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...shared, ...airUniforms(air) },
      vertexShader: UNDER_VERTEX,
      fragmentShader: UNDER_FRAGMENT,
      side: THREE.DoubleSide,
    })
    const mesh = new THREE.Mesh(geo, mat)
    mesh.layers.enable(CASTER_LAYER)
    return mesh
  }
}

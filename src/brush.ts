// Procedural woodcut brush sheet: carved gouge marks, hatching lines, and pressed tint dabs.
// Inspired by remorses/castle-valley (oil-paint brush sheet), tuned for Hans Glaser's 1561 woodcut.
//
// Each cell holds one mark laid along +v:
//   r: carved ridge thickness (for raking light across ink & paper tooth)
//   g: paint/ink coverage
//   b: secondary tint streak along the mark
//   a: clean simplified silhouette for distant strokes
import * as THREE from 'three'

export const BRUSH_COLUMNS = 4
export const BRUSH_ROWS = 2
const CELL_WIDTH = 256
const CELL_HEIGHT = 512
const MARGIN = { side: 0.9, end: 0.04 }

type MarkKind = 'gouge' | 'hatch' | 'pressed' | 'curved'

const KINDS: MarkKind[] = ['gouge', 'gouge', 'hatch', 'curved', 'pressed', 'pressed', 'hatch', 'curved']

function hash(n: number) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return s - Math.floor(s)
}

const ease = (t: number) => t * t * (3 - 2 * t)

function noise1(x: number, seed: number) {
  const i = Math.floor(x)
  const f = ease(x - i)
  return hash(i + seed * 57.3) * (1 - f) + hash(i + 1 + seed * 57.3) * f
}

function noise2(x: number, y: number, seed: number) {
  const i = Math.floor(x)
  const j = Math.floor(y)
  const fx = ease(x - i)
  const fy = ease(y - j)
  const h = (a: number, b: number) => hash(a * 1.31 + b * 91.7 + seed * 13.9)
  return (h(i, j) * (1 - fx) + h(i + 1, j) * fx) * (1 - fy) + (h(i, j + 1) * (1 - fx) + h(i + 1, j + 1) * fx) * fy
}

const step = (a: number, b: number, x: number) => ease(Math.min(1, Math.max(0, (x - a) / (b - a))))

function mark({ u, v, seed, kind }: { u: number; v: number; seed: number; kind: MarkKind }): [number, number, number, number] {
  const bend = kind === 'curved' ? (seed % 2 ? 0.28 : -0.28) : (hash(seed * 3.1) - 0.5) * 0.1
  const ub = u - bend * (4 * (v - 0.5) * (v - 0.5) - 0.5)

  if (kind === 'pressed') {
    const r = Math.hypot(ub / 0.68, (v - 0.5) / 0.45)
    const edge = 1 + (noise1(Math.atan2(v - 0.5, ub) * 2.5 + 9, seed) - 0.5) * 0.3
    const inside = 1 - step(edge - 0.14, edge, r)
    const dry = step(0.58, 1.0, r) * 0.85
    const paint = inside * (noise1(ub * 10, seed + 11) > dry * 0.72 ? 1 : 0.28)
    const tooth = noise2(ub * 5, v * 8, seed + 7)
    const thick = paint * (0.42 + 0.24 * tooth + 0.26 * step(0.45, 0.92, r))
    const angle = Math.atan2(v - 0.5, ub)
    const rim = 1 + (noise2(Math.cos(angle) * 1.2 + 3, Math.sin(angle) * 1.2 + 3, seed) - 0.5) * 0.18
    return [Math.min(1, thick), paint, noise2(ub * 3.2, v * 1.4, seed + 20), 1 - step(rim - 0.1, rim, r)]
  }

  if (kind === 'hatch') {
    // Woodcut burin hatching stroke: crisper edges, fine longitudinal ink grooves
    const wobble = (noise1(v * 6, seed + 3) - 0.5) * 0.06
    const a = Math.abs(ub + wobble)
    const half = 0.56 * Math.pow(Math.sin(Math.PI * clamp01(v)), 0.42) * (1 + (noise1(v * 9, seed + 2) - 0.5) * 0.08)
    const start = 0.04 + 0.04 * noise1(ub * 5, seed + 1)
    const end = 0.96 - 0.18 * noise1(ub * 4 + 2, seed + 5)
    const side = 1 - step(half - 0.055, half, a)
    const head = step(start, start + 0.03, v)
    const tail = 1 - step(end - 0.03, end + 0.015, v)
    const groove = Math.sin((ub + wobble) * 28.0) * 0.5 + 0.5
    const paint = side * head * tail * (0.72 + 0.28 * groove)
    const thick = paint * (0.35 + 0.35 * groove + 0.2 * noise2(ub * 3, v * 7, seed + 14))
    const plainHalf = 0.58 * Math.pow(Math.sin(Math.PI * Math.pow(clamp01(v), 0.78)), 0.52)
    return [Math.min(1, thick), paint, groove * 0.7 + 0.3 * noise2(ub * 3, v * 1.5, seed + 20), 1 - step(plainHalf - 0.08, plainHalf, Math.abs(ub))]
  }

  // Gouge / curved stroke
  const wobble = (noise1(v * 5, seed + 3) - 0.5) * 0.09
  const a = Math.abs(ub + wobble)
  const half = 0.62 * (0.82 + 0.18 * Math.sin(Math.PI * Math.min(1, v * 1.12))) * (1 + (noise1(v * 7, seed + 1) - 0.5) * 0.09)
  const start = 0.05 + 0.045 * noise1(ub * 5, seed + 2)
  const end = 0.95 - 0.26 * noise1(ub * 4.5 + 2, seed + 4) - 0.05 * noise1(ub * 19, seed + 6)
  const side = 1 - step(half - 0.07, half, a)
  const head = step(start, start + 0.035, v)
  const tail = 1 - step(end - 0.025, end + 0.015, v)
  const dryness = step(end - 0.22, end, v)
  const fiber = noise1(ub * 15, seed + 8) * 0.7 + noise1(ub * 33, seed + 9) * 0.3
  const gap = 1 - step(dryness * 0.52 - 0.08, dryness * 0.52, fiber) < 0.5 ? 1 : 0
  const paint = side * head * tail * gap
  const furrow = noise1(ub * 12 + noise1(v * 2.5, seed + 12) * 1.3, seed + 33) * 0.7 + noise1(ub * 29, seed + 34) * 0.3
  const squeezed = step(half - 0.28, half - 0.06, a)
  const thick = paint * (0.32 + 0.24 * furrow + 0.28 * squeezed + 0.16 * noise2(ub * 3, v * 7, seed + 14))
  const plainHalf = 0.62 * Math.pow(Math.sin(Math.PI * Math.pow(clamp01(v), 0.75)), 0.55) * (1 + (noise1(v * 3, seed + 1) - 0.5) * 0.12)
  return [Math.min(1, thick), paint, noise2(ub * 3.4, v * 1.1, seed + 20), 1 - step(plainHalf - 0.08, plainHalf, Math.abs(ub))]
}

function clamp01(x: number) {
  return x < 0 ? 0 : x > 1 ? 1 : x
}

export function createBrushSheet() {
  const width = CELL_WIDTH * BRUSH_COLUMNS
  const height = CELL_HEIGHT * BRUSH_ROWS
  const data = new Uint8Array(width * height * 4)
  KINDS.forEach((kind, cell) => {
    const column = cell % BRUSH_COLUMNS
    const row = Math.floor(cell / BRUSH_COLUMNS)
    for (let y = 0; y < CELL_HEIGHT; y++) {
      for (let x = 0; x < CELL_WIDTH; x++) {
        const u = ((x + 0.5) / CELL_WIDTH) * 2 - 1
        const v = (y + 0.5) / CELL_HEIGHT
        const outside = Math.abs(u) > MARGIN.side || v < MARGIN.end || v > 1 - MARGIN.end
        const [thick, paint, streak, plain] = outside
          ? [0, 0, 0.5, 0]
          : mark({
              u: u / MARGIN.side,
              v: (v - MARGIN.end) / (1 - 2 * MARGIN.end),
              seed: cell * 7 + 1,
              kind,
            })
        data.set(
          [Math.round(thick * 255), Math.round(paint * 255), Math.round(streak * 255), Math.round(plain * 255)],
          (column * CELL_WIDTH + x + (row * CELL_HEIGHT + y) * width) * 4,
        )
      }
    }
  })
  const texture = new THREE.DataTexture(data, width, height)
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.magFilter = THREE.LinearFilter
  texture.generateMipmaps = true
  texture.anisotropy = 4
  texture.needsUpdate = true
  return texture
}

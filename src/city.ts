// Where everything stands inside the walls: market square, street to the gate, the churches and roofs behind.
import type { Carver, Paint } from './carve.ts'
import type { WashName } from './press.ts'
import { DIAGONAL, ashlar, arched, burgher, tiles } from './town.ts'
import type { HouseSpec } from './town.ts'
import { roundTower } from './walls.ts'
import { GATE_X, halfWidth, landHeight, pathZ, walkwayHeight } from './route.ts'
import { lerp, noise, smooth } from './util.ts'
import type { Vec3 } from './util.ts'

const UP: Vec3 = [0, 1, 0]
const OUT: Vec3 = [0, 0, 1]
const BLACK: Paint = { shade: 1, line: 0, cell: 3 }

const FOUNTAIN: [x: number, z: number] = [-105.6, -3.4]

/** The street climbs through the gate on to the causeway; away from the way itself the town stays level. */
function townHeight(x: number, off: number) {
  return lerp(walkwayHeight(x), walkwayHeight(Math.min(x, -74)), smooth(3.6, 6.2, Math.abs(off)))
}

/** Paving: setts cut in patches, close by the walls and in the gutters, and most of it left as bare paper. */
function paving(c: Carver) {
  const r = c.rand
  c.newThing()
  c.bend(0.35, () => {
    // side by side and cut at the same places, or the paper shows through the joints
    const strip = (x0: number, x1: number, o0: number, o1: number, nt: number) =>
      c.sheet((s, t) => {
        const x = lerp(x0, x1, s)
        const off = lerp(o1, o0, t)
        return [x, townHeight(x, off), pathZ(x) + off]
      }, Math.ceil((x1 - x0) / 1.6), nt, { hatch: 0, line: 0.8, same: true }, [x1 - x0, o1 - o0])
    const end = GATE_X + 1.6
    strip(-160, end, -3.5, 3.5, 4)
    strip(end, -62.4, -3.5, 3.5, 4)
    strip(-160, end, 3.5, 7, 3)
    strip(-160, end, -7, -3.5, 3)
    strip(-160, end, 7, 62, 14)
    strip(-160, end, -70, -7, 16)
  })
  const y = (x: number, off: number) => townHeight(x, off) + 0.005
  // gutters
  for (const side of [-1, 1])
    for (let x = -96; x < GATE_X - 5; x += 2.4) {
      const off = (q: number) => side * (halfWidth(q) + 0.75) + (noise(q * 0.6, side) - 0.5) * 0.3
      const at = (q: number, out: number): Vec3 => [q, y(q, off(q)), pathZ(q) + off(q) + side * out]
      c.stroke(at(x, 0), at(x + 2.3, 0), UP, 0.05, 0.04, { shy: 0 })
      c.stroke(at(x + 0.1, 0.24), at(x + 2.2, 0.24), UP, 0.035, 0.03, { shy: 0.4 })
    }
  // setts, in courses: like the scales of a fish up the street, and as whole stones in the square
  const course = 0.31
  const wide = 0.34
  /** One stone; `whole` ones have a near side too, for places that are looked at from every direction. */
  const sett = (x: number, off: number, whole: boolean) => {
    const a = 0.15 + r() * 0.02
    const px = x + (r() - 0.5) * 0.04
    const z = pathZ(x) + off
    const h = y(px, off)
    const shy = whole ? r() * 0.35 : 0.2 + r() * 0.6
    if (!whole) return c.stroke([px, h, z - a], [px, h, z + a], UP, 0.044, 0.03, { bow: [0.17 + r() * 0.05, 0, 0], shy })
    c.stroke([px, h, z - a], [px, h, z + a], UP, 0.034, 0.028, { bow: [0.13 + r() * 0.03, 0, 0], shy })
    c.stroke([px, h, z - a], [px, h, z + a], UP, 0.05, 0.034, { bow: [-0.11 - r() * 0.03, 0, 0], shy })
  }
  for (let i = 0; i * course < 65; i++) {
    const x = -127.6 + i * course
    const square = x < -97.6
    if (x > GATE_X + 3.4) break
    const [o0, o1] = square ? [-27, 7] : [-5.4, 5.4]
    for (let off = o0 + (i & 1) * wide * 0.5; off < o1; off += wide) {
      const patch = noise(x * 0.2 + 7, off * 0.27 + 40) * 0.72 + noise(x * 0.7, off * 0.7 + 9) * 0.28
      const near = square ? 0 : 0.13 * smooth(2.6, 0, Math.abs(Math.abs(off) - halfWidth(x) - 0.6))
      if (patch + near + (r() - 0.5) * 0.12 > 0.605) sett(x, off, square)
    }
  }
}

// ---------- the great church ----------

function lancet(c: Carver, x: number, y0: number, w: number, h: number, z: number) {
  arched(c, x, y0 - 0.12, w + 0.3, y0 + h * 0.8, h * 0.24 + 0.12, z + 0.03, { wash: 'taupe', line: 0.75, cell: 3 })
  for (const s of [-1, 1]) arched(c, x + s * w * 0.26, y0, w * 0.4, y0 + h * 0.78, h * 0.18, z + 0.055, BLACK)
}

function spireTower(c: Carver, x: number, z: number, h: number, wash: WashName) {
  const w = 5.6
  const hw = w / 2
  c.shift(x, 0, z, 0, () => {
    c.newThing()
    c.box(-hw, -2, -hw, hw, h, hw, { wash: 'taupe', shade: [0.03, 0.03, 0.26, 0.26], hatch: DIAGONAL }, 'ut')
    for (let s = 0; s < 4; s++)
      c.shift(0, 0, 0, (s * Math.PI) / 2, () => {
        ashlar(c, -hw, 1, hw, h - 7.4, hw + 0.01, 0.3, 0.72)
        lancet(c, 0, h - 6.2, 2.1, 5.0, hw)
        for (const y of [h * 0.34, h * 0.58]) for (const q of [-1.2, 1.2]) c.panel(q - 0.17, y, q + 0.17, y + 1.5, hw + 0.03, BLACK)
        c.box(-hw - 0.1, h * 0.52, hw - 0.1, hw + 0.1, h * 0.52 + 0.22, hw + 0.18, { wash: 'taupe', line: 0.8 }, 'b')
        for (const q of [-1, 1]) c.box(q * hw - 0.36, -2, hw - 0.3, q * hw + 0.36, h - 1.4, hw + 0.34, { wash: 'taupe', shade: 0.04, line: 0.9 }, 'b')
        // gallery
        c.box(-hw - 0.55, h, hw - 0.4, hw + 0.55, h + 0.3, hw + 0.55, { wash: 'taupe' }, 'b')
        c.panel(-hw - 0.5, h + 0.3, hw + 0.5, h + 1.3, hw + 0.5, { wash: 'taupe', line: 0.9 })
        for (let k = 0; k < 9; k++) arched(c, -hw - 0.1 + k * ((w + 0.2) / 8), h + 0.45, 0.36, h + 0.85, 0.24, hw + 0.53, BLACK)
      })
    // octagon
    const o = 2.25
    c.lathe([[o, h + 0.2], [o * 0.96, h + 6.2]], 8, { wash: 'paper', line: 0.95, shade: [0.04, 0.04, 0.26, 0.26], hatch: DIAGONAL })
    for (let k = 0; k < 8; k++) {
      const a = ((k + 0.5) / 8) * Math.PI * 2
      const q = o * 0.93
      c.shift(Math.sin(a) * q, 0, Math.cos(a) * q, a, () => {
        arched(c, 0, h + 1.5, 0.82, h + 4.4, 0.72, 0.04, BLACK)
        c.quad([-0.86, h + 6.0, 0.12], [0.86, h + 6.0, 0.12], [0, h + 7.9, 0.02], [0, h + 7.9, 0.02], { wash: 'taupe', line: 0.9 })
      })
      const b = (k / 8) * Math.PI * 2
      c.shift(Math.sin(b) * o * 1.02, 0, Math.cos(b) * o * 1.02, b, () => {
        c.lathe([[0.2, h + 0.2], [0.17, h + 6.3], [0.001, h + 8.5]], 5, { wash: 'taupe', line: 0.85, cell: 4 })
      })
    }
    // spire
    const base = h + 6.1
    const top = base + 12.5
    c.lathe([[o * 0.92, base], [o * 0.4, base + 6.2], [0.16, top]], 8, (k) => ({ wash, same: k > 0, hatch: 0, shade: 0.12 }))
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2
      for (let j = 0; j < 7; j++) {
        const t = j / 7
        const rad = t < 0.5 ? lerp(o * 0.92, o * 0.4, t * 2) : lerp(o * 0.4, 0.16, t * 2 - 1)
        const y = lerp(base, top, t)
        c.stroke([Math.sin(a) * rad, y, Math.cos(a) * rad], [Math.sin(a) * (rad + 0.34), y + 0.34, Math.cos(a) * (rad + 0.34)], [Math.cos(a), 0, -Math.sin(a)], 0.16, 0.06, { shy: 0.1 })
      }
    }
    for (const [yy, rr] of [[top + 0.1, 0.34], [top + 0.62, 0.52], [top + 1.25, 0.4]] as const) c.ball(0, yy, 0, rr, { shade: 1 }, 0.8, 0.2)
  })
}

function church(c: Carver, x: number, z: number, yaw: number) {
  c.at(x, 2, z, yaw, () => {
    const L = 21
    const D = 11
    const eave = 9.6
    const ridge = 20.5
    // choir and nave under one steep roof
    c.panel(-L, -2, 0, eave, 0, { wash: 'taupe', shade: [0.03, 0.03, 0.3, 0.3], hatch: DIAGONAL })
    c.quad([0, -2, 0], [0, -2, -D], [0, eave, -D], [0, eave, 0], { wash: 'taupe', shade: 0.06 })
    c.quad([-L, -2, -D], [-L, -2, 0], [-L, eave, 0], [-L, eave, -D], { wash: 'taupe', shade: 0.06 })
    for (let k = 0; k < 7; k++) lancet(c, -L + 2.1 + k * 2.75, 1.6, 1.25, 6.4, 0)
    for (let k = 0; k <= 7; k++) {
      const bx = -L + 0.7 + k * 2.75
      c.box(bx - 0.34, -2, 0, bx + 0.34, 7.2, 0.95, { wash: 'taupe', shade: 0.03 }, 'b')
      c.quad([bx - 0.38, 7.15, 1.02], [bx + 0.38, 7.15, 1.02], [bx + 0.38, 8.5, 0.02], [bx - 0.38, 8.5, 0.02], { wash: 'taupe', line: 0.9 })
    }
    const e = 0.7
    const a: Vec3 = [-L - e, eave - 0.3, e]
    const b: Vec3 = [e * 0.4, eave - 0.3, e]
    const t0: Vec3 = [-L + 4.4, ridge, -D / 2]
    const t1: Vec3 = [e * 0.4, ridge, -D / 2]
    const pitch = (ridge - eave) / (D / 2 + e)
    const n = 1 / Math.hypot(1, pitch)
    const slope: Paint = { wash: 'rust', flake: 1, hatch: 90, cell: 1.6 }
    c.quad(a, b, t1, t0, slope)
    c.quad([-L - e, eave - 0.3, -D - e], a, t0, t0, slope)
    c.quad([e * 0.4, eave - 0.3, -D - e], [-L - e, eave - 0.3, -D - e], t0, t1, slope)
    c.quad([0, eave, 0], [0, eave, -D], [0, ridge - 0.2, -D / 2], [0, ridge - 0.2, -D / 2], { wash: 'peach', shade: 0.05 })
    tiles(c, a, b, t1, t0, [0, n, pitch * n], 0.56, 0.5)
    c.quad([-L, eave - 0.34, -0.05], [0, eave - 0.34, -0.05], [e * 0.4, eave - 0.32, e], [-L - e, eave - 0.32, e], { shade: 0.97 })
    for (let k = 0; k < 4; k++)
      c.shift(-L + 5 + k * 4.1, eave + 3.4 + (k % 2) * 2.6, (-D / 2 - e) * ((3.4 + (k % 2) * 2.6) / (ridge - eave)) + e + 0.1, 0, () => {
        c.panel(-0.34, -0.2, 0.34, 0.5, 0, { wash: 'taupe', line: 0.8 })
        c.panel(-0.18, -0.05, 0.18, 0.36, 0.03, BLACK)
        c.quad([-0.46, 0.44, 0.12], [0.46, 0.44, 0.12], [0.3, 0.78, -0.4], [-0.3, 0.78, -0.4], { wash: 'rust', line: 0.8 })
      })
    spireTower(c, -3.6, -D - 1.6, 21, 'taupe')
    spireTower(c, 6.4, -2.6, 21, 'blue')
  })
}

// ---------- market square ----------

function fountain(c: Carver, x: number, z: number) {
  c.at(x, walkwayHeight(x), z, 0.2, () => {
    c.lathe([[2.35, -0.2], [2.35, 0.16], [2.0, 0.17]], 8, { line: 0.9 })
    c.lathe([[1.92, 0.1], [1.86, 0.92], [1.62, 0.95], [1.6, 0.6]], 8, (k) => ({ line: 0.95, shade: k === 2 ? 0.5 : 0.04, wash: 'paper' }))
    c.lathe([[1.62, 0.72], [0.001, 0.72]], 8, { wash: 'blue', line: 0.8 })
    for (let k = 0; k < 8; k++) {
      const a = ((k + 0.5) / 8) * Math.PI * 2
      c.shift(Math.sin(a) * 1.76, 0, Math.cos(a) * 1.76, a, () => {
        c.panel(-0.44, 0.24, 0.44, 0.78, 0.02, { wash: k % 2 ? 'salmon' : 'peach', line: 0.6, cell: 3 })
        c.stroke([-0.3, 0.34, 0.03], [0.3, 0.68, 0.03], OUT, 0.03)
        c.stroke([-0.3, 0.68, 0.03], [0.3, 0.34, 0.03], OUT, 0.03)
      })
    }
    c.lathe([[0.42, 0.6], [0.34, 0.9], [0.22, 1.1], [0.2, 2.6], [0.34, 2.75], [0.36, 3.0], [0.24, 3.05]], 10, (k) => ({ line: 0.9, shade: k === 3 ? 0.12 : 0.05 }))
    // a little man-at-arms with a banner on top
    c.newThing()
    for (const s of [-1, 1]) c.shift(s * 0.085, 0, 0, 0, () => c.lathe([[0.07, 3.05], [0.085, 3.5]], 6, { wash: 'salmon', line: 0.8 }))
    c.lathe([[0.2, 3.4], [0.17, 3.72], [0.23, 4.0], [0.08, 4.12]], 9, (k) => ({ wash: 'blue', same: k > 0, line: 0.85 }))
    c.ball(0, 4.27, 0, 0.14, { line: 0.8 }, 1.1, 0.05)
    c.lathe([[0.18, 4.32], [0.12, 4.46], [0.001, 4.5]], 9, { shade: 1 })
    c.stroke([0.3, 3.1, 0], [0.34, 5.1, 0], OUT, 0.05)
    c.quad([0.36, 4.55, 0], [0.95, 4.42, 0.05], [0.95, 4.86, 0.05], [0.36, 5.02, 0], { wash: 'lead', line: 0.8 })
    c.quad([0.95, 4.42, 0.04], [0.36, 4.55, -0.01], [0.36, 5.02, -0.01], [0.95, 4.86, 0.04], { wash: 'lead', line: 0.8 })
    // four spouts
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + 0.4
      const [sx, sz] = [Math.sin(a), Math.cos(a)]
      c.stroke([sx * 0.2, 2.1, sz * 0.2], [sx * 0.62, 2.0, sz * 0.62], [sz, 0.2, -sx], 0.09, 0.07, { shy: 0 })
      for (const o of [-0.03, 0.04]) c.stroke([sx * 0.62, 1.98, sz * 0.62], [sx * (1.12 + o), 0.74, sz * (1.12 + o)], [sz, 0, -sx], 0.028, 0.02, { bow: [sx * 0.2, 0.22, sz * 0.2], shy: 0.4 })
    }
  })
}

function stall(c: Carver, x: number, z: number, yaw: number, cloth: WashName, goods: WashName) {
  const r = c.rand
  c.at(x, walkwayHeight(x), z, yaw, () => {
    const w = 1.6
    c.box(-w, 0.72, -0.55, w, 0.82, 0.55, { wash: 'wood', line: 0.85 }, '')
    c.quad([-w, 0.1, 0.5], [w, 0.1, 0.5], [w, 0.72, 0.52], [-w, 0.72, 0.52], { wash: cloth, line: 0.8, shade: [0.35, 0.35, 0.1, 0.1], hatch: 90 })
    c.quad([w, 0.1, -0.5], [-w, 0.1, -0.5], [-w, 0.72, -0.52], [w, 0.72, -0.52], { wash: cloth, line: 0.8 })
    for (let k = 0; k < 9; k++) c.stroke([-w + 0.2 + k * 0.36, 0.7, 0.53], [-w + 0.16 + k * 0.36 + r() * 0.1, 0.18 + r() * 0.2, 0.52], OUT, 0.035, 0.015)
    for (const px of [-w + 0.08, w - 0.08]) {
      c.lathe([[0.05, 0], [0.045, 2.3]], 5, { wash: 'wood', line: 0.8, cell: 4 })
      c.box(px - 0.05, 0, 0.42, px + 0.05, 2.15, 0.52, { wash: 'wood', line: 0.75, cell: 3 }, 'ub')
      c.box(px - 0.05, 0, -0.52, px + 0.05, 2.55, -0.42, { wash: 'wood', line: 0.75, cell: 3 }, 'ub')
    }
    // striped awning with a scalloped edge
    const stripes = 8
    for (let k = 0; k < stripes; k++) {
      const x0 = lerp(-w - 0.25, w + 0.25, k / stripes)
      const x1 = lerp(-w - 0.25, w + 0.25, (k + 1) / stripes)
      const wash: WashName = k % 2 ? 'paper' : cloth
      c.quad([x0, 2.02, 0.95], [x1, 2.02, 0.95], [x1, 2.66, -0.65], [x0, 2.66, -0.65], { wash, line: 0.7, cell: 1 })
      c.quad([x1, 2.0, 0.93], [x0, 2.0, 0.93], [x0, 2.64, -0.63], [x1, 2.64, -0.63], { wash, line: 0.4, shade: 0.5, cell: 1 })
      c.sheet((s, t) => [lerp(x0, x1, s), 2.03 - (1 - t) * (0.16 + 0.14 * Math.sqrt(Math.max(0, 1 - (s * 2 - 1) ** 2))), 0.96], 6, 1, { wash, line: 0.8 })
    }
    for (let k = 0; k < 4; k++) {
      const bx = -1.15 + k * 0.76
      c.shift(bx, 0.82, 0.05, 0, () => {
        c.lathe([[0.22, 0], [0.3, 0.2]], 10, { wash: 'straw', line: 0.8 })
        for (let q = 0; q < 6; q++) c.ball((r() - 0.5) * 0.34, 0.22 + r() * 0.1, (r() - 0.5) * 0.3, 0.1, { wash: k % 2 ? goods : 'green', line: 0.6 }, 1, 0.05)
        for (let q = 0; q < 8; q++) c.stroke([-0.24 + q * 0.065, 0.03, 0.26], [-0.26 + q * 0.07, 0.17, 0.3], [0, -0.2, 1], 0.02)
      })
    }
  })
}

function barrel(c: Carver, x: number, z: number, y: number, s = 1) {
  c.at(x, y, z, x * 3, () => {
    c.lathe([[0.3 * s, 0], [0.38 * s, 0.45 * s], [0.3 * s, 0.92 * s]], 12, (k) => ({ wash: 'wood', same: k > 0, line: 0.95, shade: k ? 0.05 : 0.22, hatch: 90 }))
    c.lathe([[0.3 * s, 0.9 * s], [0.001, 0.9 * s]], 12, { wash: 'wood', shade: 0.2, line: 0.8 })
    for (const [y0, rad] of [[0.16, 0.335], [0.3, 0.365], [0.62, 0.365], [0.76, 0.335]] as const)
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2
        const b = ((k + 1) / 8) * Math.PI * 2
        const m = (a + b) / 2
        const q = rad * s * 1.01
        const sag = q * (1 - Math.cos((b - a) / 2))
        c.stroke([Math.sin(a) * q, y0 * s, Math.cos(a) * q], [Math.sin(b) * q, y0 * s, Math.cos(b) * q], [Math.sin(m), 0, Math.cos(m)], 0.036, 0.036, { bow: [Math.sin(m) * sag, 0, Math.cos(m) * sag], shy: 0.3 })
      }
  })
}

// ---------- the plan of the town ----------

export function buildCity(c: Carver): Vec3[] {
  const r = c.rand
  const smoke: Vec3[] = []
  const put = (spec: HouseSpec) => smoke.push(...burgher(c, spec))
  paving(c)

  /** A row of fronts from x0 to x1, facing the street from the given side. */
  const row = (x0: number, widths: number[], side: 1 | -1, front: (x: number) => number, extra: Array<Partial<HouseSpec>> = []) => {
    let x = x0
    widths.forEach((w, i) => {
      const at = x + w / 2
      put({ x: at, y: walkwayHeight(Math.min(at, -75)), z: front(at), yaw: side > 0 ? Math.PI : 0, w: w - 0.14, d: 8.5 + r() * 2, ...extra[i] })
      x += w
    })
  }

  // south side, market square and street
  row(-131, [7.8, 7.4, 8], 1, () => 15.5, [
    { roof: 'gable', storeys: 3, wall: 'peach', tile: 'rust', framed: true, ends: 'r' },
    { roof: 'eaves', storeys: 3, wall: 'paper', tile: 'salmon', framed: false, shop: true },
    { roof: 'gable', storeys: 3, wall: 'blue', tile: 'rust', framed: false },
  ])
  row(-107.8, [7.2, 7.6], 1, () => 13.9, [
    { roof: 'gable', storeys: 3, wall: 'paper', tile: 'rust', framed: true, shop: true, ends: 'r' },
    { roof: 'eaves', storeys: 2, wall: 'salmon', tile: 'taupe', framed: true },
  ])
  row(-93, [6.6, 7.0, 6.6], 1, (x) => pathZ(x) + 6.7, [
    { roof: 'gable', storeys: 3, wall: 'taupe', tile: 'rust', framed: false, shop: true, ends: 'r' },
    { roof: 'gable', storeys: 3, wall: 'paper', tile: 'salmon', framed: true },
    { roof: 'gable', storeys: 2, wall: 'peach', tile: 'rust', framed: true, shop: true },
  ])

  // north side of the street
  row(-96.4, [7.6, 7.2, 8], -1, (x) => pathZ(x) - 6.9, [
    // low, so that whoever starts in the square sees the whole sun over it
    { roof: 'gable', storeys: 2, wall: 'paper', tile: 'salmon', framed: true, shop: true, ends: 'l' },
    { roof: 'eaves', storeys: 2, wall: 'blue', tile: 'salmon', framed: true, shop: false },
    { roof: 'gable', storeys: 3, wall: 'salmon', tile: 'rust', framed: false, shop: true },
  ])

  // west side of the square, facing east
  for (const [z, w, spec] of [
    [9.6, 7.6, { roof: 'gable', storeys: 3, wall: 'paper', tile: 'salmon', framed: true }],
    [1.9, 7.4, { roof: 'eaves', storeys: 3, wall: 'peach', tile: 'rust', framed: false, shop: true }],
    [-5.8, 7.6, { roof: 'gable', storeys: 2, wall: 'taupe', tile: 'rust', framed: true }],
    [-13.6, 7.6, { roof: 'gable', storeys: 3, wall: 'paper', tile: 'blue', framed: false }],
    [-21.4, 7.6, { roof: 'eaves', storeys: 3, wall: 'salmon', tile: 'rust', framed: false }],
  ] as Array<[number, number, Partial<HouseSpec>]>) put({ x: -129.6, y: walkwayHeight(-129), z, yaw: Math.PI / 2, w: w - 0.14, d: 9, ...spec })

  // north side of the square, kept low so the sun clears the roofs
  row(-126.5, [7.4, 7.0, 7.6, 7.2], -1, () => -20.5, [
    { roof: 'eaves', storeys: 2, wall: 'peach', tile: 'rust', framed: true },
    { roof: 'gable', storeys: 2, wall: 'paper', tile: 'salmon', framed: false, shop: true },
    { roof: 'eaves', storeys: 2, wall: 'blue', tile: 'rust', framed: false },
    { roof: 'gable', storeys: 2, wall: 'paper', tile: 'rust', framed: true },
  ])
  put({ x: -96.6, y: walkwayHeight(-96), z: -16, yaw: -Math.PI / 2, w: 7.4, d: 9, roof: 'gable', storeys: 2, wall: 'taupe', tile: 'salmon', framed: true, ends: 'r' })

  church(c, -98.5, -36, 0.1)

  // roofs behind roofs, plain slots for windows
  const lots: Array<[number, number, number, number]> = [
    [-127, -34, 5, 0], [-119, -35, 6, 0], [-125, -46, 6, 1.57], [-86, -21, 6.4, 0], [-79, -20, 6.8, 0], [-74, -19, 6, 0], [-84, -31, 6.6, 1.57], [-75.5, -30, 6.4, 0],
    [-74, -41, 6.8, 0], [-82, -44, 6.2, 1.57], [-88.5, -50, 6.8, 0], [-77, -53, 6.8, 0], [-110, -58, 7, 0], [-119, -56, 6.6, 0], [-128, -58, 7, 1.57], [-99, -59, 6.6, 0],
    [-124, 33, 7, 3.14], [-115, 32, 6.6, 3.14], [-107, 31, 7, 1.57], [-98, 30, 6.8, 3.14], [-89, 28, 6.6, 3.14], [-81, 27, 6.8, 3.14], [-74, 25.5, 6.2, 3.14], [-120, 45, 7, 3.14],
    [-109, 44, 7, 1.57], [-98, 43, 7, 3.14], [-87, 41, 7, 3.14], [-77, 40, 6.6, 1.57], [-142, 6, 7, 1.57], [-143, -6, 7, 1.57], [-142, 18, 7, 1.57], [-143, -19, 7, 1.57], [-141, -31, 7, 1.57], [-134, -41, 7, 0], [-136, 29, 7, 1.57],
  ]
  for (const [x, z, w, yaw] of lots) put({ x, y: 2, z, yaw: yaw + (r() - 0.5) * 0.12, w, d: 7 + r() * 2.5, fine: false, storeys: 2 + Math.floor(r() * 1.6), jetty: 0.1 })

  // the castle on its rock, over the roofs to the north
  roundTower(c, { x: -84, y: landHeight(-84, -78), z: -78, radius: 3.6, h: 15, wash: 'paper', tile: 'rust', fine: false })
  put({ x: -97, y: landHeight(-97, -80), z: -76, yaw: 0.06, w: 17, d: 9, fine: false, storeys: 3, roof: 'eaves', wall: 'peach', tile: 'rust' })
  put({ x: -110, y: landHeight(-110, -80), z: -77, yaw: -0.05, w: 8, d: 8, fine: false, storeys: 3, roof: 'gable', wall: 'paper', tile: 'salmon' })

  fountain(c, ...FOUNTAIN)
  stall(c, -116.5, -5.6, 0.35, 'salmon', 'lead')
  stall(c, -111.8, -11.6, 0.1, 'blue', 'peach')
  stall(c, -101.6, -11.4, -0.5, 'ochre', 'salmon')
  for (const [x, z, s] of [[-119.6, -4.2, 1], [-118.9, -3.6, 0.8], [-97.6, -2.0, 1.05], [-98.4, -2.7, 0.85], [-90.1, -2.5, 0.95], [-77.9, 10.9, 1], [-78.7, 11.2, 0.8], [-107.5, 12.9, 1]] as const) barrel(c, x, z, walkwayHeight(x), s)
  return smoke
}

// ---------- the hamlet at the other end ----------

function chapel(c: Carver, x: number, z: number, yaw: number) {
  c.at(x, landHeight(x, z), z, yaw, () => {
    const [hw, d, eave, ridge] = [3.4, 12, 5, 11.4]
    const wall: Paint = { wash: 'paper', shade: [0.03, 0.03, 0.28, 0.28], hatch: DIAGONAL, flat: true }
    for (const s of [1, -1]) {
      c.shift(0, 0, -d / 2, (s * Math.PI) / 2, () => {
        c.panel(-d / 2, -1.5, d / 2, eave, hw, wall)
        for (let k = 0; k < 4; k++) lancet(c, -d / 2 + 1.7 + k * 2.9, 1.2, 0.9, 3, hw)
        c.quad([-d / 2 - 0.3, eave - 0.3, hw + 0.5], [d / 2 + 0.3, eave - 0.3, hw + 0.5], [d / 2 + 0.3, ridge, 0], [-d / 2 - 0.3, ridge, 0], { wash: 'rust', flake: 0.8, hatch: 90 })
        const k = 1 / Math.hypot(1, 1.7)
        tiles(c, [-d / 2 - 0.3, eave - 0.3, hw + 0.5], [d / 2 + 0.3, eave - 0.3, hw + 0.5], [d / 2 + 0.3, ridge, 0], [-d / 2 - 0.3, ridge, 0], [0, k, 1.7 * k], 0.55, 0.46)
      })
      c.shift(0, 0, s > 0 ? 0 : -d, s > 0 ? 0 : Math.PI, () => {
        c.panel(-hw, -1.5, hw, eave, 0, wall)
        c.quad([-hw, eave, 0], [hw, eave, 0], [0, ridge - 0.3, 0], [0, ridge - 0.3, 0], wall)
      })
    }
    // tower with a saddle roof
    c.shift(0, 0, 2.2, 0, () => {
      c.newThing()
      const t = 1.9
      c.box(-t, -1.5, -t, t, 12.2, t, { ...wall, cell: 1.5 }, 'ut')
      for (let s = 0; s < 4; s++)
        c.shift(0, 0, 0, (s * Math.PI) / 2, () => {
          ashlar(c, -t, 0, t, 8, t + 0.01, 0.3, 0.6)
          lancet(c, 0, 9.4, 1.1, 2, t)
          c.quad([-t - 0.35, 12, t + 0.35], [t + 0.35, 12, t + 0.35], [0.04, 20, 0.02], [-0.04, 20, 0.02], { wash: 'slate', shade: 0.12, hatch: 90, cell: 1.6 })
        })
      arched(c, 0, -0.2, 1.3, 1.7, 0.6, t + 0.05, { wash: 'wood', shade: 0.3, cell: 3 })
      c.ball(0, 20.1, 0, 0.26, { shade: 1 }, 1, 0.1)
      c.lathe([[0.04, 20.2], [0.04, 21.6]], 5, { shade: 1 })
      c.panel(-0.36, 21.0, 0.36, 21.1, 0.03, BLACK)
    })
  })
}

export function buildHamlet(c: Carver): Vec3[] {
  const smoke: Vec3[] = []
  const plots: Array<[x: number, off: number, yaw: number, spec: Partial<HouseSpec>]> = [
    [103, -14.2, 0.14, { roof: 'eaves', wall: 'paper', tile: 'straw', framed: true }],
    [112.4, -16.4, -0.08, { roof: 'gable', wall: 'peach', tile: 'rust', framed: true }],
    [122, -15.6, -0.26, { roof: 'eaves', wall: 'paper', tile: 'salmon', framed: true }],
    [132, -12.4, -0.6, { roof: 'gable', wall: 'taupe', tile: 'rust', framed: true }],
    [142, -7.6, -1.2, { roof: 'gable', wall: 'blue', tile: 'salmon', framed: false }],
    [142.5, 11.2, -1.9, { roof: 'eaves', wall: 'paper', tile: 'rust', framed: true }],
    [102, 15, Math.PI - 0.12, { roof: 'gable', wall: 'paper', tile: 'rust', framed: true }],
    [111.6, 17, Math.PI + 0.1, { roof: 'eaves', wall: 'blue', tile: 'straw', framed: true }],
    [121.4, 16.8, Math.PI + 0.26, { roof: 'gable', wall: 'paper', tile: 'salmon', framed: true }],
    [131.6, 14.2, Math.PI + 0.6, { roof: 'eaves', wall: 'peach', tile: 'rust', framed: true }],
  ]
  for (const [x, off, yaw, spec] of plots) {
    const z = pathZ(x) + off
    smoke.push(...burgher(c, { x, y: landHeight(x, z) + 0.05, z, yaw, w: 6.2 + c.rand() * 1.2, d: 6.8, storeys: 2, shop: false, jetty: 0.16, ends: 'lr', ...spec }))
  }
  chapel(c, 92.5, 27, Math.PI + 0.35)
  return smoke
}

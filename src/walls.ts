// The fortifications: gatehouse, city wall, round towers, and the causeway over the ditch.
import type { Carver, Paint } from './carve.ts'
import type { WashName } from './press.ts'
import { DIAGONAL, ashlar, tiles, window_ } from './town.ts'
import { ribbon } from './land.ts'
import { CAUSEWAY, GATE_X, halfWidth, landHeight, pathZ, walkwayHeight } from './route.ts'
import { lerp } from './util.ts'
import type { Vec3 } from './util.ts'

const OUT: Vec3 = [0, 0, 1]
const UP: Vec3 = [0, 1, 0]
const BLACK: Paint = { shade: 1, line: 0, cell: 3 }

/** A pennant on a pole, like the black ones all over the print's skyline. */
export function pennant(c: Carver, x: number, y: number, z: number, h: number, wash: WashName | 'black' = 'black', yaw = 0.3, big = 1) {
  c.shift(x, y, z, yaw, () => {
    c.lathe([[0.06 * big, 0], [0.045 * big, h]], 5, { wash: 'wood', line: 0.75, shade: 0, hatch: 90, cell: 9 })
    c.lathe([[0.001, h], [0.11 * big, h + 0.1], [0.001, h + 0.2 * big]], 6, { shade: 1, cell: 9 })
    const long = 1.5 * big
    const wave = (s: number) => Math.sin(s * 5.2) * 0.13 * big
    const paint: Paint = wash === 'black' ? { shade: 1, cell: 9 } : { wash, line: 0.8, cell: 9 }
    for (const f of [1, -1])
      c.sheet(
        (s, t) => {
          const q = f > 0 ? s : 1 - s
          const half = 0.36 * big * (1 - q * 0.86)
          return [0.05 + q * long, h - 0.42 * big + (t * 2 - 1) * half - q * 0.12, wave(q) + 0.012 * f]
        },
        8,
        2,
        paint,
      )
  })
}

/** A wall with an arched way through it, facing +z. */
function archedWall(c: Carver, hw: number, y0: number, y1: number, ah: number, spring: number, rise: number, z: number, paint: Paint) {
  const dark = paint.shade as [number, number, number, number]
  const at = (y: number) => lerp(dark[0], dark[3], (y - y0) / (y1 - y0))
  const piece = (x0: number, x1: number, foot: (x: number) => number, head: number, ns: number, nt: number, same = true) =>
    c.sheet(
      (s, t) => {
        const x = lerp(x0, x1, s)
        return [x, lerp(foot(x), head, t), z]
      },
      ns,
      nt,
      { ...paint, flat: true, same, shade: [at(foot(x0)), at(foot(x1)), at(head), at(head)] },
    )
  // cut so that the pieces share every corner along their joints
  piece(-ah, ah, (x) => spring + rise * Math.sqrt(Math.max(0, 1 - (x / ah) ** 2)), y1, 16, 6, false)
  for (const [x0, x1] of [[-hw, -ah], [ah, hw]]) {
    piece(x0, x1, () => y0, spring, 3, 5)
    piece(x0, x1, () => spring, y1, 3, 6)
  }
}

export function buildGatehouse(c: Carver) {
  const depth = 9
  const hw = 6
  const ah = 3.35
  const top = 15.5
  const z0 = pathZ(GATE_X)
  c.at(GATE_X - depth / 2, 0, z0, -Math.PI / 2, () => {
    const face = (spring: number, base: number) => {
      const rise = 3.0
      archedWall(c, hw, base - 1.5, top, ah, spring, rise, 0, { shade: [0.02, 0.02, 0.3, 0.3], hatch: DIAGONAL, wash: 'paper' })
      // the stones round the arch
      const n = 17
      for (let k = 0; k <= n; k++) {
        const a = (k / n) * Math.PI
        const p = (q: number): Vec3 => [Math.cos(a) * (ah + q), spring + Math.sin(a) * (rise + q), 0.01]
        c.stroke(p(0.02), p(0.62 + (k % 2) * 0.12), OUT, 0.055, 0.04, { shy: 0.1 })
      }
      c.stroke([-ah - 0.66, spring, 0.01], [0, spring + rise + 0.66, 0.01], OUT, 0.045, 0.045, { bow: [-(ah + 0.66) * 0.207, (rise + 0.66) * 0.207, 0], shy: 0 })
      c.stroke([ah + 0.66, spring, 0.01], [0, spring + rise + 0.66, 0.01], OUT, 0.045, 0.045, { bow: [(ah + 0.66) * 0.207, (rise + 0.66) * 0.207, 0], shy: 0 })
      ashlar(c, -hw, base, -ah - 0.7, 8.6, 0.01, 0.8, 0.7)
      ashlar(c, ah + 0.7, base, hw, 8.6, 0.01, 0.8, 0.7)
      c.box(-hw - 0.14, 9.95, -0.1, hw + 0.14, 10.2, 0.2, { line: 0.9 }, 'b')
      c.box(-hw - 0.14, 12.85, -0.1, hw + 0.14, 13.05, 0.16, { line: 0.8 }, 'b')
      for (const x of [-4.1, -1.4, 1.4, 4.1]) window_(c, x, 10.75, 0, { w: 0.86, h: 1.4 })
      for (let k = 0; k < 7; k++) window_(c, -4.8 + k * 1.6, 13.55, 0, { fine: false, w: 0.42, h: 0.9 })
      // the city's two shields
      for (const s of [-1, 1]) {
        c.shift(s * 0.92, 9.12, 0.07, 0, () => {
          const shield = (w: number, h: number, zed: number, paint: Paint) =>
            c.sheet((a, t) => {
              const u = a * 2 - 1
              const v = 1 - t
              const width = w * (v < 0.45 ? 1 : Math.sqrt(Math.max(0, 1 - ((v - 0.45) / 0.55) ** 2)))
              return [u * width, -v * h + h * 0.32, zed]
            }, 6, 8, paint)
          shield(0.66, 1.3, 0.02, { wash: 'paper', line: 1.1 })
          if (s < 0) {
            c.quad([0.02, -0.8, 0.05], [0.38, -0.5, 0.05], [0.57, 0.34, 0.05], [0.02, 0.34, 0.05], { wash: 'lead', line: 0.6 })
            c.quad([-0.46, -0.38, 0.05], [-0.08, -0.6, 0.05], [-0.1, 0.28, 0.05], [-0.48, 0.16, 0.05], { ...BLACK })
          } else for (let k = 0; k < 3; k++) c.quad([-0.54 + k * 0.03, -0.42 + k * 0.28, 0.05], [0.4 + k * 0.06, -0.62 + k * 0.3, 0.05], [0.46 + k * 0.05, -0.49 + k * 0.3, 0.05], [-0.56, -0.28 + k * 0.28, 0.05], { wash: 'lead', line: 0.5 })
        })
      }
    }
    const west = walkwayHeight(GATE_X - depth / 2)
    const east = walkwayHeight(GATE_X + depth / 2)
    face(west + 2.9, west)
    c.shift(0, 0, -depth, Math.PI, () => face(east + 2.2, east))

    // the way through, dark, its courses running with the road
    const w0 = west + 2.9
    const w1 = east + 2.2
    const inner: Paint = { shade: [0.34, 0.62, 0.72, 0.5], hatch: 0 }
    c.quad([-ah, west - 1, 0], [-ah, east - 1, -depth], [-ah, w1, -depth], [-ah, w0, 0], inner)
    c.quad([ah, east - 1, -depth], [ah, west - 1, 0], [ah, w0, 0], [ah, w1, -depth], { ...inner, shade: [0.62, 0.34, 0.5, 0.72] })
    c.sheet(
      (s, t) => {
        const a = s * Math.PI
        return [Math.cos(a) * ah, lerp(w0, w1, t) + Math.sin(a) * 3, -t * depth]
      },
      16,
      6,
      { shade: [0.62, 0.62, 0.8, 0.8], hatch: 90 },
      [10, depth],
    )
    // sides
    for (const s of [-1, 1]) {
      const a: Vec3 = [s * hw, 0, s > 0 ? 0 : -depth]
      const b: Vec3 = [s * hw, 0, s > 0 ? -depth : 0]
      c.quad(a, b, [b[0], top, b[2]], [a[0], top, a[2]], { shade: 0.1, hatch: 40 })
    }

    // roof
    const e = 0.7
    const y = top - 0.25
    const ridge = top + 7.6
    const rx = 2.6
    const m = -depth / 2
    const fl: Vec3 = [-hw - e, y, e]
    const fr: Vec3 = [hw + e, y, e]
    const bl: Vec3 = [-hw - e, y, -depth - e]
    const br: Vec3 = [hw + e, y, -depth - e]
    const t0: Vec3 = [-rx, ridge, m]
    const t1: Vec3 = [rx, ridge, m]
    const slope: Paint = { wash: 'rust', flake: 0.9, hatch: 90 }
    const pitch = (ridge - y) / (depth / 2 + e)
    const k = 1 / Math.hypot(1, pitch)
    c.quad(fl, fr, t1, t0, slope)
    c.quad(br, bl, t0, t1, slope)
    c.quad(fr, br, t1, t1, slope)
    c.quad(bl, fl, t0, t0, slope)
    tiles(c, fl, fr, t1, t0, [0, k, pitch * k], 0.6, 0.46)
    tiles(c, br, bl, t0, t1, [0, k, -pitch * k], 0.6, 0.46)
    c.quad([-hw - e, y - 0.04, -0.05], [hw + e, y - 0.04, -0.05], fr, fl, { shade: 0.97 })
    c.quad([hw + e, y - 0.04, -depth + 0.05], [-hw - e, y - 0.04, -depth + 0.05], bl, br, { shade: 0.97 })
    for (const s of [-1, 1]) {
      c.lathe([[0.001, ridge - 0.1], [0.24, ridge + 0.15], [0.001, ridge + 0.45]], 8, { shade: 1 })
      pennant(c, s * rx, ridge, m, 2.6, 'black', 0.25, 1.15)
    }
  })
}

interface TowerSpec {
  x: number
  y: number
  z: number
  radius: number
  h: number
  wash?: WashName
  tile?: WashName
  fine?: boolean
  flag?: boolean
}

/** Glaser's round tower: ashlar shaft, overhanging roof, a little lantern, a black pennant. */
export function roundTower(c: Carver, { x, y, z, radius, h, wash = 'peach', tile = 'rust', fine = true, flag = true }: TowerSpec) {
  const r = c.rand
  const sides = fine ? 22 : 14
  c.at(x, y, z, r() * 6, () => {
    c.lathe([[radius * 1.06, -3], [radius, h * 0.5], [radius * 0.98, h]], sides, (k) => ({ wash, same: k > 0, shade: k === 0 ? 0.04 : [0.04, 0.04, 0.34, 0.34] }))
    c.lathe([[radius * 0.98, h - 0.1], [radius * 1.16, h + 0.35], [radius * 1.16, h + 1.35]], sides, (k) => ({ shade: k === 0 ? 0.55 : 0.05, line: 0.9 }))
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * Math.PI * 2
      c.shift(Math.sin(a) * radius * 1.16, h + 0.55, Math.cos(a) * radius * 1.16, a, () => c.panel(-0.16, 0, 0.16, 0.6, 0.03, BLACK))
    }
    const cone = h + 1.25
    const tall = radius * 1.05
    c.lathe([[radius * 1.44, cone - 0.12], [radius * 0.52, cone + tall]], sides, { wash: tile, flake: tile === 'rust' ? 0.9 : 0, hatch: 90, shade: 0.03 })
    c.lathe([[radius * 1.44, cone - 0.14], [radius * 1.1, cone - 0.1]].reverse() as Array<[number, number]>, sides, { shade: 0.98 })
    c.lathe([[radius * 0.44, cone + tall - 0.1], [radius * 0.44, cone + tall + 0.9]], 12, { line: 0.9 })
    for (let k = 0; k < 7; k++) {
      const a = (k / 7) * Math.PI * 2
      c.shift(Math.sin(a) * radius * 0.44, cone + tall + 0.12, Math.cos(a) * radius * 0.44, a, () => c.panel(-0.11, 0, 0.11, 0.55, 0.03, BLACK))
    }
    c.lathe([[radius * 0.72, cone + tall + 0.8], [radius * 0.12, cone + tall + 1.0 + radius * 0.85], [0.02, cone + tall + 1.5 + radius * 0.95]], 12, () => ({ wash: tile === 'rust' ? 'blue' : tile, hatch: 90, shade: 0.12 }))
    if (flag) pennant(c, 0, cone + tall + 1.3 + radius * 0.9, 0, 1.9, 'black', 0.2, 1.2)
    // tiles on the cone
    const rows = Math.round(tall * 2.2)
    for (let j = 0; j < rows; j++) {
      const t = (j + 0.4) / rows
      const rad = lerp(radius * 1.44, radius * 0.52, t)
      const yy = lerp(cone - 0.12, cone + tall, t)
      const n = Math.round(rad * 14)
      for (let i = 0; i < n; i++) {
        if (r() < 0.45) continue
        const a = ((i + (j % 2) * 0.5) / n) * Math.PI * 2
        const b = a + (0.8 / n) * Math.PI * 2
        c.stroke([Math.sin(a) * rad, yy, Math.cos(a) * rad], [Math.sin(b) * rad, yy, Math.cos(b) * rad], [Math.sin(a), 0.9, Math.cos(a)], 0.045, 0.03, { bow: [Math.sin(a) * 0.09, -0.1, Math.cos(a) * 0.09], shy: 0.2 + r() * 0.7 })
      }
    }
    // ashlar, every block of it
    const course = fine ? 0.74 : 1.1
    const top = Math.floor(h / course)
    for (let j = -2; j < top; j++) {
      const yy = j * course
      const rad = lerp(radius * 1.06, radius * 0.98, Math.max(0, yy) / h) + 0.012
      const n = Math.round((Math.PI * 2 * rad) / (course * 1.75))
      for (let i = 0; i < n; i++) {
        const a = ((i + (j & 1) * 0.5) / n) * Math.PI * 2
        const b = a + (0.97 / n) * Math.PI * 2
        const m = (a + b) / 2
        const nrm: Vec3 = [Math.sin(m), 0, Math.cos(m)]
        const sag = rad * (1 - Math.cos((b - a) / 2))
        if (r() < 0.9) c.stroke([Math.sin(a) * rad, yy, Math.cos(a) * rad], [Math.sin(b) * rad, yy, Math.cos(b) * rad], nrm, 0.055, 0.045, { bow: [nrm[0] * sag, 0, nrm[2] * sag], shy: r() * 0.5 })
        if (r() < 0.85) c.stroke([Math.sin(a) * rad, yy + 0.03, Math.cos(a) * rad], [Math.sin(a) * rad, yy + course * 0.95, Math.cos(a) * rad], [Math.sin(a), 0, Math.cos(a)], 0.05, 0.04, { shy: r() * 0.6 })
      }
    }
    for (const [a, yy] of [[0.4, h * 0.62], [2.5, h * 0.62], [4.4, h * 0.7], [1.3, h * 0.36], [3.6, h * 0.36]] as const)
      c.shift(Math.sin(a) * radius * 1.01, yy, Math.cos(a) * radius * 1.01, a, () => {
        c.panel(-0.2, -0.08, 0.2, 1.1, 0.05, { line: 0.7 })
        c.panel(-0.1, 0, 0.1, 1.0, 0.075, BLACK)
      })
  })
}

/** A run of city wall with its roofed walk on top. The outside is to the right going from 0 to 1. */
function cityWall(c: Carver, x0: number, z0: number, x1: number, z1: number, ground: number, h: number) {
  const r = c.rand
  const len = Math.hypot(x1 - x0, z1 - z0)
  c.at(x0, ground, z0, Math.atan2(-(z1 - z0), x1 - x0), () => {
    c.panel(0, -3, len, h, 0, { shade: [0.02, 0.02, 0.3, 0.3], hatch: DIAGONAL, cell: 1.8 })
    c.quad([len, -3, -1.3], [0, -3, -1.3], [0, h, -1.3], [len, h, -1.3], { shade: [0.02, 0.02, 0.32, 0.32], hatch: DIAGONAL, cell: 1.8 })
    c.shift(0, 0, -1.3, Math.PI, () => ashlar(c, -len, 0, 0, h - 1.8, 0.01, 0.34, 0.66))
    ashlar(c, 0, -0.4, len, h - 1.6, 0.01, 0.34, 0.66)
    for (let x = 1.2; x < len; x += 2.3) {
      c.panel(x - 0.2, h - 1.25, x + 0.2, h - 0.7, 0.03, BLACK)
      c.shift(x, 0, -1.3, Math.PI, () => c.panel(-0.45, h - 1.5, 0.45, h - 0.5, 0.03, BLACK))
    }
    // the tiled cap, all diagonal strokes in the print
    const a: Vec3[] = [[0, h - 0.12, 0.42], [len, h - 0.12, 0.42], [len, h + 1.05, -0.65], [0, h + 1.05, -0.65]]
    c.quad(a[0], a[1], a[2], a[3], { wash: 'salmon', cell: 1.8 })
    c.quad([len, h - 0.12, -1.72], [0, h - 0.12, -1.72], a[3], a[2], { wash: 'salmon', cell: 1.8 })
    c.quad([0, h - 0.16, 0], [len, h - 0.16, 0], [len, h - 0.14, 0.42], [0, h - 0.14, 0.42], { shade: 0.97, cell: 3 })
    for (let x = 0.1; x < len - 0.3; x += 0.36) {
      if (r() < 0.12) continue
      c.stroke([x, h - 0.08, 0.4], [x + 0.32, h + 0.98, -0.6], [0, 0.67, 0.74], 0.075, 0.03, { shy: r() * 0.5 })
      c.stroke([x + 0.32, h + 0.98, -0.72], [x, h - 0.08, -1.7], [0, 0.67, -0.74], 0.03, 0.075, { shy: r() * 0.5 })
    }
  })
}

/** A square wall tower with a steep cap. */
function wallTower(c: Carver, x: number, z: number, yaw: number, ground: number, w: number, h: number, wash: WashName, tile: WashName) {
  c.at(x, ground, z, yaw, () => {
    const hw = w / 2
    c.box(-hw, -3, -hw, hw, h, hw, { wash, shade: [0.02, 0.02, 0.28, 0.28], hatch: DIAGONAL, cell: 1.6 }, 'ut')
    for (let s = 0; s < 4; s++)
      c.shift(0, 0, 0, (s * Math.PI) / 2, () => {
        for (const x_ of [-hw * 0.5, hw * 0.5]) c.panel(x_ - 0.24, h * 0.52, x_ + 0.24, h * 0.52 + 0.9, hw + 0.03, BLACK)
        for (const x_ of [-hw * 0.6, 0, hw * 0.6]) c.panel(x_ - 0.2, h - 1.3, x_ + 0.2, h - 0.6, hw + 0.03, BLACK)
        ashlar(c, -hw, 0, hw, h * 0.45, hw + 0.01, 0.4, 0.7)
        const e = hw + 0.5
        const top = h + w * 1.05
        c.quad([-e, h - 0.2, e], [e, h - 0.2, e], [0.3, top, 0.02], [-0.3, top, 0.02], { wash: tile, flake: tile === 'rust' ? 0.9 : 0, hatch: 90, cell: 1.6 })
        c.quad([-e, h - 0.22, hw - 0.05], [e, h - 0.22, hw - 0.05], [e, h - 0.2, e], [-e, h - 0.2, e], { shade: 0.97, cell: 3 })
        const pitch = (top - h) / e
        const k = 1 / Math.hypot(1, pitch)
        tiles(c, [-e, h - 0.2, e], [e, h - 0.2, e], [0.3, top, 0.02], [-0.3, top, 0.02], [0, k, pitch * k], 0.42, 0.5)
      })
    pennant(c, 0, h + w * 1.02, 0, 1.6, 'black', 0.4, 1.1)
  })
}

export function buildWalls(c: Carver) {
  const g = 2
  const z0 = pathZ(GATE_X)
  // the wall runs north and south from the gate; outside is east
  cityWall(c, GATE_X + 1.4, z0 + 30, GATE_X + 1.4, z0 + 5.8, g, 7.4)
  cityWall(c, GATE_X + 1.4, z0 + 62, GATE_X + 1.4, z0 + 36, g, 7.4)
  cityWall(c, GATE_X + 1.4, z0 - 5.8, GATE_X + 1.4, z0 - 28, g, 7.4)
  cityWall(c, GATE_X + 1.4, z0 - 34, GATE_X - 3, z0 - 58, g, 7.4)
  wallTower(c, GATE_X + 0.4, z0 + 33, 0, g, 6.4, 11.5, 'peach', 'salmon')
  wallTower(c, GATE_X + 0.4, z0 - 31, 0, g, 6.4, 12.5, 'blue', 'salmon')
  wallTower(c, GATE_X - 4, z0 - 61, 0.1, g, 7, 14, 'peach', 'rust')
  roundTower(c, { x: GATE_X + 3.2, y: g - 1.5, z: z0 + 8.4, radius: 2.5, h: 10.2, wash: 'taupe', tile: 'salmon', flag: false })
  roundTower(c, { x: GATE_X + 3.2, y: g - 1.5, z: z0 - 8.4, radius: 2.5, h: 10.2, wash: 'taupe', tile: 'salmon', flag: false })
}

export function buildCauseway(c: Carver) {
  const r = c.rand
  const [x0, x1] = CAUSEWAY
  const y = walkwayHeight
  const edge = (x: number) => halfWidth(x) + 0.18
  const wall = 0.46
  const sill = 0.92
  c.newThing()
  ribbon(c, x0 - 1, x1, edge, y, (x) => -edge(x), y, { hatch: 0 }, 1)
  for (const s of [1, -1]) {
    const inner = (x: number) => s * edge(x)
    const outer = (x: number) => s * (edge(x) + wall)
    const top = (x: number) => y(x) + sill
    const foot = (x: number) => Math.min(landHeight(x, pathZ(x) + outer(x)) - 1.6, y(x) - 0.3)
    const [a, b] = s > 0 ? [x1, x0] : [x0, x1]
    c.newThing()
    ribbon(c, a, b, inner, (x) => y(x) - 0.1, inner, top, { shade: 0.05, hatch: 0 }, 1)
    ribbon(c, a, b, inner, top, outer, top, { line: 0.85 }, 1)
    ribbon(c, b, a, outer, foot, outer, top, { shade: [0.02, 0.02, 0.3, 0.3], hatch: 0 }, 1)
    // battlements
    for (let x = x0 + 0.9; x < x1 - 0.5; x += 2.05) {
      // the shrine of the second station has its place here
      if (s < 0 && Math.abs(x + 50.2) < 1) continue
      const e = 0.25
      const yaw = -Math.atan2(pathZ(x + e) + outer(x + e) - pathZ(x - e) - outer(x - e), 2 * e)
      c.shift(x, top(x) - 0.12, pathZ(x) + (inner(x) + outer(x)) / 2, yaw, () => {
        const w = 0.6
        const d = wall / 2 + 0.015
        const h = 0.74
        c.box(-w, 0, -d, w, h, d, { shade: 0.03, hatch: 30 }, 'ut')
        // a sloping cap to shed the rain
        c.quad([-w - 0.06, h - 0.02, d + 0.07], [w + 0.06, h - 0.02, d + 0.07], [w + 0.06, h + 0.2, 0], [-w - 0.06, h + 0.2, 0], { wash: 'salmon', line: 0.9 })
        c.quad([w + 0.06, h - 0.02, -d - 0.07], [-w - 0.06, h - 0.02, -d - 0.07], [-w - 0.06, h + 0.2, 0], [w + 0.06, h + 0.2, 0], { wash: 'salmon', line: 0.9 })
        for (const f of [1, -1]) c.quad([f * (w + 0.06), h - 0.02, f * (d + 0.07)], [f * (w + 0.06), h - 0.02, -f * (d + 0.07)], [f * (w + 0.06), h + 0.2, 0], [f * (w + 0.06), h + 0.2, 0], { wash: 'salmon', line: 0.8 })
        c.stroke([-w * 0.9, h * 0.5, d], [w * (r() * 0.8), h * 0.5, d], OUT, 0.035, 0.02)
        c.stroke([w * 0.9, h * 0.5, -d], [-w * (r() * 0.8), h * 0.5, -d], [0, 0, -1], 0.035, 0.02)
      })
    }
    // joints of the parapet and the big blocks below it
    for (let x = x0; x < x1; x += 0.55) {
      const z = (q: number, off: (x: number) => number) => pathZ(q) + off(q)
      const n: Vec3 = [0, 0, -s]
      const j = Math.round(x / 0.55) % 2
      if (r() < 0.7) c.stroke([x, y(x) + (j ? 0.02 : 0.47), z(x, inner)], [x, y(x) + (j ? 0.44 : 0.88), z(x, inner)], n, 0.035, 0.025, { shy: r() })
      if (r() < 0.75) c.stroke([x, y(x) + 0.46, z(x, inner)], [x + 0.52, y(x + 0.52) + 0.46, z(x + 0.52, inner)], n, 0.035, 0.028, { shy: r() })
      for (let k = 0; k < 7; k++) {
        const yy = top(x) - 0.5 - k * 0.7
        if (yy < foot(x) + 1 || r() < 0.4) continue
        c.stroke([x, yy, z(x, outer)], [x + 0.53, yy, z(x + 0.53, outer)], [0, 0, s], 0.05, 0.04, { shy: r() * 0.7 })
        if ((k + j) % 2 === 0) c.stroke([x, yy, z(x, outer)], [x, yy - 0.66, z(x, outer)], [0, 0, s], 0.045, 0.035, { shy: r() * 0.7 })
      }
    }
  }
  // flagstones
  let i = 0
  for (let x = x0; x < x1; x += 1.05 + r() * 0.3, i++) {
    const w = edge(x) - 0.1
    if (r() < 0.86) c.stroke([x, y(x) + 0.004, pathZ(x) - w + r() * 1.5], [x + (r() - 0.5) * 0.12, y(x) + 0.004, pathZ(x) + w - r() * 1.5], UP, 0.045, 0.03, { shy: r() * 0.6 })
    for (let q = -3; q <= 3; q++) {
      const off = (q + (i % 2) * 0.5) * 1.12 + (r() - 0.5) * 0.12
      if (Math.abs(off) > w - 0.1 || r() < 0.38) continue
      const to = x + 0.98 + r() * 0.2
      c.stroke([x + 0.05, y(x) + 0.004, pathZ(x) + off], [to, y(to) + 0.004, pathZ(to) + off], UP, 0.036, 0.028, { shy: 0.3 + r() * 0.7 })
    }
  }

  // tower and guardhouse at the country end
  const tx = -27
  roundTower(c, { x: tx, y: landHeight(tx, pathZ(tx) - 8), z: pathZ(tx) - halfWidth(tx) - 4.2, radius: 3.1, h: 13.2 })
  for (const [px, s] of [[-59.4, -1], [-59.4, 1], [-36.6, -1], [-40.6, 1], [-20.2, -1], [-20.2, 1]] as const) {
    const off = s * (edge(px) + wall + 0.1)
    pennant(c, px, y(px) - 0.4, pathZ(px) + off, px > -21 ? 4.4 : 5, s > 0 ? 'lead' : 'black', 0.35, 1.3)
  }
  // water in the ditch
  c.newThing()
  c.bend(0, () => c.quad([-62.5, -0.75, 74], [-50.5, -0.75, 74], [-50.5, -0.75, -74], [-62.5, -0.75, -74], { wash: 'blue', cell: 6, line: 0.8 }))
  for (let k = 0; k < 190; k++) {
    const x = -60.5 + r() * 8
    const z = (r() - 0.5) * 120
    const w = 0.5 + r() * 0.8
    c.stroke([x, -0.74, z], [x + (r() - 0.5) * 0.2, -0.74, z + w], UP, 0.06, 0.03, { bow: [0.12, 0, 0], shy: r() * 0.6 })
    c.stroke([x + 0.25, -0.74, z + w * 0.7], [x + 0.25, -0.74, z + w * 1.6], UP, 0.05, 0.02, { bow: [-0.1, 0, 0], shy: r() * 0.8 })
  }
}

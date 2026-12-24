// Outside the walls: the road, Glaser's furrowed fields, fences, trees, and the hills behind them.
import type { Carver, Paint } from './carve.ts'
import type { WashName } from './press.ts'
import { CAUSEWAY, halfWidth, landHeight, pathZ, roadHeight, walkwayHeight } from './route.ts'
import { clamp, lerp, noise, smooth } from './util.ts'
import type { RGB, Vec3 } from './util.ts'

const UP: Vec3 = [0, 1, 0]

/** Which way the ground faces at x, z. */
function groundNormal(x: number, z: number): Vec3 {
  const e = 0.8
  const dx = landHeight(x + e, z) - landHeight(x - e, z)
  const dz = landHeight(x, z + e) - landHeight(x, z - e)
  const k = 1 / Math.hypot(dx, 2 * e, dz)
  return [-dx * k, 2 * e * k, -dz * k]
}

/** A strip that follows the route: from offset a (height ya) to offset b (height yb), offsets measured across it. */
export function ribbon(
  c: Carver,
  x0: number,
  x1: number,
  a: (x: number) => number,
  ya: (x: number) => number,
  b: (x: number) => number,
  yb: (x: number) => number,
  paint: Paint = {},
  step = 2,
) {
  const n = Math.max(1, Math.ceil(Math.abs(x1 - x0) / step))
  const mid = (x0 + x1) / 2
  const wide = Math.hypot(b(mid) - a(mid), yb(mid) - ya(mid))
  c.sheet(
    (s, t) => {
      const x = lerp(x0, x1, s)
      return [x, lerp(ya(x), yb(x), t), pathZ(x) + lerp(a(x), b(x), t)]
    },
    n,
    Math.max(1, Math.ceil(wide / 1.8)),
    paint,
    [Math.abs(x1 - x0), wide],
  )
}

/** One of the road's flat stones, as in the print: a fat oval, now and then left open or given a dab of colour. */
function pebble(c: Carver, x: number, z: number, y: number, size: number) {
  const r = c.rand
  const long = size * (0.85 + r() * 0.4)
  const deep = size * (0.52 + r() * 0.28)
  const skew = (r() - 0.5) * size * 0.5
  if (r() < 0.3)
    c.at(x, y + 0.004, z, 0, () =>
      c.sheet(
        (s, t) => {
          const [a, k] = [s * Math.PI * 2, 0.94 * (1 - t)]
          return [Math.sin(a) * deep * k - Math.cos(a) * skew * k, t * 0.01, Math.cos(a) * long * k]
        },
        16,
        1,
        { wash: r() < 0.7 ? 'peach' : 'taupe', line: 0 },
      ),
    )
  const open = r() < 0.25 ? 0.25 + r() * 0.5 : 1
  c.stroke([x + skew, y, z - long], [x - skew, y, z + long], UP, 0.05, 0.036, { bow: [deep, 0, 0], shy: 0.15 + r() * 0.4 })
  c.stroke([x + skew, y, z - long], [x - skew * open, y, z + long * (open * 2 - 1)], UP, 0.068, 0.05, { bow: [-deep, 0, 0], shy: r() * 0.3 })
  if (r() < 0.3) c.stroke([x - deep * 0.2, y, z - long * 0.4], [x + deep * 0.1, y, z + long * 0.3], UP, 0.03, 0.02, { shy: 0.7 })
}

/** Grass as a cutter does it: a few flicks from one root. */
function tuft(c: Carver, x: number, z: number, y: number, size = 0.35) {
  const r = c.rand
  const n = 2 + Math.floor(r() * 3)
  for (let i = 0; i < n; i++) {
    const lean = (i / Math.max(1, n - 1) - 0.5) * size * 1.1 + (r() - 0.5) * 0.08
    c.stroke([x + lean * 0.2, y - 0.02, z], [x + lean, y + size * (0.7 + r() * 0.4), z + (r() - 0.5) * 0.1], [0.25, 0, 1], 0.036, 0.012, {
      bow: [lean * 0.12, 0, 0],
      shy: 0.5 + r() * 0.5,
    })
  }
}

// ---------- road ----------

/** Where the road ends as far as anyone can see. */
const FAR_END = 236
/** Width of the trodden grass along it. */
const VERGE = 3.4

export function buildRoad(c: Carver) {
  const r = c.rand
  const start = CAUSEWAY[1]
  const edge = (side: number) => (x: number) => side * (halfWidth(x) + 0.1 + (noise(x * 0.4, side * 9) - 0.5) * 0.7)
  const ground = (x: number, off: number) => (Math.abs(off) < halfWidth(x) + 0.4 ? walkwayHeight(x) : landHeight(x, pathZ(x) + off))
  c.bend(0.35, () => {
    c.newThing()
    ribbon(c, start, FAR_END, edge(1), walkwayHeight, edge(-1), walkwayHeight, { hatch: 0, line: 1 }, 1.6)
    // trodden grass either side, easing into the fields; it reaches in under the road so that no gap shows
    for (const side of [1, -1]) {
      const inner = (x: number) => edge(side)(x) - side * 0.5
      const outer = (x: number) => side * (halfWidth(x) + VERGE)
      const low = (x: number) => walkwayHeight(x) - 0.05
      const y = (x: number) => landHeight(x, pathZ(x) + outer(x))
      const paint: Paint = { wash: 'green', hatch: 0, line: 0.5, shade: 0.04 }
      c.newThing()
      if (side > 0) ribbon(c, start, FAR_END, outer, y, inner, low, paint, 1.6)
      else ribbon(c, start, FAR_END, inner, low, outer, y, paint, 1.6)
    }
  })
  // the road itself is bare paper with a few stones on it, more of them towards the sides
  for (let x = start + 1; x < 175; x += 0.25 + r() * 0.65) {
    const across = (r() < 0.5 ? -1 : 1) * lerp(0.6, halfWidth(x) - 0.45, Math.sqrt(r()))
    pebble(c, x, pathZ(x) + across, walkwayHeight(x) + 0.004, 0.14 + r() * r() * 0.32)
    if (r() < 0.3) pebble(c, x + 0.5 + r() * 0.3, pathZ(x) + across + (r() - 0.5) * 0.7, walkwayHeight(x) + 0.004, 0.07 + r() * 0.08)
  }
  // the bank on either side: short cuts from the edge towards the middle, a few together
  for (const side of [-1, 1])
    for (let x = start; x < 165; x += 0.17 + r() * 0.1) {
      const thick = noise(x * 0.35, side * 3 + 50)
      if (thick < 0.42) continue
      const off = side * (halfWidth(x) - 0.02)
      const long = side * (0.3 + r() * 0.6 + (thick - 0.42) * 3)
      c.stroke([x, walkwayHeight(x) + 0.004, pathZ(x) + off], [x + 0.16, walkwayHeight(x) + 0.004, pathZ(x) + off - long], UP, 0.06, 0.014, { bow: [0.03, 0, 0], shy: 0.1 + r() * 0.6 })
    }
  // level cuts across the road, a few together, the way flat ground is shown
  for (let x = start + 2; x < 165; x += 0.25 + r() * 0.5) {
    const middle = lerp(-1, 1, r()) * (halfWidth(x) - 1)
    const long = 0.45 + r() * 0.8
    const n = 2 + Math.floor(r() * 4)
    for (let k = 0; k < n; k++) {
      const q = x + k * (0.12 + r() * 0.07)
      const off = middle + (r() - 0.5) * long * 0.8
      const half = long * (0.22 + r() * 0.3)
      const at = (z: number, dx = 0): Vec3 => [q + dx, walkwayHeight(q + dx) + 0.004, pathZ(q) + z]
      c.stroke(at(off - half), at(off + half, (r() - 0.5) * 0.08), UP, 0.044, 0.018, { bow: [0.03, 0, 0], shy: 0.2 + r() * 0.6 })
    }
  }
  // grass, thickest right along the edge
  for (let k = 0; k < 2400; k++) {
    const x = lerp(start, 175, r())
    const side = r() < 0.5 ? -1 : 1
    const off = side * (halfWidth(x) + 0.05 + r() ** 2.4 * 6.5)
    if (noise(x * 0.3, side * 5 + 30) < 0.3 + r() * 0.24) continue
    tuft(c, x, pathZ(x) + off, ground(x, off), 0.2 + r() * 0.3)
  }
}

// ---------- fields ----------

/** Where field number `edge` begins, bending away from the road the way strips follow a slope. */
const strip = (s: number, t: number, side: number) => s + t * (0.16 * Math.sin(s * 0.045 + side * 1.9) + 0.1 * side)

export function buildFields(c: Carver) {
  const r = c.rand
  const rows = [VERGE - 1, 12, 34, 62, 104]
  const crops: WashName[] = ['peach', 'taupe', 'green', 'peach', 'moss', 'paper', 'green', 'straw', 'moss', 'peach', 'green']
  for (const side of [-1, 1]) {
    const point = (s: number, t: number): Vec3 => {
      const x = strip(s, t, side)
      const z = pathZ(x) + side * (halfWidth(x) * (1 - smooth(VERGE, 30, t)) + t)
      // tucked in a little under the verge
      return [x, landHeight(x, z) - 0.14 * (1 - smooth(VERGE - 1, VERGE + 1.4, t)), z]
    }
    const edges: number[] = []
    for (let s = -60; s < 238; s += 11 + r() * 15) edges.push(s)
    edges.push(246)
    let turn = side > 0 ? 3 : 0
    for (let i = 0; i + 1 < edges.length; i++) {
      for (let j = 0; j + 1 < rows.length; j++) {
        const [s0, s1, t0, t1] = [edges[i], edges[i + 1], rows[j], rows[j + 1]]
        const mid = (s0 + s1) / 2
        const verge = j === 0
        turn += 1 + Math.floor(r() * 2)
        const low = mid < -12 && mid > -64
        const wash: WashName = verge || low ? (r() < 0.72 ? 'green' : 'moss') : crops[turn % crops.length]
        const at = (s: number, t: number) => point(lerp(s0, s1, s), lerp(t0, t1, t))
        const ns = Math.ceil((s1 - s0) / 2.4)
        const nt = Math.ceil((t1 - t0) / 2.6)
        c.newThing()
        c.bend(0.4, () =>
          c.sheet(side < 0 ? at : (s, t) => at(1 - s, t), ns, nt, { wash, line: verge ? 0.6 : 0.9, hatch: 12, shade: 0.06 }, [s1 - s0, t1 - t0]),
        )
        // strokes hanging from the far edge, the way he shades every bank and hill
        if (r() < (verge || low ? 0.8 : 0.5)) {
          const [from, to] = [r() * 0.25, 0.75 + r() * 0.25]
          const step = (0.62 + t1 * 0.014) / (s1 - s0)
          const reach = (3 + t1 * 0.055) / (t1 - t0)
          for (let q = from; q < to; q += step * (0.8 + r() * 0.4)) {
            const swell = Math.sin(Math.PI * clamp((q - from) / (to - from), 0.12, 0.92))
            const p = at(q, 0.985)
            const e = at(Math.min(1, q + step * 1.3), Math.max(0.05, 0.985 - reach * swell * (0.7 + r() * 0.5)))
            const m = groundNormal(p[0], p[2])
            c.stroke(p, e, m, 0.11 + t1 * 0.0024, 0.03, { bow: [(e[0] - p[0]) * 0.1, 0.02, 0], shy: 0.1 + r() * 0.5 })
          }
        }
        if (verge || low) {
          // meadow: rows of flicks hanging off the swells, thinning out down the slope
          const n = ((s1 - s0) * (t1 - t0)) / 4.2
          for (let k = 0; k < n; k++) {
            const [s, t] = [r(), r()]
            const p = at(s, t)
            // in drifts, with bare wash between them
            if (noise(p[0] * 0.13, p[2] * 0.13 + 80) < 0.36 + r() * 0.2) continue
            const q = at(Math.min(1, s + (0.7 + r()) / (s1 - s0)), Math.min(1, t + 0.7 / (t1 - t0)))
            if (r() < 0.45) c.stroke(p, q, groundNormal(p[0], p[2]), 0.07, 0.02, { bow: [0.12, 0, -side * 0.1], shy: 0.3 + r() * 0.7 })
            else tuft(c, p[0], p[2], p[1], 0.24 + r() * 0.2)
          }
          continue
        }
        // furrows run away from the road, curving over the hill
        const along = r() < 0.8
        const gap = (0.85 + r() * 0.6) * (1 + t0 * 0.014)
        const count = Math.floor((along ? s1 - s0 : t1 - t0) / gap)
        const wide = 0.085 + t0 * 0.0021
        for (let f = 1; f < count; f++) {
          const across = f / count
          const pieces = Math.max(2, Math.round((along ? t1 - t0 : s1 - s0) / 5.5))
          let on = r() < 0.75
          for (let k = 0; k < pieces; k++) {
            if (r() < 0.24) on = !on
            if (!on && r() < 0.65) continue
            const q0 = clamp((k + r() * 0.1) / pieces, 0.012, 0.985)
            const q1 = clamp((k + 1 - r() * 0.12) / pieces, 0.012, 0.985)
            const p = along ? at(across, q0) : at(q0, across)
            const q = along ? at(across, q1) : at(q1, across)
            const m = along ? at(across, (q0 + q1) / 2) : at((q0 + q1) / 2, across)
            const bow: Vec3 = [m[0] - (p[0] + q[0]) / 2, m[1] - (p[1] + q[1]) / 2, m[2] - (p[2] + q[2]) / 2]
            c.stroke(p, q, groundNormal(m[0], m[2]), wide * (0.8 + r() * 0.5), wide * (0.5 + r() * 0.4), { bow, shy: 0.15 + r() * 0.6 })
            // short cuts from furrow to furrow where the ground rounds off
            if (along && k > pieces * 0.45 && r() < 0.4)
              for (let e = 0; e < 3; e++) {
                const v = Math.min(0.985, q0 + (e * 0.55) / (t1 - t0))
                c.stroke(at(across, v), at(across + (0.35 + r() * 0.4) / count, v - 0.12 / (t1 - t0)), groundNormal(m[0], m[2]), wide * 0.7, wide * 0.25, { shy: 0.4 + r() * 0.5 })
              }
          }
        }
      }
    }
  }
}

// ---------- hills ----------

/** Far hills the way Glaser cuts them: one fat crest line, and strokes hanging from it on the side away from the light. */
export function buildHills(c: Carver) {
  const r = c.rand
  const layers: Array<{ dist: number; count: number; high: [number, number]; wide: [number, number]; washes: WashName[] }> = [
    { dist: 238, count: 11, high: [27, 44], wide: [0.3, 0.5], washes: ['blue', 'taupe', 'paper', 'blue', 'paper'] },
    { dist: 176, count: 13, high: [15, 30], wide: [0.24, 0.42], washes: ['taupe', 'green', 'peach', 'taupe', 'moss'] },
    { dist: 128, count: 15, high: [6, 15], wide: [0.2, 0.36], washes: ['green', 'moss', 'green', 'peach', 'green', 'moss'] },
  ]
  for (const { dist, count, high, wide, washes } of layers) {
    for (let i = 0; i < count; i++) {
      const mid = ((i + (r() - 0.5) * 0.6) / count) * Math.PI * 2
      const half = lerp(wide[0], wide[1], r())
      const far = dist + (i % 4) * 5
      // a long oval round the whole walk
      const around = (a: number): [number, number] => [Math.sin(a) * (far + 108), -Math.cos(a) * far]
      // the north is kept low, so nothing stands between the walker and the sun
      const north = 1 - 0.5 * smooth(0.3, 0.95, Math.cos(mid))
      const tall = lerp(high[0], high[1], r()) * north
      const tilt = (r() - 0.5) * 0.7
      const seed = r() * 50
      const crest = (u: number) => {
        const v = clamp(u + tilt * (1 - u * u) * 0.5, -1, 1)
        return 2 + tall * (1 - Math.abs(v) ** 2.1) ** 0.85 * (0.9 + 0.2 * noise(u * 2.6 + seed, seed)) + (noise(u * 9 + seed, 3) - 0.5) * tall * 0.05
      }
      const at = (s: number, t: number): Vec3 => {
        const u = s * 2 - 1
        const [x, z] = around(mid + u * half)
        const f = 1 - t
        return [x * (1 - f * 0.17), lerp(crest(u), -4, f ** 1.45), z * (1 - f * 0.22)]
      }
      c.newThing()
      c.bend(0, () => c.sheet(at, 26, 6, { wash: washes[i % washes.length], line: 1.3, hatch: 8, shade: 0.02 }))

      const face = (s: number): Vec3 => {
        const [x, , z] = at(s, 1)
        const len = Math.hypot(x, z)
        return [-x / len, 0.4, -z / len]
      }
      const width = 0.34 + dist * 0.0017
      const n = Math.round(half * far * 0.46)
      for (let k = 0; k < n; k++) {
        const s = 0.04 + (0.92 * (k + r() * 0.35)) / n
        const dark = smooth(0.25, 0.8, s)
        if (r() < 0.12) continue
        const drop = (0.2 + r() * 0.1) * (0.8 + dark * 0.8) * Math.sin(Math.PI * clamp(s, 0.08, 0.92)) ** 0.5
        const slip = 0.012 + drop * 0.075
        c.stroke(at(s, 0.995), at(Math.min(0.99, s + slip), 1 - drop), face(s), width, width * 0.25, { bow: [0, tall * 0.03, 0], shy: r() * 0.25 })
      }
      // and a second fold further down
      for (let k = 0; k < n * 0.4; k++) {
        const s = lerp(0.12, 0.7, r())
        const t = lerp(0.42, 0.78, noise(s * 5 + seed, 8))
        c.stroke(at(s, t), at(s + 0.018 + r() * 0.012, t - 0.11 - r() * 0.07), face(s), width * 0.8, width * 0.2, { bow: [0, tall * 0.02, 0], shy: 0.2 + r() * 0.5 })
      }
    }
  }
}

// ---------- things in the fields ----------

function tree(c: Carver, x: number, z: number, size = 1, wash: WashName | RGB = 'green') {
  const r = c.rand
  const y = landHeight(x, z)
  c.at(x, y - 0.1, z, r() * 6, () => {
    const h = 1.5 * size
    c.lathe([[0.3 * size, 0], [0.17 * size, h * 0.55], [0.2 * size, h * 1.25], [0.14 * size, h + 1.5 * size]], 7, { wash: 'wood', line: 0.9 })
    for (let k = 0; k < 4; k++) c.stroke([0.1 * size, 0.2 + k * 0.25, 0.24 * size], [0.06 * size, 0.5 + k * 0.3, 0.2 * size], [0.4, 0, 1], 0.05, 0.02)
    const lobes = 7 + Math.floor(r() * 3)
    c.newThing()
    const paint: Paint = { wash, line: 1.05, shade: [0.42, 0.42, 0.02, 0.02], hatch: 28 }
    const crown: Array<[number, number, number, number]> = [[0, h + 1.75 * size, 0, 1.3 * size]]
    for (let k = 0; k < lobes; k++) {
      const a = (k / lobes) * Math.PI * 2 + r() * 0.5
      const up = 0.75 + r() * 1.7
      const out = 1.15 * (1.15 - Math.abs(up - 1.35) * 0.45)
      crown.push([Math.sin(a) * out * size, h + up * size, Math.cos(a) * out * size, (0.62 + r() * 0.42) * size])
    }
    crown.forEach(([bx, by, bz, br], i) => c.ball(bx, by, bz, br, { ...paint, same: i > 0 && r() < 0.55 }, 0.92, 0.24))
    // little curls of leaf
    for (const [bx, by, bz, br] of crown)
      for (let k = 0; k < 5; k++) {
        const a = r() * Math.PI * 2
        const b = r() * 0.9 - 0.2
        const d: Vec3 = [Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)]
        const e = 0.17 * size
        const px = bx + d[0] * br * 1.04
        const py = by + d[1] * br * 0.96
        const pz = bz + d[2] * br * 1.04
        c.stroke([px - d[2] * e, py, pz + d[0] * e], [px + d[2] * e, py, pz - d[0] * e], d, 0.055 * size, 0.03 * size, { bow: [0, e * 0.8, 0], shy: 0.3 + r() * 0.7 })
      }
  })
}

function bush(c: Carver, x: number, z: number, size = 0.7) {
  const r = c.rand
  c.at(x, landHeight(x, z), z, r() * 6, () => {
    for (let k = 0; k < 4; k++) c.ball((r() - 0.5) * size * 1.8, size * (0.35 + r() * 0.3), (r() - 0.5) * size, size * (0.5 + r() * 0.3), { wash: r() < 0.5 ? 'green' : 'moss', shade: [0.4, 0.4, 0, 0], same: k > 1 }, 0.85, 0.25)
  })
}

/** Paling fence, like the one below the tents in the print. */
function fence(c: Carver, x0: number, x1: number, offset: (x: number) => number) {
  const r = c.rand
  const at = (x: number): Vec3 => {
    const z = pathZ(x) + offset(x)
    return [x, landHeight(x, z), z]
  }
  const step = 0.46
  c.newThing()
  for (let x = x0; x < x1; x += step) {
    if (r() < 0.05) continue
    const [px, py, pz] = at(x)
    const h = 0.95 + r() * 0.22
    const w = 0.05 + r() * 0.03
    const post = Math.round((x - x0) / step) % 6 === 0
    c.shift(px, py - 0.15, pz, (r() - 0.5) * 0.3, () => {
      const d = post ? 0.09 : 0.035
      c.quad([-w - d * 0.4, 0, d], [w + d * 0.4, 0, d], [w + d * 0.3, h * (post ? 1.18 : 1), d], [-w - d * 0.3, h * (post ? 1.24 : 1.08), d], { wash: 'wood', line: 0.72, cell: 2 })
      c.quad([w + d * 0.4, 0, -d], [-w - d * 0.4, 0, -d], [-w - d * 0.3, h * (post ? 1.24 : 1.08), -d], [w + d * 0.3, h * (post ? 1.18 : 1), -d], { wash: 'wood', line: 0.72, cell: 2 })
    }, (r() - 0.5) * 0.12)
  }
  for (const y of [0.32, 0.72])
    for (let x = x0; x < x1 - 0.5; x += 2.76) {
      const a = at(x)
      const b = at(Math.min(x1, x + 2.8))
      for (const s of [1, -1]) {
        const z = 0.05 * s
        const lo = y - 0.05
        const hi = y + 0.05
        if (s > 0) c.quad([a[0], a[1] + lo, a[2] + z], [b[0], b[1] + lo, b[2] + z], [b[0], b[1] + hi, b[2] + z], [a[0], a[1] + hi, a[2] + z], { wash: 'wood', line: 0.6, cell: 1.4 })
        else c.quad([b[0], b[1] + lo, b[2] + z], [a[0], a[1] + lo, a[2] + z], [a[0], a[1] + hi, a[2] + z], [b[0], b[1] + hi, b[2] + z], { wash: 'wood', line: 0.6, cell: 1.4 })
      }
    }
}

function haystack(c: Carver, x: number, z: number, size = 1) {
  const r = c.rand
  c.at(x, landHeight(x, z) - 0.1, z, r() * 6, () => {
    c.lathe([[1.25 * size, 0], [1.42 * size, 0.7 * size], [0.95 * size, 1.75 * size], [0.22 * size, 2.7 * size], [0.02, 2.85 * size]], 14, (k) => ({ wash: 'straw', same: k > 0, shade: k === 0 ? [0.5, 0.5, 0.2, 0.2] : 0.08, hatch: 80 }))
    for (let k = 0; k < 46; k++) {
      const a = r() * Math.PI * 2
      const t = r()
      const rad = (y: number) => size * (y < 0.7 ? lerp(1.27, 1.44, y / 0.7) : y < 1.75 ? lerp(1.44, 0.97, (y - 0.7) / 1.05) : lerp(0.97, 0.24, (y - 1.75) / 0.95))
      const y0 = t * 2.2
      const y1 = y0 + 0.35 + r() * 0.3
      const p: Vec3 = [Math.sin(a) * rad(y1), y1 * size, Math.cos(a) * rad(y1)]
      const q: Vec3 = [Math.sin(a + 0.08) * rad(y0), y0 * size, Math.cos(a + 0.08) * rad(y0)]
      c.stroke(p, q, [Math.sin(a), 0.35, Math.cos(a)], 0.05, 0.02, { bow: [Math.sin(a) * 0.03, 0, Math.cos(a) * 0.03], shy: 0.3 + r() * 0.6 })
    }
    c.lathe([[0.03, 2.7 * size], [0.03, 3.4 * size]], 5, { wash: 'wood', line: 0.7 })
  })
}

function wheel(c: Carver, x: number, y: number, z: number, radius: number) {
  c.shift(x, y, z, 0, () => {
    const rim = (r0: number, r1: number, zed: number, front: boolean, paint: Paint) =>
      c.sheet((s, t) => {
        const a = (front ? s : -s) * Math.PI * 2
        const rr = lerp(r0, r1, t)
        return [Math.sin(a) * rr, -Math.cos(a) * rr, zed]
      }, 16, 1, paint)
    rim(radius, radius * 0.8, 0.05, true, { wash: 'wood', line: 0.8 })
    rim(radius, radius * 0.8, -0.05, false, { wash: 'wood', line: 0.8 })
    c.sheet((s, t) => [Math.sin(s * Math.PI * 2) * radius, -Math.cos(s * Math.PI * 2) * radius, lerp(0.05, -0.05, t)], 16, 1, { wash: 'wood', line: 0.7 })
    rim(radius * 0.2, 0.001, 0.09, true, { wash: 'wood', line: 0.7 })
    rim(radius * 0.2, 0.001, -0.09, false, { wash: 'wood', line: 0.7 })
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2 + 0.2
      const [sx, sy] = [Math.sin(a), Math.cos(a)]
      const o = 0.028
      for (const f of [1, -1]) {
        const e = o * f
        c.quad([sx * radius * 0.16 - sy * e, sy * radius * 0.16 + sx * e, 0.02 * f], [sx * radius * 0.84 - sy * e, sy * radius * 0.84 + sx * e, 0.02 * f], [sx * radius * 0.84 + sy * e, sy * radius * 0.84 - sx * e, 0.02 * f], [sx * radius * 0.16 + sy * e, sy * radius * 0.16 - sx * e, 0.02 * f], { wash: 'wood', line: 0.55, cell: 2 })
      }
    }
  })
}

function hayCart(c: Carver, x: number, z: number, yaw: number) {
  const r = c.rand
  c.at(x, landHeight(x, z), z, yaw, () => {
    for (const wz of [-0.98, 0.98]) for (const wx of [-1.25, 1.25]) wheel(c, wx, 0.7, wz, 0.7)
    for (const wx of [-1.25, 1.25]) c.box(wx - 0.06, 0.64, -0.96, wx + 0.06, 0.76, 0.96, { wash: 'wood', line: 0.7 }, '')
    c.box(-2.0, 0.92, -0.72, 2.0, 1.06, 0.72, { wash: 'wood', line: 0.85 }, '')
    for (const s of [-1, 1]) {
      const z0 = 0.72 * s
      const z1 = 1.06 * s
      for (const f of [1, -1]) {
        const e = 0.03 * f
        const [a, b]: [number, number] = s * f > 0 ? [-2.05, 2.05] : [2.05, -2.05]
        c.quad([a, 1.0, z0 + e], [b, 1.0, z0 + e], [b, 1.75, z1 + e], [a, 1.75, z1 + e], { wash: 'wood', line: 0.8 })
      }
      for (let k = 0; k <= 8; k++) c.stroke([-1.9 + k * 0.475, 1.02, z0 + 0.04 * s], [-1.9 + k * 0.475, 1.72, z1 + 0.04 * s], [0, -0.3 * s, s], 0.05)
    }
    // shafts
    for (const s of [-0.5, 0.5]) c.box(-4.3, 0.78, s - 0.05, -1.9, 0.9, s + 0.05, { wash: 'wood', line: 0.7 }, '')
    c.newThing()
    for (let k = 0; k < 9; k++) c.ball(-1.5 + (k % 5) * 0.75, 1.7 + (k > 4 ? 0.75 : 0) + r() * 0.2, (r() - 0.5) * 0.5, 0.85 + r() * 0.2, { wash: 'straw', shade: [0.45, 0.45, 0, 0], same: k > 0, hatch: 70 }, 0.75, 0.2)
    for (let k = 0; k < 60; k++) {
      const hx = -2 + r() * 4
      const s = r() < 0.5 ? 1 : -1
      const hy = 1.3 + r() * 1.3
      c.stroke([hx, hy + 0.3, s * (1.02 - Math.max(0, hy - 1.7) * 0.4)], [hx + (r() - 0.5) * 0.4, hy, s * (1.12 - Math.max(0, hy - 1.7) * 0.4)], [0, 0.3, s], 0.045, 0.02, { bow: [0.03, 0, s * 0.04] })
    }
  })
}

/** Everything that grows or was left standing between the gate and the hamlet. */
export function buildCountry(c: Carver) {
  const r = c.rand
  const by = (x: number, off: number) => pathZ(x) + off
  const rail = (sign: number, extra: number) => (x: number) => sign * (halfWidth(x) + extra)
  fence(c, -15, 1, rail(1, 1.4))
  fence(c, 14, 40, rail(1, 1.5))
  fence(c, 27, 47, rail(-1, 1.6))
  fence(c, 74, 97, rail(-1, 1.6))
  fence(c, 78, 99, rail(1, 1.5))
  hayCart(c, -4.5, by(-4.5, -9.4), 0.16)
  for (const [x, off, s] of [[30, -13, 1], [34, -15.5, 1.25], [38.5, -12.4, 0.9], [22, 15, 1.1], [80, 14, 1.2], [84.5, 16.6, 1], [92, -17, 1.1]]) haystack(c, x, by(x, off), s)

  const trees: Array<[number, number, number]> = [
    [-13, -14, 1.25], [-9, 12, 1.05], [2, 21, 1.35], [11, -24, 1.3], [17, 11.5, 1], [26, 24, 1.45], [35, 13, 1.1], [45, -21, 1.25], [50, 11, 1.2],
    [56, 17, 1.35], [71, 10.5, 1.05], [76, -14.5, 1.2], [88, 13, 1.2], [96, -13, 1.05], [101, 14.5, 1.15], [131, 14, 1.3], [139, -4, 1.4], [142, 7, 1.25],
    [-30, 17, 1.3], [-38, 21, 1.15], [-34, -26, 1.2], [-22, -30, 1.4], [5, -44, 1.5], [22, -52, 1.6], [58, -48, 1.5], [66, -38, 1.35], [84, -44, 1.5],
    [18, 46, 1.5], [44, 40, 1.45], [70, 44, 1.6], [-8, 40, 1.5], [100, 38, 1.5], [150, -30, 1.6], [156, 22, 1.6],
  ]
  // the middle of April: most are in leaf, a few of the fruit trees are in blossom
  const leaves: Array<WashName | RGB> = ['green', 'moss', 'green', 'green', 'moss', 'green', [0.97, 0.875, 0.83]]
  trees.forEach(([x, off, s], i) => tree(c, x, by(x, off), s, leaves[(i * 3 + 1) % leaves.length]))
  for (let k = 0; k < 46; k++) {
    const x = lerp(-18, 140, r())
    const side = r() < 0.5 ? -1 : 1
    bush(c, x, by(x, side * (halfWidth(x) + 3 + r() * 22)), 0.45 + r() * 0.5)
  }
}

export { roadHeight }

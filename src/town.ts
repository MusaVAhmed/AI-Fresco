// Nuremberg inside the walls: burgher houses, shops, the market square, the churches.
import type { Carver, Paint } from './carve.ts'
import type { WashName } from './press.ts'
import { clamp, lerp, noise3 } from './util.ts'
import type { Vec3 } from './util.ts'

const pick = <T>(r: () => number, list: readonly T[]) => list[Math.min(list.length - 1, Math.floor(r() * list.length))]

const BLACK: Paint = { shade: 1, line: 0, cell: 3 }
/** How a right-handed cutter shades a wall. */
export const DIAGONAL = 57
const OUT: Vec3 = [0, 0, 1]

// ---------- small joinery ----------

/** An upright panel with a round or shallow arched top, facing +z. */
export function arched(c: Carver, x: number, y0: number, w: number, spring: number, rise: number, z: number, paint: Paint = {}) {
  c.sheet(
    (s, t) => {
      const u = s * 2 - 1
      return [x + (u * w) / 2, lerp(y0, spring + rise * Math.sqrt(Math.max(0, 1 - u * u)), t), z]
    },
    10,
    Math.max(2, Math.ceil((spring - y0) / 1.1)),
    { flat: true, ...paint },
    [w, spring + rise - y0],
  )
}

interface WindowSpec {
  w?: number
  h?: number
  fine?: boolean
  arch?: boolean
  shutters?: WashName | null
}

/** A window: from far off just a black slot, near to it a frame with leaded lights. */
export function window_(c: Carver, x: number, y: number, z: number, { w = 0.7, h = 1.05, fine = true, arch = false, shutters = null }: WindowSpec = {}) {
  if (!fine) {
    c.panel(x - w / 2, y, x + w / 2, y + h, z + 0.035, BLACK)
    return
  }
  const f = 0.085
  if (arch) arched(c, x, y - f, w + f * 2, y + h * 0.8, h * 0.28 + f, z + 0.03, { wash: 'taupe', line: 0.62, cell: 3 })
  else c.panel(x - w / 2 - f, y - f * 0.6, x + w / 2 + f, y + h + f, z + 0.03, { line: 0.62, cell: 3 })
  // the usual stone cross: tall lights below, short ones above
  const cols = w > 0.95 ? 3 : 2
  const bar = 0.05
  const pw = (w - bar * (cols - 1)) / cols
  const split = h * 0.6
  for (let i = 0; i < cols; i++) {
    const px = x - w / 2 + i * (pw + bar)
    c.panel(px, y, px + pw, y + split - bar / 2, z + 0.05, BLACK)
    if (arch) arched(c, px + pw / 2, y + split + bar / 2, pw, y + h * 0.8, h * 0.16, z + 0.05, BLACK)
    else c.panel(px, y + split + bar / 2, px + pw, y + h, z + 0.05, BLACK)
  }
  c.box(x - w / 2 - f * 1.6, y - f * 1.5, z, x + w / 2 + f * 1.6, y - f * 0.4, z + 0.13, { line: 0.6, cell: 3 }, 'b')
  if (shutters) {
    const sw = w * 0.52
    for (const side of [-1, 1]) {
      const x0 = x + side * (w / 2 + f + 0.02)
      const x1 = x0 + side * sw
      c.panel(Math.min(x0, x1), y - 0.03, Math.max(x0, x1), y + h + 0.03, z + 0.045, { wash: shutters, line: 0.62, cell: 3 })
      c.stroke([x0 + side * 0.06, y + 0.08, z + 0.05], [x1 - side * 0.06, y + h - 0.08, z + 0.05], OUT, 0.022, 0.016)
    }
  }
}

/** A timber laid on a wall from one point to another. */
function timber(c: Carver, x0: number, y0: number, x1: number, y1: number, z: number, wide = 0.17) {
  const len = Math.hypot(x1 - x0, y1 - y0) || 1
  const nx = (-(y1 - y0) / len) * wide * 0.5
  const ny = ((x1 - x0) / len) * wide * 0.5
  c.quad([x0 - nx, y0 - ny, z], [x1 - nx, y1 - ny, z], [x1 + nx, y1 + ny, z], [x0 + nx, y0 + ny, z], { wash: 'wood', line: 0.56, cell: 1.6 })
}

/** Rows of beaver-tail tiles, cut here and there rather than everywhere, thickest where the light is not. */
export function tiles(c: Carver, a: Vec3, b: Vec3, top1: Vec3, top0: Vec3, n: Vec3, amount: number, size = 0.4) {
  const r = c.rand
  const at = (s: number, t: number): Vec3 => [
    lerp(lerp(a[0], b[0], s), lerp(top0[0], top1[0], s), t),
    lerp(lerp(a[1], b[1], s), lerp(top0[1], top1[1], s), t),
    lerp(lerp(a[2], b[2], s), lerp(top0[2], top1[2], s), t),
  ]
  const len = (p: Vec3, q: Vec3) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])
  const tall = Math.max(len(a, top0), len(b, top1))
  const rows = Math.max(2, Math.round(tall / size))
  const seed = r() * 90
  for (let j = 0; j < rows; j++) {
    const t = (j + 0.35) / rows
    const wide = len(at(0, t), at(1, t))
    const count = Math.max(1, Math.round(wide / (size * 0.86)))
    for (let i = 0; i < count; i++) {
      const s = (i + (j % 2 ? 0.5 : 0) + 0.2) / count
      if (s > 0.985) continue
      const patch = noise3(s * wide * 0.36 + seed, t * tall * 0.5, seed)
      if (patch * 0.8 + r() * 0.42 > amount) continue
      const p = at(s, t)
      const q = at(Math.min(0.995, s + 0.78 / count), t)
      const up = at(s, Math.min(1, t + 0.72 / rows))
      const sag: Vec3 = [(p[0] - up[0]) * 0.34, (p[1] - up[1]) * 0.34, (p[2] - up[2]) * 0.34]
      c.stroke(p, q, n, 0.035, 0.028, { bow: sag, shy: 0.35 + r() * 0.65 })
      if (r() < 0.45) c.stroke(up, p, n, 0.02, 0.034, { shy: 0.6 + r() * 0.4 })
    }
  }
}

/** Big blocks of dressed stone on an upright face, as on the round tower in the print. */
export function ashlar(c: Carver, x0: number, y0: number, x1: number, y1: number, z: number, amount = 0.7, course = 0.62) {
  const r = c.rand
  const rows = Math.max(1, Math.round((y1 - y0) / course))
  const h = (y1 - y0) / rows
  for (let j = 0; j <= rows; j++) {
    const y = y0 + j * h
    const block = h * 1.9
    const n = Math.max(1, Math.round((x1 - x0) / block))
    for (let i = 0; i < n; i++) {
      const bx = x0 + ((i + (j % 2) * 0.5) * (x1 - x0)) / n
      const wx = (x1 - x0) / n
      if (j > 0 && j < rows && r() < amount) c.stroke([bx, y, z], [Math.min(bx + wx * 0.98, x1), y + (r() - 0.5) * 0.03, z], OUT, 0.04, 0.03, { shy: r() * 0.8 })
      if (j < rows && bx > x0 + 0.1 && bx < x1 - 0.1 && r() < amount) c.stroke([bx, y + 0.03, z], [bx, y + h * 0.94, z], OUT, 0.036, 0.028, { shy: 0.2 + r() * 0.8 })
    }
  }
}

/** Where the plaster has come away: a few bricks showing. */
function patches(c: Carver, x0: number, y0: number, x1: number, y1: number, z: number, count: number) {
  const r = c.rand
  for (let k = 0; k < count; k++) {
    const x = lerp(x0 + 0.4, x1 - 1, r())
    const y = lerp(y0 + 0.2, y1 - 0.5, r())
    const rows = 2 + Math.floor(r() * 2)
    for (let j = 0; j < rows; j++) {
      const n = 1 + Math.floor(r() * 2.6)
      for (let i = 0; i < n; i++) {
        const px = x + i * 0.3 + (j % 2) * 0.15
        c.stroke([px, y + j * 0.13, z], [px + 0.23, y + j * 0.13, z], OUT, 0.022, 0.018, { shy: 0.7 })
        if (r() < 0.5) c.stroke([px + 0.25, y + j * 0.13, z], [px + 0.25, y + j * 0.13 + 0.11, z], OUT, 0.018, 0.018, { shy: 0.8 })
      }
    }
  }
}

function door(c: Carver, x: number, z: number, w: number, wash: WashName) {
  const h = 1.75
  arched(c, x, -0.3, w + 0.36, h, w * 0.52 + 0.18, z + 0.03, { wash: 'taupe', line: 0.85, cell: 3 })
  arched(c, x, -0.3, w, h, w * 0.5, z + 0.055, { wash, line: 0.7, shade: [0.1, 0.1, 0.42, 0.42], hatch: 0, cell: 3 })
  for (let i = 1; i < 5; i++) {
    const px = x - w / 2 + (w * i) / 5
    const top = h + w * 0.5 * Math.sqrt(1 - ((px - x) / (w / 2)) ** 2)
    c.stroke([px, 0, z + 0.06], [px, top - 0.04, z + 0.06], OUT, 0.022, 0.018, { shy: 0.3 })
  }
  for (const y of [0.5, 1.5]) c.stroke([x - w / 2 + 0.03, y, z + 0.06], [x + w * 0.22, y, z + 0.06], OUT, 0.06, 0.02, { shy: 0.1 })
  for (let k = 0; k < 7; k++) {
    // the stones of the arch
    const a = (k / 6) * Math.PI
    const r0 = w * 0.5 + 0.02
    const r1 = r0 + 0.16
    c.stroke([x + Math.cos(a) * r0, h + Math.sin(a) * r0, z + 0.035], [x + Math.cos(a) * r1, h + Math.sin(a) * r1, z + 0.035], OUT, 0.025)
  }
  c.box(x - w * 0.75, -0.5, z, x + w * 0.75, 0.14, z + 0.5, { cell: 2 }, 'bu')
}

function shopFront(c: Carver, x: number, z: number, w: number, awning: WashName) {
  const r = c.rand
  arched(c, x, 0.78, w + 0.34, 2.0, 0.5, z + 0.03, { wash: 'taupe', line: 0.85, cell: 3 })
  arched(c, x, 0.92, w, 2.0, 0.34, z + 0.055, { ...BLACK })
  // the shutter, let down for a counter
  c.box(x - w / 2 - 0.08, 0.8, z, x + w / 2 + 0.08, 0.9, z + 0.72, { wash: 'wood', line: 0.8, cell: 2 }, 'b')
  for (const side of [-1, 1]) c.stroke([x + side * w * 0.42, 0.8, z + 0.62], [x + side * w * 0.42, 0.1, z + 0.02], [side, 0, 0.3], 0.06)
  const goods: WashName[] = ['ochre', 'straw', 'salmon', 'peach', 'green']
  const kind = pick(r, goods)
  for (let i = 0; i < 6; i++) if (r() < 0.86) c.ball(x - w * 0.4 + (i * w * 0.8) / 5, 1.0, z + 0.36 + r() * 0.16, 0.12 + r() * 0.05, { wash: kind, line: 0.55 }, 0.8)
  const y0 = 2.66
  const y1 = 3.06
  const reach = 1.15
  const n: Vec3 = [0, 0.92, 0.38]
  c.quad([x - w / 2 - 0.35, y0, z + reach], [x + w / 2 + 0.35, y0, z + reach], [x + w / 2 + 0.3, y1, z + 0.02], [x - w / 2 - 0.3, y1, z + 0.02], { wash: awning, cell: 1.4 })
  c.quad([x - w / 2 - 0.35, y0 - 0.04, z + 0.05], [x + w / 2 + 0.35, y0 - 0.04, z + 0.05], [x + w / 2 + 0.35, y0 - 0.02, z + reach], [x - w / 2 - 0.35, y0 - 0.02, z + reach], { shade: 0.9 })
  for (let i = 0; i <= 7; i++) {
    const px = x - w / 2 - 0.35 + ((w + 0.7) * i) / 7
    c.stroke([px, y0, z + reach], [lerp(px, x, 0.03), y1, z + 0.03], n, 0.03, 0.018, { shy: 0.3 })
  }
}

// ---------- houses ----------

export interface HouseSpec {
  x: number
  y: number
  z: number
  yaw: number
  w: number
  d: number
  storeys?: number
  roof?: 'gable' | 'eaves'
  wall?: WashName
  tile?: WashName
  framed?: boolean
  shop?: boolean
  /** Close to the walk: cut everything, not just the slots. */
  fine?: boolean
  jetty?: number
  door?: boolean
  /** Side walls that can be seen from the walk and so get windows: l(eft), r(ight), as one faces the front. */
  ends?: string
}

const WALLS: WashName[] = ['paper', 'paper', 'paper', 'peach', 'peach', 'taupe', 'blue', 'paper', 'salmon']
const TILES: WashName[] = ['rust', 'rust', 'rust', 'salmon', 'salmon', 'blue', 'taupe', 'rust']

/**
 * A burgher's house standing on x, y, z with its front towards +z (before turning).
 * Returns the tops of its chimneys, in world space.
 */
export function burgher(c: Carver, spec: HouseSpec): Vec3[] {
  const r = c.rand
  const { w, d, fine = true } = spec
  const storeys = spec.storeys ?? (r() < 0.55 ? 3 : 2)
  const roof = spec.roof ?? (r() < 0.62 ? 'gable' : 'eaves')
  const wall = spec.wall ?? pick(r, WALLS)
  const tile = spec.tile ?? pick(r, TILES)
  const framed = spec.framed ?? r() < 0.5
  const shop = spec.shop ?? r() < 0.42
  const jetty = spec.jetty ?? (fine ? 0.2 + r() * 0.22 : 0.12)
  const flake = tile === 'rust' ? 0.9 : tile === 'salmon' ? 0.25 : 0
  const amount = fine ? 0.62 : 0.42
  const smoke: Vec3[] = []
  const shutter = pick(r, ['salmon', 'blue', 'green', 'ochre', 'rust'] as const)
  const cell = fine ? 1.1 : 1.7

  c.at(spec.x, spec.y, spec.z, spec.yaw, () => {
    let y = -0.7
    let front = 0
    let hw = w / 2
    let top = 2.95 + r() * 0.45
    for (let i = 0; i < storeys; i++) {
      const ground = i === 0
      const under = ground ? 0.1 : 0.06
      const paint: Paint = { wash: ground && framed ? 'paper' : wall, shade: [under, under, 0.33, 0.33], hatch: DIAGONAL, cell }
      c.panel(-hw, y, hw, top, front, paint)
      c.quad([-hw, y, -d], [-hw, y, front], [-hw, top, front], [-hw, top, -d], { ...paint, shade: [0.04, 0.04, 0.2, 0.2], hatch: 38 })
      c.quad([hw, y, front], [hw, y, -d], [hw, top, -d], [hw, top, front], { ...paint, shade: [0.04, 0.04, 0.2, 0.2], hatch: 38 })
      for (const end of spec.ends ?? '') endWall(c, end === 'r' ? 1 : -1, hw, front, d, y, top, ground, framed && !ground)
      c.quad([hw, y, -d], [-hw, y, -d], [-hw, top, -d], [hw, top, -d], { ...paint, shade: 0.05, hatch: 38, cell: 2 })

      const bays = Math.max(2, Math.round((w - 0.4) / (fine ? 1.75 : 2.1)))
      const bay = (hw * 2 - 0.3) / bays
      const bx = (k: number) => -hw + 0.15 + bay * (k + 0.5)
      if (ground) {
        if (fine) {
          const left = r() < 0.5
          const at = left ? 0 : bays - 1
          if (spec.door !== false) door(c, bx(at), front, 1.02, pick(r, ['wood', 'rust', 'green', 'wood']))
          const rest = [...Array(bays).keys()].filter((k) => k !== at)
          if (shop && rest.length > 1) {
            const mid = left ? (bx(rest[0]) + bx(rest[1])) / 2 + 0.1 : (bx(rest[rest.length - 1]) + bx(rest[rest.length - 2])) / 2 - 0.1
            shopFront(c, mid, front, Math.min(2.1, bay * 1.35), pick(r, ['salmon', 'ochre', 'green', 'lead']))
          } else
            for (const k of rest) window_(c, bx(k), 1.05, front, { w: 0.72, h: 1.05, arch: r() < 0.4 })
          patches(c, -hw, 0.2, hw, top - 0.4, front + 0.01, 3)
          // weeds and grime where the wall meets the street
          for (let k = 0; k < w * 5; k++) {
            const gx = lerp(-hw + 0.1, hw - 0.1, r())
            c.stroke([gx, -0.02, front + 0.02], [gx + (r() - 0.5) * 0.12, 0.08 + r() * 0.2, front + 0.02], OUT, 0.03, 0.012, { shy: 0.8 })
          }
        } else for (let k = 0; k < bays; k++) window_(c, bx(k), 1.1, front, { fine: false, w: 0.6, h: 0.9 })
      } else {
        const sill = y + 0.92
        const wh = Math.min(1.12, top - sill - 0.42)
        for (let k = 0; k < bays; k++) {
          window_(c, bx(k), sill, front, { fine, w: Math.min(0.78, bay * 0.46), h: wh, shutters: fine && !framed && bay > 1.7 ? shutter : null })
          if (!fine) continue
          if (!framed) continue
          // below the sill, crosses and curved braces; the end bays carry the long struts
          const z = front + 0.026
          const x0 = bx(k) - bay / 2 + 0.09
          const x1 = bx(k) + bay / 2 - 0.09
          if (k === 0) timber(c, x1, y + 0.2, x0, sill - 0.1, z, 0.13)
          else if (k === bays - 1) timber(c, x0, y + 0.2, x1, sill - 0.1, z, 0.13)
          else if (r() < 0.6) {
            timber(c, x0, y + 0.2, x1, sill - 0.12, z, 0.12)
            timber(c, x1, y + 0.2, x0, sill - 0.12, z - 0.004, 0.12)
          }
        }
        if (framed && fine) {
          const z = front + 0.03
          for (let k = 0; k <= bays; k++) timber(c, clamp(-hw + 0.15 + bay * k, -hw + 0.09, hw - 0.09), y + 0.12, clamp(-hw + 0.15 + bay * k, -hw + 0.09, hw - 0.09), top - 0.14, z, 0.17)
          timber(c, -hw, sill - 0.13, hw, sill - 0.13, z + 0.006, 0.15)
          timber(c, -hw, top - 0.1, hw, top - 0.1, z + 0.006, 0.18)
        } else if (fine) patches(c, -hw, y + 0.3, hw, top - 0.5, front + 0.01, 2)
        // the beam the storey stands on
        if (fine) c.box(-hw - 0.02, y - 0.02, front - 0.1, hw + 0.02, y + 0.2, front + 0.05, { wash: 'wood', line: 0.75 }, 'b')
      }

      // step out for the next floor
      if (i + 1 < storeys) {
        const next = front + jetty
        c.quad([-hw - 0.05, top, front - 0.05], [hw + 0.05, top, front - 0.05], [hw + 0.05, top, next], [-hw - 0.05, top, next], { shade: 0.97, cell: 2 })
        if (fine)
          for (let k = 0; k <= w / 0.72; k++) {
            const jx = lerp(-hw + 0.1, hw - 0.1, k / Math.floor(w / 0.72))
            c.box(jx - 0.075, top - 0.17, front, jx + 0.075, top, next + 0.015, { wash: 'wood', line: 0.6, cell: 2 }, 'bt')
          }
        front = next
        hw += 0.05
      }
      y = top
      top += 2.5 + r() * 0.35
    }

    // ---------- roof ----------
    const eave = y
    const over = 0.42
    let ridge: number
    /** Height of the tiles at a point of the plan. */
    let roofAt: (x: number, z: number) => number
    if (roof === 'gable') {
      const X = hw + 0.34
      const pitch = 1.24 + r() * 0.3
      ridge = eave + X * pitch
      roofAt = (x) => ridge - Math.abs(x) * pitch
      const drop = 0.34 * pitch
      const zf = front + over
      const zb = -d - 0.15
      const slope: Paint = { wash: tile, flake, hatch: 90, cell }
      const k = 1 / Math.hypot(1, pitch)
      c.quad([X, eave - drop, zf], [X, eave - drop, zb], [0, ridge, zb], [0, ridge, zf], slope)
      c.quad([-X, eave - drop, zb], [-X, eave - drop, zf], [0, ridge, zf], [0, ridge, zb], slope)
      tiles(c, [X, eave - drop, zf], [X, eave - drop, zb], [0, ridge, zb], [0, ridge, zf], [pitch * k, k, 0], amount)
      tiles(c, [-X, eave - drop, zb], [-X, eave - drop, zf], [0, ridge, zf], [0, ridge, zb], [-pitch * k, k, 0], amount)
      // gable
      const gtop = ridge - 0.3
      c.quad([-hw, eave, front], [hw, eave, front], [0, gtop, front], [0, gtop, front], { wash: wall, shade: [0.05, 0.05, 0.34, 0.34], hatch: DIAGONAL, flat: true, cell })
      c.quad([hw, eave, -d], [-hw, eave, -d], [0, gtop, -d], [0, gtop, -d], { wash: wall, shade: [0.04, 0.04, 0.24, 0.24], hatch: DIAGONAL, flat: true, cell: 2 })
      for (const side of [-1, 1]) {
        // soffit and barge board
        const soffit: Vec3[] = [[side * X, eave - drop - 0.05, front - 0.02], [0, ridge - 0.05, front - 0.02], [0, ridge - 0.05, zf], [side * X, eave - drop - 0.05, zf]]
        if (side > 0) c.quad(soffit[1], soffit[0], soffit[3], soffit[2], { shade: 0.96, cell: 2 })
        else c.quad(soffit[0], soffit[1], soffit[2], soffit[3], { shade: 0.96, cell: 2 })
        const b0: Vec3 = [side * X, eave - drop - 0.2, zf + 0.02]
        const b1: Vec3 = [side * X, eave - drop + 0.04, zf + 0.02]
        const t0: Vec3 = [0, ridge - 0.24, zf + 0.02]
        const t1: Vec3 = [0, ridge + 0.05, zf + 0.02]
        if (side > 0) c.quad(t0, b0, b1, t1, { wash: 'wood', line: 0.8 })
        else c.quad(b0, t0, t1, b1, { wash: 'wood', line: 0.8 })
      }
      // attic floors
      const rise = gtop - eave
      const floors = Math.max(1, Math.floor(rise / 1.9))
      for (let f = 0; f < floors; f++) {
        const fy = eave + (f * rise) / (floors + 0.45)
        const half = hw * (1 - (fy + 1.25 - eave) / rise)
        if (fine && framed) {
          const wide = hw * (1 - (fy - eave) / rise)
          timber(c, -wide, fy + 0.08, wide, fy + 0.08, front + 0.03, 0.17)
          timber(c, -wide * 0.86, fy + 0.18, -half * 0.72, fy + (rise / (floors + 0.45)) * 0.92, front + 0.026, 0.12)
          timber(c, wide * 0.86, fy + 0.18, half * 0.72, fy + (rise / (floors + 0.45)) * 0.92, front + 0.026, 0.12)
        } else if (fine) {
          const wide = hw * (1 - (fy - eave) / rise)
          c.stroke([-wide, fy + 0.02, front + 0.01], [wide, fy + 0.02, front + 0.01], OUT, 0.05, 0.04, { shy: 0.1 })
        }
        const n = Math.max(1, Math.floor((half * 2) / 1.25))
        for (let q = 0; q < n; q++) window_(c, ((q + 0.5) / n - 0.5) * half * 2, fy + 0.5, front, { fine: false, w: 0.44, h: 0.66 })
      }
      if (fine && r() < 0.5) {
        // hoist for hauling goods up to the loft
        c.box(-0.09, gtop - 0.95, front, 0.09, gtop - 0.77, front + 0.95, { wash: 'wood', line: 0.7, cell: 2 }, 'b')
        c.stroke([0, gtop - 0.95, front + 0.85], [0, gtop - 2.3, front + 0.85], OUT, 0.03, 0.03, { shy: 0 })
      }
    } else {
      const zf = front + over
      const zb = -d - over
      const mid = (zf + zb) / 2
      const half = (zf - zb) / 2
      const pitch = 1.12 + r() * 0.24
      ridge = eave + half * pitch
      roofAt = (_x, z) => ridge - Math.abs(z - mid) * pitch
      const X = hw + 0.18
      const k = 1 / Math.hypot(1, pitch)
      const slope: Paint = { wash: tile, flake, hatch: 90, cell }
      const y0 = eave - 0.2
      c.quad([-X, y0, zf], [X, y0, zf], [X, ridge, mid], [-X, ridge, mid], slope)
      c.quad([X, y0, zb], [-X, y0, zb], [-X, ridge, mid], [X, ridge, mid], slope)
      tiles(c, [-X, y0, zf], [X, y0, zf], [X, ridge, mid], [-X, ridge, mid], [0, k, pitch * k], amount)
      if (!fine) tiles(c, [X, y0, zb], [-X, y0, zb], [-X, ridge, mid], [X, ridge, mid], [0, k, -pitch * k], amount * 0.7)
      c.quad([-X, y0 - 0.03, front - 0.05], [X, y0 - 0.03, front - 0.05], [X, y0 - 0.03, zf], [-X, y0 - 0.03, zf], { shade: 0.97, cell: 2 })
      for (const side of [-1, 1]) {
        const a: Vec3 = [side * hw, eave, side > 0 ? front : -d]
        const b: Vec3 = [side * hw, eave, side > 0 ? -d : front]
        const t: Vec3 = [side * hw, ridge - 0.12, mid]
        c.quad(a, b, t, t, { wash: wall, shade: [0.04, 0.04, 0.24, 0.24], hatch: 38, flat: true, cell: 1.6, line: 0.35 })
        if (spec.ends?.includes(side > 0 ? 'r' : 'l'))
          c.shift(side * hw, 0, mid, (side * Math.PI) / 2, () => {
            for (const [x, y] of [[-1.3, eave + 0.7], [0, eave + 0.7], [1.3, eave + 0.7], [0, eave + 2.6]]) window_(c, x, y, 0, { fine: false, w: 0.46, h: 0.66 })
            c.stroke([-half * 0.86, eave + 0.04, 0.02], [half * 0.86, eave + 0.04, 0.02], OUT, 0.055, 0.045, { shy: 0.1 })
          })
      }
      // dormers
      const rows = half * pitch > 3.4 ? 2 : 1
      for (let q = 0; q < rows; q++) {
        const n = Math.max(1, Math.round(w / 2.7) - q)
        const f = 0.16 + q * 0.36
        for (let j = 0; j < n; j++) dormer(c, ((j + 0.5) / n - 0.5) * (w - 0.6), lerp(y0, ridge, f), lerp(zf, mid, f), pitch, wall, tile)
      }
    }

    // chimney
    if (r() < 0.8) {
      const cx = (r() < 0.5 ? -1 : 1) * hw * (0.25 + r() * 0.3)
      const cz = -d * (0.25 + r() * 0.4)
      const base = roofAt(cx, cz)
      const h = Math.max(base + 1.2, ridge + 0.35) + r() * 0.5
      c.box(cx - 0.34, base - 1.2, cz - 0.34, cx + 0.34, h, cz + 0.34, { shade: 0.05, cell: 2 })
      c.box(cx - 0.43, h, cz - 0.43, cx + 0.43, h + 0.16, cz + 0.43, { cell: 2 })
      c.panel(cx - 0.16, h - 0.42, cx + 0.16, h - 0.12, cz + 0.36, BLACK)
      smoke.push(c.world(cx, h + 0.16, cz))
    }
  })
  return smoke
}

/** Windows, and timbers if it has them, on a side wall. `side` is 1 for the right-hand one. */
function endWall(c: Carver, side: number, hw: number, front: number, d: number, y: number, top: number, ground: boolean, framed: boolean) {
  const r = c.rand
  const half = (front + d) / 2
  c.shift(side * hw, 0, (front - d) / 2, (side * Math.PI) / 2, () => {
    const bays = Math.max(2, Math.round((half * 2) / 2.3))
    const bay = (half * 2 - 0.2) / bays
    const sill = ground ? 1.15 : y + 0.95
    const h = Math.min(1.05, top - sill - 0.4)
    for (let k = 0; k < bays; k++) {
      const x = -half + 0.1 + bay * (k + 0.5)
      if (ground && r() < 0.4) continue
      window_(c, x, sill, 0, { w: 0.66, h, arch: ground })
    }
    if (framed) {
      for (let k = 0; k <= bays; k++) {
        const x = clamp(-half + 0.1 + bay * k, -half + 0.09, half - 0.09)
        timber(c, x, y + 0.1, x, top - 0.12, 0.03, 0.17)
        if (k < bays && k % 2 === 0) timber(c, x + 0.1, y + 0.2, x + bay - 0.1, sill - 0.12, 0.024, 0.12)
      }
      for (const [at, wide] of [[sill - 0.13, 0.15], [top - 0.1, 0.18], [y + 0.1, 0.2]]) timber(c, -half, at, half, at, 0.036, wide)
    } else {
      patches(c, -half, y + 0.9, half, top - 0.4, 0.01, 4)
      if (!ground) c.stroke([-half, y + 0.02, 0.02], [half, y + 0.02, 0.02], OUT, 0.06, 0.05, { shy: 0.1 })
    }
  })
}

function dormer(c: Carver, x: number, y: number, z: number, pitch: number, wall: WashName, tile: WashName) {
  const w = 0.92
  const h = 0.92
  const back = z - (h + w * 0.5 * 1.3) / pitch - 0.2
  c.panel(x - w / 2, y - 0.1, x + w / 2, y + h, z, { wash: wall, line: 0.85, cell: 2 })
  for (const side of [-1, 1]) {
    const a: Vec3 = [x + (side * w) / 2, y - 0.1, side > 0 ? z : back]
    const b: Vec3 = [x + (side * w) / 2, y - 0.1, side > 0 ? back : z]
    c.quad(a, b, [b[0], y + h, b[2]], [a[0], y + h, a[2]], { wash: wall, shade: 0.2, cell: 2 })
  }
  const top = y + h + w * 0.62
  c.quad([x - w / 2, y + h, z], [x + w / 2, y + h, z], [x, top - 0.08, z], [x, top - 0.08, z], { wash: wall, line: 0.8, cell: 2 })
  const e = w / 2 + 0.13
  c.quad([x + e, y + h - 0.12, z + 0.16], [x + e, y + h - 0.12, back], [x, top, back], [x, top, z + 0.16], { wash: tile, line: 0.85, cell: 2 })
  c.quad([x - e, y + h - 0.12, back], [x - e, y + h - 0.12, z + 0.16], [x, top, z + 0.16], [x, top, back], { wash: tile, line: 0.85, cell: 2 })
  window_(c, x, y + 0.2, z, { fine: false, w: 0.46, h: 0.6 })
}

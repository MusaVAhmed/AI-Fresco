// The walk: 250 metres from the market square, out through the gate, over the fields to the hamlet.
// Everything else in the world is built around these numbers, and the player is kept to them.
import { clamp, fbm, lerp, smooth } from './util.ts'

interface Segment {
  x0: number
  z0: number
  x1: number
  z1: number
  halfW: number
}

const SEGMENTS: Segment[] = [
  { x0: -124, z0: 8, x1: -98, z1: 6, halfW: 5.5 }, // market square
  { x0: -98, z0: 6, x1: -72, z1: 4, halfW: 4.5 }, // street to the gate
  { x0: -72, z0: 4, x1: -44, z1: 2, halfW: 3.6 }, // gatehouse and causeway
  { x0: -44, z0: 2, x1: -18, z1: 4, halfW: 3.8 }, // down to the country
  { x0: -18, z0: 4, x1: 12, z1: 8, halfW: 5.2 }, // open road
  { x0: 12, z0: 8, x1: 42, z1: 3, halfW: 5.4 }, // meadow beneath the sun
  { x0: 42, z0: 3, x1: 72, z1: -3, halfW: 5.2 }, // witness ridge
  { x0: 72, z0: -3, x1: 100, z1: 1, halfW: 5.4 }, // down to the burning fields
  { x0: 100, z0: 1, x1: 124, z1: 3, halfW: 6.0 }, // hamlet
]

const PADS = [
  { x: -120, z: 8, r: 6.5 },
  { x: -82, z: 5, r: 5.5 },
  { x: -46, z: 2.2, r: 5.2 },
  { x: 6, z: 7.2, r: 6.0 },
  { x: 62, z: -1, r: 6.0 },
  { x: 118, z: 2.6, r: 7.2 },
]

/** The city ends at the gate; the causeway carries the road over the ditch to the country. */
export const GATE_X = -66
export const CAUSEWAY: [number, number] = [-61.5, -19]
export const EYE_HEIGHT = 1.72

/** Height of the open ground the road crosses, without the causeway. */
export function roadHeight(x: number) {
  const hill = smooth(26, 58, x) * (1 - smooth(78, 108, x)) * 3.2
  const beyond = smooth(146, 236, x) * 14
  return 2.0 + Math.sin(x * 0.025) * 0.35 + hill + beyond
}

/** Height underfoot. */
export function walkwayHeight(x: number) {
  return roadHeight(x) + smooth(-74, -56, x) * (1 - smooth(-36, -18, x)) * 3.8
}

export function pathZ(x: number) {
  for (const s of SEGMENTS) {
    if (x >= s.x0 && x <= s.x1) return lerp(s.z0, s.z1, (x - s.x0) / (s.x1 - s.x0))
  }
  // beyond the hamlet the road goes on without the walker, over the hill and out of sight
  return x < -124 ? 8 : 3 + 13 * smooth(136, 188, x) - 26 * smooth(176, 236, x)
}

/** Half the width of the paved or trodden way at x, including the round places where the stations are. */
export function halfWidth(x: number) {
  let w = 5.4
  for (const s of SEGMENTS) if (x >= s.x0 && x <= s.x1) w = s.halfW
  if (x > 124) w = lerp(6, 2.4, smooth(124, 158, x))
  // ease between segments of different width
  for (let i = 0; i + 1 < SEGMENTS.length; i++) {
    const at = SEGMENTS[i].x1
    if (Math.abs(x - at) < 3) w = lerp(SEGMENTS[i].halfW, SEGMENTS[i + 1].halfW, smooth(-3, 3, x - at))
  }
  for (const p of PADS) {
    const d = Math.abs(x - p.x)
    if (d < p.r) w = Math.max(w, Math.sqrt(p.r * p.r - d * d) - Math.abs(p.z - pathZ(x)) * 0.5)
  }
  return w
}

/** The lie of the land away from the road. */
export function landHeight(x: number, z: number) {
  const base = roadHeight(clamp(x, -140, 240))
  const d = Math.abs(z - pathZ(x))
  const country = smooth(-60, -46, x)
  const swell = (fbm(x * 0.021 + 3.1, z * 0.024 - 1.7, 3) - 0.42) * 15 * smooth(12, 64, d)
  const roll = Math.sin(x * 0.085 + z * 0.05 + 1.2) * 0.9 * smooth(10, 34, d)
  const rise = smooth(18, 110, d) * (z < 0 ? 5.5 : 7)
  const fields = base - 0.05 + (swell + roll + rise) * country
  const castle = (1 - country) * smooth(40, 74, -z) * 9 * smooth(-150, -120, x)
  // dry ditch and meadow under the causeway
  const low = smooth(-63, -58, x) * (1 - smooth(-27, -12, x)) * (1 - smooth(20, 44, d) * 0.7)
  const moat = smooth(-63, -60.5, x) * (1 - smooth(-54, -51, x)) * 1.5
  return fields + castle - low * 1.9 - moat
}

function toSegment(px: number, pz: number, s: Segment) {
  const dx = s.x1 - s.x0
  const dz = s.z1 - s.z0
  const t = clamp(((px - s.x0) * dx + (pz - s.z0) * dz) / (dx * dx + dz * dz || 1), 0, 1)
  const cx = s.x0 + dx * t
  const cz = s.z0 + dz * t
  return { dist: Math.hypot(px - cx, pz - cz), cx, cz }
}

/** Keeps a point on the walk. */
export function clampToWalkway(px: number, pz: number): { x: number; z: number } {
  const margin = 0.7
  for (const p of PADS) if (Math.hypot(px - p.x, pz - p.z) <= p.r - margin) return { x: px, z: pz }
  for (const s of SEGMENTS) if (toSegment(px, pz, s).dist <= s.halfW - margin) return { x: px, z: pz }
  let best = Infinity
  let out = { x: px, z: pz }
  const consider = (cx: number, cz: number, dist: number, allowed: number) => {
    if (dist - allowed >= best) return
    best = dist - allowed
    const k = allowed / Math.max(dist, 1e-4)
    out = { x: cx + (px - cx) * k, z: cz + (pz - cz) * k }
  }
  for (const s of SEGMENTS) {
    const r = toSegment(px, pz, s)
    consider(r.cx, r.cz, r.dist, s.halfW - margin)
  }
  for (const p of PADS) consider(p.x, p.z, Math.hypot(px - p.x, pz - p.z), p.r - margin)
  return out
}

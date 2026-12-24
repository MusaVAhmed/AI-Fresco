// The sky, and what happens in it, in the order the broadsheet tells it: night, sunrise, arcs and spheres, crosses,
// streaks and tubes, the fight, the fall, and last of all the spear.
// Ahead, to the left of the road, hangs Glaser's own arrangement, bent round the walker like a panorama.
// The rest of the sky is the same block printed again, a third of the sheet at a time, some of it in reverse and
// some of its spheres in the other colour, so that there is a war on in every direction.
import * as THREE from 'three'
import { Flock } from './cutouts.ts'
import type { Member, Print } from './cutouts.ts'
import { lerp, mulberry, smooth } from './util.ts'

/** Seconds from the first light to full day. */
const SUNRISE = 10

type Spot = readonly [x: number, y: number]

/** Metres per print unit, and how far off the print hangs. */
const SCALE = 0.16
const RADIUS = 150
const HUB = new THREE.Vector3(38, 98, 23)
/** Everything is turned this far towards the east, so that one walks into the sunrise. */
const TURN = 40
/** Being far off, the sheet goes along with the walker by this much, and is where it should be when they are at FROM. */
const FOLLOW = 0.6
const FROM = 6
const SUN: Spot = [783, 322]
/** How far from its middle the sun's rays reach. */
const RIM = 98
/** And with every last flame. */
const RAYS = 186

/** Where a spot on the broadsheet (in print units) hangs in the world. */
export function hang([px, py]: Spot) {
  const a = ((px - SUN[0]) * SCALE) / RADIUS + THREE.MathUtils.degToRad(TURN)
  return new THREE.Vector3(HUB.x + RADIUS * Math.sin(a), HUB.y - (py - SUN[1]) * SCALE, HUB.z - RADIUS * Math.cos(a))
}

/** How far the first sheet has gone along with someone at x. */
export const along = (x: number) => (x - FROM) * FOLLOW

/** In the narrow market the first sheet hangs higher, clear of the roofs. */
const lift = (x: number) => 38 * (1 - smooth(-104, -45, x))

/** The sheet in three parts: everything left of the sun, the pieces above and below it, everything to its right. */
const PARTS = { left: [0, 560], middle: [560, 960], right: [960, 1400] } as const

interface Reprint {
  part: keyof typeof PARTS
  /** Compass bearing of its middle and height of the sun's own level, in degrees, seen from x on the road. */
  bearing: number
  height: number
  x: number
  distance: number
  mirror?: boolean
  /** How far it goes along with the walker, as anything really far off seems to. */
  follow?: number
}

const REPRINTS: Reprint[] = [
  // ahead, over the road and the hamlet
  { part: 'left', bearing: 66, height: 24, x: 62, distance: 215, follow: 0.35 },
  { part: 'right', bearing: 94, height: 25, x: 62, distance: 215, follow: 0.35 },
  { part: 'middle', bearing: 118, height: 26, x: 62, distance: 215, follow: 0.35 },
  // south
  { part: 'left', bearing: 150, height: 27, x: 30, distance: 200, follow: 0.4, mirror: true },
  { part: 'right', bearing: 179, height: 24, x: 30, distance: 200, follow: 0.4, mirror: true },
  { part: 'middle', bearing: 204, height: 27, x: 30, distance: 200, follow: 0.4, mirror: true },
  // west, back over the town
  { part: 'left', bearing: 233, height: 26, x: -30, distance: 200, follow: 0.4 },
  { part: 'right', bearing: 262, height: 29, x: -30, distance: 200, follow: 0.4, mirror: true },
  { part: 'middle', bearing: 288, height: 27, x: -30, distance: 200, follow: 0.4 },
  // up against the left edge of the first sheet, over the great church
  { part: 'right', bearing: -36, height: 34, x: -46, distance: 132, mirror: true },
]

/** Loose pieces between the first sheet and the next: name, bearing and height in degrees, seen from the ridge. */
const LOOSE: Array<[name: string, bearing: number, height: number, mirror?: boolean]> = [
  ['tube-c', 41, 34, true],
  ['quad-b', 39.5, 24.5],
  ['cross-b', 47.5, 28],
  ['beam-red-c', 43.5, 17, true],
  ['orb-blue-8', 34.5, 30],
  ['orb-brown-5', 48, 20.5],
  ['orb-salmon-9', 36, 13.5],
  ['orb-blue-2', 47.5, 12.5],
  ['orb-salmon-4', 49, 36.5],
]

/** Where the spear comes to rest: below the sun and towards the east. */
const SPEAR: Spot = [1010, 520]

/** Without the sun there is a hole in the middle of the sheet. */
const PATCH: Array<[name: string, at: Spot]> = [
  ['cross-a', [742, 330]],
  ['orb-salmon-1', [690, 272]],
  ['orb-brown-4', [812, 268]],
  ['orb-blue-1', [818, 392]],
  ['orb-salmon-9', [900, 330]],
  ['orb-brown-1', [668, 372]],
]

// Those within the sun flew out at those standing on either side, and those in the great tubes flew back into the sun.
const FIGHTS: Array<[orb: string, other: Spot, bow: number, out: boolean]> = [
  ['orb-salmon-4', [372, 250], 9, true],
  ['orb-blue-13', [925, 116], -7, false],
  ['orb-brown-5', [1216, 416], 12, true],
  ['orb-salmon-9', [1040, 628], -10, false],
  ['orb-blue-2', [250, 330], -14, true],
  ['orb-brown-8', [1240, 512], 11, false],
  ['orb-blue-14', [560, 500], 5, true],
  ['orb-salmon-10', [186, 398], 13, false],
  ['orb-salmon-1', [1146, 230], -9, true],
]

function atRim([x, y]: Spot): Spot {
  const k = RIM / Math.hypot(x - SUN[0], y - SUN[1])
  return [lerp(SUN[0], x, k), lerp(SUN[1], y, k)]
}

interface Hung extends Member {
  home: THREE.Vector3
  roll: number
  phase: number
  sway: number
  /** Where on the road it is seen from as intended, and how far it goes along with the walker. */
  from: number
  follow: number
  /** Station that brings it, how long after, and the direction it comes from. */
  station: number
  delay: number
  entry: THREE.Vector3
  /** Seconds after the signal at which it drops out of the sky, or null if it stays. */
  drop: number | null
}

export function buildSky(scene: THREE.Scene, print: Print) {
  const r = mulberry(1561)

  const later = mulberry(414)
  const sunHome = hang(SUN)
  const bearingOf = (v: THREE.Vector3) => Math.atan2(v.x - HUB.x, HUB.z - v.z)

  /** When and from where a piece comes in: first round the sun, then further and further about the sky. */
  const entrance = (name: string, home: THREE.Vector3, roll: number, main: boolean) => {
    let away = Math.abs(bearingOf(home) - bearingOf(sunHome)) % (Math.PI * 2)
    if (away > Math.PI) away = Math.PI * 2 - away
    const delay = away * 1.5 + later() * 0.7
    if (name.startsWith('orb')) return { station: 0, delay: delay + 1.6, entry: main ? sunHome.clone().sub(home) : new THREE.Vector3(0, 14, 0) }
    const outward = new THREE.Vector3(home.x - HUB.x, 0, home.z - HUB.z).normalize()
    const right = new THREE.Vector3(-outward.z, 0, outward.x)
    const lengthwise = right.multiplyScalar(Math.cos(roll)).add(new THREE.Vector3(0, Math.sin(roll), 0))
    if (name.startsWith('beam')) return { station: 1, delay: delay + 0.9, entry: lengthwise.multiplyScalar(later() < 0.5 ? 130 : -130) }
    if (name.startsWith('tube')) return { station: 1, delay: delay + 1.9, entry: new THREE.Vector3(0, -home.y - 40, 0) }
    if (name === 'spear') return { station: 4, delay: 0, entry: lengthwise.multiplyScalar(230) }
    return { station: 1, delay, entry: new THREE.Vector3() }
  }

  const make = (name: string, home: THREE.Vector3, more: Partial<Hung> = {}): Hung => {
    const roll = THREE.MathUtils.degToRad(-print.info(name).angle) * (more.mirror ? -1 : 1)
    return {
      name,
      home,
      scale: SCALE,
      roll,
      phase: r() * Math.PI * 2,
      sway: name === 'sun' || name === 'spear' ? 0.25 : name.startsWith('orb') ? 1 : 0.6,
      from: FROM,
      follow: FOLLOW,
      drop: name.startsWith('orb') ? 0.2 + r() * 6.5 : null,
      ...entrance(name, home, roll, more.from === undefined),
      ...more,
    }
  }

  const hung: Hung[] = []
  const all = [...print.pieces].filter(([, p]) => p.sheet === 'sky').map(([name, p]): [string, Spot] => [name, p.at as unknown as Spot])
  for (const [name, at] of all) hung.push(make(name, hang(at)))
  for (const { part, bearing, height, x, distance, mirror = false, follow = 0 } of REPRINTS) {
    const [x0, x1] = PARTS[part]
    const scale = (SCALE * distance) / RADIUS
    const level = Math.tan(THREE.MathUtils.degToRad(height)) * distance
    const pieces = all.filter(([, at]) => at[0] >= x0 && at[0] < x1)
    if (part === 'middle') pieces.push(...PATCH)
    const middle = pieces.reduce((sum, [, at]) => sum + at[0], 0) / pieces.length
    for (const [name, at] of pieces) {
      const b = THREE.MathUtils.degToRad(bearing + TURN) + ((at[0] - middle) * (mirror ? -1 : 1) * SCALE) / RADIUS
      const home = new THREE.Vector3(x + Math.sin(b) * distance, level - (at[1] - 350) * scale, -Math.cos(b) * distance)
      hung.push(make(name, home, { scale, mirror, from: x, follow, other: name.startsWith('orb') && r() < 0.5 }))
    }
  }

  for (const [name, bearing, height, mirror = false] of LOOSE) {
    const b = THREE.MathUtils.degToRad(bearing + TURN)
    const far = RADIUS + 20
    hung.push(make(name, new THREE.Vector3(62 + Math.sin(b) * far, Math.tan(THREE.MathUtils.degToRad(height)) * far, -Math.cos(b) * far), { scale: 0.17, mirror, from: 62 }))
  }

  // three volleys for every pair, drawn larger than those that only hang there
  const fights = FIGHTS.flatMap(([name, other, bow, out], i) =>
    [0, 1, 2].map((volley) => {
      const [from, to] = out ? [atRim(other), other] : [other, atRim(other)]
      return { name, scale: SCALE * 1.4, a: hang(from), b: hang(to), bow: bow * (1 - volley * 0.8), offset: i * 0.381 + volley / 3, pace: 0.27 + (i % 4) * 0.03, from: FROM, follow: FOLLOW }
    }),
  )
  // elsewhere they go for each other
  const rest = hung.filter((h) => h.name.startsWith('orb') && h.from === 62 && h.follow < FOLLOW)
  for (let i = 0; i < 12; i++) {
    const one = rest[Math.floor(later() * rest.length)]
    const near = rest.filter((h) => h !== one && h.home.distanceTo(one.home) > 30 && h.home.distanceTo(one.home) < 90)
    if (!near.length) continue
    const two = near[Math.floor(later() * near.length)]
    fights.push({ name: one.name, scale: one.scale, a: one.home, b: two.home, bow: (later() - 0.5) * 26, offset: i * 0.29, pace: 0.24 + later() * 0.1, from: one.from, follow: one.follow })
  }

  // beams at the back, then the tubes, then everything round
  const layers = [
    { order: 2, has: (n: string) => n.startsWith('beam') },
    { order: 4, has: (n: string) => n.startsWith('tube') },
    { order: 5, has: (n: string) => !n.startsWith('beam') && !n.startsWith('tube') },
  ].map(({ order, has }) => {
    const pieces = hung.filter((h) => has(h.name))
    const flock = new Flock(print, order === 5 ? [...pieces, ...fights] : pieces, { order })
    scene.add(flock.mesh)
    return { pieces, flock }
  })
  const orbs = layers[2]

  const [sun, spear] = (['sun', 'spear'] as const).map((name) => {
    const mesh = print.cut(name, { scale: name === 'sun' ? SCALE : SCALE * 1.15, order: name === 'sun' ? 3 : 5.5, black: name === 'sun' ? undefined : 1 })
    scene.add(mesh)
    return { mesh, piece: make(name, hang(name === 'sun' ? (print.info(name).at as unknown as Spot) : SPEAR)) }
  })
  // the arcs are on the same block as the sun: at first it is printed only as far out as its rays go
  const { uv, at: middle, size } = print.info('sun')
  const grown = (sun.mesh.material as THREE.ShaderMaterial).uniforms.uGrown.value as THREE.Vector4
  const span = uv.z / size[0]
  grown.set(uv.x + uv.z / 2 + (SUN[0] - middle[0]) * span, uv.y + uv.w / 2 - ((SUN[1] - middle[1]) * uv.w) / size[1], RAYS * span, (size[1] * uv.z) / (size[0] * uv.w))

  let falling = -1
  /** Seconds since the sun began to rise, and since each station was reached; below 0 if that is still to come. */
  let dawn = -1
  let hurried = false
  const told = [-1, -1, -1, -1, -1]
  const at = new THREE.Vector3()
  const sunNow = new THREE.Vector3()

  // quick to get going, and slower the higher it stands
  const risen = () => Math.sin((Math.min(Math.max(dawn, 0) / SUNRISE, 1) * Math.PI) / 2)

  return {
    dawn() {
      if (dawn < 0) dawn = 0
    },
    /** Someone who walks on gets a quicker sunrise. */
    hurry(on: boolean) {
      hurried = on
    },
    tell(station: number) {
      for (let i = 0; i <= station; i++) if (told[i] < 0) told[i] = 0
    },
    darkness: () => 1 - smooth(0.05, 1, Math.max(dawn, 0) / SUNRISE),
    sunAt: () => sunNow,
    isDay: () => dawn >= SUNRISE * 0.85,
    /** Everything round falls out of the sky, one after another. */
    letFall() {
      if (falling < 0) falling = 0
    },
    /** `beat` is the time in steps, the way figures move in a toy theatre. */
    update(dt: number, beat: number, eye: THREE.Vector3) {
      if (falling >= 0) falling += dt
      // nothing else happens until the sun is up
      if (dawn >= 0) dawn += hurried ? dt * 2 : dt
      if (dawn > SUNRISE * 0.85) for (let i = 0; i < told.length; i++) if (told[i] >= 0) told[i] += dt
      const since = Math.floor(falling * 12) / 12
      const clock = told.map((t) => Math.floor(t * 12) / 12)
      const fury = smooth(0, 2.5, clock[2]) * (falling >= 0 ? 1 - smooth(0, 4, falling) : 1)

      const drift = (h: Hung) => {
        at.copy(h.home)
        at.x += (eye.x - h.from) * h.follow + Math.cos(beat * 0.5 + h.phase * 1.7) * 0.35 * h.sway
        at.y += Math.sin(beat * 0.7 + h.phase) * 0.55 * h.sway + (h.follow === FOLLOW ? lift(eye.x) : 0)
        if (fury > 0 && h.sway === 1) {
          at.x += Math.sin(beat * 2.6 + h.phase * 3) * 3.4 * fury
          at.y += Math.cos(beat * 3.1 + h.phase * 5) * 2.8 * fury
        }
        // the great tubes buck as they fire
        const buck = h.name.startsWith('tube') ? Math.sin(beat * 5 + h.phase * 3) * 0.09 * fury : 0
        return h.roll + buck + Math.sin(beat * 0.43 + h.phase) * 0.016 * h.sway
      }

      const face = (mesh: THREE.Mesh, turn: number) => {
        mesh.position.copy(at)
        mesh.lookAt(eye)
        mesh.rotateZ(turn)
      }
      let turn = drift(sun.piece)
      at.y -= (1 - risen()) * (sun.piece.home.y + lift(eye.x) + 26)
      face(sun.mesh, turn)
      sunNow.copy(at)
      grown.z = span * lerp(RAYS, 470, smooth(0.1, 2.6, clock[0]))

      // last of all, point first out of the east
      turn = drift(spear.piece)
      const came = smooth(0, 3.4, clock[4])
      at.addScaledVector(spear.piece.entry, 1 - came)
      spear.mesh.visible = clock[4] >= 0
      face(spear.mesh, turn)

      for (const { pieces, flock } of layers) {
        pieces.forEach((h, i) => {
          let turn = drift(h)
          const t = clock[h.station] - h.delay
          if (t <= 0) return flock.hang(i, at, eye, turn, 0)
          // spheres fly out and beams shoot in, tubes heave themselves up, crosses are stamped on
          const [takes, big] = h.name.startsWith('orb') ? [1.1, 0] : h.name.startsWith('beam') ? [0.7, 0.6] : h.name.startsWith('tube') ? [1.9, 1] : [0.34, 2.4]
          const p = Math.min(1, t / takes)
          const left = (1 - p) ** 3
          at.addScaledVector(h.entry, left)
          let grow = lerp(1, big, left)
          if (h.drop !== null && since > h.drop) {
            const t = since - h.drop
            at.y -= 5.5 * t * t
            at.x += t * 2.2
            turn -= t * 0.5
            if (at.y < -14) grow = 0
          }
          flock.hang(i, at, eye, turn, grow)
        })
        flock.moved()
      }

      fights.forEach((f, i) => {
        const p = (beat * f.pace + f.offset) % 1
        // once they have grown weary nobody sets out again
        const spent = falling >= 0 && falling > (1 - ((beat - falling) * f.pace + f.offset) % 1) / f.pace
        at.lerpVectors(f.a, f.b, p)
        at.y += Math.sin(p * Math.PI) * f.bow
        at.x += (eye.x - f.from) * f.follow
        orbs.flock.hang(orbs.pieces.length + i, at, eye, p * 5, spent ? 0 : smooth(0, 0.1, p) * (1 - smooth(0.9, 1, p)) * smooth(0, 0.5, clock[2] - i * 0.07))
      })
    },
  }
}

// "…and fell together from the sun and the sky down to the earth as though all were burning, and passed away
// there with great smoke." What happens when the walker has seen enough.
import * as THREE from 'three'
import { Carver } from './carve.ts'
import type { Print } from './cutouts.ts'
import { Rift } from './rift.ts'
import { along, hang } from './sky.ts'
import type { buildSky } from './sky.ts'
import { landHeight, walkwayHeight } from './route.ts'
import { clamp, lerp, smooth } from './util.ts'
import type { Vec3 } from './util.ts'

const FALL = 2.2 // seconds from the first movement to the blow

interface Fallen {
  orb: string
  from: readonly [number, number]
  x: number
  z: number
}
const FALLEN: Fallen[] = [
  { orb: 'orb-brown-9', from: [1173, 473], x: 112, z: -31 },
  { orb: 'orb-salmon-12', from: [1288, 425], x: 127, z: -26 },
  { orb: 'orb-blue-2', from: [1057, 547], x: 99, z: -41 },
]

// The two columns of smoke in the print; `foot` is where on the block they leave the ground, 0 left to 1 right.
const PLUMES: Array<{ name: 'plume-a' | 'plume-b'; x: number; z: number; scale: number; delay: number; mirror?: boolean }> = [
  { name: 'plume-b', x: 112, z: -32, scale: 0.155, delay: 0 },
  { name: 'plume-b', x: 127, z: -27.5, scale: 0.135, delay: 0.5, mirror: true },
  { name: 'plume-a', x: 99, z: -42, scale: 0.15, delay: 0.9 },
  { name: 'plume-a', x: 176, z: -30, scale: 0.2, delay: 1.8 },
  { name: 'plume-b', x: 170, z: 24, scale: 0.17, delay: 2.6 },
  { name: 'plume-a', x: 62, z: -96, scale: 0.2, delay: 3.2 },
]
const FOOT = { 'plume-a': 0.965, 'plume-b': 0.79 }

/** Turned earth and scorched grass round a fallen sphere. */
function crater(c: Carver, x: number, z: number) {
  const r = c.rand
  c.at(x, landHeight(x, z), z, r() * 6, () =>
    c.bend(2.4, () => {
      c.lathe([[4.3, -0.7], [3.5, 0.5], [2.7, 0.9], [1.9, 0.2]], 20, (k) => ({ wash: 'brown', same: k > 0, shade: k === 2 ? 0.7 : 0.2, line: 1 }))
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * Math.PI * 2 + r() * 0.2
        c.newThing()
        c.ball(Math.sin(a) * (3.3 + r() * 1.4), 0.25 + r() * 0.5, Math.cos(a) * (3.3 + r() * 1.4), 0.3 + r() * 0.45, { wash: 'brown', shade: [0.5, 0.5, 0.1, 0.1] }, 0.8, 0.3)
      }
    }),
  )
  for (let k = 0; k < 34; k++) {
    const a = (k / 34) * Math.PI * 2 + r() * 0.1
    const [r0, r1] = [4.6 + r(), 6.4 + r() * 5]
    const at = (q: number): Vec3 => [x + Math.sin(a) * q, landHeight(x + Math.sin(a) * q, z + Math.cos(a) * q) + 0.03, z + Math.cos(a) * q]
    c.stroke(at(r0), at(r1), [0, 1, 0], 0.3, 0.03, { shy: 0.1 })
  }
}

/** Tongues of flame, flat, facing the road. */
function flames(c: Carver, x: number, z: number) {
  const r = c.rand
  c.at(x, landHeight(x, z) + 0.2, z, -0.15, () => {
    for (let k = 0; k < 9; k++) {
      const px = -4.2 + k * 1.05 + (r() - 0.5) * 0.5
      const h = (2.1 + r() * 2.2) * (1 - Math.abs(k - 4) * 0.08)
      const w = 0.55 + r() * 0.3
      const lean = (r() - 0.7) * 1.1
      const tongue = (size: number, zed: number, wash: 'lead' | 'straw') => {
        c.newThing()
        c.sheet(
          (s, t) => {
            const body = Math.pow(Math.sin(Math.PI * Math.min(1, t * 0.82 + 0.18)), 0.8) * w * size
            return [px + (s * 2 - 1) * body + lean * t * t * size + Math.sin(t * 5 + k) * 0.14 * size, t * h * size, 2.4 + zed + (k % 2) * 0.25]
          },
          4,
          10,
          { wash, line: wash === 'lead' ? 1.1 : 0.7, hatch: 80 },
        )
      }
      tongue(1, 0, 'lead')
      tongue(0.56, 0.06, 'straw')
    }
  })
}

/** What streams out behind a falling sphere, along +x and one long. */
function tail(c: Carver) {
  const r = c.rand
  c.at(0, 0, 0, 0, () =>
    c.bend(0, () => {
      const lick = (y: number, half: number, long: number, wash: 'lead' | 'straw' | 'peach', z: number) => {
        const phase = r() * 6
        const slant = y * (0.7 + r() * 0.7)
        c.newThing()
        c.sheet(
          (s, t) => {
            const body = half * (1 - s) ** 0.72 * (1 + 0.24 * Math.sin(s * 11 + phase)) * smooth(-0.04, 0.05, s)
            return [s * long, y + slant * s + Math.sin(s * 7 + phase) * 0.028 * s + (t * 2 - 1) * body, z]
          },
          22,
          2,
          { wash, line: wash === 'lead' ? 1.15 : 0.7, hatch: 0, shade: 0 },
        )
      }
      // long licks at the back, short ones over them, pale at the heart
      lick(0, 0.1, 0.9 + r() * 0.1, 'lead', 0)
      for (const s of [-1, 1]) lick(s * 0.055, 0.062, 0.52 + r() * 0.24, 'lead', 0.002)
      lick(0, 0.062, 0.6 + r() * 0.1, 'peach', 0.004)
      for (const s of [-1, 1]) lick(s * 0.034, 0.03, 0.3 + r() * 0.16, 'straw', 0.006)
    }),
  )
}

export function buildOmens(
  scene: THREE.Scene,
  print: Print,
  page: THREE.Texture,
  sky: ReturnType<typeof buildSky>,
  materials: [THREE.ShaderMaterial, THREE.ShaderMaterial],
) {
  const riftPosition = new THREE.Vector3(120, walkwayHeight(120) + 2.2, 2.6)
  const rift = new Rift(scene, riftPosition, page)

  const carve = (seed: number, cut: (c: Carver, x: number, z: number) => void) => {
    const c = new Carver(seed)
    for (const f of FALLEN) cut(c, f.x, f.z)
    const group = c.build(...materials)
    group.visible = false
    scene.add(group)
    return group
  }
  const craters = carve(3, crater)
  const fire = [carve(5, flames), carve(6, flames), carve(8, flames)]

  const falling = FALLEN.map(({ orb, from, x, z }, i) => {
    const mesh = print.cut(orb, { scale: 1, order: 5.4 })
    const size = mesh.scale.clone()
    const streak = new THREE.Group()
    const frames = [21, 22, 23].map((seed) => {
      const c = new Carver(seed + i * 5)
      tail(c)
      return c.build(...materials)
    })
    streak.add(...frames)
    mesh.visible = streak.visible = false
    scene.add(mesh, streak)
    return { mesh, size, streak, frames, home: hang(from), a: hang(from), b: new THREE.Vector3(x, landHeight(x, z) + 1.5, z), lag: i * 0.12 }
  })

  const plumes = PLUMES.map((p, i) => {
    const pivot = new THREE.Group()
    pivot.position.set(p.x, landHeight(p.x, p.z) - (p.x > 150 || p.z < -80 ? 4 : 0.4), p.z)
    const mesh = print.cut(p.name, { scale: p.scale, mirror: p.mirror, order: 5.9 - i * 0.01, black: 1 })
    const foot = p.mirror ? 1 - FOOT[p.name] : FOOT[p.name]
    mesh.position.set((0.5 - foot) * mesh.scale.x, mesh.scale.y / 2, 0)
    pivot.add(mesh)
    pivot.visible = false
    scene.add(pivot)
    return { ...p, pivot, phase: i * 1.9 }
  })

  let elapsed = -1
  let struck = false
  let shake = 0
  let open = 0
  const at = new THREE.Vector3()
  const before = new THREE.Vector3()
  const back = new THREE.Vector3()
  const right = new THREE.Vector3()
  const up = new THREE.Vector3()

  return {
    riftPosition,
    isStarted: () => elapsed >= 0,
    isRiftOpen: () => elapsed > FALL + 1.2,
    getShake: () => shake,
    /** `x` is where on the road the walker is. */
    trigger(x: number) {
      if (elapsed >= 0) return
      elapsed = 0
      for (const f of falling) f.a.copy(f.home).setX(f.home.x + along(x))
      sky.letFall()
    },
    update(dt: number, beat: number, eye: THREE.Vector3) {
      shake = Math.max(0, shake - dt * 1.4)
      if (elapsed < 0) return
      elapsed += dt
      const step = Math.floor(elapsed * 12) / 12

      for (const f of falling) {
        const where = (t: number, out: THREE.Vector3) => {
          const p = clamp(t / (FALL + f.lag), 0, 1)
          out.lerpVectors(f.a, f.b, p * p * 0.4 + p * 0.6)
          out.y = lerp(f.a.y, f.b.y, p * p)
          return p
        }
        const p = where(step, at)
        f.mesh.visible = true
        f.mesh.position.copy(at)
        f.mesh.scale.copy(f.size).multiplyScalar(lerp(0.16, 0.095, p))
        f.mesh.lookAt(eye)
        f.mesh.rotateZ(p < 1 ? -step * 3 : 0.4)
        f.streak.visible = p > 0.03 && p < 1
        if (!f.streak.visible) continue
        // laid along the way it came, as seen from where one stands, and a little behind the sphere
        where(step - 0.12, before)
        f.streak.position.copy(at).addScaledVector(back.subVectors(at, eye).normalize(), 0.5)
        f.streak.lookAt(eye)
        right.set(1, 0, 0).applyQuaternion(f.streak.quaternion)
        up.set(0, 1, 0).applyQuaternion(f.streak.quaternion)
        back.subVectors(before, at)
        f.streak.rotateZ(Math.atan2(back.dot(up), back.dot(right)))
        const across = f.mesh.scale.x
        f.streak.scale.set(across * 5.2 * smooth(0, 0.3, p), across * 4.4, across)
        f.frames.forEach((g, k) => (g.visible = k === Math.floor(step * 9) % f.frames.length))
      }

      const after = step - FALL
      if (after < 0) return
      if (!struck) {
        struck = true
        shake = 1
        craters.visible = true
      }
      const flicker = Math.floor(beat * 0.75 * 8) % fire.length
      fire.forEach((g, i) => (g.visible = i === flicker))

      for (const p of plumes) {
        const t = clamp((after - p.delay) / 4.2, 0, 1)
        p.pivot.visible = t > 0
        if (!t) continue
        const grown = 1 - (1 - t) ** 3
        p.pivot.scale.set(0.3 + 0.7 * grown + Math.sin(beat * 0.9 + p.phase) * 0.018, Math.max(grown, 0.02) + Math.sin(beat * 0.7 + p.phase) * 0.02, 1)
        p.pivot.rotation.set(0, Math.atan2(eye.x - p.x, eye.z - p.z), Math.sin(beat * 0.6 + p.phase) * 0.022)
      }

      open = smooth(1.2, 3.1, after)
      rift.update(open, beat)
    },
  }
}

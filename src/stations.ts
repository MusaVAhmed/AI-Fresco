// The five stations of the walk: a wayside shrine at the roadside, and a numeral painted on the road.
import * as THREE from 'three'
import type { Carver } from './carve.ts'
import { Carver as Bench, warp } from './carve.ts'
import type { Print } from './cutouts.ts'
import { arched } from './town.ts'
import { pennant } from './walls.ts'
import { halfWidth, landHeight, pathZ, walkwayHeight } from './route.ts'
import { lerp } from './util.ts'
import type { Vec3 } from './util.ts'

export interface Station {
  id: number
  roman: string
  title: string
  caption: string
  pos: [number, number]
  radius: number
  visited: boolean
}

interface StationPlan {
  roman: string
  title: string
  caption: string
  pos: [number, number]
  /** Where the shrine stands: along the road, which side, and how far outside its edge. */
  shrine: [x: number, side: 1 | -1, out: number]
  /** The piece of the print shown in its niche. */
  picture: string
}

const PLANS: StationPlan[] = [
  {
    roman: 'I',
    title: 'Two Blood-Red Arcs',
    caption:
      'At daybreak between four and five o’clock, two blood-red curved arcs like the waning moon appeared across the rising sun, filled with dull, iron-colored, and black spheres.',
    pos: [-108, 7],
    shrine: [-105.4, -1, 0.75],
    picture: 'sun',
  },
  {
    roman: 'II',
    title: 'Crosses, Streaks & Great Tubes',
    caption:
      'Between the globes stood blood-red crosses and tapered streaks thick behind and slender like reeds before, flanked by two great iron tubes holding three, four, or more spheres.',
    pos: [-27, 4],
    shrine: [-24.4, -1, 0.7],
    picture: 'cross-a',
  },
  {
    roman: 'III',
    title: 'The Battle in the Sun',
    caption:
      'They began to fight one another: spheres from within the sun flew out to those on either side, while those in the great tubes flew back into the sun—battling fiercely for over an hour.',
    pos: [6, 7.2],
    shrine: [9, -1, 1.0],
    picture: 'quad-b',
  },
  {
    roman: 'IV',
    title: 'Falling as Though Burning',
    caption:
      'When the struggle raged fiercest, they grew weary and fell together from the sun and the tubes down to the earth, “as though all were burning,” vanishing in great columns of smoke.',
    pos: [62, -1],
    shrine: [64.5, 1, 1.0],
    picture: 'plume-b',
  },
  {
    roman: 'V',
    title: 'The Great Black Spear',
    caption:
      'After all this appeared a vast black spear whose shaft pointed back toward the sun—witnessed by many men and women inside Nuremberg and beyond the gates.',
    pos: [112, 2.2],
    shrine: [110.4, -1, 1.0],
    picture: 'spear',
  },
]

/** Roman numerals in broad strokes. `place` turns (across, up) on the lettering's own plane into a point. */
function numeral(c: Carver, text: string, h: number, place: (u: number, v: number) => Vec3, n: Vec3, heavy = 0.13) {
  const width = (ch: string) => (ch === 'V' ? 0.78 : 0.3)
  let u = -[...text].reduce((w, ch) => w + width(ch), 0) / 2
  const line = (u0: number, v0: number, u1: number, v1: number, w: number) => c.stroke(place(u0 * h, v0 * h), place(u1 * h, v1 * h), n, w * h, w * h * 0.92, { shy: 0 })
  for (const ch of text) {
    const m = u + width(ch) / 2
    if (ch === 'V') {
      line(m - 0.3, 0.5, m + 0.01, -0.5, heavy)
      line(m + 0.3, 0.5, m, -0.5, heavy * 0.6)
      for (const s of [-1, 1]) line(m + s * 0.3 - 0.13, 0.5, m + s * 0.3 + 0.13, 0.5, heavy * 0.4)
    } else {
      line(m, 0.5, m, -0.5, heavy)
      for (const s of [-1, 1]) line(m - 0.14, s * 0.5, m + 0.14, s * 0.5, heavy * 0.4)
    }
    u += width(ch)
  }
}

const UP: Vec3 = [0, 1, 0]
const LONG = 1.45

function ring(c: Carver, x: number, z: number, roman: string, fresh: boolean) {
  const y = (q: number) => walkwayHeight(q) + 0.03
  const on = (r0: number, a: number): Vec3 => {
    // longer than it is wide, so that it still looks round to someone walking up to it
    const px = x + Math.cos(a) * r0 * LONG
    return [px, y(px), z + Math.sin(a) * r0]
  }
  c.bend(0.35, () => {
    c.newThing()
    const [r0, r1] = [1.5, 1.86]
    c.sheet((s, t) => on(lerp(r1, r0, t), -s * Math.PI * 2), 40, 1, { wash: fresh ? 'lead' : 'paper', line: fresh ? 1 : 0.7, hatch: 0 })
    if (!fresh)
      for (let k = 0; k < 40; k++) {
        const a = (k / 40) * Math.PI * 2
        c.stroke(on(r0 + 0.05, a), on(r1 - 0.05, a + 0.09), UP, 0.05, 0.03, { shy: 0.1 })
      }
    // read by someone walking east: up is ahead, right is south
    numeral(c, roman, 1.5, (u, v) => [x + v * LONG, y(x + v * LONG), z + u], UP, 0.17)
  })
}

export function buildStations(scene: THREE.Scene, print: Print, c: Carver, materials: [THREE.ShaderMaterial, THREE.ShaderMaterial]) {
  const stations: Array<Station & { show: () => void }> = PLANS.map((plan, id) => {
    const [sx, side, out] = plan.shrine
    const sz = pathZ(sx) + side * (halfWidth(sx) + out)
    const paved = sx < -20
    const sy = paved ? walkwayHeight(sx) : landHeight(sx, sz)
    // turned half to the road and half to whoever comes along it from the town
    const yaw = side < 0 ? -0.62 : Math.PI + 0.62

    c.at(sx, sy, sz, yaw, () => {
      const stone = { wash: 'taupe', line: 0.9 } as const
      c.lathe([[0.62, -0.5], [0.62, 0.18], [0.44, 0.19], [0.44, 0.36], [0.24, 0.4]], 8, (k) => ({ ...stone, shade: k % 2 ? 0 : 0.06 }))
      c.lathe([[0.19, 0.36], [0.16, 1.62]], 8, { ...stone, wash: 'paper', shade: 0.04 })
      c.lathe([[0.16, 1.6], [0.4, 1.86], [0.42, 1.98]], 8, (k) => ({ ...stone, shade: k ? 0.04 : 0.3 }))
      // the little house with the picture in it
      c.box(-0.4, 1.98, -0.3, 0.4, 2.86, 0.24, { ...stone, wash: 'paper', shade: 0.03 }, 'u')
      arched(c, 0, 2.06, 0.66, 2.62, 0.17, 0.255, { wash: 'taupe', line: 0.7, cell: 3 })
      const e = 0.13
      const ridge = 3.34
      for (const s of [1, -1]) {
        const X = s * (0.4 + e)
        const [a, b] = s > 0 ? [0.36, -0.42] : [-0.42, 0.36]
        c.quad([X, 2.78, a], [X, 2.78, b], [0, ridge, b], [0, ridge, a], { wash: 'rust', flake: 0.5, hatch: 90, line: 1 })
      }
      c.quad([-0.4, 2.86, 0.24], [0.4, 2.86, 0.24], [0, ridge - 0.08, 0.24], [0, ridge - 0.08, 0.24], { ...stone, wash: 'peach' })
      c.quad([0.4, 2.86, -0.3], [-0.4, 2.86, -0.3], [0, ridge - 0.08, -0.3], [0, ridge - 0.08, -0.3], stone)
      c.lathe([[0.03, ridge - 0.05], [0.03, ridge + 0.16], [0.09, ridge + 0.22], [0.001, ridge + 0.32]], 6, { shade: 1, line: 0 })
      c.panel(-0.2, 0.86, 0.2, 1.24, 0.205, { line: 0.8 })
      numeral(c, plan.roman, 0.26, (u, v) => [u, 1.05 + v, 0.215], [0, 0, 1], 0.17)
    })

    const info = print.info(plan.picture)
    const picture = print.cut(plan.picture, { scale: Math.min(0.58 / info.size[0], 0.6 / info.size[1]), solid: true, order: 1.5 })
    const spot = new THREE.Vector3(0, 2.4, 0.275).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw).add(new THREE.Vector3(sx, sy, sz))
    picture.position.copy(warp(spot))
    picture.rotation.set(0, yaw, 0)
    if (plan.picture !== 'spear') picture.rotateZ(THREE.MathUtils.degToRad(-info.angle))
    scene.add(picture)

    const [fresh, seen] = [true, false].map((isNew) => {
      const bench = new Bench(700 + id)
      ring(bench, plan.pos[0], plan.pos[1], plan.roman, isNew)
      bench.at(sx, sy, sz, 0, () => pennant(bench, 0, 0, -side * -0.42, 5.4, isNew ? 'lead' : 'black', 0.2, 1.15))
      const group = bench.build(...materials)
      scene.add(group)
      return group
    })
    seen.visible = false
    return {
      id,
      roman: plan.roman,
      title: plan.title,
      caption: plan.caption,
      pos: plan.pos,
      // right across the road, so that nobody can slip past one along the edge
      radius: halfWidth(plan.pos[0]) + 0.6,
      visited: false,
      show() {
        fresh.visible = !this.visited
        seen.visible = this.visited
      },
    }
  })
  return stations
}

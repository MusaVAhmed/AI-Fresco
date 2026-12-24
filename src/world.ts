// The whole broadsheet as a place: about 250 metres from the market square of Nuremberg to the burning fields.
//
//   x -131..-70   the town: market square, street, great church, castle      city.ts, town.ts
//   x  -75..-19   gatehouse, city wall, causeway over the ditch              walls.ts
//   x  -19..100   the road, fields, hills, and people looking up             land.ts, folk.ts
//   x  100..145   the hamlet, where the spheres come down                    city.ts, omens.ts
//
// Overhead is Glaser's own sky (sky.ts), cut from the print by tools/cut_print.py.
import * as THREE from 'three'
import type { SheetLoader } from './sheet.ts'
import { Carver, strokeCount } from './carve.ts'
import { buildCity, buildHamlet } from './city.ts'
import { Flock, Print } from './cutouts.ts'
import { buildFolk } from './folk.ts'
import { buildCountry, buildFields, buildHills, buildRoad } from './land.ts'
import { buildOmens } from './omens.ts'
import { solidMaterial, strokeMaterial } from './press.ts'
import { clampToWalkway, landHeight, pathZ, walkwayHeight } from './route.ts'
import { buildSky } from './sky.ts'
import { buildStations } from './stations.ts'
import { buildCauseway, buildGatehouse, buildWalls } from './walls.ts'
import { lerp, mulberry } from './util.ts'
import type { Vec3 } from './util.ts'

export { EYE_HEIGHT, walkwayHeight } from './route.ts'

export interface WorldOptions {
  loader: SheetLoader
  anisotropy: number
  /** 0..1, how much of the fine cutting to do; phones get by with less. */
  detail: number
}

/** Everything the sun has to shine on. */
export const SHADOW_BOX = new THREE.Box3(new THREE.Vector3(-138, -2, -64), new THREE.Vector3(152, 26, 58))

/** Parts of the print that stand in the distance like flats in a theatre: name, x, z, metres per unit, always turned to the walker. */
const FLATS: Array<[name: string, x: number, z: number, scale: number, mirror?: boolean]> = [
  ['church', 22, -78, 0.125],
  ['hamlet', 40, -74, 0.125],
  ['tents', 84, -76, 0.135],
  ['hamlet', 116, 62, 0.13, true],
  ['church', 48, 70, 0.12, true],
  ['tents', 8, 76, 0.13, true],
]

/** Glaser's little trees, scattered over the far fields in twos and threes, clear of the flats. */
function groves() {
  const r = mulberry(41)
  const trees: typeof FLATS = []
  while (trees.length < 58) {
    const x = lerp(-34, 214, r())
    const z = pathZ(x) + (r() < 0.5 ? -1 : 1) * lerp(62, 112, r())
    const near = FLATS.some(([, fx, fz]) => Math.abs(fx - x) < 15 && Math.abs(fz - z) < 24)
    if (near) continue
    const n = 1 + Math.floor(r() * 3)
    for (let i = 0; i < n; i++) trees.push([r() < 0.5 ? 'tree-a' : 'tree-b', x + i * 5.5 + r() * 3, z + (r() - 0.5) * 7, 0.1 + r() * 0.045, r() < 0.5])
  }
  return trees
}

export function buildWorld({ loader, anisotropy, detail }: WorldOptions) {
  const scene = new THREE.Scene()
  const print = new Print(loader, anisotropy)
  const materials: [THREE.ShaderMaterial, THREE.ShaderMaterial] = [solidMaterial(), strokeMaterial()]

  const c = new Carver(15610414, detail)
  const chimneys: Vec3[] = buildCity(c)
  buildGatehouse(c)
  buildWalls(c)
  buildCauseway(c)
  buildRoad(c)
  buildFields(c)
  buildHills(c)
  buildCountry(c)
  chimneys.push(...buildHamlet(c))
  const folk = buildFolk(scene, print, c)
  const stations = buildStations(scene, print, c, materials)
  const carved = c.build(...materials)
  scene.add(carved)

  const sky = buildSky(scene, print)
  const omens = buildOmens(scene, print, loader.load('page'), sky, materials)

  // Glaser's whole town, standing behind ours
  const town = print.cut('city', { scale: 0.27, order: 5.6, shaded: true })
  town.position.set(-70, 7 + town.scale.y / 2, -112)
  town.rotation.y = 0.3
  scene.add(town)

  const standing = [
    ...[...FLATS, ...groves()]
      .sort((a, b) => Math.abs(b[2]) - Math.abs(a[2]))
      .map(([name, x, z, scale, mirror]) => ({ name, scale, mirror, foot: new THREE.Vector3(x, landHeight(x, z) - 0.4, z), sway: 0 })),
    // smoke from the chimneys, as he cut it: a loop with a tail
    ...chimneys
      .filter((_, i) => i % 2 === 0)
      .map(([x, y, z], i) => ({ name: ['curl-a', 'curl-b', 'curl-c'][i % 3], scale: 0.058 + (i % 4) * 0.007, mirror: i % 5 === 0, foot: new THREE.Vector3(x, y - 0.1, z), sway: 0.05 })),
  ]
  const flats = new Flock(print, standing, { order: 5.7, solid: true })
  scene.add(flats.mesh)

  const eye = new THREE.Vector3()
  return {
    scene,
    alcoves: stations,
    /** Puts everything where it should be for a walker whose eyes are at `from`. */
    update(dt: number, time: number, from: THREE.Vector3) {
      eye.copy(from)
      // nothing here moves smoothly: it is all pushed about by hand, eight or so times a second
      const beat = Math.floor(time * 9) / 9
      sky.update(dt, beat, eye)
      omens.update(dt, beat, eye)
      folk.update(eye, beat)
      standing.forEach(({ foot, sway }, i) => flats.stand(i, foot, eye, Math.sin(beat * 1.1 + i * 2.4) * sway))
      flats.moved()
      for (const s of stations) s.show()
    },
    /** The sun starts to come up. */
    dawn: sky.dawn,
    hurryDawn: sky.hurry,
    isDay: sky.isDay,
    /** The walker has reached this station (0 to 4), and what it tells of happens. */
    tell: sky.tell,
    /** 1 before dawn, 0 by day. */
    darkness: sky.darkness,
    sunAt: sky.sunAt,
    triggerOrbImpact: omens.trigger,
    isImpactStarted: omens.isStarted,
    isRiftOpen: omens.isRiftOpen,
    riftPosition: omens.riftPosition,
    getShake: omens.getShake,
    groundAt: (x: number) => walkwayHeight(x),
    clampToWalkway,
    counts: { strokes: strokeCount(scene), meshes: scene.children.length + carved.children.length },
  }
}

export type World = ReturnType<typeof buildWorld>

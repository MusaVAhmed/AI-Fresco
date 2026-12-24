// Glaser's own witnesses, stood up in the world. Same two blocks, other coats, as any workshop would have done.
import * as THREE from 'three'
import type { Carver } from './carve.ts'
import { SWAPS } from './cutouts.ts'
import type { Print } from './cutouts.ts'
import { landHeight, pathZ, walkwayHeight } from './route.ts'

type Figure = [name: 'man-blue' | 'man-red', x: number, offset: number, mirror: boolean, coat: keyof typeof SWAPS, tall: number]

// offset is measured from the middle of the road; everyone keeps clear of the walk
const FIGURES: Figure[] = [
  // market square
  ['man-blue', -112.4, -7.6, false, 'none', 1.78],
  ['man-red', -110.6, -8.6, true, 'none', 1.72],
  ['man-red', -103.0, -10.9, false, 'redBlue', 1.7],
  ['man-blue', -108.2, -14.6, true, 'redBlue', 1.75],
  ['man-red', -123.4, -12.6, false, 'green', 1.66],
  // by the gate
  ['man-blue', -76.4, -5.9, false, 'redBlue', 1.8],
  ['man-red', -87.8, 5.9, true, 'none', 1.72],
  // on the road
  ['man-red', 15.5, -7.6, false, 'redBlue', 1.72],
  ['man-blue', -1.5, -8.4, true, 'none', 1.76],
  // the ridge: this is where the print has them
  ['man-blue', 54.6, -7.4, false, 'none', 1.8],
  ['man-red', 57.4, -8.6, false, 'none', 1.74],
  ['man-red', 60.4, -7.9, true, 'green', 1.66],
  ['man-blue', 65.6, -7.8, false, 'redBlue', 1.76],
  ['man-red', 68.6, -8.8, false, 'redBlue', 1.72],
  ['man-blue', 74.2, 7.6, true, 'grey', 1.78],
  // running from the fire
  ['man-red', 91.5, -7.6, true, 'none', 1.72],
  ['man-blue', 104.4, 8.4, true, 'none', 1.74],
]

export function buildFolk(scene: THREE.Scene, print: Print, c: Carver) {
  const people = FIGURES.map(([name, x, offset, mirror, coat, tall], i) => {
    const z = pathZ(x) + offset
    const y = x < -62 ? walkwayHeight(Math.min(x, -74)) : landHeight(x, z)
    const height = print.info(name).size[1]
    const mesh = print.cut(name, { scale: tall / height, mirror, swap: SWAPS[coat], solid: true, order: 6 })
    mesh.position.set(x, y + tall / 2 - 0.02, z)
    scene.add(mesh)
    // a few strokes of shadow so they stand on something
    for (let k = 0; k < 5; k++) c.stroke([x - 0.42 + k * 0.05, y + 0.01, z + 0.06 + k * 0.09], [x + 0.5 - k * 0.07, y + 0.01, z + 0.08 + k * 0.09], [0, 1, 0], 0.045, 0.02, { shy: 0.2 })
    return { mesh, x, z, phase: i * 1.7 }
  })
  return {
    update(eye: THREE.Vector3, beat: number) {
      for (const p of people) {
        // paper figures turn to face whoever looks, and shift their weight now and then
        p.mesh.rotation.set(0, Math.atan2(eye.x - p.x, eye.z - p.z), Math.sin(beat * 1.3 + p.phase) * 0.018)
      }
    },
  }
}

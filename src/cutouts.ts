// Pieces cut out of the broadsheet itself (see tools/cut_print.py), ready to stand or hang in the world.
import * as THREE from 'three'
import manifest from './print-atlas.json'
import { cutoutMaterial } from './press.ts'
import type { SheetLoader } from './sheet.ts'

interface PieceInfo {
  rect: number[]
  at: number[]
  size: number[]
  angle: number
}

const sheets = manifest as unknown as Record<string, { size: number[]; pieces: Record<string, PieceInfo> }>
const plane = new THREE.PlaneGeometry(1, 1)

/** How black his ink is made: next to fresh cutting it must hold its own, high up it may stay a little grey. */
const NEAR = 1
const FAR = 0.55

/** Swapping pigments prints the same block in another colour. Ink is close to neutral, so it survives. */
export const SWAPS = {
  none: new THREE.Matrix3(),
  redBlue: new THREE.Matrix3().set(0, 0, 1, 0, 1, 0, 1, 0, 0),
  green: new THREE.Matrix3().set(0, 1, 0, 0, 0, 1, 1, 0, 0),
  ochre: new THREE.Matrix3().set(0.05, 0.15, 0.8, 0.1, 0.3, 0.6, 0.9, 0.1, 0),
  grey: new THREE.Matrix3().set(0.34, 0.36, 0.3, 0.33, 0.36, 0.31, 0.33, 0.35, 0.32),
}

export interface Piece extends PieceInfo {
  sheet: string
  uv: THREE.Vector4
}

export interface CutoutSettings {
  /** Metres per print unit (the picture is 1400 units wide). */
  scale: number
  mirror?: boolean
  swap?: THREE.Matrix3
  /** Stands among solid things rather than hanging in front of everything behind it. */
  solid?: boolean
  order?: number
  /** 0..1, how black his ink is made. */
  black?: number
  /** Gets dark at night. Things in the sky do not. */
  shaded?: boolean
}

export class Print {
  private readonly maps: Record<string, THREE.Texture> = {}
  readonly pieces = new Map<string, Piece>()

  constructor(loader: SheetLoader, anisotropy: number) {
    for (const [sheet, { size, pieces }] of Object.entries(sheets)) {
      const map = loader.load(sheet)
      map.anisotropy = anisotropy
      this.maps[sheet] = map
      for (const [name, info] of Object.entries(pieces)) {
        const [x, y, w, h] = info.rect
        const uv = new THREE.Vector4(x / size[0], 1 - (y + h) / size[1], w / size[0], h / size[1])
        this.pieces.set(name, { ...info, sheet, uv })
      }
    }
  }

  info(name: string) {
    const piece = this.pieces.get(name)
    if (!piece) throw new Error(`No such piece of the print: ${name}`)
    return piece
  }

  map(sheet: string) {
    return this.maps[sheet]
  }

  /** Where the piece is on its sheet, turned round if it is to be mirrored. */
  rect(name: string, mirror = false) {
    const rect = this.info(name).uv.clone()
    if (mirror) {
      rect.x += rect.z
      rect.z *= -1
    }
    return rect
  }

  /** A flat piece of the print, centred on its own middle. */
  cut(name: string, { scale, mirror = false, swap, solid = false, order = 4, black = solid ? NEAR : FAR, shaded = solid }: CutoutSettings) {
    const piece = this.info(name)
    const mesh = new THREE.Mesh(plane, cutoutMaterial(this.maps[piece.sheet], { rect: this.rect(name, mirror), swap, depthWrite: solid, black, shaded: shaded ? 1 : 0 }))
    mesh.scale.set(piece.size[0] * scale, piece.size[1] * scale, 1)
    mesh.renderOrder = order
    mesh.name = name
    return mesh
  }
}

export interface Member {
  name: string
  /** Metres per print unit. */
  scale: number
  mirror?: boolean
  /** Printed in the other colour: blue for red and red for blue. */
  other?: boolean
}

/** Any number of pieces from one sheet, printed in one go, in the order they are listed. */
export class Flock {
  readonly mesh: THREE.InstancedMesh
  private readonly sizes: Array<[number, number]>
  private readonly x = new THREE.Vector3()
  private readonly y = new THREE.Vector3()
  private readonly z = new THREE.Vector3()
  private readonly m = new THREE.Matrix4()

  constructor(print: Print, members: Member[], { order, solid = false }: { order: number; solid?: boolean }) {
    const sheet = print.info(members[0].name).sheet
    const g = new THREE.InstancedBufferGeometry()
    g.setIndex(plane.index)
    g.setAttribute('position', plane.attributes.position)
    g.setAttribute('uv', plane.attributes.uv)
    g.setAttribute('iRect', new THREE.InstancedBufferAttribute(new Float32Array(members.flatMap((m) => print.rect(m.name, m.mirror).toArray())), 4))
    g.setAttribute('iOther', new THREE.InstancedBufferAttribute(new Float32Array(members.map((m) => (m.other ? 1 : 0))), 1))
    this.sizes = members.map(({ name, scale }) => [print.info(name).size[0] * scale, print.info(name).size[1] * scale])
    this.mesh = new THREE.InstancedMesh(g, cutoutMaterial(print.map(sheet), { depthWrite: solid, black: solid ? NEAR : FAR, shaded: solid ? 1 : 0 }), members.length)
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = order
  }

  /** Hangs piece i at `at`, facing `eye`, turned by `turn` in its own plane; `grow` 0 hides it. */
  hang(i: number, at: THREE.Vector3, eye: THREE.Vector3, turn: number, grow = 1) {
    this.z.subVectors(eye, at).normalize()
    this.put(i, at, turn, grow)
  }

  /** Stands piece i upright with its foot at `foot`. */
  stand(i: number, foot: THREE.Vector3, eye: THREE.Vector3, lean = 0) {
    this.z.subVectors(eye, foot).setY(0).normalize()
    this.put(i, foot, lean, 1)
    const e = this.m.elements
    // up by half its own height
    for (const k of [0, 1, 2]) e[12 + k] += e[4 + k] / 2
    this.mesh.setMatrixAt(i, this.m)
  }

  private put(i: number, at: THREE.Vector3, turn: number, grow: number) {
    const { x, y, z, m } = this
    x.set(0, 1, 0).cross(z).normalize()
    y.crossVectors(z, x)
    const cos = Math.cos(turn)
    const sin = Math.sin(turn)
    const w = this.sizes[i][0] * grow
    const h = this.sizes[i][1] * grow
    m.set(
      (x.x * cos + y.x * sin) * w, (y.x * cos - x.x * sin) * h, z.x, at.x,
      (x.y * cos + y.y * sin) * w, (y.y * cos - x.y * sin) * h, z.y, at.y,
      (x.z * cos + y.z * sin) * w, (y.z * cos - x.z * sin) * h, z.z, at.z,
      0, 0, 0, 1,
    )
    this.mesh.setMatrixAt(i, m)
  }

  moved() {
    this.mesh.instanceMatrix.needsUpdate = true
  }
}

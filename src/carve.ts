// Carving tools. Builds the 3D world out of faces and knife strokes, with everything a little crooked.
//
// Each face gets its own number, and the press draws a contour wherever two numbers meet, so shape alone decides
// where the lines go. Strokes add what a cutter would put inside the shapes: tiles, ashlar, planks, furrows.
import * as THREE from 'three'
import { WASH, solidMaterial, strokeMaterial } from './press.ts'
import type { WashName } from './press.ts'
import { clamp, lerp, mulberry, noise3 } from './util.ts'
import type { RGB, Vec3 } from './util.ts'

export interface Paint {
  wash?: WashName | RGB
  /** Contour weight where this face meets another; 1 is normal, 0 draws nothing. */
  line?: number
  /** Extra darkness 0..1, cut as hatching; 1 is solid black. One value, or one per corner (a, b, c, d). */
  shade?: number | [number, number, number, number]
  /** Direction of the hatching in degrees, 0 along the face's first edge. */
  hatch?: number
  /** How much flaked red lead shows (roofs). */
  flake?: number
  /** Largest piece the face is cut into, so that it can bend with the rest of the world. */
  cell?: number
  /** Belongs to the previous face: no contour between them. */
  same?: boolean
  /** Hatched straight across like any wall, whatever shape it was cut to. */
  flat?: boolean
}

interface Bucket {
  pos: number[]
  nor: number[]
  wash: number[]
  id: number[]
  uv: number[]
  index: number[]
  strokes: number[]
}

const CHUNK = 36

/** Nothing here was built with a spirit level. The same bend is applied to everything at a given spot. */
export function warp(p: THREE.Vector3, amount = 1) {
  const { x, y, z } = p
  const a = 0.17 * amount
  const b = 0.034 * amount
  p.x += (noise3(x * 0.31 + 3.1, y * 0.29, z * 0.31) - 0.5) * a + (noise3(x * 0.83, y * 0.83 + 9.4, z * 0.83) - 0.5) * b
  p.y += (noise3(x * 0.27, y * 0.31 + 7.7, z * 0.27) - 0.5) * a * 0.7 + (noise3(x * 0.83 + 5.2, y * 0.83, z * 0.83) - 0.5) * b
  p.z += (noise3(x * 0.31, y * 0.29, z * 0.31 + 5.9) - 0.5) * a + (noise3(x * 0.83, y * 0.83, z * 0.83 + 2.6) - 0.5) * b
  return p
}

export class Carver {
  readonly rand: () => number
  /** 0..1, how much fine cutting to bother with. */
  readonly detail: number
  private readonly buckets = new Map<number, Bucket>()
  private matrix = new THREE.Matrix4()
  private thing = 0
  private face = 0
  private crooked = 1

  constructor(seed: number, detail = 1) {
    this.rand = mulberry(seed)
    this.detail = detail
  }

  // ---------- placing ----------

  /** Everything carved inside `fn` is one object, standing at x, y, z and turned by yaw. */
  at(x: number, y: number, z: number, yaw: number, fn: () => void) {
    const before = this.matrix
    this.matrix = before.clone().multiply(new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z))
    this.newThing()
    fn()
    this.matrix = before
    this.newThing()
  }

  /** Moves within the same object. */
  shift(x: number, y: number, z: number, yaw: number, fn: () => void, tilt = 0) {
    const before = this.matrix
    const turn = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(tilt, yaw, 0, 'YXZ')).setPosition(x, y, z)
    this.matrix = before.clone().multiply(turn)
    fn()
    this.matrix = before
  }

  /** Where a point of the current object ends up in the world. */
  world(x: number, y: number, z: number): Vec3 {
    return new THREE.Vector3(x, y, z).applyMatrix4(this.matrix).toArray()
  }

  newThing() {
    this.thing = (this.thing + 1) % 254
    this.face = 0
  }

  /** How far from true the next things are built. */
  bend(amount: number, fn: () => void) {
    const before = this.crooked
    this.crooked = amount
    fn()
    this.crooked = before
  }

  // ---------- faces ----------

  /** A surface given by a function of s, t in 0..1. */
  sheet(at: (s: number, t: number) => Vec3, ns: number, nt: number, paint: Paint = {}, size?: [number, number]) {
    const { line = 1, shade = 0, hatch = 32, flake = 0 } = paint
    if (!paint.same) this.face = (this.face + 1) % 254
    const wash = typeof paint.wash === 'string' || !paint.wash ? WASH[(paint.wash as WashName) ?? 'paper'] : paint.wash
    const raw: THREE.Vector3[] = []
    const local: Vec3[] = []
    for (let j = 0; j <= nt; j++)
      for (let i = 0; i <= ns; i++) {
        const p = at(i / ns, j / nt)
        local.push(p)
        raw.push(new THREE.Vector3(...p).applyMatrix4(this.matrix))
      }
    const mid = raw[Math.floor(raw.length / 2)]
    const b = this.bucket(mid.x, mid.z)
    const first = b.pos.length / 3
    const row = ns + 1
    const width = size?.[0] ?? raw[0].distanceTo(raw[ns])
    const height = size?.[1] ?? Math.max(raw[0].distanceTo(raw[nt * row]), raw[ns].distanceTo(raw[nt * row + ns]))
    const cos = Math.cos((hatch * Math.PI) / 180)
    const sin = Math.sin((hatch * Math.PI) / 180)
    const ou = this.face * 1.37
    // a flat piece is hatched by its own height and whichever way it runs
    const span = (k: 0 | 2) => local.reduce((m, p) => Math.max(m, p[k]), -Infinity) - local.reduce((m, p) => Math.min(m, p[k]), Infinity)
    const along = paint.flat && span(2) > span(0) ? 2 : 0
    const n = new THREE.Vector3()
    const e1 = new THREE.Vector3()
    const e2 = new THREE.Vector3()
    for (let j = 0; j <= nt; j++) {
      for (let i = 0; i <= ns; i++) {
        const k = j * row + i
        const s = i / ns
        const t = j / nt
        e1.subVectors(raw[j * row + Math.min(i + 1, ns)], raw[j * row + Math.max(i - 1, 0)])
        e2.subVectors(raw[Math.min(j + 1, nt) * row + i], raw[Math.max(j - 1, 0) * row + i])
        if (e1.lengthSq() < 1e-8) e1.subVectors(raw[(j > nt / 2 ? j - 1 : j + 1) * row + Math.min(i + 1, ns)], raw[(j > nt / 2 ? j - 1 : j + 1) * row + Math.max(i - 1, 0)])
        n.crossVectors(e1, e2).normalize()
        const p = this.crooked ? warp(raw[k].clone(), this.crooked) : raw[k]
        b.pos.push(p.x, p.y, p.z)
        b.nor.push(n.x * 127, n.y * 127, n.z * 127, 0)
        b.wash.push(wash[0] * 255, wash[1] * 255, wash[2] * 255, flake * 255)
        const dark = typeof shade === 'number' ? shade : lerp(lerp(shade[0], shade[1], s), lerp(shade[3], shade[2], s), t)
        b.id.push(this.thing + 1, this.face + 1, clamp(line * 0.5, 0, 1) * 255, dark * 255)
        const u = (paint.flat ? local[k][along] : s * width) + ou
        const v = (paint.flat ? local[k][1] : t * height) + ou * 0.7
        b.uv.push(u * cos + v * sin, -u * sin + v * cos)
      }
    }
    for (let j = 0; j < nt; j++)
      for (let i = 0; i < ns; i++) {
        const k = first + j * row + i
        b.index.push(k, k + 1, k + row + 1, k, k + row + 1, k + row)
      }
  }

  /** Four corners, anticlockwise seen from the front: bottom left, bottom right, top right, top left. */
  quad(a: Vec3, b: Vec3, c: Vec3, d: Vec3, paint: Paint = {}) {
    const cell = paint.cell ?? 1.1
    const len = (p: Vec3, q: Vec3) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])
    const ns = Math.max(1, Math.ceil(Math.max(len(a, b), len(d, c)) / cell))
    const nt = Math.max(1, Math.ceil(Math.max(len(a, d), len(b, c)) / cell))
    this.sheet(
      (s, t) => [
        lerp(lerp(a[0], b[0], s), lerp(d[0], c[0], s), t),
        lerp(lerp(a[1], b[1], s), lerp(d[1], c[1], s), t),
        lerp(lerp(a[2], b[2], s), lerp(d[2], c[2], s), t),
      ],
      ns,
      nt,
      paint,
      [Math.max(len(a, b), len(d, c)), Math.max(len(a, d), len(b, c))],
    )
  }

  /** An upright rectangle facing +z. */
  panel(x0: number, y0: number, x1: number, y1: number, z: number, paint: Paint = {}) {
    this.quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], paint)
  }

  /** A box; `skip` leaves out hidden sides: any of f(ront) b(ack) l r t(op) u(nder). */
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, paint: Paint = {}, skip = 'u') {
    const has = (s: string) => !skip.includes(s)
    if (has('f')) this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], paint)
    if (has('b')) this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], paint)
    if (has('l')) this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], paint)
    if (has('r')) this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], paint)
    if (has('t')) this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], paint)
    if (has('u')) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], { ...paint, shade: 0.8 })
  }

  /** Turned on a lathe about the local y axis: a list of [radius, height], one face per section. */
  lathe(profile: Array<[number, number]>, sides: number, paint: Paint | ((section: number) => Paint) = {}, arc: [number, number] = [0, 1]) {
    for (let k = 0; k + 1 < profile.length; k++) {
      const [r0, y0] = profile[k]
      const [r1, y1] = profile[k + 1]
      const p = typeof paint === 'function' ? paint(k) : paint
      const tall = Math.hypot(r1 - r0, y1 - y0)
      this.sheet(
        (s, t) => {
          const a = lerp(arc[0], arc[1], s) * Math.PI * 2
          const r = lerp(r0, r1, t)
          return [Math.sin(a) * r, lerp(y0, y1, t), Math.cos(a) * r]
        },
        sides,
        Math.max(1, Math.ceil(tall / (p.cell ?? 1.4))),
        { hatch: 0, ...p },
        [Math.PI * (r0 + r1) * (arc[1] - arc[0]), tall],
      )
    }
  }

  /** A lumpy ball, for foliage, hay and smoke. All balls made within one object share a face, so they merge. */
  ball(x: number, y: number, z: number, r: number, paint: Paint = {}, squash = 1, rough = 0.16) {
    const seed = x * 3.1 + z * 1.7 + y
    const ns = 14
    const nt = 9
    this.sheet(
      (s, t) => {
        const a = s * Math.PI * 2
        const b = (t - 0.5) * Math.PI
        const d: Vec3 = [Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)]
        const k = r * (1 + (noise3(d[0] * 2.3 + seed, d[1] * 2.3 + 11, d[2] * 2.3) - 0.5) * 2 * rough)
        return [x + d[0] * k, y + d[1] * k * squash, z + d[2] * k]
      },
      ns,
      nt,
      { hatch: 20, ...paint },
      [r * 6.2, r * 3.1],
    )
  }

  // ---------- strokes ----------

  /**
   * One stroke of the knife from a to b, lying in the plane with normal n. `bow` pushes its middle sideways.
   * Widths are metres; `shy` strokes are the first to be left out with distance.
   */
  stroke(a: Vec3, b: Vec3, n: Vec3, w0: number, w1 = w0, { bow, shy = 0.5 }: { bow?: Vec3; shy?: number } = {}) {
    if (this.detail < 1 && this.rand() > this.detail) return
    const pa = new THREE.Vector3(...a)
    const pb = new THREE.Vector3(...b)
    const pc = pa.clone().add(pb).multiplyScalar(0.5)
    if (bow) pc.add(new THREE.Vector3(...bow).multiplyScalar(2))
    const pn = new THREE.Vector3(...n).transformDirection(this.matrix)
    const place = (p: THREE.Vector3) => {
      p.applyMatrix4(this.matrix)
      return this.crooked ? warp(p, this.crooked) : p
    }
    place(pa)
    place(pb)
    place(pc)
    this.bucket(pa.x, pa.z).strokes.push(
      pa.x, pa.y, pa.z, pb.x, pb.y, pb.z, pc.x, pc.y, pc.z, pn.x, pn.y, pn.z, w0, w1, this.rand(), clamp(shy, 0, 1),
    )
  }

  private bucket(x: number, z: number) {
    const key = Math.floor((x + 1000) / CHUNK) * 64 + Math.floor((z + 1000) / (CHUNK * 1.6))
    let b = this.buckets.get(key)
    if (!b) this.buckets.set(key, (b = { pos: [], nor: [], wash: [], id: [], uv: [], index: [], strokes: [] }))
    return b
  }

  // ---------- finishing ----------

  build(solid = solidMaterial(), marks = strokeMaterial()) {
    const group = new THREE.Group()
    const pen = new THREE.PlaneGeometry(1, 2, 4, 1).translate(0.5, 0, 0)
    for (const b of this.buckets.values()) {
      if (b.index.length) {
        const g = new THREE.BufferGeometry()
        g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3))
        g.setAttribute('normal', new THREE.BufferAttribute(Int8Array.from(b.nor, Math.round), 4, true))
        g.setAttribute('aWash', new THREE.BufferAttribute(Uint8Array.from(b.wash, Math.round), 4, true))
        g.setAttribute('aId', new THREE.BufferAttribute(Uint8Array.from(b.id, Math.round), 4, true))
        g.setAttribute('aUv', new THREE.Float32BufferAttribute(b.uv, 2))
        g.setIndex(b.index)
        g.computeBoundingSphere()
        const mesh = new THREE.Mesh(g, solid)
        mesh.userData.casts = true
        mesh.matrixAutoUpdate = false
        group.add(mesh)
      }
      if (b.strokes.length) {
        const count = b.strokes.length / 16
        // Beyond some distance a stroke is too fine to print (see STROKE_VERTEX). The ones that carry furthest go first,
        // so that from far away only the front of the list has to be drawn. Distances are per pixel of focal length.
        const carry = (i: number) => (Math.max(b.strokes[i + 12], b.strokes[i + 13]) * 0.5) / (0.17 + b.strokes[i + 15] * 0.62)
        const order = Array.from({ length: count }, (_, i) => i * 16).sort((i, j) => carry(j) - carry(i))
        const reach = order.map(carry)
        const strokes = new Float32Array(order.flatMap((i) => b.strokes.slice(i, i + 16)))
        const g = new THREE.InstancedBufferGeometry()
        g.setIndex(pen.index)
        g.setAttribute('position', pen.attributes.position)
        const data = new THREE.InstancedInterleavedBuffer(strokes, 16)
        g.setAttribute('iA', new THREE.InterleavedBufferAttribute(data, 3, 0))
        g.setAttribute('iB', new THREE.InterleavedBufferAttribute(data, 3, 3))
        g.setAttribute('iC', new THREE.InterleavedBufferAttribute(data, 3, 6))
        g.setAttribute('iN', new THREE.InterleavedBufferAttribute(data, 3, 9))
        g.setAttribute('iW', new THREE.InterleavedBufferAttribute(data, 4, 12))
        g.instanceCount = count
        const box = new THREE.Box3()
        const v = new THREE.Vector3()
        for (let i = 0; i < b.strokes.length; i += 16) {
          box.expandByPoint(v.fromArray(b.strokes, i))
          box.expandByPoint(v.fromArray(b.strokes, i + 3))
        }
        g.boundingSphere = box.getBoundingSphere(new THREE.Sphere())
        const mesh = new THREE.Mesh(g, marks)
        mesh.renderOrder = 1
        const { center, radius } = g.boundingSphere
        mesh.onBeforeRender = (renderer, _scene, camera) => {
          const focal = (camera.projectionMatrix.elements[5] * (renderer.getRenderTarget()?.height ?? 0)) / 2
          // lines look wider towards the corners of the picture, hence the margin
          const nearest = Math.max(camera.position.distanceTo(center) - radius, 0) / (focal * 1.6)
          let [low, high] = [0, count]
          while (low < high) {
            const mid = (low + high) >> 1
            if (reach[mid] > nearest) low = mid + 1
            else high = mid
          }
          g.instanceCount = low
        }
        mesh.matrixAutoUpdate = false
        group.add(mesh)
      }
    }
    return group
  }
}

export const strokeCount = (group: THREE.Object3D) => {
  let n = 0
  group.traverse((o) => {
    const g = (o as THREE.Mesh).geometry as THREE.InstancedBufferGeometry | undefined
    if (g?.getAttribute('iA')) n += g.instanceCount
  })
  return n
}

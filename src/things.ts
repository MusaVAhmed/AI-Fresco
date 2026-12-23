// Painters for woodcut-styled 3D forms (walls, roofs, trees, towers, smoke tufts).
import * as THREE from 'three'
import { MARKS, lerp, lightOn, noise, smooth, tone } from './paint.ts'
import type { Dabs, RGB, RampName, Under, Vec3 } from './paint.ts'

export interface Canvas {
  under: Under
  solid: Dabs
  wood: Dabs
  leaves: Dabs
  blades: Dabs
  rand: () => number
}

export interface Tone {
  ramp: RampName
  base: number
  light: number
  noise: number
  clump?: [number, number]
  tint?: (color: RGB, at: Vec3) => RGB
}

function colorOf(style: Tone, { at, lit, shift }: { at: Vec3; lit: number; shift: number }): RGB {
  let t = style.base + shift + lit * style.light
  if (style.clump) {
    const k = 1 / style.clump[1]
    t += (noise(at[0] * k + at[1] * k * 0.61, at[2] * k + at[1] * k * 0.37) - 0.5) * style.clump[0]
  }
  const rgb = tone(style.ramp, t)
  return style.tint ? style.tint(rgb, at) : rgb
}

const UP = new THREE.Vector3(0, 1, 0)
const UNDER_SHIFT = -0.14
const DEFAULT_COVER = 3.2

export interface SolidStyle extends Tone {
  stroke: [number, number]
  grain?: 'up' | 'level'
  cover?: number
  smooth?: boolean
  free?: boolean
  marks?: number
}

export function paintSolid(
  canvas: Canvas,
  {
    geometry: source,
    style,
    bias = 0,
    matrix,
    lightOf = lightOn,
    underOnly = false,
  }: {
    geometry: THREE.BufferGeometry
    style: SolidStyle
    bias?: number
    matrix?: THREE.Matrix4
    lightOf?: (nx: number, ny: number, nz: number) => number
    underOnly?: boolean
  },
) {
  if (!source.attributes.normal) source.computeVertexNormals()
  const geometry = source.index ? source.toNonIndexed() : source.clone()
  if (matrix) geometry.applyMatrix4(matrix)
  if (!style.smooth) geometry.computeVertexNormals()
  const position = geometry.attributes.position
  const normal = geometry.attributes.normal
  const color = new Float32Array(position.count * 3)
  const { rand } = canvas
  const cover = style.cover ?? DEFAULT_COVER
  const a = new THREE.Vector3()
  const b = new THREE.Vector3()
  const c = new THREE.Vector3()
  const e1 = new THREE.Vector3()
  const e2 = new THREE.Vector3()
  const e3 = new THREE.Vector3()
  const n = new THREE.Vector3()
  const grain = new THREE.Vector3()
  const cross = new THREE.Vector3()
  const centre = new THREE.Vector3()
  const p = new THREE.Vector3()

  for (let i = 0; i < position.count; i += 3) {
    a.fromBufferAttribute(position, i)
    b.fromBufferAttribute(position, i + 1)
    c.fromBufferAttribute(position, i + 2)
    e1.subVectors(b, a)
    e2.subVectors(c, a)
    n.crossVectors(e1, e2)
    const area = n.length() / 2
    if (area < 1e-8) continue
    n.normalize()

    for (let v = i; v < i + 3; v++) {
      const at: Vec3 = [position.getX(v), position.getY(v), position.getZ(v)]
      color.set(
        colorOf(style, { at, lit: lightOf(normal.getX(v), normal.getY(v), normal.getZ(v)), shift: bias + UNDER_SHIFT }),
        v * 3,
      )
    }

    if (underOnly) continue

    if (style.grain === 'level') grain.crossVectors(n, UP)
    else grain.copy(UP).addScaledVector(n, -n.y)
    if (grain.lengthSq() < 1e-4) grain.copy(e1)
    grain.normalize()
    cross.crossVectors(n, grain)

    let [across, along] = style.stroke
    let pull = 0
    if (!style.free) {
      e3.subVectors(e2, e1)
      const long = Math.max(Math.abs(e1.dot(grain)), Math.abs(e2.dot(grain)), Math.abs(e3.dot(grain)))
      const wide = Math.max(Math.abs(e1.dot(cross)), Math.abs(e2.dot(cross)), Math.abs(e3.dot(cross)))
      across = Math.max(0.03, Math.min(across, wide * 1.1))
      along = Math.max(0.04, Math.min(along, long * 1.1))
      pull = 0.28 * Math.min(1, Math.max(across / Math.max(wide, 1e-4), along / Math.max(long, 1e-4)))
      centre.copy(a).add(b).add(c).divideScalar(3)
    }
    const count = Math.min(900, Math.floor((area / (across * along)) * cover + rand()))
    for (let k = 0; k < count; k++) {
      let u = rand()
      let w = rand()
      if (u + w > 1) {
        u = 1 - u
        w = 1 - w
      }
      p.copy(a).addScaledVector(e1, u).addScaledVector(e2, w).lerp(centre, pull)
      let nn: Vec3 = [n.x, n.y, n.z]
      if (style.smooth) {
        const s = 1 - u - w
        nn = [
          normal.getX(i) * s + normal.getX(i + 1) * u + normal.getX(i + 2) * w,
          normal.getY(i) * s + normal.getY(i + 1) * u + normal.getY(i + 2) * w,
          normal.getZ(i) * s + normal.getZ(i + 1) * u + normal.getZ(i + 2) * w,
        ]
      }
      const turn = (rand() - 0.5) * 0.28
      const size: [number, number] = [across * (0.82 + 0.36 * rand()), along * (0.78 + 0.44 * rand())]
      const lift = size[0] * (0.04 + 0.06 * rand())
      const at: Vec3 = [p.x + n.x * lift, p.y + n.y * lift, p.z + n.z * lift]
      canvas.solid.lie({
        at,
        normal: nn,
        dir: [grain.x + cross.x * turn, grain.y + cross.y * turn, grain.z + cross.z * turn],
        size,
        color: colorOf(style, { at, lit: lightOf(...nn), shift: bias + (rand() - 0.5) * style.noise }),
        marks: style.marks ?? MARKS.hatch,
      })
    }
  }
  canvas.under.push(position.array, color)
  geometry.dispose()
}

const BLOB = new THREE.IcosahedronGeometry(1, 1).attributes.position
const BLOB_SCALE = 0.68

function unit(rand: () => number): Vec3 {
  const y = rand() * 2 - 1
  const angle = rand() * Math.PI * 2
  const flat = Math.sqrt(1 - y * y)
  return [Math.cos(angle) * flat, y, Math.sin(angle) * flat]
}

function normalized([x, y, z]: Vec3): Vec3 {
  const length = Math.hypot(x, y, z) || 1
  return [x / length, y / length, z / length]
}

export function paintTree(
  canvas: Canvas,
  { x, y, z, height, radius, conifer = false }: { x: number; y: number; z: number; height: number; radius: number; conifer?: boolean },
) {
  const { rand } = canvas
  // Trunk
  const trunkH = height * (conifer ? 0.35 : 0.48)
  const trunkGeo = new THREE.CylinderGeometry(radius * 0.12, radius * 0.2, trunkH, 5)
  trunkGeo.translate(x, y + trunkH * 0.5, z)
  paintSolid(canvas, {
    geometry: trunkGeo,
    style: { ramp: 'timber', base: 0.25, light: 0.45, noise: 0.18, stroke: [0.18, 0.7], cover: 2.5 },
  })
  trunkGeo.dispose()

  if (conifer) {
    const tiers = 5
    for (let t = 0; t < tiers; t++) {
      const f = t / (tiers - 1)
      const r = radius * lerp(1.05, 0.28, f)
      const ty = y + trunkH * 0.7 + f * height * 0.68
      const dabs = Math.round(lerp(24, 10, f))
      for (let i = 0; i < dabs; i++) {
        const ang = (i / dabs) * Math.PI * 2 + rand() * 0.4
        const px = x + Math.cos(ang) * r * (0.55 + 0.45 * rand())
        const pz = z + Math.sin(ang) * r * (0.55 + 0.45 * rand())
        const py = ty + (rand() - 0.5) * 0.5
        const n = normalized([Math.cos(ang) * 0.8, 0.4, Math.sin(ang) * 0.8])
        canvas.leaves.face({
          at: [px, py, pz],
          dir: [Math.cos(ang), -0.55, Math.sin(ang)],
          size: [0.42 + rand() * 0.26, 0.85 + rand() * 0.45],
          color: tone('conifer', 0.2 + lightOn(...n) * 0.55 + (rand() - 0.5) * 0.22),
          marks: MARKS.gouge,
          bend: 0.18 + f * 0.25,
        })
      }
    }
    return
  }

  // Broadleaf woodcut crown
  const cy = y + height * 0.68
  const pos = new Float32Array(BLOB.count * 3)
  const col = new Float32Array(BLOB.count * 3)
  for (let i = 0; i < BLOB.count; i++) {
    const bx = BLOB.getX(i)
    const by = BLOB.getY(i)
    const bz = BLOB.getZ(i)
    pos.set([x + bx * radius * BLOB_SCALE, cy + by * radius * 0.88 * BLOB_SCALE, z + bz * radius * BLOB_SCALE], i * 3)
    col.set(tone('canopy', 0.15 + lightOn(bx, by, bz) * 0.35), i * 3)
  }
  canvas.under.push(pos, col)

  const lobes = 9
  for (let i = 0; i < lobes; i++) {
    const away = unit(rand)
    const lx = x + away[0] * radius * 0.72
    const ly = cy + away[1] * radius * 0.6
    const lz = z + away[2] * radius * 0.72
    const size = radius * (0.4 + rand() * 0.22)
    for (let k = 0; k < 12; k++) {
      const u = unit(rand)
      const out = normalized([u[0] + away[0] * 0.5, u[1] + away[1] * 0.5 + 0.15, u[2] + away[2] * 0.5])
      const reach = size * (0.65 + rand() * 0.45)
      const at: Vec3 = [lx + out[0] * reach, ly + out[1] * reach, lz + out[2] * reach]
      const lit = lightOn(...out) * lerp(0.55, 1.0, smooth(-0.6, 0.2, out[1]))
      canvas.leaves.face({
        at,
        dir: unit(rand),
        size: [size * (0.38 + rand() * 0.22), size * (0.52 + rand() * 0.3)],
        color: tone('canopy', 0.12 + lit * 0.72 + (rand() - 0.5) * 0.18),
        marks: MARKS.pressed,
        bend: 0.25 + rand() * 0.2,
      })
    }
  }
}

export function paintTuft(canvas: Canvas, { x, y, z, scale = 1 }: { x: number; y: number; z: number; scale?: number }) {
  const { rand } = canvas
  const blades = 5
  for (let i = 0; i < blades; i++) {
    const ang = rand() * Math.PI * 2
    const h = (0.38 + rand() * 0.42) * scale
    canvas.blades.face({
      at: [x + Math.cos(ang) * 0.12 * scale, y, z + Math.sin(ang) * 0.12 * scale],
      dir: [(rand() - 0.5) * 0.45, 1, (rand() - 0.5) * 0.45],
      size: [0.12 * scale, h],
      color: tone(rand() > 0.35 ? 'grass' : 'meadow', 0.28 + rand() * 0.55),
      marks: MARKS.blades,
      foot: true,
      bend: 0.32 + rand() * 0.25,
    })
  }
}

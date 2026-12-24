// The tear at the end of the walk. The picture rips open from top to bottom, its paper curls back, and behind it
// is the rest of the broadsheet: the text that has been describing all this since 1561.
import * as THREE from 'three'
import { Carver } from './carve.ts'
import { WASH, solidMaterial } from './press.ts'
import { clamp, lerp, mulberry, noise, smooth } from './util.ts'
import type { RGB, Vec3 } from './util.ts'

/** A surface that is cut afresh whenever it moves. */
class Leaf {
  readonly mesh: THREE.Mesh
  private readonly geometry = new THREE.BufferGeometry()
  private readonly ns: number
  private readonly nt: number

  constructor(ns: number, nt: number, material: THREE.Material, { wash = WASH.paper as RGB, thing = 251, face = 1, line = 1, shade = 0, size = [1, 1] as [number, number] } = {}) {
    this.ns = ns
    this.nt = nt
    const count = (ns + 1) * (nt + 1)
    const fill = (n: number, at: (i: number, j: number) => number[]) => {
      const out = new Float32Array(count * n)
      for (let j = 0; j <= nt; j++) for (let i = 0; i <= ns; i++) out.set(at(i / ns, j / nt), (j * (ns + 1) + i) * n)
      return new THREE.BufferAttribute(out, n)
    }
    const g = this.geometry
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage))
    g.setAttribute('aWash', fill(4, () => [...wash, 0]))
    g.setAttribute('aId', fill(4, () => [thing / 255, face / 255, line * 0.5, shade]))
    g.setAttribute('aUv', fill(2, (s, t) => [s * size[0], t * size[1]]))
    const index: number[] = []
    for (let j = 0; j < nt; j++)
      for (let i = 0; i < ns; i++) {
        const k = j * (ns + 1) + i
        index.push(k, k + 1, k + ns + 2, k, k + ns + 2, k + ns + 1)
      }
    g.setIndex(index)
    this.mesh = new THREE.Mesh(g, material)
    this.mesh.frustumCulled = false
  }

  attribute(name: string, n: number, at: (s: number, t: number) => number[]) {
    const { ns, nt } = this
    let a = this.geometry.getAttribute(name) as THREE.BufferAttribute | undefined
    if (!a) this.geometry.setAttribute(name, (a = new THREE.BufferAttribute(new Float32Array((ns + 1) * (nt + 1) * n), n)))
    for (let j = 0; j <= nt; j++) for (let i = 0; i <= ns; i++) (a.array as Float32Array).set(at(i / ns, j / nt), (j * (ns + 1) + i) * n)
    a.needsUpdate = true
  }

  set(at: (s: number, t: number) => Vec3) {
    this.attribute('position', 3, at)
    this.geometry.computeVertexNormals()
  }
}

const PAGE_VERTEX = /* glsl */ `
in vec2 aEdge;
out vec3 vAt;
out vec2 vEdge;
flat out vec3 vEye;
void main() {
  vAt = position;
  vEdge = aEdge;
  vEye = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

// The page hangs a little way behind the picture, so it slides past the edges of the tear as one walks up to it.
const PAGE_FRAGMENT = /* glsl */ `
layout(location = 0) out vec4 gWash;
layout(location = 1) out vec4 gId;
uniform sampler2D tPage;
uniform vec4 uPage; // left, foot, width, height, in metres
in vec3 vAt;
in vec2 vEdge;
flat in vec3 vEye;
void main() {
  vec3 dir = vAt - vEye;
  float back = 0.7 * sign(vEye.z);
  vec3 q = vAt + dir * ((-back - vAt.z) / dir.z);
  vec2 uv = (q.xy - uPage.xy) / uPage.zw;
  // read close to, the type wants crisp edges: a threshold as soft as a screen pixel instead of the scan's own blur
  float grey = dot(texture(tPage, uv).rgb, vec3(0.3333));
  float texels = fwidth(uv.x) * float(textureSize(tPage, 0).x);
  float soft = clamp(0.3 * texels, 0.07, 0.6);
  float type = mix(1.0 - smoothstep(0.62 - soft, 0.62 + soft, grey), clamp((1.0 - grey) * 1.25, 0.0, 1.0), smoothstep(0.8, 2.0, texels));
  type *= float(all(greaterThan(uv, vec2(0.0))) && all(lessThan(uv, vec2(1.0))));
  vec3 page = mix(vec3(1.0), vec3(0.2, 0.2, 0.215), type);
  // the picture throws its shadow on the page
  float dark = max(smoothstep(1.05, 0.1, q.x - vEdge.x), 0.75 * smoothstep(0.4, 0.0, vEdge.y - q.x));
  float t = (q.x * 0.72 + q.y) / 0.105;
  float w = fwidth(t);
  float ink = clamp((dark * 0.62 * 0.5 - abs(fract(t) - 0.5)) / max(w, 1e-4) + 0.5, 0.0, 1.0) * smoothstep(0.06, 0.2, dark);
  gWash = vec4(page, ink);
  gId = vec4(250.0 / 255.0, 1.0 / 255.0, 0.55, 0.0);
}
`

const LOW = -2.15
const HIGH = 3.7
const WIDE = 1.5

export class Rift {
  readonly group = new THREE.Group()
  private readonly page: Leaf
  private readonly flaps: Leaf[]
  private readonly rims: Leaf[]
  private readonly glory: THREE.Group
  private readonly scraps: Array<{ mesh: THREE.Mesh; at: number; far: number; pace: number }> = []
  private last = ''

  constructor(scene: THREE.Scene, at: THREE.Vector3, page: THREE.Texture) {
    page.colorSpace = THREE.NoColorSpace
    this.group.position.copy(at)
    this.group.rotation.y = -Math.PI / 2 // faces whoever comes along the road
    this.group.visible = false
    scene.add(this.group)

    this.page = new Leaf(
      8,
      46,
      new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        uniforms: { tPage: { value: page }, uPage: { value: new THREE.Vector4(-1.72, LOW - 0.35, 10.2, 6.57) } },
        vertexShader: PAGE_VERTEX,
        fragmentShader: PAGE_FRAGMENT,
        side: THREE.DoubleSide,
      }),
    )
    const paper = solidMaterial(THREE.DoubleSide)
    this.flaps = [0, 1].map((i) => new Leaf(16, 46, paper, { thing: 252 + i, size: [2, 6], line: 1.1 }))
    this.rims = [0, 1].map((i) => new Leaf(1, 92, paper, { thing: 248 + i, line: 0.8 }))
    this.group.add(this.page.mesh, ...this.flaps.map((f) => f.mesh), ...this.rims.map((f) => f.mesh))

    const r = mulberry(14)
    for (let i = 0; i < 9; i++) {
      const leaf = new Leaf(1, 1, paper, { thing: 236 + i, line: 0.9 })
      const s = 0.1 + r() * 0.13
      const k = [r(), r(), r(), r()]
      leaf.set((u, v) => [(u - 0.5) * s * (1.4 + k[0]) + (v - 0.5) * s * k[1], (v - 0.5) * s * (1.2 + k[2]), (u - 0.5) * (v - 0.5) * s * k[3]])
      this.group.add(leaf.mesh)
      this.scraps.push({ mesh: leaf.mesh, at: (i / 9) * Math.PI * 2, far: 1.9 + r() * 0.8, pace: 0.5 + r() * 0.5 })
    }

    // lines of glory round it, the way a cutter shows that something shines
    const c = new Carver(77)
    c.at(at.x, at.y, at.z, -Math.PI / 2, () =>
      c.bend(0, () => {
        const n = 72
        for (let k = 0; k < n; k++) {
          const a = (k / n) * Math.PI * 2 + 0.05
          const [sx, sy] = [Math.sin(a), Math.cos(a)]
          const mid = (LOW + HIGH) / 2
          const long = k % 2 ? 0.3 + r() * 0.2 : 0.72 + r() * 0.36
          const from = 1.08 + r() * 0.05
          const p: Vec3 = [sx * 2.15 * from, mid + sy * 3.05 * from, 0]
          const q: Vec3 = [p[0] + sx * long, p[1] + sy * long, 0]
          if (q[1] < LOW + 0.2) continue
          c.stroke(p, q, [0, 0, 1], 0.045, 0.01, { shy: 0, bow: k % 2 ? [sy * 0.03, -sx * 0.03, 0] : [0, 0, 0] })
        }
      }),
    )
    this.glory = c.build()
    this.glory.visible = false
    scene.add(this.glory)
  }

  /** `open` runs from 0, a crack, to 1. */
  update(open: number, beat: number) {
    this.group.visible = open > 0
    this.glory.visible = open > 0.92
    if (!open) return
    for (const { mesh, at, far, pace } of this.scraps) {
      const a = at + beat * 0.22 * pace
      mesh.position.set(Math.cos(a) * far * open, 0.75 + Math.sin(a) * far * 1.45 * open, 0.3 + Math.sin(a * 2.3) * 0.35)
      mesh.rotation.set(beat * 0.9 * pace, a * 2, at)
    }
    const breath = Math.sin(beat * 1.1) * 0.02
    const key = `${open.toFixed(3)}/${breath.toFixed(4)}`
    if (key === this.last) return
    this.last = key

    // it starts in the middle and runs to both ends
    const run = smooth(0, 0.55, open)
    const part = smooth(0.12, 1, open)
    const y = (v: number) => lerp(LOW, HIGH, 0.46 + (v - 0.46) * run)
    const crack = (v: number) => (noise(v * 7 + 3, 1.5) - 0.5) * 0.85 + (noise(v * 23, 4.5) - 0.5) * 0.3
    const half = (v: number) => WIDE * Math.pow(Math.max(0, Math.sin(Math.PI * clamp(v, 0, 1))), 0.6) * part * (1 + breath)
    const rough = (v: number, side: number) => ((noise(v * 11, side * 9 + 20) - 0.5) * 0.36 + (noise(v * 37, side * 5 + 50) - 0.5) * 0.14) * part
    const edge = (v: number, side: number) => crack(v) * (1 - part * 0.55) + side * (half(v) + rough(v, side) * Math.min(1, half(v) * 1.5))

    this.page.set((s, t) => [lerp(edge(t, -1), edge(t, 1), s), y(t), 0])
    this.page.attribute('aEdge', 2, (_s, t) => [edge(t, -1), edge(t, 1)])
    ;[-1, 1].forEach((side, i) => {
      // what used to cover the gap is now rolled up in front of its edge
      const long = (v: number) => half(v) * (1.1 + (noise(v * 9, side * 3 + 80) - 0.5) * 0.5) + 0.02
      this.flaps[i].set((s, t) => {
        const q = side > 0 ? 1 - s : s
        const len = q * long(t)
        const radius = 0.34 + (noise(t * 3.1, side + 7) - 0.5) * 0.16 - len * 0.05
        const turn = Math.min(len / radius, 4.4)
        return [edge(t, side) - side * radius * Math.sin(turn), y(t) + q * 0.05, 0.012 + radius * (1 - Math.cos(turn))]
      })
      this.rims[i].set((s, t) => {
        const q = side > 0 ? s : 1 - s
        return [edge(t, side) + side * q * (0.05 + noise(t * 46, side * 4 + 30) * 0.13) * Math.min(1, half(t) * 3), y(t), 0.006]
      })
    })
  }
}

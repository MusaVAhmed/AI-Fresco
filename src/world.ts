// 1561 Nuremberg 3D world — full ~255m left-to-right journey across the entire
// Hans Glaser 1561 broadsheet:
//   Zone 1 (-125..-72): Old Nuremberg cobblestone street, twin gothic spires, timber houses, fountain
//   Zone 2 ( -72..-22): Fortified city gatehouse, stone rampart bridge, watchtowers & banners
//   Zone 3 ( -22..+38): Country road outside the gates, split-rail fences, hay cart, furrowed fields
//   Zone 4 ( +38..+86): Witness ridge with pointing townspeople directly beneath the Black Spear
//   Zone 5 ( +86..+128): Burning eastern fields, twin woodcut smoke plumes, country hamlet & Parchment Rift
import * as THREE from 'three'
import { clamp, fbm, hex, lerp, mulberry, smooth } from './paint.ts'
import type { RGB, Vec3 } from './paint.ts'
import {
  createFieldTexture,
  createParchmentSkyTexture,
  createPavingTexture,
  createRoofTexture,
  createStoneTexture,
  createTimberWallTexture,
  createTubeTexture,
} from './woodcut-textures.ts'

export const BACKDROP: RGB = hex('#d4cebe')
export const EYE_HEIGHT = 1.72

const INK_LINE_MAT = new THREE.LineBasicMaterial({ color: '#1b140f', transparent: true, opacity: 0.94 })

function addInkMesh(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, edgeAngle = 22): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, mat)
  const edges = new THREE.EdgesGeometry(geo, edgeAngle)
  const lines = new THREE.LineSegments(edges, INK_LINE_MAT)
  mesh.add(lines)
  parent.add(mesh)
  return mesh
}

export interface AlcoveDef {
  id: number
  roman: string
  title: string
  caption: string
  pos: [number, number]
  lookTarget: THREE.Vector3
  radius: number
  visited: boolean
  beacon: THREE.Group
  flameLight: THREE.Mesh
  ring: THREE.Mesh
}

export interface WorldHandles {
  scene: THREE.Scene
  alcoves: AlcoveDef[]
  update: (dt: number, time: number) => void
  triggerOrbImpact: () => void
  isImpactStarted: () => boolean
  isRiftOpen: () => boolean
  riftPosition: THREE.Vector3
  getShake: () => number
  groundAt: (x: number, z: number) => number
  clampToWalkway: (x: number, z: number) => { x: number; z: number }
  counts: { solid: number; wood: number; leaves: number; blades: number; sky: number }
  skyGroup: THREE.Group
}

interface Segment {
  x0: number
  z0: number
  x1: number
  z1: number
  halfW: number
}

// Winding 255-metre journey across the entire broadsheet from West (Old Town) to East (Burning Fields)
const WALK_SEGMENTS: Segment[] = [
  { x0: -124, z0: 8, x1: -98, z1: 6, halfW: 5.5 },   // Zone 1a: Nuremberg market square & twin spires
  { x0: -98, z0: 6, x1: -72, z1: 4, halfW: 4.5 },    // Zone 1b: Approach to the fortified East Gate
  { x0: -72, z0: 4, x1: -44, z1: 2, halfW: 3.6 },    // Zone 2a: Rampart bridge & gatehouse arch
  { x0: -44, z0: 2, x1: -18, z1: 4, halfW: 3.8 },    // Zone 2b: Descent outside the city wall
  { x0: -18, z0: 4, x1: 12, z1: 8, halfW: 5.2 },     // Zone 3a: Open country road & hay cart
  { x0: 12, z0: 8, x1: 42, z1: 3, halfW: 5.4 },      // Zone 3b: Furrowed meadow beneath the rising sun
  { x0: 42, z0: 3, x1: 72, z1: -3, halfW: 5.2 },     // Zone 4: Grassy witness ridge & townsfolk
  { x0: 72, z0: -3, x1: 100, z1: 1, halfW: 5.4 },    // Zone 5a: Approach to burning fields
  { x0: 100, z0: 1, x1: 124, z1: 3, halfW: 6.0 },    // Zone 5b: Country hamlet & Parchment Rift
]

const WALK_PADS: Array<{ x: number; z: number; r: number }> = [
  { x: -120, z: 8, r: 6.5 },  // Start: Old Nuremberg Square
  { x: -82, z: 5, r: 5.5 },   // Station I: Inside the City Gates
  { x: -46, z: 2.2, r: 5.2 }, // Station II: Rampart Watch
  { x: 6, z: 7.2, r: 6.0 },   // Station III: Beneath the Sun
  { x: 62, z: -1, r: 6.0 },   // Station IV: Witness Ridge
  { x: 118, z: 2.6, r: 7.2 }, // Station V: Burning Fields & Rift
]

/** Smooth walkway elevation from city street -> rampart bridge -> country road -> witness hill -> hamlet. */
export function walkwayHeight(x: number): number {
  const rampart = smooth(-74, -56, x) * (1 - smooth(-36, -18, x)) * 3.8
  const hill = smooth(26, 58, x) * (1 - smooth(78, 108, x)) * 3.2
  const base = 2.0 + Math.sin(x * 0.025) * 0.35
  return base + rampart + hill
}

function valleyHeight(x: number, z: number): number {
  const pathZ = pathCenterZ(x)
  const dPath = Math.abs(z - pathZ)
  const n = fbm(x * 0.016 + 3.1, z * 0.016 - 1.7, 3)
  const farHills = Math.max(0, (Math.abs(z + 25) - 52) * 0.22) * (0.55 + n * 0.85)
  const natural = 0.6 + n * 2.4 + farHills
  // Blend seamlessly into the walkable road outside the rampart bridge
  const onBridge = x > -72 && x < -20
  const roadBlend = onBridge ? 0 : 1 - smooth(5.5, 18.0, dPath)
  return lerp(natural, walkwayHeight(x) - 0.05, roadBlend)
}

function pathCenterZ(x: number): number {
  for (const s of WALK_SEGMENTS) {
    if (x >= s.x0 && x <= s.x1) {
      const t = (x - s.x0) / Math.max(s.x1 - s.x0, 1e-4)
      return lerp(s.z0, s.z1, t)
    }
  }
  return x < -124 ? 8 : 3
}

export function buildWorld(): WorldHandles {
  const scene = new THREE.Scene()
  scene.background = new THREE.Color('#d4cebe')
  scene.fog = new THREE.Fog('#d4cebe', 145, 420)

  const rand = mulberry(15610414)
  const loader = new THREE.TextureLoader()

  // Authentic cutout textures straight from Hans Glaser's 1561 broadsheet scan
  const realSunTex = loader.load('/sprites/sun-1561.png')
  realSunTex.colorSpace = THREE.SRGBColorSpace
  const realSmokeTex = loader.load('/sprites/smoke-1561.png')
  realSmokeTex.colorSpace = THREE.SRGBColorSpace
  const realSkylineTex = loader.load('/sprites/nuremberg-skyline-1561.png')
  realSkylineTex.colorSpace = THREE.SRGBColorSpace

  // Flat hand-tinted woodcut materials (no smooth 3D shading)
  const stoneTex = createStoneTexture(2, 2)
  const pavingTex = createPavingTexture(2, 5)
  const timberTex = createTimberWallTexture()
  const roofTex = createRoofTexture()
  const fieldTex = createFieldTexture(22, 16)
  const skyTex = createParchmentSkyTexture()
  const tubeTex = createTubeTexture()

  const stoneMat = new THREE.MeshBasicMaterial({ map: stoneTex, color: '#e6dcc8' })
  const pavingMat = new THREE.MeshBasicMaterial({ map: pavingTex, color: '#ece3ce' })
  const roadMat = new THREE.MeshBasicMaterial({ color: '#d7c6a1' })
  const timberMat = new THREE.MeshBasicMaterial({ map: timberTex, color: '#eee4ce' })
  const roofMat = new THREE.MeshBasicMaterial({ map: roofTex, color: '#e09d84' })
  const slateMat = new THREE.MeshBasicMaterial({ color: '#788d9c' })
  const darkWoodMat = new THREE.MeshBasicMaterial({ color: '#5c412c' })
  const hayMat = new THREE.MeshBasicMaterial({ color: '#d6bc76' })
  const bannerMat = new THREE.MeshBasicMaterial({ color: '#c46a52', side: THREE.DoubleSide })
  const bannerGoldMat = new THREE.MeshBasicMaterial({ color: '#dbb04e', side: THREE.DoubleSide })

  // 1. Aged parchment sky dome
  const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(420, 32, 20),
    new THREE.MeshBasicMaterial({ map: skyTex, color: '#e3d9c5', side: THREE.BackSide, fog: false }),
  )
  scene.add(skyDome)

  // 2. Broad furrowed valley terrain (460m wide so the full journey feels expansive)
  const terrainGeo = new THREE.PlaneGeometry(460, 320, 92, 64)
  terrainGeo.rotateX(-Math.PI / 2)
  const tPos = terrainGeo.attributes.position
  for (let i = 0; i < tPos.count; i++) {
    const x = tPos.getX(i)
    const z = tPos.getZ(i) - 25
    tPos.setZ(i, z)
    tPos.setY(i, valleyHeight(x, z))
  }
  terrainGeo.computeVertexNormals()
  const terrain = new THREE.Mesh(terrainGeo, new THREE.MeshBasicMaterial({ map: fieldTex, color: '#dad6a8' }))
  scene.add(terrain)

  buildHillContours(scene, rand)

  // 2.5D Illustrated Paper-Theater Flat of the real 1561 Nuremberg skyline behind the western town
  const skylineFlat = new THREE.Mesh(
    new THREE.PlaneGeometry(185, 58),
    new THREE.MeshBasicMaterial({ map: realSkylineTex, transparent: true, alphaTest: 0.25, side: THREE.DoubleSide, fog: false }),
  )
  skylineFlat.position.set(-55, 24, -84)
  scene.add(skylineFlat)

  // 3. Walkable route surfaces (cobblestone street -> rampart bridge -> dirt country road)
  buildWalkableRoute(scene, stoneMat, pavingMat, roadMat, roofMat, darkWoodMat, bannerMat, bannerGoldMat)

  // 4. Zone 1: Old Nuremberg streetscape (market stalls, fountain, flanking timber houses, twin gothic spires, Kaiserburg)
  buildOldNuremberg(scene, timberMat, roofMat, stoneMat, slateMat, darkWoodMat, bannerMat, rand)
  buildKaiserburg(scene, stoneMat, roofMat)

  // 5. Zone 3 & 4: Country road props (split-rail fences, wooden hay wagon, trees, pointing townspeople)
  buildCountrysideDetails(scene, darkWoodMat, hayMat, stoneMat, roofMat, timberMat, rand)
  buildTownsfolkWitnesses(scene)

  // 6. Full 1561 Celestial Sky Battle spanning the entire 250m panorama
  const skyBattle = buildSkyBattle(scene, realSunTex, tubeTex)

  // 7. 5 English Story Stations grounded in Hans Glaser's 1561 broadsheet
  const alcoves = buildAlcoves(scene, stoneMat)

  // 8. Falling burning spheres, twin woodcut smoke plumes, and Parchment Rift at the far right
  const impactSystem = buildImpactAndRift(scene, realSmokeTex)

  return {
    scene,
    alcoves,
    update(dt: number, time: number) {
      const steppedTime = Math.floor(time * 14) / 14
      skyBattle.update(dt, steppedTime)
      impactSystem.update(dt, time)
      for (const a of alcoves) {
        const pulse = 0.88 + Math.sin(steppedTime * 2.8 + a.id * 1.6) * 0.14
        a.flameLight.scale.setScalar(pulse)
        const mat = a.ring.material as THREE.MeshBasicMaterial
        if (a.visited) {
          mat.color.set('#c4983d')
          mat.opacity = 0.26
        } else {
          mat.color.set('#b45a44')
          mat.opacity = 0.58 + Math.sin(steppedTime * 2.6 + a.id) * 0.18
        }
      }
    },
    triggerOrbImpact: impactSystem.trigger,
    isImpactStarted: impactSystem.isStarted,
    isRiftOpen: impactSystem.isRiftOpen,
    riftPosition: impactSystem.riftPosition,
    getShake: impactSystem.getShake,
    groundAt: (x: number) => walkwayHeight(x),
    clampToWalkway,
    counts: { solid: 1, wood: 1, leaves: 1, blades: 1, sky: 1 },
    skyGroup: skyBattle.skyGroup,
  }
}

// ---------- Walkable Route: Cobblestones -> Gatehouse Rampart Bridge -> Country Road ----------

function buildWalkableRoute(
  scene: THREE.Scene,
  stoneMat: THREE.Material,
  pavingMat: THREE.Material,
  roadMat: THREE.Material,
  roofMat: THREE.Material,
  darkWoodMat: THREE.Material,
  bannerMat: THREE.Material,
  bannerGoldMat: THREE.Material,
) {
  const stonePoly = stoneMat.clone()
  stonePoly.polygonOffset = true
  stonePoly.polygonOffsetFactor = 1
  stonePoly.polygonOffsetUnits = 1

  // Build smooth ribbon slabs along the entire 255m route
  const steps = 64
  for (let i = 0; i < steps; i++) {
    const f0 = i / steps
    const f1 = (i + 1) / steps
    const x0 = lerp(-126, 126, f0)
    const x1 = lerp(-126, 126, f1)
    const xm = (x0 + x1) * 0.5
    const z0 = pathCenterZ(x0)
    const z1 = pathCenterZ(x1)
    const zm = (z0 + z1) * 0.5
    const y0 = walkwayHeight(x0)
    const y1 = walkwayHeight(x1)
    const ym = (y0 + y1) * 0.5
    const dx = x1 - x0
    const dz = z1 - z0
    const dy = y1 - y0
    const len = Math.hypot(dx, dz) + 0.25
    const yaw = Math.atan2(dx, dz)
    const pitch = -Math.atan2(dy, Math.hypot(dx, dz))
    const isBridge = xm > -72 && xm < -20
    const isTown = xm <= -72
    const w = isBridge ? 7.2 : isTown ? 10.0 : 9.2

    // Slight stagger prevents any coplanar Z-fighting
    const yStagger = (i % 2) * 0.006

    const deck = addInkMesh(
      scene,
      new THREE.BoxGeometry(w, 0.22, len),
      isTown || isBridge ? pavingMat : roadMat,
      40,
    )
    deck.position.set(xm, ym - 0.11 + yStagger, zm)
    deck.rotation.order = 'YXZ'
    deck.rotation.y = yaw
    deck.rotation.x = pitch

    if (isBridge) {
      // Masonry rampart wall supporting the elevated bridge
      const wallH = ym + 2.5
      const body = addInkMesh(scene, new THREE.BoxGeometry(w + 0.15, wallH, len), stonePoly, 28)
      body.position.set(xm, ym - wallH * 0.5 - 0.2, zm)
      body.rotation.y = yaw

      // Crenellated stone merlons on both sides of the bridge
      for (const side of [-1, 1]) {
        const mh = i % 2 === 0 ? 1.15 : 0.72
        const mx = xm + Math.cos(yaw) * side * (w * 0.5 + 0.15)
        const mz = zm - Math.sin(yaw) * side * (w * 0.5 + 0.15)
        const merlon = addInkMesh(scene, new THREE.BoxGeometry(0.48, mh, len * 0.78), stoneMat, 22)
        merlon.position.set(mx, ym + mh * 0.5, mz)
        merlon.rotation.y = yaw
      }
    }
  }

  // Fortified East Gatehouse Arch (player walks right through the arch at x = -66!)
  const gx = -66
  const gz = pathCenterZ(gx)
  const gy = walkwayHeight(gx)
  const gateGroup = new THREE.Group()
  gateGroup.position.set(gx, gy, gz)
  for (const side of [-1, 1]) {
    const pillar = addInkMesh(gateGroup, new THREE.BoxGeometry(3.4, 9.5, 3.2), stoneMat, 20)
    pillar.position.set(0, 4.75, side * 5.2)
    const turret = addInkMesh(gateGroup, new THREE.ConeGeometry(2.6, 5.2, 8), roofMat, 24)
    turret.position.set(0, 12.1, side * 5.2)
  }
  const lintel = addInkMesh(gateGroup, new THREE.BoxGeometry(3.6, 3.2, 11.4), stoneMat, 20)
  lintel.position.set(0, 7.6, 0)
  const gateRoof = addInkMesh(gateGroup, createGableRoofGeo(11.6, 3.8, 3.4), roofMat, 22)
  gateRoof.rotation.y = Math.PI * 0.5
  gateRoof.position.set(0, 9.2, 0)
  scene.add(gateGroup)

  // Secondary Watchtower at the far end of the rampart wall (x = -26)
  buildWatchTower(scene, -26, pathCenterZ(-26) - 6.8, walkwayHeight(-26), stoneMat, roofMat)

  // Heraldic banners along the gatehouse & ramparts
  for (const bx of [-78, -60, -44, -28]) {
    const bz = pathCenterZ(bx) - 3.9
    const by = walkwayHeight(bx)
    const pole = addInkMesh(scene, new THREE.CylinderGeometry(0.06, 0.08, 4.6, 6), darkWoodMat, 30)
    pole.position.set(bx, by + 2.3, bz)
    const flag = addInkMesh(scene, new THREE.BoxGeometry(1.4, 0.85, 0.05), bannerMat, 20)
    flag.position.set(bx + 0.72, by + 4.05, bz)
    const stripe = addInkMesh(scene, new THREE.BoxGeometry(1.42, 0.18, 0.07), bannerGoldMat, 20)
    stripe.position.set(bx + 0.72, by + 4.05, bz)
  }
}

function buildWatchTower(scene: THREE.Scene, x: number, z: number, baseY: number, stoneMat: THREE.Material, roofMat: THREE.Material) {
  const h = 15.0
  const tower = addInkMesh(scene, new THREE.CylinderGeometry(2.7, 3.1, h, 8), stoneMat, 24)
  tower.position.set(x, baseY + h * 0.5 - 3.5, z)
  const parapet = addInkMesh(scene, new THREE.CylinderGeometry(3.1, 2.85, 1.2, 8), stoneMat, 24)
  parapet.position.set(x, baseY + h - 3.2, z)
  const roof = addInkMesh(scene, new THREE.ConeGeometry(3.45, 5.8, 8), roofMat, 24)
  roof.position.set(x, baseY + h + 0.2, z)
}

// ---------- Zone 1: Old Nuremberg Market Square, Timber Houses & Twin Spires ----------

function createGableRoofGeo(width: number, depth: number, height: number): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape()
  const hw = width * 0.5 + 0.35
  shape.moveTo(-hw, 0)
  shape.lineTo(0, height)
  shape.lineTo(hw, 0)
  shape.closePath()
  const geo = new THREE.ExtrudeGeometry(shape, { depth: depth + 0.6, bevelEnabled: false })
  geo.translate(0, 0, -(depth + 0.6) * 0.5)
  geo.computeVertexNormals()
  return geo
}

function buildBurgherHouse(
  scene: THREE.Scene,
  x: number,
  y: number,
  z: number,
  yaw: number,
  w: number,
  d: number,
  h1: number,
  h2: number,
  stoneMat: THREE.Material,
  timberMat: THREE.Material,
  roofMat: THREE.Material,
  rand: () => number,
) {
  const g = new THREE.Group()
  g.position.set(x, y, z)
  g.rotation.y = yaw

  const ground = addInkMesh(g, new THREE.BoxGeometry(w, h1, d), stoneMat, 20)
  ground.position.y = h1 * 0.5 - 0.4

  const upper = addInkMesh(g, new THREE.BoxGeometry(w + 0.5, h2, d + 0.5), rand() > 0.2 ? timberMat : stoneMat, 20)
  upper.position.y = h1 + h2 * 0.5 - 0.4

  const roofH = 4.2 + rand() * 2.6
  const roof = addInkMesh(g, createGableRoofGeo(w + 0.55, d + 0.55, roofH), roofMat, 22)
  roof.position.y = h1 + h2 - 0.45

  if (rand() > 0.35) {
    const chim = addInkMesh(g, new THREE.BoxGeometry(0.75, 2.8, 0.75), stoneMat, 20)
    chim.position.set((rand() - 0.5) * w * 0.4, h1 + h2 + roofH * 0.65, (rand() - 0.5) * d * 0.35)
  }
  scene.add(g)
}

function buildOldNuremberg(
  scene: THREE.Scene,
  timberMat: THREE.Material,
  roofMat: THREE.Material,
  stoneMat: THREE.Material,
  slateMat: THREE.Material,
  darkWoodMat: THREE.Material,
  bannerMat: THREE.Material,
  rand: () => number,
) {
  // Street-lining Nuremberg burgher houses flanking both sides of Zone 1 (-122 .. -74)
  for (let x = -122; x <= -76; x += 10.5) {
    for (const side of [-1, 1]) {
      const z = pathCenterZ(x) + side * (10.5 + rand() * 2.5)
      const y = valleyHeight(x, z)
      buildBurgherHouse(
        scene,
        x + (rand() - 0.5) * 1.8,
        y,
        z,
        side > 0 ? Math.PI : 0,
        6.2 + rand() * 2.4,
        6.5 + rand() * 2.5,
        3.2,
        3.6 + rand() * 1.6,
        stoneMat,
        timberMat,
        roofMat,
        rand,
      )
    }
  }

  // Timber market stalls & stone fountain in the starting square (x = -112..-96)
  const fY = walkwayHeight(-110)
  const fountainBase = addInkMesh(scene, new THREE.CylinderGeometry(2.0, 2.2, 1.0, 8), stoneMat, 24)
  fountainBase.position.set(-110, fY + 0.5, pathCenterZ(-110) + 3.6)
  const fountainSpire = addInkMesh(scene, new THREE.ConeGeometry(0.55, 3.6, 6), stoneMat, 22)
  fountainSpire.position.set(-110, fY + 2.6, pathCenterZ(-110) + 3.6)

  for (const sx of [-102, -92]) {
    const sy = walkwayHeight(sx)
    const sz = pathCenterZ(sx) - 3.8
    const counter = addInkMesh(scene, new THREE.BoxGeometry(3.4, 1.0, 1.4), darkWoodMat, 20)
    counter.position.set(sx, sy + 0.5, sz)
    const awning = addInkMesh(scene, new THREE.BoxGeometry(3.8, 0.14, 1.9), bannerMat, 20)
    awning.position.set(sx, sy + 2.45, sz)
    awning.rotation.x = 0.22
    for (const px of [-1.5, 1.5]) {
      const post = addInkMesh(scene, new THREE.CylinderGeometry(0.07, 0.07, 2.4, 5), darkWoodMat, 24)
      post.position.set(sx + px, sy + 1.2, sz - 0.55)
    }
  }

  // Background Old Town clusters behind the street & ramparts
  const clusters: Array<{ cx: number; cz: number; spread: number; count: number }> = [
    { cx: -92, cz: -34, spread: 24, count: 22 },
    { cx: -38, cz: -38, spread: 22, count: 18 },
    { cx: 10, cz: -46, spread: 20, count: 12 },
  ]
  for (const cl of clusters) {
    for (let i = 0; i < cl.count; i++) {
      const x = cl.cx + (rand() - 0.5) * cl.spread * 2
      const z = cl.cz + (rand() - 0.5) * cl.spread * 2
      buildBurgherHouse(
        scene,
        x,
        valleyHeight(x, z),
        z,
        (Math.floor(rand() * 4) * Math.PI) / 2,
        4.8 + rand() * 3.2,
        5.2 + rand() * 3.6,
        2.8,
        3.2 + rand() * 2.0,
        stoneMat,
        timberMat,
        roofMat,
        rand,
      )
    }
  }

  // Twin gothic spires of St. Sebaldus / St. Lorenz rising prominently over Zone 1
  buildChurchSpire(scene, -104, -26, 36, stoneMat, slateMat)
  buildChurchSpire(scene, -95, -27, 34, stoneMat, slateMat)
  buildChurchSpire(scene, -60, -34, 26, stoneMat, slateMat)
}

function buildChurchSpire(
  scene: THREE.Scene,
  x: number,
  z: number,
  height: number,
  stoneMat: THREE.Material,
  slateMat: THREE.Material,
) {
  const y = valleyHeight(x, z)
  const g = new THREE.Group()
  g.position.set(x, y, z)
  const baseH = height * 0.52
  const shaft = addInkMesh(g, new THREE.BoxGeometry(5.4, baseH, 5.4), stoneMat, 20)
  shaft.position.y = baseH * 0.5
  const belfry = addInkMesh(g, new THREE.BoxGeometry(4.4, height * 0.16, 4.4), stoneMat, 20)
  belfry.position.y = baseH + height * 0.08
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const pin = addInkMesh(g, new THREE.ConeGeometry(0.55, 3.8, 4), stoneMat, 20)
      pin.position.set(sx * 2.2, baseH + 1.8, sz * 2.2)
    }
  }
  const spire = addInkMesh(g, new THREE.ConeGeometry(2.6, height * 0.46, 8), slateMat, 22)
  spire.position.y = baseH + height * 0.16 + height * 0.23
  scene.add(g)
}

function buildKaiserburg(scene: THREE.Scene, stoneMat: THREE.Material, roofMat: THREE.Material) {
  const cx = -114
  const cz = -58
  const cragGeo = new THREE.DodecahedronGeometry(20, 1)
  cragGeo.scale(1.6, 0.72, 1.1)
  const crag = addInkMesh(scene, cragGeo, new THREE.MeshBasicMaterial({ color: '#c9bc9a' }), 25)
  crag.position.set(cx, 6, cz)

  const keep = addInkMesh(scene, new THREE.BoxGeometry(18, 13, 11), stoneMat, 20)
  keep.position.set(cx, 19, cz)

  const hallRoofGeo = new THREE.ConeGeometry(12, 9.8, 4)
  hallRoofGeo.rotateY(Math.PI * 0.25)
  const hallRoof = addInkMesh(scene, hallRoofGeo, roofMat, 20)
  hallRoof.position.set(cx, 30.2, cz)

  const sinwell = addInkMesh(scene, new THREE.CylinderGeometry(3.4, 3.8, 24, 10), stoneMat, 24)
  sinwell.position.set(cx + 12, 22, cz + 2)

  const cap = addInkMesh(scene, new THREE.ConeGeometry(4.4, 9.0, 10), roofMat, 24)
  cap.position.set(cx + 12, 38.2, cz + 2)
}

// ---------- Zones 3, 4 & 5: Country Road, Fences, Hay Cart, Trees, Hamlet ----------

function buildCountrysideDetails(
  scene: THREE.Scene,
  darkWoodMat: THREE.Material,
  hayMat: THREE.Material,
  stoneMat: THREE.Material,
  roofMat: THREE.Material,
  timberMat: THREE.Material,
  rand: () => number,
) {
  // Split-rail wooden fences lining the country road (x = -16 .. +96)
  for (let x = -16; x <= 96; x += 7.5) {
    for (const side of [-1, 1]) {
      const z = pathCenterZ(x) + side * 5.8
      const y = valleyHeight(x, z)
      const post = addInkMesh(scene, new THREE.BoxGeometry(0.18, 1.35, 0.18), darkWoodMat, 22)
      post.position.set(x, y + 0.65, z)
      const rail = addInkMesh(scene, new THREE.BoxGeometry(7.6, 0.14, 0.1), darkWoodMat, 22)
      rail.position.set(x + 3.75, y + 0.98, z)
      const rail2 = addInkMesh(scene, new THREE.BoxGeometry(7.6, 0.14, 0.1), darkWoodMat, 22)
      rail2.position.set(x + 3.75, y + 0.55, z)
    }
  }

  // Wooden hay wagon abandoned beside the road in Zone 3 (x = -4)
  const wx = -4
  const wz = pathCenterZ(wx) + 3.2
  const wy = walkwayHeight(wx)
  const wagon = new THREE.Group()
  wagon.position.set(wx, wy, wz)
  wagon.rotation.y = 0.24
  addInkMesh(wagon, new THREE.BoxGeometry(3.6, 0.9, 1.9), darkWoodMat, 20).position.y = 1.1
  addInkMesh(wagon, new THREE.DodecahedronGeometry(1.35, 0), hayMat, 20).position.set(0, 1.95, 0)
  for (const sx of [-1.2, 1.2]) {
    for (const sz of [-1.05, 1.05]) {
      const wheel = addInkMesh(wagon, new THREE.CylinderGeometry(0.68, 0.68, 0.14, 10), darkWoodMat, 24)
      wheel.rotation.x = Math.PI * 0.5
      wheel.position.set(sx, 0.68, sz)
    }
  }
  scene.add(wagon)

  // Far-right country hamlet (Zone 5: x = 104..142, matching lower-right of the 1561 broadsheet)
  const hamletSpots: Array<[number, number, number]> = [
    [110, -14, 0.15],
    [122, -16, -0.2],
    [134, -10, 0.3],
    [136, 4, -0.35],
    [126, 16, 0.1],
    [114, 15, -0.15],
  ]
  for (const [hx, hz, hyaw] of hamletSpots) {
    buildBurgherHouse(
      scene,
      hx,
      valleyHeight(hx, hz),
      hz,
      hyaw,
      5.2 + rand() * 2.4,
      5.6 + rand() * 2.8,
      2.4,
      2.6 + rand() * 1.2,
      stoneMat,
      timberMat,
      roofMat,
      rand,
    )
  }

  // Woodcut trees scattered across the rolling meadows & hamlet
  const leafMatA = new THREE.MeshBasicMaterial({ color: '#8a9660' })
  const leafMatB = new THREE.MeshBasicMaterial({ color: '#6b7a4c' })
  for (let i = 0; i < 42; i++) {
    const tx = lerp(-120, 145, rand())
    const side = rand() > 0.5 ? 1 : -1
    const tz = pathCenterZ(tx) + side * (12 + rand() * 34)
    const ty = valleyHeight(tx, tz)
    const h = 6.2 + rand() * 4.8
    const trunk = addInkMesh(scene, new THREE.CylinderGeometry(0.28, 0.42, h * 0.45, 6), darkWoodMat, 25)
    trunk.position.set(tx, ty + h * 0.22, tz)
    if (rand() > 0.45) {
      for (let t = 0; t < 3; t++) {
        const cone = addInkMesh(scene, new THREE.ConeGeometry(2.5 - t * 0.6, 3.6, 7), leafMatB, 22)
        cone.position.set(tx, ty + h * 0.45 + t * 2.0, tz)
      }
    } else {
      const crown = addInkMesh(scene, new THREE.DodecahedronGeometry(2.4 + rand() * 0.9, 0), leafMatA, 20)
      crown.position.set(tx, ty + h * 0.66, tz)
    }
  }
}

// Townsfolk witnesses standing along the road and Witness Ridge pointing up at the sky battle
function buildTownsfolkWitnesses(scene: THREE.Scene) {
  const cloakA = new THREE.MeshBasicMaterial({ color: '#5c758a' })
  const cloakB = new THREE.MeshBasicMaterial({ color: '#b45a44' })
  const cloakC = new THREE.MeshBasicMaterial({ color: '#8c7a5b' })
  const hatMat = new THREE.MeshBasicMaterial({ color: '#241a12' })

  const spots: Array<[number, number, THREE.Material]> = [
    [-86, 9, cloakA],
    [-83, 8.2, cloakB],
    [16, 12, cloakC],
    [54, -9, cloakA],
    [58, -11, cloakB],
    [66, -8, cloakC],
    [76, -12, cloakA],
    [82, -10, cloakB],
  ]
  for (const [wx, wz, mat] of spots) {
    const wy = valleyHeight(wx, wz)
    const g = new THREE.Group()
    g.position.set(wx, wy, wz)
    addInkMesh(g, new THREE.ConeGeometry(0.85, 2.5, 6), mat, 22).position.y = 1.25
    addInkMesh(g, new THREE.SphereGeometry(0.4, 8, 8), hatMat, 22).position.y = 2.85
    const arm = addInkMesh(g, new THREE.CylinderGeometry(0.12, 0.12, 1.4, 5), mat, 20)
    arm.position.set(-0.55, 2.55, -0.25)
    arm.rotation.z = 0.72
    scene.add(g)
  }
}

function buildHillContours(scene: THREE.Scene, rand: () => number) {
  const ridgeMat = new THREE.MeshBasicMaterial({ color: '#c4ba86' })
  for (let i = 0; i < 16; i++) {
    const ang = (i / 16) * Math.PI * 2
    const dist = 175 + rand() * 45
    const rx = Math.cos(ang) * dist
    const rz = Math.sin(ang) * dist * 0.72 - 35
    const geo = new THREE.ConeGeometry(48 + rand() * 28, 20 + rand() * 14, 7)
    geo.scale(1.6, 0.7, 0.8)
    const hill = addInkMesh(scene, geo, ridgeMat, 30)
    hill.position.set(rx, 4 + rand() * 3, rz)
    hill.rotation.y = ang + Math.PI * 0.5
  }
}

// ---------- Full-Panorama 1561 Celestial Sky Battle ----------

function buildSkyBattle(scene: THREE.Scene, sunFaceTex: THREE.Texture, tubeTex: THREE.Texture) {
  const skyGroup = new THREE.Group()
  scene.add(skyGroup)

  const sunCenter = new THREE.Vector3(10, 68, -58)

  // Engraved 1561 Sun Face high overhead in the center of the panorama
  const sunPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(58, 58),
    new THREE.MeshBasicMaterial({ map: sunFaceTex, transparent: true, alphaTest: 0.1, side: THREE.DoubleSide, fog: false }),
  )
  sunPlane.position.copy(sunCenter)
  sunPlane.lookAt(0, 6, 22)
  skyGroup.add(sunPlane)

  // Two blood-red crescent arcs passing through the sun
  const arcMat = new THREE.MeshBasicMaterial({ color: '#c4644e', fog: false })
  const arcLeft = addInkMesh(skyGroup, new THREE.TorusGeometry(34, 2.8, 10, 42, Math.PI * 0.85), arcMat, 24)
  arcLeft.position.copy(sunCenter).add(new THREE.Vector3(-5, 0, 2))
  arcLeft.rotation.z = Math.PI * 0.58

  const arcRight = addInkMesh(skyGroup, new THREE.TorusGeometry(35, 2.6, 10, 42, Math.PI * 0.82), arcMat, 24)
  arcRight.position.copy(sunCenter).add(new THREE.Vector3(6, 0, 2))
  arcRight.rotation.z = -Math.PI * 0.41

  // Two great iron tubes left & right + smaller flanking tubes
  const tubeMat = new THREE.MeshBasicMaterial({ map: tubeTex, fog: false })
  const tubes: Array<{ group: THREE.Group; muzzle: THREE.Vector3; phase: number }> = []
  const tubeConfigs: Array<{ pos: Vec3; rotZ: number; rotY: number; phase: number }> = [
    { pos: [-82, 60, -40], rotZ: -0.32, rotY: 0.25, phase: 0 },
    { pos: [-74, 38, -28], rotZ: -0.14, rotY: 0.3, phase: 1.4 },
    { pos: [84, 62, -42], rotZ: 0.26, rotY: -0.25, phase: 0.8 },
    { pos: [88, 40, -30], rotZ: 0.14, rotY: -0.28, phase: 2.1 },
  ]
  for (const cfg of tubeConfigs) {
    const g = new THREE.Group()
    g.position.set(...cfg.pos)
    g.rotation.set(0, cfg.rotY, cfg.rotZ)
    const body = addInkMesh(g, new THREE.CylinderGeometry(4.2, 4.2, 30, 12), tubeMat, 24)
    body.rotation.z = Math.PI * 0.5
    skyGroup.add(g)
    tubes.push({ group: g, muzzle: new THREE.Vector3(...cfg.pos), phase: cfg.phase })
  }

  // Spheres flying OUT of the sun to the tubes and BACK from the tubes into the sun
  const firedOrbs: Array<{ mesh: THREE.Mesh; a: THREE.Vector3; b: THREE.Vector3; phase: number; speed: number }> = []
  const orbRedMat = new THREE.MeshBasicMaterial({ color: '#c4644e', fog: false })
  const orbIronMat = new THREE.MeshBasicMaterial({ color: '#5c758a', fog: false })
  tubes.forEach((tube, i) => {
    for (let k = 0; k < 2; k++) {
      const mesh = addInkMesh(skyGroup, new THREE.SphereGeometry(2.8, 10, 10), k === 0 ? orbRedMat : orbIronMat, 28)
      const a = k === 0 ? sunCenter.clone() : tube.muzzle.clone()
      const b = k === 0 ? tube.muzzle.clone() : sunCenter.clone()
      firedOrbs.push({ mesh, a, b, phase: tube.phase * 0.3 + k * 0.48 + i * 0.17, speed: 0.22 + (i % 2) * 0.05 })
    }
  })

  // Historic sphere formations: rows of 3 and squares of 4
  const redMat = new THREE.MeshBasicMaterial({ color: '#c4644e', fog: false })
  const ironMat = new THREE.MeshBasicMaterial({ color: '#5c758a', fog: false })
  const darkMat = new THREE.MeshBasicMaterial({ color: '#2b2119', fog: false })

  for (let i = 0; i < 3; i++) {
    addInkMesh(skyGroup, new THREE.SphereGeometry(2.9, 10, 10), i === 1 ? ironMat : redMat, 28).position.set(-62 + i * 7.2, 44 + i * 2.5, -38)
    addInkMesh(skyGroup, new THREE.SphereGeometry(2.9, 10, 10), i === 1 ? darkMat : redMat, 28).position.set(56 + i * 7.0, 48 - i * 2.0, -38)
  }
  const sqOffsets: Array<[number, number]> = [[-3.4, -3.4], [3.4, -3.4], [-3.4, 3.4], [3.4, 3.4]]
  sqOffsets.forEach(([ox, oy], idx) => {
    addInkMesh(skyGroup, new THREE.SphereGeometry(2.5, 10, 10), idx % 2 === 0 ? redMat : ironMat, 28).position.set(-34 + ox, 74 + oy, -46)
    addInkMesh(skyGroup, new THREE.SphereGeometry(2.5, 10, 10), idx % 2 === 0 ? ironMat : darkMat, 28).position.set(44 + ox, 76 + oy, -46)
  })

  // Tapered reed-like blood-red streaks
  const streakMat = new THREE.MeshBasicMaterial({ color: '#b85a46', fog: false })
  for (const sc of [
    { pos: [-40, 56, -44] as Vec3, rotZ: -0.22, len: 30 },
    { pos: [-24, 42, -40] as Vec3, rotZ: 0.16, len: 24 },
    { pos: [44, 56, -44] as Vec3, rotZ: 0.2, len: 30 },
    { pos: [30, 40, -40] as Vec3, rotZ: -0.16, len: 24 },
  ]) {
    const cone = addInkMesh(skyGroup, new THREE.ConeGeometry(2.5, sc.len, 6), streakMat, 22)
    cone.position.set(...sc.pos)
    cone.rotation.z = Math.PI * 0.5 + sc.rotZ
  }

  // Drifting blood-red crosses
  const crosses: Array<{ group: THREE.Group; baseY: number; phase: number }> = []
  for (const [idx, [x, y, z]] of ([[-64, 68, -46], [-18, 82, -52], [46, 78, -50], [66, 46, -34]] as Vec3[]).entries()) {
    const g = new THREE.Group()
    g.position.set(x, y, z)
    addInkMesh(g, new THREE.BoxGeometry(2.8, 15, 1.6), redMat, 18)
    addInkMesh(g, new THREE.BoxGeometry(10.2, 2.7, 1.6), redMat, 18).position.y = 2.5
    skyGroup.add(g)
    crosses.push({ group: g, baseY: y, phase: idx * 1.7 })
  }

  // Vast Black Spear stretching horizontally left -> right overhead across the valley
  const spearGroup = new THREE.Group()
  spearGroup.position.set(6, 36, -24)
  spearGroup.rotation.set(0.02, 0, -0.015)
  const spearMat = new THREE.MeshBasicMaterial({ color: '#1b140f', fog: false })
  const shaft = addInkMesh(spearGroup, new THREE.CylinderGeometry(1.8, 3.4, 138, 6), spearMat, 22)
  shaft.rotation.z = Math.PI * 0.5
  const tip = addInkMesh(spearGroup, new THREE.ConeGeometry(5.8, 24, 4), spearMat, 18)
  tip.rotation.z = -Math.PI * 0.5
  tip.position.x = 79
  const highlight = new THREE.Mesh(
    new THREE.BoxGeometry(128, 0.5, 3.6),
    new THREE.MeshBasicMaterial({ color: '#eadec4', fog: false }),
  )
  highlight.position.y = 2.2
  spearGroup.add(highlight)
  skyGroup.add(spearGroup)

  return {
    skyGroup,
    update(_dt: number, time: number) {
      arcLeft.rotation.z = Math.PI * 0.58 + Math.sin(time * 0.35) * 0.03
      arcRight.rotation.z = -Math.PI * 0.41 - Math.sin(time * 0.35) * 0.03
      for (const fo of firedOrbs) {
        const cycle = (time * fo.speed + fo.phase) % 1
        fo.mesh.position.lerpVectors(fo.a, fo.b, cycle)
        fo.mesh.scale.setScalar(0.85 + Math.sin(cycle * Math.PI) * 0.3)
      }
      for (const cr of crosses) {
        cr.group.position.y = cr.baseY + Math.sin(time * 0.75 + cr.phase) * 2.6
        cr.group.rotation.z = Math.sin(time * 0.55 + cr.phase) * 0.08
      }
      spearGroup.rotation.z = -0.015 + Math.sin(time * 0.25) * 0.008
    },
  }
}

// ---------- 5 English Story Stations from Hans Glaser's 1561 Broadsheet ----------

function buildAlcoves(scene: THREE.Scene, stoneMat: THREE.Material): AlcoveDef[] {
  const defs: Array<{ roman: string; title: string; caption: string; pos: [number, number]; lookTarget: THREE.Vector3 }> = [
    {
      roman: 'I',
      title: 'Two Blood-Red Arcs',
      caption: 'At daybreak between four and five o’clock, two blood-red curved arcs like the waning moon appeared across the rising sun, filled with dull, iron-colored, and black spheres.',
      pos: [-82, 5],
      lookTarget: new THREE.Vector3(10, 68, -58),
    },
    {
      roman: 'II',
      title: 'Crosses, Streaks & Great Tubes',
      caption: 'Between the globes stood blood-red crosses and tapered streaks thick behind and slender like reeds before, flanked by two great iron tubes holding three, four, or more spheres.',
      pos: [-46, 2.2],
      lookTarget: new THREE.Vector3(-76, 52, -36),
    },
    {
      roman: 'III',
      title: 'The Battle in the Sun',
      caption: 'They began to fight one another: spheres from within the sun flew out to those on either side, while those in the great tubes flew back into the sun—battling fiercely for over an hour.',
      pos: [6, 7.2],
      lookTarget: new THREE.Vector3(10, 68, -58),
    },
    {
      roman: 'IV',
      title: 'Falling as Though Burning',
      caption: 'When the struggle raged fiercest, they grew weary and fell together from the sun and the tubes down to the earth, “as though all were burning,” vanishing in great columns of smoke.',
      pos: [62, -1],
      lookTarget: new THREE.Vector3(114, 18, -16),
    },
    {
      roman: 'V',
      title: 'The Great Black Spear',
      caption: 'After all this appeared a vast black spear whose shaft pointed back toward the sun—witnessed by many men and women inside Nuremberg and beyond the gates.',
      pos: [112, 2.2],
      lookTarget: new THREE.Vector3(24, 38, -24),
    },
  ]

  return defs.map((d, id) => {
    const beacon = new THREE.Group()
    beacon.position.set(d.pos[0], walkwayHeight(d.pos[0]), d.pos[1])

    addInkMesh(beacon, new THREE.CylinderGeometry(0.28, 0.36, 1.15, 6), stoneMat, 20).position.y = 0.575

    const flameLight = addInkMesh(
      beacon,
      new THREE.OctahedronGeometry(0.28, 0),
      new THREE.MeshBasicMaterial({ color: '#e6b24c' }),
      12,
    )
    flameLight.position.y = 1.48

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(1.5, 1.85, 28),
      new THREE.MeshBasicMaterial({ color: '#a83b2a', transparent: true, opacity: 0.62, side: THREE.DoubleSide }),
    )
    ring.rotation.x = -Math.PI * 0.5
    ring.position.y = 0.05
    beacon.add(ring)

    scene.add(beacon)
    return {
      id,
      roman: d.roman,
      title: d.title,
      caption: d.caption,
      pos: d.pos,
      lookTarget: d.lookTarget,
      radius: 5.2,
      visited: false,
      beacon,
      flameLight,
      ring,
    }
  })
}

// ---------- Falling Burning Spheres + Twin Smoke Plumes + Parchment Rift ----------

function buildImpactAndRift(scene: THREE.Scene, smokeTex: THREE.Texture) {
  const impactPoint = new THREE.Vector3(118, valleyHeight(118, -16) + 0.5, -16)
  const impactPoint2 = new THREE.Vector3(106, valleyHeight(106, -22) + 0.5, -22)
  const riftPosition = new THREE.Vector3(120, walkwayHeight(120) + 2.2, 2.6)

  // Three burning spheres falling together from the sky battle
  const fallingOrbs = [0, 1, 2].map((i) => {
    const m = addInkMesh(
      scene,
      new THREE.SphereGeometry(2.6 - i * 0.3, 12, 12),
      new THREE.MeshBasicMaterial({ color: i === 1 ? '#5c758a' : '#c45238' }),
      26,
    )
    m.visible = false
    return m
  })

  const flashRing = new THREE.Mesh(
    new THREE.RingGeometry(0.8, 2.4, 32),
    new THREE.MeshBasicMaterial({ color: '#edd07a', transparent: true, opacity: 0, side: THREE.DoubleSide }),
  )
  flashRing.position.copy(impactPoint).add(new THREE.Vector3(0, 0.3, 0))
  flashRing.rotation.x = -Math.PI * 0.5
  scene.add(flashRing)

  const smokeGroup = new THREE.Group()
  smokeGroup.visible = false
  const puffs: Array<{ mesh: THREE.Mesh; offset: number; driftX: number; driftZ: number }> = []
  const smokeMat = new THREE.MeshBasicMaterial({ map: smokeTex, transparent: true, alphaTest: 0.15, side: THREE.DoubleSide })
  for (let i = 0; i < 22; i++) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(8.2 + (i % 3) * 2.4, 8.2 + (i % 3) * 2.4), smokeMat)
    smokeGroup.add(m)
    puffs.push({ mesh: m, offset: i / 22, driftX: Math.sin(i * 2.1) * 2.1, driftZ: Math.cos(i * 1.7) * 1.6 })
  }
  scene.add(smokeGroup)

  const riftGroup = new THREE.Group()
  riftGroup.position.copy(riftPosition)
  riftGroup.rotation.y = -Math.PI * 0.5
  riftGroup.scale.setScalar(0.001)
  riftGroup.visible = false

  const outerFrame = addInkMesh(
    riftGroup,
    new THREE.TorusGeometry(1.85, 0.18, 10, 28),
    new THREE.MeshBasicMaterial({ color: '#d4a342' }),
    26,
  )
  outerFrame.scale.set(0.76, 1.18, 1)

  const innerVoid = new THREE.Mesh(
    new THREE.CircleGeometry(1.75, 28),
    new THREE.MeshBasicMaterial({ color: '#f7eccd', transparent: true, opacity: 0.92, side: THREE.DoubleSide }),
  )
  innerVoid.scale.set(0.74, 1.16, 1)
  riftGroup.add(innerVoid)

  const innerSwirl = new THREE.Mesh(
    new THREE.RingGeometry(0.55, 1.2, 24),
    new THREE.MeshBasicMaterial({ color: '#b84b36', transparent: true, opacity: 0.65, side: THREE.DoubleSide }),
  )
  innerSwirl.position.z = 0.05
  innerSwirl.scale.set(0.72, 1.12, 1)
  riftGroup.add(innerSwirl)

  const shards: Array<{ mesh: THREE.Mesh; angle: number; radius: number }> = []
  const shardMat = new THREE.MeshBasicMaterial({ color: '#f0e2be', side: THREE.DoubleSide })
  for (let i = 0; i < 10; i++) {
    const sh = addInkMesh(riftGroup, new THREE.PlaneGeometry(0.28, 0.44), shardMat, 10)
    shards.push({ mesh: sh, angle: (i / 10) * Math.PI * 2, radius: 1.6 + (i % 3) * 0.28 })
  }
  scene.add(riftGroup)

  let started = false
  let impactDone = false
  let riftOpen = false
  let elapsed = 0
  let shake = 0

  const startPositions = [
    new THREE.Vector3(38, 68, -52),
    new THREE.Vector3(64, 58, -42),
    new THREE.Vector3(82, 54, -36),
  ]
  const endPositions = [impactPoint, impactPoint2, impactPoint.clone().add(new THREE.Vector3(5, 0, -4))]

  return {
    riftPosition,
    isStarted: () => started,
    isRiftOpen: () => riftOpen,
    getShake: () => shake,
    trigger() {
      if (started) return
      started = true
      elapsed = 0
      fallingOrbs.forEach((m, i) => {
        m.visible = true
        m.position.copy(startPositions[i])
      })
    },
    update(dt: number, time: number) {
      shake = Math.max(0, shake - dt * 1.4)
      if (!started) return
      elapsed += dt
      if (elapsed < 2.2) {
        const f = clamp(elapsed / 2.2, 0, 1)
        fallingOrbs.forEach((m, i) => {
          const fi = clamp(f * (1 + i * 0.08), 0, 1)
          m.position.lerpVectors(startPositions[i], endPositions[i], fi * fi)
        })
      } else {
        if (!impactDone) {
          impactDone = true
          fallingOrbs.forEach((m) => (m.visible = false))
          smokeGroup.visible = true
          shake = 1.0
        }
        const tAfter = elapsed - 2.2
        const ringMat = flashRing.material as THREE.MeshBasicMaterial
        if (tAfter < 1.8) {
          const rf = tAfter / 1.8
          flashRing.scale.setScalar(1 + rf * 18)
          ringMat.opacity = (1 - rf) * 0.85
        } else {
          ringMat.opacity = 0
        }
        for (const p of puffs) {
          const life = (tAfter * 0.12 + p.offset) % 1
          const base = p.offset > 0.5 ? impactPoint2 : impactPoint
          p.mesh.position.set(
            base.x + p.driftX * life * 4.5 + Math.sin(time * 0.55 + p.offset * 10) * 1.2,
            base.y + 2 + life * 32,
            base.z + p.driftZ * life * 4.5,
          )
          p.mesh.scale.setScalar(0.85 + life * 2.0)
          p.mesh.rotation.y = Math.sin(time * 0.15 + p.offset * 4) * 0.4
        }
        if (tAfter > 1.2) {
          riftOpen = true
          riftGroup.visible = true
          const openF = clamp((tAfter - 1.2) / 1.4, 0, 1)
          riftGroup.scale.setScalar(openF * openF * (3 - 2 * openF))
          innerSwirl.rotation.z = time * 0.9
          outerFrame.rotation.z = Math.sin(time * 1.4) * 0.04
          for (const sh of shards) {
            const a = sh.angle + time * 0.65
            sh.mesh.position.set(Math.cos(a) * sh.radius * 0.82, Math.sin(a) * sh.radius * 1.15, Math.sin(a * 2) * 0.25)
            sh.mesh.rotation.set(time * 0.7, a, sh.angle)
          }
        }
      }
    },
  }
}

// ---------- Walkway Containment ----------

function distToSegment(px: number, pz: number, s: Segment): { dist: number; cx: number; cz: number; halfW: number } {
  const dx = s.x1 - s.x0
  const dz = s.z1 - s.z0
  const lenSq = dx * dx + dz * dz || 1
  const t = clamp(((px - s.x0) * dx + (pz - s.z0) * dz) / lenSq, 0, 1)
  const cx = s.x0 + dx * t
  const cz = s.z0 + dz * t
  return { dist: Math.hypot(px - cx, pz - cz), cx, cz, halfW: s.halfW }
}

function clampToWalkway(px: number, pz: number): { x: number; z: number } {
  const margin = 0.7
  for (const p of WALK_PADS) {
    if (Math.hypot(px - p.x, pz - p.z) <= p.r - margin) return { x: px, z: pz }
  }
  for (const s of WALK_SEGMENTS) {
    if (distToSegment(px, pz, s).dist <= s.halfW - margin) return { x: px, z: pz }
  }
  let bestDist = Infinity
  let outX = px
  let outZ = pz
  for (const s of WALK_SEGMENTS) {
    const r = distToSegment(px, pz, s)
    const allowed = s.halfW - margin
    if (r.dist - allowed < bestDist) {
      bestDist = r.dist - allowed
      const k = allowed / Math.max(r.dist, 1e-4)
      outX = r.cx + (px - r.cx) * k
      outZ = r.cz + (pz - r.cz) * k
    }
  }
  for (const p of WALK_PADS) {
    const d = Math.hypot(px - p.x, pz - p.z)
    const allowed = p.r - margin
    if (d - allowed < bestDist) {
      bestDist = d - allowed
      const k = allowed / Math.max(d, 1e-4)
      outX = p.x + (px - p.x) * k
      outZ = p.z + (pz - p.z) * k
    }
  }
  return { x: outX, z: outZ }
}

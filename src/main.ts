// Main bootstrap: WebGL renderer, parchment paper-grain finish pass,
// archival broadsheet transition, first-person exploration, alcove progression,
// falling-orb trigger, and Level 2 rift placeholder.
import './style.css'
import * as THREE from 'three'
import { buildAudio } from './audio.ts'
import { bakeShade, clamp, shared } from './paint.ts'
import { BACKDROP, EYE_HEIGHT, buildWorld, walkwayHeight } from './world.ts'

const REFERENCE_SHORT_SIDE = 270
const WALK_SPEED = 5.4
const RUN_SPEED = 9.2
const LOOK_SPEED = 0.0024
const MAX_PITCH = 1.25
const JUMP_SPEED = 6.0
const GRAVITY = 18.0
const MAX_FRAME_DT = 0.05

// DOM refs
const worldCanvas = document.getElementById('world-canvas') as HTMLCanvasElement
const broadsheetOverlay = document.getElementById('broadsheet-overlay') as HTMLDivElement
const enterBtn = document.getElementById('enter-btn') as HTMLButtonElement
const transitionWash = document.getElementById('transition-wash') as HTMLDivElement
const hud = document.getElementById('hud') as HTMLDivElement
const hudObjective = document.getElementById('hud-objective') as HTMLDivElement
const alcovePips = Array.from(document.querySelectorAll('.alcove-pip')) as HTMLSpanElement[]
const interactPrompt = document.getElementById('interact-prompt') as HTMLDivElement
const observationToast = document.getElementById('observation-toast') as HTMLDivElement
const toastLabel = document.getElementById('toast-label') as HTMLDivElement
const toastText = document.getElementById('toast-text') as HTMLDivElement
const riftModal = document.getElementById('rift-modal') as HTMLDivElement
const continueExploreBtn = document.getElementById('continue-explore-btn') as HTMLButtonElement
const replayBtn = document.getElementById('replay-btn') as HTMLButtonElement
const touchControls = document.getElementById('touch-controls') as HTMLDivElement
const touchStickBase = document.getElementById('touch-stick-base') as HTMLDivElement
const touchStickKnob = document.getElementById('touch-stick-knob') as HTMLDivElement
const touchInspectBtn = document.getElementById('touch-inspect-btn') as HTMLButtonElement

const audio = buildAudio()

// Renderer
const renderer = new THREE.WebGLRenderer({ canvas: worldCanvas, antialias: false, powerPreference: 'high-performance' })
renderer.outputColorSpace = THREE.LinearSRGBColorSpace
renderer.setClearColor(new THREE.Color().setRGB(...BACKDROP, THREE.LinearSRGBColorSpace))
renderer.autoClear = false

// Camera
const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.2, 650)

// Build 3D world
const world = buildWorld()
bakeShade({
  renderer,
  scene: world.scene,
  center: new THREE.Vector3(0, 6, 0),
  half: 130,
})

// ---------- Parchment Woodcut Finish Pass ----------

const FINISH_FRAGMENT = /* glsl */ `
uniform sampler2D tColor;
uniform vec2 uTexel;
uniform float uPaper;
uniform float uFadeIn;
uniform float uFlash;
varying vec2 vUv;

const vec3 LUMA = vec3(0.3, 0.59, 0.11);

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float smoothNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

// 16th-century laid paper: fine horizontal wire lines + spaced vertical chain lines + fiber tooth
float laidPaper(vec2 px) {
  float wire = sin(px.y * 1.15) * 0.5;
  float chain = pow(max(0.0, cos(px.x * 0.11)), 22.0) * 0.9;
  float tooth = (smoothNoise(px * 0.12) - 0.5) * 1.2 + (smoothNoise(px * 0.45) - 0.5) * 0.6;
  return (wire * 0.28 + chain * 0.35 + tooth * 0.45);
}

vec3 antialiased(vec2 uv) {
  vec3 m = texture2D(tColor, uv).rgb;
  float nw = dot(texture2D(tColor, uv + vec2(-1.0, -1.0) * uTexel).rgb, LUMA);
  float ne = dot(texture2D(tColor, uv + vec2(1.0, -1.0) * uTexel).rgb, LUMA);
  float sw = dot(texture2D(tColor, uv + vec2(-1.0, 1.0) * uTexel).rgb, LUMA);
  float se = dot(texture2D(tColor, uv + vec2(1.0, 1.0) * uTexel).rgb, LUMA);
  float mid = dot(m, LUMA);
  float low = min(mid, min(min(nw, ne), min(sw, se)));
  float high = max(mid, max(max(nw, ne), max(sw, se)));
  vec2 dir = vec2(-((nw + ne) - (sw + se)), (nw + sw) - (ne + se));
  float reduce = max((nw + ne + sw + se) * 0.03125, 0.0078125);
  dir = clamp(dir / (min(abs(dir.x), abs(dir.y)) + reduce), -2.0, 2.0) * uTexel;
  vec3 near = 0.5 * (texture2D(tColor, uv + dir * (1.0 / 3.0 - 0.5)).rgb + texture2D(tColor, uv + dir * (2.0 / 3.0 - 0.5)).rgb);
  vec3 wide = near * 0.5 + 0.25 * (texture2D(tColor, uv - dir * 0.5).rgb + texture2D(tColor, uv + dir * 0.5).rgb);
  float l = dot(wide, LUMA);
  return mix(m, l < low || l > high ? near : wide, 0.85);
}

vec3 sharpened(vec2 uv, vec3 m) {
  vec3 n = texture2D(tColor, uv + vec2(0.0, -1.0) * uTexel).rgb;
  vec3 s = texture2D(tColor, uv + vec2(0.0, 1.0) * uTexel).rgb;
  vec3 e = texture2D(tColor, uv + vec2(1.0, 0.0) * uTexel).rgb;
  vec3 w = texture2D(tColor, uv + vec2(-1.0, 0.0) * uTexel).rgb;
  vec3 low = min(m, min(min(n, s), min(e, w)));
  vec3 high = max(m, max(max(n, s), max(e, w)));
  float range = dot(high - low, LUMA);
  vec3 firm = m + (m - 0.25 * (n + s + e + w)) * 1.1 * smoothstep(0.025, 0.09, range);
  return clamp(firm, low, high);
}

void main() {
  // Subtle hand-carved woodblock UV wobble (so digital lines feel printed on rag paper)
  vec2 px = gl_FragCoord.xy;
  vec2 wobble = vec2(
    sin(px.y * 0.085) * 0.55 + cos(px.x * 0.04) * 0.25,
    cos(px.x * 0.075) * 0.55 + sin(px.y * 0.045) * 0.25
  ) * uTexel * 0.65;
  vec2 wuv = clamp(vUv + wobble, 0.0, 1.0);

  vec3 raw = antialiased(wuv);
  vec3 c = sharpened(wuv, raw);
  float l = dot(c, LUMA);

  // Sobel edge detection -> hand-inked iron-gall lines along silhouettes
  float tl = dot(texture2D(tColor, wuv + vec2(-1.0, -1.0) * uTexel).rgb, LUMA);
  float tc = dot(texture2D(tColor, wuv + vec2( 0.0, -1.0) * uTexel).rgb, LUMA);
  float tr = dot(texture2D(tColor, wuv + vec2( 1.0, -1.0) * uTexel).rgb, LUMA);
  float ml = dot(texture2D(tColor, wuv + vec2(-1.0,  0.0) * uTexel).rgb, LUMA);
  float mr = dot(texture2D(tColor, wuv + vec2( 1.0,  0.0) * uTexel).rgb, LUMA);
  float bl = dot(texture2D(tColor, wuv + vec2(-1.0,  1.0) * uTexel).rgb, LUMA);
  float bc = dot(texture2D(tColor, wuv + vec2( 0.0,  1.0) * uTexel).rgb, LUMA);
  float br = dot(texture2D(tColor, wuv + vec2( 1.0,  1.0) * uTexel).rgb, LUMA);
  float gx = -tl - 2.0 * ml - bl + tr + 2.0 * mr + br;
  float gy = -tl - 2.0 * tc - tr + bl + 2.0 * bc + br;
  float edge = smoothstep(0.26, 0.52, length(vec2(gx, gy)));

  // Authentic Renaissance burin cross-hatching in mid-tones & shadows
  float h1 = abs(sin((px.x + px.y * 0.85) * 0.42));
  float h2 = abs(sin((px.x - px.y * 0.85) * 0.42));
  float hatchA = (1.0 - smoothstep(0.08, 0.24, h1)) * smoothstep(0.50, 0.24, l);
  float hatchB = (1.0 - smoothstep(0.08, 0.24, h2)) * smoothstep(0.28, 0.12, l);
  float hatchMask = clamp(hatchA * 0.20 + hatchB * 0.24, 0.0, 0.38);

  // Hand-tinted 1561 parchment grade
  c = mix(vec3(l), c, 0.88);
  c *= mix(vec3(0.95, 0.89, 0.78), vec3(1.03, 0.99, 0.90), smoothstep(0.15, 0.8, l));
  c = mix(c, vec3(0.14, 0.10, 0.07), max(hatchMask, edge * 0.62));

  // Aged laid parchment paper tooth across the whole view
  float grain = laidPaper(px);
  c *= 1.0 + grain * 0.048 * uPaper;

  // Soft archival print vignette
  float vig = smoothstep(0.52, 0.98, distance(vUv, vec2(0.5)) * 1.24);
  c *= 1.0 - vig * 0.18;

  // Authentic broadsheet ink border frame (reminds player they are literally inside the woodcut!)
  float borderX = min(vUv.x, 1.0 - vUv.x);
  float borderY = min(vUv.y, 1.0 - vUv.y);
  float edgeMin = min(borderX, borderY);
  float inkBorder = 1.0 - smoothstep(0.008, 0.012, edgeMin);
  float paperRim = 1.0 - smoothstep(0.003, 0.006, edgeMin);
  c = mix(c, vec3(0.11, 0.08, 0.05), inkBorder * 0.85);
  c = mix(c, vec3(0.84, 0.79, 0.69), paperRim * 0.65);

  // Impact flash glow
  c = mix(c, vec3(0.98, 0.86, 0.62), uFlash);

  // Crossfade from warm parchment tone during broadsheet zoom
  c = mix(vec3(0.83, 0.80, 0.74), c, uFadeIn);
  gl_FragColor = vec4(c, 1.0);
}
`

const picture = new THREE.WebGLRenderTarget(1, 1, { samples: 4, depthBuffer: true })
const finishMat = new THREE.ShaderMaterial({
  uniforms: {
    tColor: { value: picture.texture },
    uTexel: { value: new THREE.Vector2(1, 1) },
    uPaper: { value: 1.0 },
    uFadeIn: { value: 0.0 },
    uFlash: { value: 0.0 },
  },
  vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
  fragmentShader: FINISH_FRAGMENT,
  depthTest: false,
  depthWrite: false,
})
const finishScene = new THREE.Scene()
finishScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), finishMat))
const finishCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)

function resize() {
  const w = window.innerWidth
  const h = window.innerHeight
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const rw = Math.max(1, Math.floor(w * dpr))
  const rh = Math.max(1, Math.floor(h * dpr))
  renderer.setSize(w, h, false)
  renderer.setPixelRatio(dpr)
  picture.setSize(rw, rh)
  finishMat.uniforms.uTexel.value.set(1 / rw, 1 / rh)
  camera.aspect = w / h
  camera.fov = w / h < 1.1 ? 68 : 58
  camera.updateProjectionMatrix()
  const shortSide = Math.min(rw, rh)
  shared.uRef.value = shortSide / REFERENCE_SHORT_SIDE
  shared.uPixel.value = (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5))) / rh
}
window.addEventListener('resize', resize)
resize()

// ---------- Game State ----------

type Mode = 'broadsheet' | 'transition' | 'playing'
let mode: Mode = 'broadsheet'
let transitionElapsed = 0

const player = {
  x: -120.0,
  y: walkwayHeight(-120.0),
  z: 8.0,
  vy: 0,
  yaw: -Math.PI * 0.48,
  pitch: 0.16,
  grounded: true,
}

let simTime = 0
let toastTimer = 0
let impactSoundScheduled = false
let impactBoomPlayed = false
let riftSoundPlayed = false
let impactFlash = 0
let riftModalOpen = false
let nearRift = false
let bobPhase = 0

const keys = new Set<string>()
let dragging = false
let lastPointerX = 0
let lastPointerY = 0

// Multi-touch state: left virtual thumbstick + right-side look drag
const STICK_MAX = 36
let stickTouchId: number | null = null
let stickCenterX = 0
let stickCenterY = 0
let stickX = 0
let stickY = 0
let lookTouchId: number | null = null
let lookLastX = 0
let lookLastY = 0

function setStickKnob(dx: number, dy: number) {
  touchStickKnob.style.transform = `translate(${dx}px, ${dy}px)`
}

touchStickBase.addEventListener(
  'touchstart',
  (e) => {
    if (mode !== 'playing' || riftModalOpen) return
    e.preventDefault()
    e.stopPropagation()
    audio.unlock()
    touchControls.classList.add('active')
    if (stickTouchId !== null) return
    const t = e.changedTouches[0]
    stickTouchId = t.identifier
    const rect = touchStickBase.getBoundingClientRect()
    stickCenterX = rect.left + rect.width * 0.5
    stickCenterY = rect.top + rect.height * 0.5
    const dx = clamp(t.clientX - stickCenterX, -STICK_MAX, STICK_MAX)
    const dy = clamp(t.clientY - stickCenterY, -STICK_MAX, STICK_MAX)
    const len = Math.hypot(dx, dy)
    const scale = len > STICK_MAX ? STICK_MAX / len : 1
    stickX = (dx * scale) / STICK_MAX
    stickY = (dy * scale) / STICK_MAX
    setStickKnob(dx * scale, dy * scale)
  },
  { passive: false },
)

touchStickBase.addEventListener(
  'touchmove',
  (e) => {
    if (stickTouchId === null) return
    e.preventDefault()
    e.stopPropagation()
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i]
      if (t.identifier !== stickTouchId) continue
      const dx = t.clientX - stickCenterX
      const dy = t.clientY - stickCenterY
      const len = Math.hypot(dx, dy)
      const scale = len > STICK_MAX ? STICK_MAX / len : 1
      stickX = (dx * scale) / STICK_MAX
      stickY = (dy * scale) / STICK_MAX
      setStickKnob(dx * scale, dy * scale)
    }
  },
  { passive: false },
)

function endStickTouch(e: TouchEvent) {
  if (stickTouchId === null) return
  for (let i = 0; i < e.changedTouches.length; i++) {
    if (e.changedTouches[i].identifier === stickTouchId) {
      stickTouchId = null
      stickX = 0
      stickY = 0
      setStickKnob(0, 0)
    }
  }
}
touchStickBase.addEventListener('touchend', endStickTouch)
touchStickBase.addEventListener('touchcancel', endStickTouch)

worldCanvas.addEventListener(
  'touchstart',
  (e) => {
    if (mode !== 'playing' || riftModalOpen) return
    e.preventDefault()
    audio.unlock()
    touchControls.classList.add('active')
    if (lookTouchId !== null) return
    const t = e.changedTouches[0]
    lookTouchId = t.identifier
    lookLastX = t.clientX
    lookLastY = t.clientY
  },
  { passive: false },
)

worldCanvas.addEventListener(
  'touchmove',
  (e) => {
    if (mode !== 'playing' || riftModalOpen || lookTouchId === null) return
    e.preventDefault()
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i]
      if (t.identifier !== lookTouchId) continue
      const dx = t.clientX - lookLastX
      const dy = t.clientY - lookLastY
      lookLastX = t.clientX
      lookLastY = t.clientY
      player.yaw -= dx * LOOK_SPEED * 1.9
      player.pitch = clamp(player.pitch - dy * LOOK_SPEED * 1.9, -MAX_PITCH, MAX_PITCH)
    }
  },
  { passive: false },
)

function endLookTouch(e: TouchEvent) {
  if (lookTouchId === null) return
  for (let i = 0; i < e.changedTouches.length; i++) {
    if (e.changedTouches[i].identifier === lookTouchId) {
      lookTouchId = null
    }
  }
}
worldCanvas.addEventListener('touchend', endLookTouch)
worldCanvas.addEventListener('touchcancel', endLookTouch)

touchInspectBtn.addEventListener('click', (e) => {
  e.stopPropagation()
  if (nearRift && !riftModalOpen) openRiftModal()
})

function showToast(label: string, text: string, duration = 6.2) {
  toastLabel.textContent = label
  toastText.textContent = text
  observationToast.classList.remove('hidden')
  toastTimer = duration
}

function updateObjectiveUI() {
  const visitedCount = world.alcoves.filter((a) => a.visited).length
  const total = world.alcoves.length
  world.alcoves.forEach((a, i) => {
    alcovePips[i]?.classList.toggle('done', a.visited)
  })
  if (world.isRiftOpen()) {
    hudObjective.textContent = 'Approach the shimmering Parchment Rift on the eastern terrace'
  } else if (world.isImpactStarted()) {
    hudObjective.textContent = 'Watch the burning spheres fall & raise great smoke!'
  } else {
    hudObjective.textContent = `Follow the broadsheet: ${visitedCount} / ${total} stations`
  }
}

// ---------- Broadsheet → 3D Valley Transition ----------

function enterWorld() {
  if (mode !== 'broadsheet') return
  mode = 'transition'
  transitionElapsed = 0
  audio.playTransition()
  broadsheetOverlay.classList.add('zooming')
  transitionWash.classList.add('active')
  setTimeout(() => {
    transitionWash.classList.remove('active')
    broadsheetOverlay.classList.add('fade-out')
    hud.classList.remove('hidden')
  }, 1150)
  setTimeout(() => {
    mode = 'playing'
    broadsheetOverlay.style.display = 'none'
    showToast(
      'April 14, 1561 · Old Nuremberg',
      'Walk east out of Nuremberg’s market street, through the city gate, and across the fields beneath the sky battle.',
      7.5,
    )
  }, 2100)
}

enterBtn.addEventListener('click', (e) => {
  e.stopPropagation()
  enterWorld()
})
broadsheetOverlay.addEventListener('click', () => enterWorld())

// ---------- Input Handling ----------

window.addEventListener('keydown', (e) => {
  const code = e.code
  if (mode === 'broadsheet' && (code === 'Enter' || code === 'Space')) {
    e.preventDefault()
    enterWorld()
    return
  }
  if (code === 'KeyM') {
    audio.toggleMute()
    return
  }
  if (mode !== 'playing') return
  keys.add(code)
  if (code === 'Space' && player.grounded && !riftModalOpen) {
    player.vy = JUMP_SPEED
    player.grounded = false
  }
  if (code === 'KeyE' && nearRift && !riftModalOpen) {
    openRiftModal()
  }
})

window.addEventListener('keyup', (e) => {
  keys.delete(e.code)
})

worldCanvas.addEventListener('mousedown', (e) => {
  if (mode !== 'playing' || riftModalOpen) return
  audio.unlock()
  dragging = true
  lastPointerX = e.clientX
  lastPointerY = e.clientY
  if (nearRift && e.button === 0) {
    // Allow clicking directly when near the rift
    openRiftModal()
    return
  }
  // Optional pointer lock for smooth mouse look (falls back seamlessly to drag)
  if (document.pointerLockElement !== worldCanvas && worldCanvas.requestPointerLock) {
    try {
      void worldCanvas.requestPointerLock()
    } catch {
      // ignore
    }
  }
})

window.addEventListener('mouseup', () => {
  dragging = false
})

window.addEventListener('mousemove', (e) => {
  if (mode !== 'playing' || riftModalOpen) return
  if (document.pointerLockElement === worldCanvas) {
    player.yaw -= e.movementX * LOOK_SPEED
    player.pitch = clamp(player.pitch - e.movementY * LOOK_SPEED, -MAX_PITCH, MAX_PITCH)
  } else if (dragging) {
    const dx = e.clientX - lastPointerX
    const dy = e.clientY - lastPointerY
    lastPointerX = e.clientX
    lastPointerY = e.clientY
    player.yaw -= dx * LOOK_SPEED * 1.4
    player.pitch = clamp(player.pitch - dy * LOOK_SPEED * 1.4, -MAX_PITCH, MAX_PITCH)
  }
})

function openRiftModal() {
  riftModalOpen = true
  if (document.pointerLockElement) document.exitPointerLock()
  riftModal.classList.remove('hidden')
  interactPrompt.classList.add('hidden')
}

continueExploreBtn.addEventListener('click', () => {
  riftModalOpen = false
  riftModal.classList.add('hidden')
})

replayBtn.addEventListener('click', () => {
  window.location.reload()
})

// ---------- Player Step & Progression ----------

function stepPlayer(dt: number) {
  if (mode !== 'playing' || riftModalOpen) return

  let forward = -stickY
  let right = stickX
  if (keys.has('KeyW') || keys.has('ArrowUp')) forward += 1
  if (keys.has('KeyS') || keys.has('ArrowDown')) forward -= 1
  if (keys.has('KeyD') || keys.has('ArrowRight')) right += 1
  if (keys.has('KeyA') || keys.has('ArrowLeft')) right -= 1

  const mag = Math.hypot(forward, right)
  const moving = mag > 0.08
  if (moving) {
    const scale = mag > 1 ? 1 / mag : 1
    forward *= scale
    right *= scale
    const speed = keys.has('ShiftLeft') || keys.has('ShiftRight') ? RUN_SPEED : WALK_SPEED
    const sinY = Math.sin(player.yaw)
    const cosY = Math.cos(player.yaw)
    const nextX = player.x + (-sinY * forward + cosY * right) * speed * dt
    const nextZ = player.z + (-cosY * forward - sinY * right) * speed * dt
    const clamped = world.clampToWalkway(nextX, nextZ)
    player.x = clamped.x
    player.z = clamped.z
    bobPhase += dt * (speed > WALK_SPEED ? 11.2 : 7.8) * Math.min(1, mag)
  }

  // Gravity & smooth elevation following the street -> bridge -> country road -> hill
  const floorY = world.groundAt(player.x, player.z)
  player.vy -= GRAVITY * dt
  player.y += player.vy * dt
  if (player.y <= floorY) {
    player.y = floorY
    player.vy = 0
    player.grounded = true
  }

  // Check 5 Broadsheet Story Stations
  for (const alcove of world.alcoves) {
    if (alcove.visited) continue
    const d = Math.hypot(player.x - alcove.pos[0], player.z - alcove.pos[1])
    if (d <= alcove.radius) {
      alcove.visited = true
      audio.playAlcoveChime(alcove.id)
      showToast(`Station ${alcove.roman} · ${alcove.title}`, alcove.caption, 7.6)
      updateObjectiveUI()

      // Trigger the falling burning spheres as the player reaches Station IV ("Falling as Though Burning")
      if (alcove.id >= 3 && !world.isImpactStarted()) {
        setTimeout(() => {
          if (!world.isImpactStarted()) {
            world.triggerOrbImpact()
            audio.playOrbFall()
            impactSoundScheduled = true
            updateObjectiveUI()
          }
        }, 650)
      }
    }
  }

  // Impact audio & flash timing
  if (world.isImpactStarted() && impactSoundScheduled && !impactBoomPlayed && world.getShake() > 0.2) {
    impactBoomPlayed = true
    impactFlash = 0.55
    audio.playOrbImpact()
    showToast(
      'Falling Orb Impact',
      'A blazing iron sphere strikes the meadow beyond the rampart, raising a great column of smoke.',
      6.4,
    )
  }

  // Rift open audio & interaction prompt
  if (world.isRiftOpen() && !riftSoundPlayed) {
    riftSoundPlayed = true
    audio.playRiftOpen()
    updateObjectiveUI()
  }

  if (world.isRiftOpen()) {
    const rd = Math.hypot(player.x - world.riftPosition.x, player.z - world.riftPosition.z)
    nearRift = rd < 4.5
    if (nearRift && !riftModalOpen) {
      interactPrompt.textContent = 'Press E or Tap to inspect the Parchment Rift (Level 2 Hook)'
      interactPrompt.classList.remove('hidden')
      touchInspectBtn.classList.remove('hidden')
    } else {
      interactPrompt.classList.add('hidden')
      touchInspectBtn.classList.add('hidden')
    }
  } else {
    nearRift = false
    touchInspectBtn.classList.add('hidden')
  }
}

// ---------- Render Loop ----------

let lastNow = performance.now()
function renderFrame(dt: number) {
  simTime += dt
  shared.uTime.value = simTime

  if (mode === 'transition') {
    transitionElapsed += dt
    finishMat.uniforms.uFadeIn.value = clamp((transitionElapsed - 0.5) / 1.4, 0, 1)
  } else if (mode === 'playing') {
    finishMat.uniforms.uFadeIn.value = 1.0
  }

  if (toastTimer > 0) {
    toastTimer -= dt
    if (toastTimer <= 0) observationToast.classList.add('hidden')
  }

  impactFlash = Math.max(0, impactFlash - dt * 1.1)
  finishMat.uniforms.uFlash.value = impactFlash

  stepPlayer(dt)
  world.update(dt, simTime)

  const bobY = player.grounded && (keys.has('KeyW') || keys.has('KeyS') || keys.has('KeyA') || keys.has('KeyD')) ? Math.sin(bobPhase) * 0.045 : 0
  const shake = world.getShake()
  const sx = shake > 0 ? Math.sin(simTime * 42) * shake * 0.24 : 0
  const sy = shake > 0 ? Math.cos(simTime * 37) * shake * 0.22 : 0

  camera.position.set(player.x + sx, player.y + EYE_HEIGHT + bobY + sy, player.z)
  camera.rotation.order = 'YXZ'
  camera.rotation.y = player.yaw
  camera.rotation.x = player.pitch

  renderer.setRenderTarget(picture)
  renderer.clear()
  renderer.render(world.scene, camera)

  renderer.setRenderTarget(null)
  renderer.clear()
  renderer.render(finishScene, finishCam)
}

function animate(now: number) {
  const dt = Math.min(MAX_FRAME_DT, Math.max(0.001, (now - lastNow) * 0.001))
  lastNow = now
  renderFrame(dt)
  requestAnimationFrame(animate)
}
requestAnimationFrame(animate)

// Debug / verification hook
;(window as unknown as { game: unknown }).game = {
  player,
  counts: world.counts,
  alcoves: world.alcoves,
  enterWorld,
  triggerImpact: () => {
    world.alcoves.forEach((a) => (a.visited = true))
    updateObjectiveUI()
    world.triggerOrbImpact()
  },
  snap: (opts: { x?: number; z?: number; yaw?: number; pitch?: number }) => {
    if (opts.x !== undefined) player.x = opts.x
    if (opts.z !== undefined) player.z = opts.z
    if (opts.yaw !== undefined) player.yaw = opts.yaw
    if (opts.pitch !== undefined) player.pitch = opts.pitch
    mode = 'playing'
    finishMat.uniforms.uFadeIn.value = 1.0
    broadsheetOverlay.style.display = 'none'
    hud.classList.remove('hidden')
    renderFrame(0.016)
    return worldCanvas.toDataURL('image/png')
  },
}

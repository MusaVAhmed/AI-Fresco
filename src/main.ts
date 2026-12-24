// The game: the opening broadsheet, the walk, the stations, and what happens at the end of it.
import './style.css'
import * as THREE from 'three'
import { buildAudio } from './audio.ts'
import { Press } from './press.ts'
import { SheetLoader } from './sheet.ts'
import { clamp } from './util.ts'
import { EYE_HEIGHT, SHADOW_BOX, buildWorld, walkwayHeight } from './world.ts'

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
const broadsheetFrame = document.getElementById('broadsheet-frame') as HTMLDivElement
const enterBtn = document.getElementById('enter-btn') as HTMLButtonElement
const transitionWash = document.getElementById('transition-wash') as HTMLDivElement
const hud = document.getElementById('hud') as HTMLDivElement
const letterpress = document.getElementById('letterpress') as HTMLDivElement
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

const handheld = window.matchMedia('(pointer: coarse)').matches
/** People who ask their system for less motion get no zoom, no head bob and no shaking ground. */
const calm = window.matchMedia('(prefers-reduced-motion: reduce)')

// Colours are pigment on paper from start to finish, so nothing is converted on the way to the screen.
const renderer = new THREE.WebGLRenderer({ canvas: worldCanvas, antialias: false, powerPreference: 'high-performance' })
renderer.outputColorSpace = THREE.LinearSRGBColorSpace
renderer.autoClear = false

const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.2, 650)
camera.rotation.order = 'YXZ'

let ready = false
const manager = new THREE.LoadingManager(() => (ready = true))
const loader = new SheetLoader(manager)
const paper = loader.load('paper')

const press = new Press({ renderer, paper })
const world = buildWorld({ loader, anisotropy: Math.min(8, renderer.capabilities.getMaxAnisotropy()), detail: handheld ? 0.6 : 1 })
press.cutShadows(world.scene, SHADOW_BOX, handheld ? 2048 : 4096)

// Fine lines want real pixels, but only as many as the machine can keep up with.
const MAX_PIXELS = handheld ? 1.6e6 : 3.7e6
let quality = 1

function resize() {
  const w = window.innerWidth
  const h = window.innerHeight
  const dpr = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(MAX_PIXELS / (w * h))) * quality
  renderer.setPixelRatio(dpr)
  renderer.setSize(w, h, false)
  press.setSize(worldCanvas.width, worldCanvas.height)
  camera.aspect = w / h
  camera.fov = w / h < 1.1 ? 68 : 58
  camera.updateProjectionMatrix()
}
window.addEventListener('resize', resize)
resize()

/**
 * A broadsheet has its words under the picture, never in it. The picture leaves as much paper blank as the text
 * needs, and the frame moves up and down with it. On a touch screen the thumbs are below, so the text goes on top.
 */
const margin = { now: 0, wanted: 0 }
new ResizeObserver(() => {
  margin.wanted = letterpress.offsetHeight
  if (mode !== 'playing') margin.now = margin.wanted
}).observe(letterpress)

function makeRoom(dt: number) {
  margin.now += (margin.wanted - margin.now) * (1 - Math.exp(-dt * 8))
  const px = (margin.now * worldCanvas.height) / window.innerHeight
  press.finish.uMargin.value.set(handheld ? px : 0, handheld ? 0 : px)
}

let slow = 0
// On a big screen woodcut lines fall apart long before a lower frame rate starts to bother anyone.
const LATE = handheld ? 27 : 36
const LEAST = handheld ? 0.5 : 0.75
/** Gives up sharpness, a little at a time, when frames keep coming late. */
function keepPace(ms: number) {
  slow = clamp(slow + (ms > LATE ? 1 : -1.5), 0, 50)
  if (slow < 50 || quality <= LEAST) return
  slow = 0
  quality = Math.max(LEAST, quality * 0.84)
  resize()
}

// ---------- Game State ----------

type Mode = 'broadsheet' | 'transition' | 'playing'
let mode: Mode = 'broadsheet'
let transitionElapsed = 0

const player = {
  x: -120.0,
  y: walkwayHeight(-120.0),
  z: 8.0,
  vy: 0,
  // out over the market towards the great church, with the sun coming up behind it
  yaw: window.innerWidth < window.innerHeight ? -0.86 : -1.03,
  pitch: 0.24,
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

/** Where Glaser's Nuremberg is on his sheet, as fractions of its width and height. */
const TOWN = [0.16, 0.553]
/** When the last of the old sheet is gone and the new one starts to print, in seconds. */
const BLANK = 1.6

/** Moves in on the town in the print, wherever on the screen it happens to be, until there is nothing else to see. */
function zoomIntoTown() {
  if (calm.matches) return
  const sheet = broadsheetFrame.getBoundingClientRect()
  const [u, v] = TOWN
  const [w, h] = [window.innerWidth / 2, window.innerHeight / 2]
  const scale = Math.max(6, (1.05 * w) / (u * sheet.width), (1.05 * h) / ((1 - v) * sheet.height))
  broadsheetFrame.style.transformOrigin = `${u * 100}% ${v * 100}%`
  broadsheetFrame.style.transform = `translate(${w - sheet.left - u * sheet.width}px, ${h - sheet.top - v * sheet.height}px) scale(${scale})`
}

function enterWorld() {
  if (mode !== 'broadsheet') return
  mode = 'transition'
  transitionElapsed = 0
  audio.playTransition()
  broadsheetOverlay.classList.add('zooming')
  transitionWash.classList.add('active')
  zoomIntoTown()
  setTimeout(() => {
    broadsheetOverlay.style.display = 'none'
    transitionWash.classList.remove('active')
    hud.classList.remove('hidden')
  }, BLANK * 1000)
  setTimeout(() => {
    mode = 'playing'
    showToast(
      'April 14, 1561 · Old Nuremberg',
      'Walk east out of Nuremberg’s market street, through the city gate, and across the fields beneath the sky battle.',
      7.5,
    )
  }, BLANK * 1000 + 900)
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
  hud.classList.add('reading')
  dragging = false
  if (document.pointerLockElement) document.exitPointerLock()
  riftModal.classList.remove('hidden')
  interactPrompt.classList.add('hidden')
  touchInspectBtn.classList.add('hidden')
  observationToast.classList.add('hidden')
  toastTimer = 0
  continueExploreBtn.focus({ preventScroll: true })
}

continueExploreBtn.addEventListener('click', () => {
  riftModalOpen = false
  hud.classList.remove('reading')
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
  const floorY = world.groundAt(player.x)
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
    // the first one tells of the risen sun, so it waits for it, even if the walker has gone on ahead
    const here = alcove.id === 0 ? world.isDay() && player.x > alcove.pos[0] - alcove.radius : d <= alcove.radius
    if (here) {
      alcove.visited = true
      audio.playAlcoveChime(alcove.id)
      world.tell(alcove.id)
      showToast(`Station ${alcove.roman} · ${alcove.title}`, alcove.caption, 7.6)
      updateObjectiveUI()

      // Trigger the falling burning spheres as the player reaches Station IV ("Falling as Though Burning")
      if (alcove.id >= 3 && !world.isImpactStarted()) {
        setTimeout(() => {
          if (!world.isImpactStarted()) {
            world.triggerOrbImpact(player.x)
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

  // the new sheet prints itself: black first, then the colours
  if (mode !== 'broadsheet' && ready) transitionElapsed += dt
  press.finish.uFadeIn.value = clamp((transitionElapsed - BLANK) / 1.5, 0, 1)
  makeRoom(dt)

  if (toastTimer > 0) {
    toastTimer -= dt
    if (toastTimer <= 0) observationToast.classList.add('hidden')
  }

  impactFlash = Math.max(0, impactFlash - dt * 1.1)
  press.finish.uFlash.value = impactFlash
  if (transitionElapsed > BLANK + 1) world.dawn()
  world.hurryDawn(player.x > -114)

  stepPlayer(dt)

  const walking = player.grounded && (keys.has('KeyW') || keys.has('KeyS') || keys.has('KeyA') || keys.has('KeyD'))
  const bobY = walking && !calm.matches ? Math.sin(bobPhase) * 0.045 : 0
  const shake = calm.matches ? 0 : world.getShake()
  const sx = shake > 0 ? Math.sin(simTime * 42) * shake * 0.24 : 0
  const sy = shake > 0 ? Math.cos(simTime * 37) * shake * 0.22 : 0

  camera.position.set(player.x + sx, player.y + EYE_HEIGHT + bobY + sy, player.z)
  camera.rotation.set(player.pitch, player.yaw, 0)
  world.update(dt, simTime, camera.position)
  press.finish.uDark.value = world.darkness()
  press.finish.uSunRay.value.subVectors(world.sunAt(), camera.position).normalize()
  press.render(world.scene, camera)
}

let warmUp = 6
function animate(now: number) {
  requestAnimationFrame(animate)
  const ms = now - lastNow
  lastNow = now
  // behind the opening sheet a few frames are enough to get everything compiled and loaded
  if (mode === 'broadsheet' && ready && warmUp-- <= 0) return
  renderFrame(Math.min(MAX_FRAME_DT, Math.max(0.001, ms * 0.001)))
  if (mode === 'playing' && ms < 400) keepPace(ms)
}
requestAnimationFrame(animate)

// Debug / verification hook
;(window as unknown as { game: unknown }).game = {
  player,
  counts: world.counts,
  alcoves: world.alcoves,
  ready: () => ready,
  info: () => ({ ...world.counts, ...renderer.info.render, pixels: [worldCanvas.width, worldCanvas.height], quality }),
  enterWorld,
  triggerImpact: () => {
    world.alcoves.forEach((a) => (a.visited = true))
    updateObjectiveUI()
    world.tell(3)
    world.triggerOrbImpact(player.x)
  },
  tell: world.tell,
  snap: (opts: { x?: number; z?: number; yaw?: number; pitch?: number }) => {
    if (opts.x !== undefined) player.x = opts.x
    if (opts.z !== undefined) player.z = opts.z
    if (opts.yaw !== undefined) player.yaw = opts.yaw
    if (opts.pitch !== undefined) player.pitch = opts.pitch
    mode = 'playing'
    transitionElapsed = 60
    broadsheetOverlay.style.display = 'none'
    hud.classList.remove('hidden')
    renderFrame(0.016)
    return worldCanvas.toDataURL('image/png')
  },
}

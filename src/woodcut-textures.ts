// Procedural Renaissance woodcut CanvasTextures:
// - Hand-inked ashlar stone ramparts
// - Half-timbered Nuremberg plaster facades with ink windows
// - Terracotta shingle roofs with burin hatching
// - Terraced broadsheet hillside furrows
// - Engraved 1561 rising sun face
// - Riveted iron firing tubes with spheres inside
// - Hand-tinted woodcut smoke & parchment sky
import * as THREE from 'three'

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return [c, c.getContext('2d')!]
}

function finalize(canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(repeatX, repeatY)
  tex.anisotropy = 4
  tex.needsUpdate = true
  return tex
}

function hatch(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  step: number,
  alpha = 0.28,
  angle = -0.5,
) {
  ctx.save()
  ctx.beginPath()
  ctx.rect(x, y, w, h)
  ctx.clip()
  ctx.strokeStyle = `rgba(28, 20, 14, ${alpha})`
  ctx.lineWidth = 1.3
  const diag = Math.hypot(w, h)
  for (let d = -diag; d < diag * 1.4; d += step) {
    ctx.beginPath()
    ctx.moveTo(x + d, y - 10)
    ctx.lineTo(x + d + Math.tan(angle) * (h + 20), y + h + 10)
    ctx.stroke()
  }
  ctx.restore()
}

export function createStoneTexture(repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256)
  ctx.fillStyle = '#c8b698'
  ctx.fillRect(0, 0, 256, 256)

  const rows = 8
  const rowH = 256 / rows
  for (let r = 0; r < rows; r++) {
    const y = r * rowH
    const cols = 4
    const offset = r % 2 === 0 ? 0 : 32
    for (let col = -1; col <= cols; col++) {
      const w = 64
      const x = col * w + offset
      const shade = 0.85 + Math.sin(r * 7.3 + col * 13.1) * 0.14
      ctx.fillStyle = `rgb(${Math.round(202 * shade)}, ${Math.round(182 * shade)}, ${Math.round(148 * shade)})`
      ctx.fillRect(x, y, w, rowH)
      // Subtle burin hatching inside alternating stones
      if ((r + col) % 2 === 0) {
        hatch(ctx, x + 2, y + 2, w - 4, rowH - 4, 7, 0.18, -0.3)
      }
      ctx.strokeStyle = '#241a12'
      ctx.lineWidth = 2.2
      ctx.strokeRect(x, y, w, rowH)
    }
  }
  return finalize(c, repeatX, repeatY)
}

export function createPavingTexture(repeatX = 2, repeatY = 4): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256)
  ctx.fillStyle = '#e5d7bb'
  ctx.fillRect(0, 0, 256, 256)
  const size = 64
  for (let y = 0; y < 256; y += size) {
    for (let x = 0; x < 256; x += size) {
      const shift = (y / size) % 2 === 0 ? 0 : 32
      const v = 0.94 + Math.sin(x * 0.13 + y * 0.21) * 0.05
      ctx.fillStyle = `rgb(${Math.round(229 * v)}, ${Math.round(214 * v)}, ${Math.round(182 * v)})`
      ctx.fillRect((x + shift) % 256, y, size, size)
      // Softer mortar lines so grazing angles never strobe with Sobel edge detection
      ctx.strokeStyle = 'rgba(78, 60, 42, 0.42)'
      ctx.lineWidth = 2.0
      ctx.strokeRect((x + shift) % 256, y, size, size)
    }
  }
  const tex = finalize(c, repeatX, repeatY)
  tex.anisotropy = 8
  return tex
}

export function createTimberWallTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256)
  ctx.fillStyle = '#eadbc0'
  ctx.fillRect(0, 0, 256, 256)
  hatch(ctx, 0, 0, 256, 256, 10, 0.09, -0.15)

  // Half-timber framing in iron-gall ink
  ctx.fillStyle = '#5c412c'
  ctx.strokeStyle = '#1e160f'
  ctx.lineWidth = 2.4
  const beams: Array<[number, number, number, number]> = [
    [0, 0, 256, 16],
    [0, 120, 256, 14],
    [0, 240, 256, 16],
    [0, 0, 14, 256],
    [122, 0, 12, 256],
    [242, 0, 14, 256],
  ]
  for (const [x, y, w, h] of beams) {
    ctx.fillRect(x, y, w, h)
    ctx.strokeRect(x, y, w, h)
  }
  // Diagonal braces
  ctx.strokeStyle = '#422e1f'
  ctx.lineWidth = 9
  ctx.beginPath()
  ctx.moveTo(12, 126)
  ctx.lineTo(122, 240)
  ctx.moveTo(244, 126)
  ctx.lineTo(134, 240)
  ctx.stroke()

  // Woodcut mullioned windows
  const wins: Array<[number, number]> = [
    [42, 34],
    [166, 34],
    [42, 152],
    [166, 152],
  ]
  for (const [wx, wy] of wins) {
    ctx.fillStyle = '#2d333c'
    ctx.fillRect(wx, wy, 48, 56)
    ctx.strokeStyle = '#1b140e'
    ctx.lineWidth = 3
    ctx.strokeRect(wx, wy, 48, 56)
    // Mullions
    ctx.strokeStyle = '#eadbc0'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(wx + 24, wy)
    ctx.lineTo(wx + 24, wy + 56)
    ctx.moveTo(wx, wy + 28)
    ctx.lineTo(wx + 48, wy + 28)
    ctx.stroke()
  }
  return finalize(c, 1, 1)
}

export function createRoofTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256)
  ctx.fillStyle = '#b9674a'
  ctx.fillRect(0, 0, 256, 256)

  const rows = 10
  const rowH = 256 / rows
  for (let r = 0; r < rows; r++) {
    const y = r * rowH
    const cols = 8
    const cw = 256 / cols
    const off = r % 2 === 0 ? 0 : cw * 0.5
    for (let col = -1; col <= cols; col++) {
      const x = col * cw + off
      const tint = (r + col) % 3 === 0 ? '#a85339' : (r + col) % 2 === 0 ? '#c37151' : '#b25c41'
      ctx.fillStyle = tint
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(x + cw, y)
      ctx.lineTo(x + cw, y + rowH * 0.7)
      ctx.arc(x + cw * 0.5, y + rowH * 0.7, cw * 0.5, 0, Math.PI, false)
      ctx.closePath()
      ctx.fill()
      ctx.strokeStyle = '#241810'
      ctx.lineWidth = 2.0
      ctx.stroke()
    }
  }
  hatch(ctx, 0, 0, 256, 256, 14, 0.14, 0.1)
  return finalize(c, 2, 2)
}

export function createFieldTexture(repeatX = 10, repeatY = 10): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512)
  ctx.fillStyle = '#c8c488'
  ctx.fillRect(0, 0, 512, 512)

  // Flowing hand-engraved field furrows straight from the bottom-right of Glaser's 1561 broadsheet
  for (let y = 0; y < 512; y += 14) {
    const shade = Math.sin(y * 0.04) > 0 ? '#b7ba76' : '#d2cc98'
    ctx.fillStyle = shade
    ctx.fillRect(0, y, 512, 14)
    ctx.strokeStyle = 'rgba(34, 24, 16, 0.42)'
    ctx.lineWidth = 1.6
    ctx.beginPath()
    for (let x = 0; x <= 512; x += 24) {
      const wy = y + Math.sin(x * 0.025 + y * 0.02) * 4.5
      if (x === 0) ctx.moveTo(x, wy)
      else ctx.lineTo(x, wy)
    }
    ctx.stroke()
  }
  return finalize(c, repeatX, repeatY)
}

export function createSunFaceTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512)
  const cx = 256
  const cy = 256
  ctx.clearRect(0, 0, 512, 512)

  // Alternating woodcut flame rays (curved & straight like the 1561 original)
  const rays = 28
  for (let i = 0; i < rays; i++) {
    const a = (i / rays) * Math.PI * 2
    ctx.save()
    ctx.translate(cx, cy)
    ctx.rotate(a)
    ctx.fillStyle = i % 2 === 0 ? '#dfae54' : '#cf8a49'
    ctx.strokeStyle = '#1f160f'
    ctx.lineWidth = 3.2
    ctx.beginPath()
    ctx.moveTo(132, -16)
    if (i % 2 === 0) {
      ctx.quadraticCurveTo(192, -26, 242, 0)
      ctx.quadraticCurveTo(192, 14, 132, 16)
    } else {
      ctx.lineTo(222, 0)
      ctx.lineTo(132, 16)
    }
    ctx.closePath()
    ctx.fill()
    ctx.stroke()
    ctx.restore()
  }

  // Sun disc
  ctx.fillStyle = '#e5c172'
  ctx.strokeStyle = '#1c140e'
  ctx.lineWidth = 5
  ctx.beginPath()
  ctx.arc(cx, cy, 136, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()

  // Subtle carved radial shading inside disc
  hatch(ctx, cx - 130, cy - 130, 260, 260, 9, 0.16, -0.35)

  // Classic Renaissance engraved sun face
  ctx.strokeStyle = '#1c140e'
  ctx.fillStyle = '#1c140e'
  ctx.lineWidth = 4.2
  ctx.lineCap = 'round'

  // Brows
  ctx.beginPath()
  ctx.moveTo(cx - 72, cy - 30)
  ctx.quadraticCurveTo(cx - 42, cy - 52, cx - 14, cy - 26)
  ctx.moveTo(cx + 14, cy - 26)
  ctx.quadraticCurveTo(cx + 42, cy - 52, cx + 72, cy - 30)
  ctx.stroke()

  // Eyes
  for (const s of [-1, 1]) {
    ctx.fillStyle = '#efe2c6'
    ctx.beginPath()
    ctx.ellipse(cx + s * 42, cy - 10, 20, 11, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = '#1c140e'
    ctx.beginPath()
    ctx.arc(cx + s * 42, cy - 10, 6.5, 0, Math.PI * 2)
    ctx.fill()
  }

  // Nose
  ctx.beginPath()
  ctx.moveTo(cx, cy - 22)
  ctx.quadraticCurveTo(cx + 14, cy + 16, cx + 10, cy + 28)
  ctx.quadraticCurveTo(cx, cy + 36, cx - 12, cy + 28)
  ctx.stroke()

  // Cheek tint washes (like original hand-tinted print)
  ctx.fillStyle = 'rgba(182, 82, 60, 0.28)'
  ctx.beginPath()
  ctx.arc(cx - 58, cy + 18, 22, 0, Math.PI * 2)
  ctx.arc(cx + 58, cy + 18, 22, 0, Math.PI * 2)
  ctx.fill()

  // Lips
  ctx.beginPath()
  ctx.moveTo(cx - 32, cy + 56)
  ctx.quadraticCurveTo(cx, cy + 44, cx + 32, cy + 56)
  ctx.quadraticCurveTo(cx, cy + 72, cx - 32, cy + 56)
  ctx.stroke()

  // Chin contour
  ctx.beginPath()
  ctx.arc(cx, cy + 74, 24, 0.35, Math.PI - 0.35)
  ctx.stroke()

  // Small spheres crossing the sun face (straight from Glaser's broadsheet!)
  const dots: Array<[number, number, number, string]> = [
    [cx - 82, cy - 52, 16, '#893f32'],
    [cx + 68, cy - 48, 15, '#597184'],
    [cx - 54, cy + 78, 17, '#c77258'],
    [cx + 76, cy + 62, 14, '#893f32'],
  ]
  for (const [dx, dy, r, col] of dots) {
    ctx.fillStyle = col
    ctx.beginPath()
    ctx.arc(dx, dy, r, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = '#1c140e'
    ctx.lineWidth = 3
    ctx.stroke()
  }

  return finalize(c, 1, 1)
}

export function createTubeTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 128)
  ctx.fillStyle = '#6c879c'
  ctx.fillRect(0, 0, 512, 128)
  hatch(ctx, 0, 0, 512, 128, 8, 0.24, -0.35)

  // Ink borders top & bottom
  ctx.strokeStyle = '#1b140f'
  ctx.lineWidth = 6
  ctx.strokeRect(3, 3, 506, 122)

  // Vertical iron rings + painted spheres inside tube
  for (let i = 0; i < 4; i++) {
    const rx = 64 + i * 124
    ctx.fillStyle = i % 2 === 0 ? '#b75c47' : '#3a4652'
    ctx.beginPath()
    ctx.arc(rx, 64, 34, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = '#1b140f'
    ctx.lineWidth = 4
    ctx.stroke()
  }
  return finalize(c, 1, 1)
}

export function createSmokePuffTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256)
  ctx.clearRect(0, 0, 256, 256)
  ctx.fillStyle = '#738594'
  ctx.strokeStyle = '#1e160f'
  ctx.lineWidth = 6
  ctx.beginPath()
  ctx.arc(128, 132, 82, 0, Math.PI * 2)
  ctx.arc(82, 118, 52, 0, Math.PI * 2)
  ctx.arc(172, 118, 54, 0, Math.PI * 2)
  ctx.arc(126, 84, 56, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()
  hatch(ctx, 48, 80, 160, 120, 9, 0.25, -0.4)
  return finalize(c, 1, 1)
}

export function createParchmentSkyTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(1024, 512)
  const g = ctx.createLinearGradient(0, 0, 0, 512)
  g.addColorStop(0, '#dfd2b8')
  g.addColorStop(0.45, '#eadec4')
  g.addColorStop(0.82, '#efe3cb')
  g.addColorStop(1, '#e6d0aa')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 1024, 512)

  // Subtle laid-paper horizontal wire lines & gentle grain
  ctx.strokeStyle = 'rgba(72, 54, 34, 0.08)'
  ctx.lineWidth = 1
  for (let y = 0; y < 512; y += 6) {
    ctx.beginPath()
    ctx.moveTo(0, y)
    ctx.lineTo(1024, y)
    ctx.stroke()
  }
  // Light vertical chain lines
  ctx.strokeStyle = 'rgba(72, 54, 34, 0.055)'
  for (let x = 40; x < 1024; x += 96) {
    ctx.beginPath()
    ctx.moveTo(x, 0)
    ctx.lineTo(x, 512)
    ctx.stroke()
  }
  // Soft aged foxing speckles
  for (let i = 0; i < 420; i++) {
    const x = (Math.sin(i * 12.9898) * 43758.5453) % 1
    const y = (Math.sin(i * 78.233) * 43758.5453) % 1
    ctx.fillStyle = i % 2 === 0 ? 'rgba(110, 82, 48, 0.06)' : 'rgba(255, 248, 232, 0.1)'
    ctx.fillRect(Math.abs(x) * 1024, Math.abs(y) * 512, 3, 2)
  }
  return finalize(c, 1, 1)
}

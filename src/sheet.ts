// Loads printed sheets as textures, smaller copies included.
import * as THREE from 'three'

interface Level {
  data: Uint8Array
  width: number
  height: number
}

/** Half the size, every pixel the average of four. */
function halve({ data, width, height }: Level): Level {
  const w = Math.max(1, width >> 1)
  const h = Math.max(1, height >> 1)
  const out = new Uint8Array(w * h * 4)
  const right = width > 1 ? 4 : 0
  const down = height > 1 ? width * 4 : 0
  for (let y = 0, o = 0; y < h; y++) {
    for (let x = 0, i = y * 2 * width * 4; x < w; x++, i += 8) {
      for (let c = 0; c < 4; c++, o++) {
        const p = i + c
        out[o] = (data[p] + data[p + right] + data[p + down] + data[p + right + down] + 2) >> 2
      }
    }
  }
  return { data: out, width: w, height: h }
}

/** The pixels of an image, bottom row first. Where it is fully transparent a canvas forgets the colour: that was bare paper. */
function pixels(image: HTMLImageElement): Level {
  const { width, height } = image
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const pen = canvas.getContext('2d', { willReadFrequently: true })!
  pen.setTransform(1, 0, 0, -1, 0, height)
  pen.drawImage(image, 0, 0)
  const data = new Uint8Array(pen.getImageData(0, 0, width, height).data.buffer)
  for (let i = 3; i < data.length; i += 4) if (data[i] === 0) data[i - 3] = data[i - 2] = data[i - 1] = 255
  return { data, width, height }
}

/**
 * Sheets are unpacked, and the smaller copies used at a distance made, in ordinary memory; the graphics card is only ever
 * handed finished pixels. The open driver for older NVIDIA cards now and then leaves parts of what it makes or reads back
 * unwritten, and then whatever was in memory shows up in the sky.
 */
export class SheetLoader {
  private readonly images: THREE.ImageLoader

  constructor(manager: THREE.LoadingManager) {
    this.images = new THREE.ImageLoader(manager)
  }

  load(name: string) {
    const texture = new THREE.DataTexture()
    texture.colorSpace = THREE.NoColorSpace
    texture.magFilter = THREE.LinearFilter
    texture.minFilter = THREE.LinearMipmapLinearFilter
    texture.generateMipmaps = false
    this.images.load(`${import.meta.env.BASE_URL}print/${name}.webp`, (image) => {
      const levels = [pixels(image)]
      for (let last = levels[0]; last.width > 1 || last.height > 1; ) levels.push((last = halve(last)))
      texture.image = levels[0]
      texture.mipmaps = levels
      texture.needsUpdate = true
    })
    return texture
  }
}

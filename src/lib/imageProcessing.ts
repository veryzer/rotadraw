export type ProcessOptions = {
  contrast: number // 0–200, 100 = normal
  threshold: number // 0–255
  invert: boolean
}

export type Point = { x: number; y: number }
export type Contour = Point[]

/** Load a File or Blob into an HTMLImageElement. */
export function loadImage(source: File | Blob | string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Failed to load image'))
    if (typeof source === 'string') {
      img.src = source
    } else {
      img.src = URL.createObjectURL(source)
    }
  })
}

/** Draw image to canvas at max dimension, return ImageData. */
export function imageToImageData(
  img: HTMLImageElement,
  maxSize = 256,
): { canvas: HTMLCanvasElement; data: ImageData } {
  const scale = Math.min(1, maxSize / Math.max(img.width, img.height))
  const w = Math.max(1, Math.round(img.width * scale))
  const h = Math.max(1, Math.round(img.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(img, 0, 0, w, h)
  return { canvas, data: ctx.getImageData(0, 0, w, h) }
}

/** Apply contrast + threshold → binary mask (1 = ink/shape, 0 = empty). */
export function toBinaryMask(data: ImageData, opts: ProcessOptions): Uint8Array {
  const { contrast, threshold, invert } = opts
  // contrast is 0–200 with 100 = identity. Map to classic −255…255 range.
  const c = Math.max(-255, Math.min(255, (contrast - 100) * 2.55))
  const factor = (259 * (c + 255)) / (255 * (259 - c) || 1)
  const src = data.data
  const out = new Uint8Array(data.width * data.height)

  for (let i = 0, p = 0; i < src.length; i += 4, p++) {
    const a = src[i + 3] / 255
    // Treat transparent as white (background)
    let gray =
      a < 0.08
        ? 255
        : 0.299 * src[i] + 0.587 * src[i + 1] + 0.114 * src[i + 2]
    gray = Math.min(255, Math.max(0, factor * (gray - 128) + 128))
    let ink = gray < threshold ? 1 : 0
    if (invert) ink = 1 - ink
    out[p] = ink
  }
  return out
}

/** Render binary mask to a canvas (black ink on white). */
export function maskToCanvas(
  mask: Uint8Array,
  width: number,
  height: number,
): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')!
  const img = ctx.createImageData(width, height)
  for (let i = 0; i < mask.length; i++) {
    const v = mask[i] ? 0 : 255
    const o = i * 4
    img.data[o] = v
    img.data[o + 1] = v
    img.data[o + 2] = v
    img.data[o + 3] = 255
  }
  ctx.putImageData(img, 0, 0)
  return canvas
}

/**
 * Moore-neighbor contour tracing for binary masks.
 * Returns outer contours (closed rings), simplified.
 */
export function extractContours(
  mask: Uint8Array,
  width: number,
  height: number,
  minPoints = 8,
): Contour[] {
  const visited = new Uint8Array(width * height)
  const contours: Contour[] = []

  const at = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < width && y < height ? mask[y * width + x] : 0

  // 8-connected directions, clockwise from east
  const dx = [1, 1, 0, -1, -1, -1, 0, 1]
  const dy = [0, 1, 1, 1, 0, -1, -1, -1]

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x
      if (!mask[i] || visited[i]) continue
      // Start only on left-edge of a component (background to the left)
      if (at(x - 1, y)) continue

      const contour: Point[] = []
      let cx = x
      let cy = y
      let dir = 6 // come from west → start looking south-ish

      do {
        contour.push({ x: cx, y: cy })
        visited[cy * width + cx] = 1

        let found = false
        // Start search from dir-2 (prefer left turns for outer boundary)
        const start = (dir + 6) % 8
        for (let k = 0; k < 8; k++) {
          const d = (start + k) % 8
          const nx = cx + dx[d]
          const ny = cy + dy[d]
          if (at(nx, ny)) {
            cx = nx
            cy = ny
            dir = d
            found = true
            break
          }
        }
        if (!found) break
        // Safety: prevent infinite loops on tiny blobs
        if (contour.length > width * height) break
      } while (!(cx === x && cy === y) || contour.length < 3)

      if (contour.length >= minPoints) {
        contours.push(simplifyContour(contour, 1.2))
      }
    }
  }

  // Prefer larger contours first
  contours.sort((a, b) => b.length - a.length)
  return contours
}

/** Ramer–Douglas–Peucker simplification. */
export function simplifyContour(points: Contour, epsilon: number): Contour {
  if (points.length < 3) return points

  let maxDist = 0
  let index = 0
  const end = points.length - 1
  for (let i = 1; i < end; i++) {
    const d = perpendicularDistance(points[i], points[0], points[end])
    if (d > maxDist) {
      maxDist = d
      index = i
    }
  }

  if (maxDist > epsilon) {
    const left = simplifyContour(points.slice(0, index + 1), epsilon)
    const right = simplifyContour(points.slice(index), epsilon)
    return left.slice(0, -1).concat(right)
  }
  return [points[0], points[end]]
}

function perpendicularDistance(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  if (dx === 0 && dy === 0) {
    return Math.hypot(p.x - a.x, p.y - a.y)
  }
  const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy)
  const projX = a.x + t * dx
  const projY = a.y + t * dy
  return Math.hypot(p.x - projX, p.y - projY)
}

/** Contour bounding box + centroid. */
export function contourBounds(c: Contour): {
  minX: number
  minY: number
  maxX: number
  maxY: number
  cx: number
  cy: number
  w: number
  h: number
} {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  let sx = 0
  let sy = 0
  for (const p of c) {
    minX = Math.min(minX, p.x)
    minY = Math.min(minY, p.y)
    maxX = Math.max(maxX, p.x)
    maxY = Math.max(maxY, p.y)
    sx += p.x
    sy += p.y
  }
  return {
    minX,
    minY,
    maxX,
    maxY,
    cx: sx / c.length,
    cy: sy / c.length,
    w: maxX - minX,
    h: maxY - minY,
  }
}

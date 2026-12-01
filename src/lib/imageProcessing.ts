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
  maxSize = 480,
): { canvas: HTMLCanvasElement; data: ImageData } {
  const scale = Math.min(1, maxSize / Math.max(img.width, img.height))
  const w = Math.max(1, Math.round(img.width * scale))
  const h = Math.max(1, Math.round(img.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  // Soften pixel stairs before thresholding so parts read as smooth shapes
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(img, 0, 0, w, h)
  return { canvas, data: ctx.getImageData(0, 0, w, h) }
}

/** Morphological close (dilate then erode) to round blocky silhouettes. */
export function morphClose(
  mask: Uint8Array,
  width: number,
  height: number,
  radius = 2,
): Uint8Array {
  const dilate = morphDilate(mask, width, height, radius)
  return morphErode(dilate, width, height, radius)
}

function morphDilate(
  mask: Uint8Array,
  width: number,
  height: number,
  radius: number,
): Uint8Array {
  const out = new Uint8Array(mask.length)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let on = 0
      for (let dy = -radius; dy <= radius && !on; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          if (dx * dx + dy * dy > radius * radius) continue
          const nx = x + dx
          const ny = y + dy
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue
          if (mask[ny * width + nx]) {
            on = 1
            break
          }
        }
      }
      out[y * width + x] = on
    }
  }
  return out
}

function morphErode(
  mask: Uint8Array,
  width: number,
  height: number,
  radius: number,
): Uint8Array {
  const out = new Uint8Array(mask.length)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let on = 1
      for (let dy = -radius; dy <= radius && on; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          if (dx * dx + dy * dy > radius * radius) continue
          const nx = x + dx
          const ny = y + dy
          if (nx < 0 || ny < 0 || nx >= width || ny >= height || !mask[ny * width + nx]) {
            on = 0
            break
          }
        }
      }
      out[y * width + x] = on
    }
  }
  return out
}

/** Chaikin corner-cutting for smooth closed contours. */
export function chaikinSmooth(contour: Contour, iterations = 3): Contour {
  if (contour.length < 3) return contour
  let pts = contour
  for (let it = 0; it < iterations; it++) {
    const next: Point[] = []
    const m = pts.length
    for (let i = 0; i < m; i++) {
      const p0 = pts[i]
      const p1 = pts[(i + 1) % m]
      next.push({
        x: 0.75 * p0.x + 0.25 * p1.x,
        y: 0.75 * p0.y + 0.25 * p1.y,
      })
      next.push({
        x: 0.25 * p0.x + 0.75 * p1.x,
        y: 0.25 * p0.y + 0.75 * p1.y,
      })
    }
    pts = next
  }
  return pts
}

type InkPixel = { x: number; y: number; i: number }

/**
 * Split a binary silhouette into `n` filled shaped parts (hand / forearm / hair
 * style regions), not outline scraps. Uses connected components when they
 * already separate the drawing; otherwise clusters ink pixels spatially.
 */
export function segmentMaskIntoParts(
  mask: Uint8Array,
  width: number,
  height: number,
  n: number,
): Uint8Array[] {
  const parts = Math.max(1, Math.floor(n))
  const ink: InkPixel[] = []
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x
      if (mask[i]) ink.push({ x, y, i })
    }
  }
  if (ink.length === 0) return []

  const labels = labelConnectedComponents(mask, width, height)
  const compCounts = new Map<number, number>()
  for (let i = 0; i < labels.length; i++) {
    const id = labels[i]
    if (id > 0) compCounts.set(id, (compCounts.get(id) ?? 0) + 1)
  }
  const compIds = [...compCounts.keys()].sort(
    (a, b) => (compCounts.get(b) ?? 0) - (compCounts.get(a) ?? 0),
  )

  let assignment: Int16Array

  if (compIds.length >= 2 && compIds.length <= parts * 2) {
    // Start from natural blobs, then split/merge toward exactly `parts`
    assignment = new Int16Array(ink.length)
    const idToIndex = new Map(compIds.map((id, idx) => [id, idx]))
    for (let p = 0; p < ink.length; p++) {
      assignment[p] = idToIndex.get(labels[ink[p].i]) ?? 0
    }
    // Merge extras into nearest centroid
    while (new Set(assignment).size > parts) {
      const centroids = clusterCentroids(ink, assignment)
      const sizes = clusterSizes(assignment)
      let smallest = -1
      let smallestSize = Infinity
      for (const [id, size] of sizes) {
        if (size < smallestSize) {
          smallestSize = size
          smallest = id
        }
      }
      let best = -1
      let bestDist = Infinity
      const sc = centroids.get(smallest)!
      for (const [id, c] of centroids) {
        if (id === smallest) continue
        const d = (c.x - sc.x) ** 2 + (c.y - sc.y) ** 2
        if (d < bestDist) {
          bestDist = d
          best = id
        }
      }
      for (let p = 0; p < assignment.length; p++) {
        if (assignment[p] === smallest) assignment[p] = best
      }
    }
    // Split largest clusters until we reach `parts`
    while (new Set(assignment).size < parts) {
      const sizes = clusterSizes(assignment)
      let largest = -1
      let largestSize = -1
      for (const [id, size] of sizes) {
        if (size > largestSize) {
          largestSize = size
          largest = id
        }
      }
      if (largestSize < 8) break
      const members = ink.filter((_, p) => assignment[p] === largest)
      const split = kMeans2(members)
      const newId = Math.max(...assignment) + 1
      let mi = 0
      for (let p = 0; p < assignment.length; p++) {
        if (assignment[p] !== largest) continue
        if (split[mi++] === 1) assignment[p] = newId
      }
    }
  } else {
    assignment = kMeans(ink, parts)
  }

  // Remap labels to 0..parts-1 sorted by angle from image center (stable notch order)
  const centroids = clusterCentroids(ink, assignment)
  const cx = width / 2
  const cy = height / 2
  const ordered = [...centroids.entries()].sort((a, b) => {
    const aa = Math.atan2(a[1].y - cy, a[1].x - cx)
    const bb = Math.atan2(b[1].y - cy, b[1].x - cx)
    return aa - bb
  })
  const remap = new Map(ordered.map(([id], idx) => [id, idx]))

  const out: Uint8Array[] = Array.from({ length: parts }, () => new Uint8Array(mask.length))
  for (let p = 0; p < ink.length; p++) {
    const dest = remap.get(assignment[p])
    if (dest == null || dest >= parts) continue
    out[dest][ink[p].i] = 1
  }
  return out.filter((m) => m.some((v) => v === 1))
}

function labelConnectedComponents(
  mask: Uint8Array,
  width: number,
  height: number,
): Int32Array {
  const labels = new Int32Array(mask.length)
  let next = 1
  const qx: number[] = []
  const qy: number[] = []
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const start = y * width + x
      if (!mask[start] || labels[start]) continue
      const id = next++
      qx.length = 0
      qy.length = 0
      qx.push(x)
      qy.push(y)
      labels[start] = id
      while (qx.length) {
        const cx = qx.pop()!
        const cy = qy.pop()!
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (!dx && !dy) continue
            const nx = cx + dx
            const ny = cy + dy
            if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue
            const ni = ny * width + nx
            if (!mask[ni] || labels[ni]) continue
            labels[ni] = id
            qx.push(nx)
            qy.push(ny)
          }
        }
      }
    }
  }
  return labels
}

function clusterCentroids(
  ink: InkPixel[],
  assignment: ArrayLike<number>,
): Map<number, { x: number; y: number }> {
  const sum = new Map<number, { x: number; y: number; n: number }>()
  for (let i = 0; i < ink.length; i++) {
    const id = assignment[i]
    const s = sum.get(id) ?? { x: 0, y: 0, n: 0 }
    s.x += ink[i].x
    s.y += ink[i].y
    s.n++
    sum.set(id, s)
  }
  const out = new Map<number, { x: number; y: number }>()
  for (const [id, s] of sum) {
    out.set(id, { x: s.x / s.n, y: s.y / s.n })
  }
  return out
}

function clusterSizes(assignment: ArrayLike<number>): Map<number, number> {
  const sizes = new Map<number, number>()
  for (let i = 0; i < assignment.length; i++) {
    sizes.set(assignment[i], (sizes.get(assignment[i]) ?? 0) + 1)
  }
  return sizes
}

function kMeans(ink: InkPixel[], k: number, iterations = 12): Int16Array {
  const assignment = new Int16Array(ink.length)
  if (ink.length === 0) return assignment
  const kk = Math.min(k, ink.length)
  const centroids: { x: number; y: number }[] = []
  // Spread initial seeds by index stride
  for (let i = 0; i < kk; i++) {
    const p = ink[Math.floor((i * ink.length) / kk)]
    centroids.push({ x: p.x, y: p.y })
  }
  for (let it = 0; it < iterations; it++) {
    for (let i = 0; i < ink.length; i++) {
      let best = 0
      let bestD = Infinity
      for (let c = 0; c < centroids.length; c++) {
        const d =
          (ink[i].x - centroids[c].x) ** 2 + (ink[i].y - centroids[c].y) ** 2
        if (d < bestD) {
          bestD = d
          best = c
        }
      }
      assignment[i] = best
    }
    const sums = centroids.map(() => ({ x: 0, y: 0, n: 0 }))
    for (let i = 0; i < ink.length; i++) {
      const c = assignment[i]
      sums[c].x += ink[i].x
      sums[c].y += ink[i].y
      sums[c].n++
    }
    for (let c = 0; c < centroids.length; c++) {
      if (sums[c].n === 0) continue
      centroids[c].x = sums[c].x / sums[c].n
      centroids[c].y = sums[c].y / sums[c].n
    }
  }
  return assignment
}

function kMeans2(members: InkPixel[]): Int16Array {
  return kMeans(members, 2)
}

/**
 * Extract smoothed outer contours for each filled part mask.
 */
export function extractPartContours(
  partMasks: Uint8Array[],
  width: number,
  height: number,
): Contour[][] {
  return partMasks.map((part) => {
    const closed = morphClose(part, width, height, 1)
    const raw = extractContours(closed, width, height, 6)
    return raw
      .slice(0, 3) // keep main outer + a couple of holes/details max
      .map((c) => simplifyContour(chaikinSmooth(c, 3), 0.85))
      .filter((c) => c.length >= 4)
  })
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

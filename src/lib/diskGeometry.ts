import type { Contour, Point } from './imageProcessing'
import { contourBounds } from './imageProcessing'

export type DiskOptions = {
  /** SVG viewBox size in user units */
  size: number
  /** Outer disk radius as fraction of half-size */
  outerRadius: number
  /** Center pin hole radius as fraction of half-size */
  hubRadius: number
  /**
   * Number of rotation stops (notches). The silhouette is split into this many
   * separate parts — one per step — not copied radially.
   */
  steps: number
  /** Max artwork radius as fraction of outer radius */
  drawingRadius: number
  /** Traceable slot half-width in user units */
  slotWidth: number
  /** Plate fill color */
  plateColor: string
  /** Cut-out / stroke color */
  cutColor: string
  /** Optional label engraved near hub */
  label?: string
}

export const DEFAULT_DISK: DiskOptions = {
  size: 800,
  outerRadius: 0.92,
  hubRadius: 0.055,
  steps: 8,
  drawingRadius: 0.72,
  slotWidth: 5.5,
  plateColor: '#f2ebe0',
  cutColor: '#1a1814',
  label: 'ROTADRAW',
}

/** @deprecated Use `steps` — kept so older call sites keep typechecking during rename. */
export type DiskOptionsLegacy = DiskOptions & { copies?: number }

function fmt(n: number): string {
  return n.toFixed(2)
}

function contourToPath(c: Contour, close = true): string {
  if (c.length === 0) return ''
  let d = `M ${fmt(c[0].x)} ${fmt(c[0].y)}`
  for (let i = 1; i < c.length; i++) {
    d += ` L ${fmt(c[i].x)} ${fmt(c[i].y)}`
  }
  if (close) d += ' Z'
  return d
}

function rotatePoint(
  p: Point,
  cx: number,
  cy: number,
  cos: number,
  sin: number,
): Point {
  const lx = p.x - cx
  const ly = p.y - cy
  return {
    x: cx + lx * cos - ly * sin,
    y: cy + lx * sin + ly * cos,
  }
}

function rotateContour(contour: Contour, cx: number, cy: number, angle: number): Contour {
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  return contour.map((p) => rotatePoint(p, cx, cy, cos, sin))
}

/** Cumulative arc lengths; last entry is total length. */
function arcLengths(contour: Contour): number[] {
  const lengths = [0]
  for (let i = 1; i < contour.length; i++) {
    const d = Math.hypot(
      contour[i].x - contour[i - 1].x,
      contour[i].y - contour[i - 1].y,
    )
    lengths.push(lengths[i - 1] + d)
  }
  return lengths
}

/**
 * Split a polyline into `n` chains of roughly equal arc length.
 * Closed contours should already omit a duplicate closing point.
 */
export function splitContourIntoChains(contour: Contour, n: number): Contour[] {
  if (contour.length < 2 || n < 1) return []
  if (n === 1) return [contour.slice()]

  const lengths = arcLengths(contour)
  const total = lengths[lengths.length - 1]
  if (total <= 1e-6) return []

  const chains: Contour[] = []
  let startIdx = 0
  for (let step = 0; step < n; step++) {
    const target = ((step + 1) / n) * total
    let endIdx = startIdx + 1
    while (endIdx < contour.length - 1 && lengths[endIdx] < target) {
      endIdx++
    }
    // Always include at least one segment
    if (endIdx <= startIdx) endIdx = Math.min(startIdx + 1, contour.length - 1)
    if (step === n - 1) endIdx = contour.length - 1

    const chain = contour.slice(startIdx, endIdx + 1)
    if (chain.length >= 2) chains.push(chain)
    startIdx = endIdx
  }
  return chains
}

/**
 * Expand a centerline into a closed ribbon polygon for even-odd cut-outs.
 */
export function chainToRibbon(chain: Contour, halfWidth: number): Contour {
  if (chain.length < 2) return []
  const left: Point[] = []
  const right: Point[] = []

  for (let i = 0; i < chain.length; i++) {
    const prev = chain[Math.max(0, i - 1)]
    const next = chain[Math.min(chain.length - 1, i + 1)]
    let dx = next.x - prev.x
    let dy = next.y - prev.y
    const len = Math.hypot(dx, dy) || 1
    dx /= len
    dy /= len
    const nx = -dy * halfWidth
    const ny = dx * halfWidth
    left.push({ x: chain[i].x + nx, y: chain[i].y + ny })
    right.push({ x: chain[i].x - nx, y: chain[i].y - ny })
  }

  return left.concat(right.reverse())
}

/** Map source contours into a centered disk drawing circle. */
export function fitContoursToDisk(
  contours: Contour[],
  cx: number,
  cy: number,
  maxRadius: number,
): Contour[] {
  const all = contours.flat()
  if (all.length === 0) return []
  const b = contourBounds(all)
  const half = Math.max(b.w, b.h, 1) / 2
  const scale = (maxRadius * 0.92) / half
  return contours.map((c) =>
    c.map((p) => ({
      x: cx + (p.x - b.cx) * scale,
      y: cy + (p.y - b.cy) * scale,
    })),
  )
}

function decorativeRings(
  cx: number,
  cy: number,
  outerR: number,
  hubR: number,
  cut: string,
): string {
  const rings = [0.28, 0.48, 0.78].map((t) => {
    const r = hubR + (outerR - hubR) * t
    return `<circle cx="${fmt(cx)}" cy="${fmt(cy)}" r="${fmt(r)}" fill="none" stroke="${cut}" stroke-width="0.8" stroke-opacity="0.18" stroke-dasharray="2 6"/>`
  })
  return rings.join('\n')
}

/** Numbered rim notches — align the paper reference mark with each number. */
function numberedNotches(
  cx: number,
  cy: number,
  outerR: number,
  steps: number,
  cut: string,
): string {
  const parts: string[] = []
  for (let k = 0; k < steps; k++) {
    const a = -Math.PI / 2 + (k / steps) * Math.PI * 2
    const x1 = cx + Math.cos(a) * (outerR - 16)
    const y1 = cy + Math.sin(a) * (outerR - 16)
    const x2 = cx + Math.cos(a) * (outerR - 2)
    const y2 = cy + Math.sin(a) * (outerR - 2)
    parts.push(
      `<line x1="${fmt(x1)}" y1="${fmt(y1)}" x2="${fmt(x2)}" y2="${fmt(y2)}" stroke="${cut}" stroke-width="2.4" stroke-linecap="round"/>`,
    )
    const tx = cx + Math.cos(a) * (outerR - 28)
    const ty = cy + Math.sin(a) * (outerR - 28)
    const label = String(k + 1)
    // Dot under 6/9 so rotation cannot swap them
    const disambig = label === '6' || label === '9' ? '.' : ''
    parts.push(
      `<text x="${fmt(tx)}" y="${fmt(ty)}" text-anchor="middle" dominant-baseline="central" font-family="ui-monospace, monospace" font-size="13" font-weight="600" fill="${cut}" fill-opacity="0.7">${label}${disambig}</text>`,
    )
  }
  return parts.join('\n')
}

function stepLabel(
  ribbon: Contour,
  stepIndex: number,
  cut: string,
): string {
  if (ribbon.length === 0) return ''
  const b = contourBounds(ribbon)
  const label = String(stepIndex + 1)
  const disambig = label === '6' || label === '9' ? '.' : ''
  return `<text x="${fmt(b.cx)}" y="${fmt(b.cy)}" text-anchor="middle" dominant-baseline="central" font-family="ui-monospace, monospace" font-size="11" font-weight="700" fill="${cut}" fill-opacity="0.55">${label}${disambig}</text>`
}

/**
 * Build a real Rotadraw disk SVG from silhouette contours.
 *
 * The drawing is split into `steps` separate parts. Part k is placed on the
 * disk rotated by +2πk/N so that when notch k aligns with a paper reference
 * mark, tracing the matching numbered cut-out deposits that part in the
 * correct place. Rotate through every notch to rebuild the full image.
 */
export function buildDiskSvg(
  contours: Contour[],
  opts: Partial<DiskOptionsLegacy> = {},
): string {
  const steps = opts.steps ?? opts.copies ?? DEFAULT_DISK.steps
  const o: DiskOptions = {
    ...DEFAULT_DISK,
    ...opts,
    steps,
  }
  const size = o.size
  const cx = size / 2
  const cy = size / 2
  const outerR = (size / 2) * o.outerRadius
  const hubR = (size / 2) * o.hubRadius
  const artR = outerR * o.drawingRadius

  const primary = contours.filter((c) => c.length >= 3)
  if (primary.length === 0) {
    return emptyDiskSvg(o)
  }

  const fitted = fitContoursToDisk(primary, cx, cy, artR)
  const cutPaths: string[] = []
  const numberLabels: string[] = []

  // Per contour: split into N equal-arc chains; chain k → step k
  const stepRibbons: Contour[][] = Array.from({ length: o.steps }, () => [])

  for (const contour of fitted) {
    const chains = splitContourIntoChains(contour, o.steps)
    chains.forEach((chain, k) => {
      if (k >= o.steps || chain.length < 2) return
      const theta = (k / o.steps) * Math.PI * 2
      const placed = rotateContour(chain, cx, cy, theta)
      const ribbon = chainToRibbon(placed, o.slotWidth)
      if (ribbon.length >= 3) {
        stepRibbons[k].push(ribbon)
        cutPaths.push(contourToPath(ribbon))
      }
    })
  }

  if (cutPaths.length === 0) {
    return emptyDiskSvg(o)
  }

  for (let k = 0; k < o.steps; k++) {
    const ribbons = stepRibbons[k]
    if (ribbons.length === 0) continue
    // Label near the largest ribbon of this step
    const biggest = ribbons.reduce((a, b) =>
      contourBounds(a).w * contourBounds(a).h >=
      contourBounds(b).w * contourBounds(b).h
        ? a
        : b,
    )
    numberLabels.push(stepLabel(biggest, k, o.cutColor))
  }

  const platePath = [
    `M ${fmt(cx + outerR)} ${fmt(cy)}`,
    `A ${fmt(outerR)} ${fmt(outerR)} 0 1 1 ${fmt(cx - outerR)} ${fmt(cy)}`,
    `A ${fmt(outerR)} ${fmt(outerR)} 0 1 1 ${fmt(cx + outerR)} ${fmt(cy)}`,
    'Z',
    `M ${fmt(cx + hubR)} ${fmt(cy)}`,
    `A ${fmt(hubR)} ${fmt(hubR)} 0 1 0 ${fmt(cx - hubR)} ${fmt(cy)}`,
    `A ${fmt(hubR)} ${fmt(hubR)} 0 1 0 ${fmt(cx + hubR)} ${fmt(cy)}`,
    'Z',
    ...cutPaths,
  ].join(' ')

  const label =
    o.label != null && o.label.length > 0
      ? `<text x="${fmt(cx)}" y="${fmt(cy + outerR * 0.14)}" text-anchor="middle" font-family="ui-monospace, monospace" font-size="11" letter-spacing="0.35em" fill="${o.cutColor}" fill-opacity="0.28">${escapeXml(o.label)}</text>`
      : ''

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="img" aria-label="Rotadraw template disk">
  <defs>
    <filter id="softShadow" x="-20%" y="-20%" width="140%" height="140%">
      <feDropShadow dx="0" dy="6" stdDeviation="10" flood-color="#000" flood-opacity="0.28"/>
    </filter>
    <radialGradient id="plateGrad" cx="38%" cy="32%" r="70%">
      <stop offset="0%" stop-color="#fffaf3"/>
      <stop offset="55%" stop-color="${o.plateColor}"/>
      <stop offset="100%" stop-color="#d9cfc0"/>
    </radialGradient>
  </defs>
  <rect width="100%" height="100%" fill="transparent"/>
  <g filter="url(#softShadow)">
    <path d="${platePath}" fill="url(#plateGrad)" fill-rule="evenodd" stroke="${o.cutColor}" stroke-width="2.5"/>
  </g>
  ${decorativeRings(cx, cy, outerR, hubR, o.cutColor)}
  ${numberedNotches(cx, cy, outerR, o.steps, o.cutColor)}
  <circle cx="${fmt(cx)}" cy="${fmt(cy)}" r="${fmt(hubR + 6)}" fill="none" stroke="${o.cutColor}" stroke-width="1.5" stroke-opacity="0.4"/>
  ${numberLabels.join('\n  ')}
  ${label}
</svg>`
}

function emptyDiskSvg(o: DiskOptions): string {
  const size = o.size
  const cx = size / 2
  const cy = size / 2
  const outerR = (size / 2) * o.outerRadius
  const hubR = (size / 2) * o.hubRadius
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">
  <circle cx="${cx}" cy="${cy}" r="${outerR}" fill="${o.plateColor}" stroke="${o.cutColor}" stroke-width="2.5"/>
  <circle cx="${cx}" cy="${cy}" r="${hubR}" fill="#1a1814"/>
  <text x="${cx}" y="${cy + 6}" text-anchor="middle" font-family="sans-serif" font-size="16" fill="${o.cutColor}" fill-opacity="0.4">No shapes found</text>
</svg>`
}

function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/** Contour → simple SVG path preview (silhouette). */
export function silhouetteSvg(
  contours: Contour[],
  width: number,
  height: number,
  ink = '#1a1814',
  paper = '#f2ebe0',
): string {
  const paths = contours.map((c) => contourToPath(c)).join(' ')
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">
  <rect width="100%" height="100%" fill="${paper}"/>
  <path d="${paths}" fill="${ink}" fill-rule="evenodd"/>
</svg>`
}

export type { Point }

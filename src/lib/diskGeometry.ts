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
   * Number of rotation stops (notches). The drawing is split into this many
   * separate shaped parts — one per step.
   */
  steps: number
  /** Max artwork radius as fraction of outer radius */
  drawingRadius: number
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
  plateColor: '#f2ebe0',
  cutColor: '#1a1814',
  label: 'ROTADRAW',
}

export type DiskOptionsLegacy = DiskOptions & { copies?: number; slotWidth?: number }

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

/** Map source contours into a centered disk drawing circle (shared bbox). */
export function fitContoursToDisk(
  contours: Contour[],
  cx: number,
  cy: number,
  maxRadius: number,
  bounds?: ReturnType<typeof contourBounds>,
): Contour[] {
  const all = contours.flat()
  if (all.length === 0) return []
  const b = bounds ?? contourBounds(all)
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
    const disambig = label === '6' || label === '9' ? '.' : ''
    parts.push(
      `<text x="${fmt(tx)}" y="${fmt(ty)}" text-anchor="middle" dominant-baseline="central" font-family="ui-monospace, monospace" font-size="13" font-weight="600" fill="${cut}" fill-opacity="0.7">${label}${disambig}</text>`,
    )
  }
  return parts.join('\n')
}

function stepLabel(shape: Contour, stepIndex: number, cut: string): string {
  if (shape.length === 0) return ''
  const b = contourBounds(shape)
  const label = String(stepIndex + 1)
  const disambig = label === '6' || label === '9' ? '.' : ''
  return `<text x="${fmt(b.cx)}" y="${fmt(b.cy)}" text-anchor="middle" dominant-baseline="central" font-family="ui-monospace, monospace" font-size="12" font-weight="700" fill="${cut}" fill-opacity="0.5">${label}${disambig}</text>`
}

/**
 * Build a Rotadraw disk from shaped image parts.
 *
 * `partContours[k]` is the filled region for step k (e.g. a hand, forearm, hair
 * mass) — smooth closed shapes, not pixel outline scraps. Part k is placed
 * rotated by +2πk/N so aligning notch k with a paper mark puts that part in
 * the correct place for tracing.
 */
export function buildDiskSvgFromParts(
  partContours: Contour[][],
  opts: Partial<DiskOptionsLegacy> = {},
): string {
  const steps = opts.steps ?? opts.copies ?? Math.max(partContours.length, 1)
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

  const flat = partContours.flat()
  if (flat.length === 0) return emptyDiskSvg(o)
  const globalBounds = contourBounds(flat.flat())

  const cutPaths: string[] = []
  const numberLabels: string[] = []

  for (let k = 0; k < o.steps; k++) {
    const group = partContours[k] ?? []
    if (group.length === 0) continue
    const fitted = fitContoursToDisk(group, cx, cy, artR, globalBounds)
    const theta = (k / o.steps) * Math.PI * 2
    const placed = fitted.map((c) => rotateContour(c, cx, cy, theta))
    for (const shape of placed) {
      if (shape.length >= 3) cutPaths.push(contourToPath(shape))
    }
    const biggest = placed.reduce((a, b) =>
      contourBounds(a).w * contourBounds(a).h >= contourBounds(b).w * contourBounds(b).h
        ? a
        : b,
    )
    numberLabels.push(stepLabel(biggest, k, o.cutColor))
  }

  if (cutPaths.length === 0) return emptyDiskSvg(o)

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

/**
 * @deprecated Prefer `buildDiskSvgFromParts` with segmented filled regions.
 * Maps each contour to its own step (truncated/padded to `steps`).
 */
export function buildDiskSvg(
  contours: Contour[],
  opts: Partial<DiskOptionsLegacy> = {},
): string {
  const steps = opts.steps ?? opts.copies ?? DEFAULT_DISK.steps
  const usable = contours.filter((c) => c.length >= 3)
  const partContours: Contour[][] = Array.from({ length: steps }, (_, k) =>
    usable[k] ? [usable[k]] : [],
  )
  return buildDiskSvgFromParts(partContours, { ...opts, steps })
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

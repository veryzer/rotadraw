import type { Contour, Point } from './imageProcessing'
import { contourBounds } from './imageProcessing'

export type DiskOptions = {
  /** SVG viewBox size in user units */
  size: number
  /** Outer disk radius as fraction of half-size */
  outerRadius: number
  /** Center pin hole radius */
  hubRadius: number
  /** How many radial copies of the primary shape */
  copies: number
  /** Radial distance of shape centers from disk center (0–1 of outer radius) */
  ringRadius: number
  /** Max shape size relative to outer radius */
  shapeScale: number
  /** Include rim slot notches for pen guidance */
  rimSlots: boolean
  /** Plate fill color */
  plateColor: string
  /** Cut-out / stroke color */
  cutColor: string
  /** Optional label engraved near rim */
  label?: string
}

export const DEFAULT_DISK: DiskOptions = {
  size: 800,
  outerRadius: 0.92,
  hubRadius: 0.055,
  copies: 8,
  ringRadius: 0.68,
  shapeScale: 0.16,
  rimSlots: true,
  plateColor: '#f2ebe0',
  cutColor: '#1a1814',
  label: 'ROTADRAW',
}

function transformContour(
  contour: Contour,
  cx: number,
  cy: number,
  scale: number,
  angle: number,
  ox: number,
  oy: number,
): Contour {
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  return contour.map((p) => {
    const lx = (p.x - cx) * scale
    const ly = (p.y - cy) * scale
    // Rotate so "up" of shape points outward radially
    const rx = lx * cos - ly * sin
    const ry = lx * sin + ly * cos
    return { x: ox + rx, y: oy + ry }
  })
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

function fmt(n: number): string {
  return n.toFixed(2)
}

/** Build concentric tick marks / decorative rings. */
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

/** Thin radial index marks around the rim. */
function rimIndexMarks(
  cx: number,
  cy: number,
  outerR: number,
  count: number,
  cut: string,
): string {
  const parts: string[] = []
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 - Math.PI / 2
    const x1 = cx + Math.cos(a) * (outerR - 10)
    const y1 = cy + Math.sin(a) * (outerR - 10)
    const x2 = cx + Math.cos(a) * (outerR - 2)
    const y2 = cy + Math.sin(a) * (outerR - 2)
    parts.push(
      `<line x1="${fmt(x1)}" y1="${fmt(y1)}" x2="${fmt(x2)}" y2="${fmt(y2)}" stroke="${cut}" stroke-width="1.2" stroke-opacity="0.35"/>`,
    )
  }
  return parts.join('\n')
}

/** Small arc slots on the outer rim between shape stations. */
function rimSlotPaths(
  cx: number,
  cy: number,
  outerR: number,
  copies: number,
  cut: string,
): string {
  const parts: string[] = []
  const slotR = outerR - 14
  const slotHalf = (Math.PI * 2) / copies / 5
  for (let i = 0; i < copies; i++) {
    const mid = (i / copies) * Math.PI * 2 - Math.PI / 2 + Math.PI / copies
    const a0 = mid - slotHalf
    const a1 = mid + slotHalf
    const x0 = cx + Math.cos(a0) * slotR
    const y0 = cy + Math.sin(a0) * slotR
    const x1 = cx + Math.cos(a1) * slotR
    const y1 = cy + Math.sin(a1) * slotR
    const large = 0
    parts.push(
      `<path d="M ${fmt(x0)} ${fmt(y0)} A ${fmt(slotR)} ${fmt(slotR)} 0 ${large} 1 ${fmt(x1)} ${fmt(y1)}" fill="none" stroke="${cut}" stroke-width="5" stroke-linecap="round" stroke-opacity="0.9"/>`,
    )
  }
  return parts.join('\n')
}

/**
 * Build a Rotadraw-style disk SVG string from extracted contours.
 * Uses evenodd fill so shape paths punch holes through the plate.
 */
export function buildDiskSvg(
  contours: Contour[],
  opts: Partial<DiskOptions> = {},
): string {
  const o: DiskOptions = { ...DEFAULT_DISK, ...opts }
  const size = o.size
  const cx = size / 2
  const cy = size / 2
  const outerR = (size / 2) * o.outerRadius
  const hubR = (size / 2) * o.hubRadius

  // Pick primary contour (largest), optionally a few extras as secondary motifs
  const primary = contours[0]
  if (!primary || primary.length < 3) {
    return emptyDiskSvg(o)
  }

  const bounds = contourBounds(primary)
  const shapeMax = Math.max(bounds.w, bounds.h, 1)
  const targetSize = outerR * o.shapeScale * 2
  const scale = targetSize / shapeMax

  const cutPaths: string[] = []

  // Radial copies of primary shape — kept upright so silhouettes stay readable
  for (let i = 0; i < o.copies; i++) {
    const angle = (i / o.copies) * Math.PI * 2 - Math.PI / 2
    const ox = cx + Math.cos(angle) * outerR * o.ringRadius
    const oy = cy + Math.sin(angle) * outerR * o.ringRadius
    const oriented = transformContour(
      primary,
      bounds.cx,
      bounds.cy,
      scale,
      0,
      ox,
      oy,
    )
    cutPaths.push(contourToPath(oriented))
  }

  // Secondary motifs only when they are substantial (avoid noise fragments)
  const primaryArea = Math.max(bounds.w * bounds.h, 1)
  const secondary = contours.slice(1, 3).filter((c) => {
    const b = contourBounds(c)
    return (b.w * b.h) / primaryArea >= 0.18 && c.length >= 12
  })
  secondary.forEach((c, idx) => {
    const b = contourBounds(c)
    const sm = Math.max(b.w, b.h, 1)
    const sScale = (outerR * o.shapeScale * 0.5) / sm
    const n = Math.max(4, Math.floor(o.copies / 2))
    for (let i = 0; i < n; i++) {
      const angle =
        (i / n) * Math.PI * 2 - Math.PI / 2 + (Math.PI / n) * (idx + 1) * 0.5
      const ox = cx + Math.cos(angle) * outerR * (o.ringRadius * 0.42)
      const oy = cy + Math.sin(angle) * outerR * (o.ringRadius * 0.42)
      const oriented = transformContour(
        c,
        b.cx,
        b.cy,
        sScale,
        0,
        ox,
        oy,
      )
      cutPaths.push(contourToPath(oriented))
    }
  })

  // Compound path: outer disk + hub hole + shape cut-outs (evenodd)
  const platePath = [
    // Outer circle (clockwise)
    `M ${fmt(cx + outerR)} ${fmt(cy)}`,
    `A ${fmt(outerR)} ${fmt(outerR)} 0 1 1 ${fmt(cx - outerR)} ${fmt(cy)}`,
    `A ${fmt(outerR)} ${fmt(outerR)} 0 1 1 ${fmt(cx + outerR)} ${fmt(cy)}`,
    'Z',
    // Hub hole (counter-clockwise for evenodd punch)
    `M ${fmt(cx + hubR)} ${fmt(cy)}`,
    `A ${fmt(hubR)} ${fmt(hubR)} 0 1 0 ${fmt(cx - hubR)} ${fmt(cy)}`,
    `A ${fmt(hubR)} ${fmt(hubR)} 0 1 0 ${fmt(cx + hubR)} ${fmt(cy)}`,
    'Z',
    ...cutPaths,
  ].join(' ')

  const label =
    o.label != null && o.label.length > 0
      ? `<text x="${fmt(cx)}" y="${fmt(cy + outerR * 0.18)}" text-anchor="middle" font-family="ui-monospace, monospace" font-size="11" letter-spacing="0.35em" fill="${o.cutColor}" fill-opacity="0.28">${escapeXml(o.label)}</text>`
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
  ${rimIndexMarks(cx, cy, outerR, o.copies * 4, o.cutColor)}
  ${o.rimSlots ? rimSlotPaths(cx, cy, outerR, o.copies, o.cutColor) : ''}
  <!-- Hub ring accent -->
  <circle cx="${fmt(cx)}" cy="${fmt(cy)}" r="${fmt(hubR + 6)}" fill="none" stroke="${o.cutColor}" stroke-width="1.5" stroke-opacity="0.4"/>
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

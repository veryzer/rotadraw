/**
 * Sample drawings for testing. Rendered as smooth filled shapes (not pixel
 * grids) so Rotadraw parts read like hand / forearm / hair regions.
 */

export type SampleName = 'figure' | 'bird' | 'boat'

type DrawFn = (ctx: CanvasRenderingContext2D, w: number, h: number) => void

function drawFigure(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const cx = w * 0.5
  ctx.fillStyle = '#0a0a0a'
  // Head
  ctx.beginPath()
  ctx.ellipse(cx, h * 0.18, w * 0.11, h * 0.1, 0, 0, Math.PI * 2)
  ctx.fill()
  // Hair mass
  ctx.beginPath()
  ctx.ellipse(cx - w * 0.04, h * 0.12, w * 0.1, h * 0.07, -0.4, 0, Math.PI * 2)
  ctx.fill()
  ctx.beginPath()
  ctx.ellipse(cx + w * 0.05, h * 0.13, w * 0.09, h * 0.06, 0.35, 0, Math.PI * 2)
  ctx.fill()
  // Torso
  ctx.beginPath()
  ctx.ellipse(cx, h * 0.42, w * 0.14, h * 0.16, 0, 0, Math.PI * 2)
  ctx.fill()
  // Left upper arm + forearm + hand
  ctx.beginPath()
  ctx.ellipse(cx - w * 0.22, h * 0.38, w * 0.07, h * 0.05, -0.6, 0, Math.PI * 2)
  ctx.fill()
  ctx.beginPath()
  ctx.ellipse(cx - w * 0.32, h * 0.48, w * 0.06, h * 0.045, -0.9, 0, Math.PI * 2)
  ctx.fill()
  ctx.beginPath()
  ctx.ellipse(cx - w * 0.38, h * 0.56, w * 0.045, h * 0.035, -0.2, 0, Math.PI * 2)
  ctx.fill()
  // Right arm
  ctx.beginPath()
  ctx.ellipse(cx + w * 0.22, h * 0.38, w * 0.07, h * 0.05, 0.6, 0, Math.PI * 2)
  ctx.fill()
  ctx.beginPath()
  ctx.ellipse(cx + w * 0.32, h * 0.48, w * 0.06, h * 0.045, 0.9, 0, Math.PI * 2)
  ctx.fill()
  ctx.beginPath()
  ctx.ellipse(cx + w * 0.38, h * 0.56, w * 0.045, h * 0.035, 0.2, 0, Math.PI * 2)
  ctx.fill()
  // Legs + feet
  ctx.beginPath()
  ctx.ellipse(cx - w * 0.08, h * 0.68, w * 0.055, h * 0.12, 0.15, 0, Math.PI * 2)
  ctx.fill()
  ctx.beginPath()
  ctx.ellipse(cx + w * 0.08, h * 0.68, w * 0.055, h * 0.12, -0.15, 0, Math.PI * 2)
  ctx.fill()
  ctx.beginPath()
  ctx.ellipse(cx - w * 0.1, h * 0.82, w * 0.07, h * 0.03, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.beginPath()
  ctx.ellipse(cx + w * 0.1, h * 0.82, w * 0.07, h * 0.03, 0, 0, Math.PI * 2)
  ctx.fill()
}

function drawBird(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const cx = w * 0.48
  ctx.fillStyle = '#0a0a0a'
  // Body
  ctx.beginPath()
  ctx.ellipse(cx, h * 0.52, w * 0.18, h * 0.14, -0.2, 0, Math.PI * 2)
  ctx.fill()
  // Head
  ctx.beginPath()
  ctx.ellipse(cx + w * 0.2, h * 0.38, w * 0.09, h * 0.08, 0, 0, Math.PI * 2)
  ctx.fill()
  // Beak
  ctx.beginPath()
  ctx.moveTo(cx + w * 0.28, h * 0.38)
  ctx.lineTo(cx + w * 0.4, h * 0.4)
  ctx.lineTo(cx + w * 0.28, h * 0.44)
  ctx.closePath()
  ctx.fill()
  // Wing
  ctx.beginPath()
  ctx.ellipse(cx - w * 0.02, h * 0.48, w * 0.16, h * 0.07, -0.5, 0, Math.PI * 2)
  ctx.fill()
  // Tail
  ctx.beginPath()
  ctx.moveTo(cx - w * 0.16, h * 0.5)
  ctx.lineTo(cx - w * 0.38, h * 0.42)
  ctx.lineTo(cx - w * 0.34, h * 0.58)
  ctx.closePath()
  ctx.fill()
  // Legs
  ctx.beginPath()
  ctx.ellipse(cx + w * 0.02, h * 0.7, w * 0.015, h * 0.08, 0.1, 0, Math.PI * 2)
  ctx.fill()
  ctx.beginPath()
  ctx.ellipse(cx + w * 0.08, h * 0.7, w * 0.015, h * 0.08, -0.1, 0, Math.PI * 2)
  ctx.fill()
}

function drawBoat(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.fillStyle = '#0a0a0a'
  // Hull
  ctx.beginPath()
  ctx.moveTo(w * 0.12, h * 0.58)
  ctx.quadraticCurveTo(w * 0.5, h * 0.78, w * 0.88, h * 0.58)
  ctx.lineTo(w * 0.82, h * 0.5)
  ctx.lineTo(w * 0.18, h * 0.5)
  ctx.closePath()
  ctx.fill()
  // Cabin
  ctx.beginPath()
  ctx.ellipse(w * 0.42, h * 0.42, w * 0.1, h * 0.08, 0, 0, Math.PI * 2)
  ctx.fill()
  // Mast
  ctx.beginPath()
  ctx.ellipse(w * 0.55, h * 0.32, w * 0.018, h * 0.2, 0, 0, Math.PI * 2)
  ctx.fill()
  // Sail
  ctx.beginPath()
  ctx.moveTo(w * 0.56, h * 0.14)
  ctx.lineTo(w * 0.78, h * 0.4)
  ctx.lineTo(w * 0.56, h * 0.42)
  ctx.closePath()
  ctx.fill()
  // Flag
  ctx.beginPath()
  ctx.ellipse(w * 0.6, h * 0.12, w * 0.05, h * 0.025, 0.2, 0, Math.PI * 2)
  ctx.fill()
}

const DRAW: Record<SampleName, DrawFn> = {
  figure: drawFigure,
  bird: drawBird,
  boat: drawBoat,
}

export function listSamples(): SampleName[] {
  return Object.keys(DRAW) as SampleName[]
}

export function renderSampleDataUrl(
  name: SampleName = 'figure',
  size = 512,
): string {
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, size, size)
  const fn = DRAW[name] ?? drawFigure
  fn(ctx, size, size)
  return canvas.toDataURL('image/png')
}

export async function sampleAsFile(name: SampleName = 'figure'): Promise<File> {
  const dataUrl = renderSampleDataUrl(name)
  const res = await fetch(dataUrl)
  const blob = await res.blob()
  return new File([blob], `sample-${name}.png`, { type: 'image/png' })
}

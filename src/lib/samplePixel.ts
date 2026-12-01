/**
 * Procedural high-contrast pixel drawings for testing.
 * Returns a PNG data URL. Extra padding keeps contours clean.
 */

type PixelMap = string[] // rows of chars: '#' = ink, '.' = empty

const STAR: PixelMap = [
  '....................',
  '....................',
  '.........##.........',
  '........####........',
  '.......######.......',
  '......########......',
  '####################',
  '.##################.',
  '..################..',
  '...##############...',
  '....############....',
  '....############....',
  '...######..######...',
  '..#####......#####..',
  '.####..........####.',
  '###..............###',
  '##................##',
  '....................',
  '....................',
  '....................',
]

const CAT: PixelMap = [
  '....................',
  '....................',
  '..##............##..',
  '.####..........####.',
  '.#####........#####.',
  '.##################.',
  '.##..##########..##.',
  '.##...########...##.',
  '.##################.',
  '..################..',
  '...##############...',
  '...###.######.###...',
  '...##...####...##...',
  '....##########......',
  '.....########.......',
  '......######........',
  '.......####.........',
  '....................',
  '....................',
  '....................',
]

const HEART: PixelMap = [
  '....................',
  '....................',
  '..####......####....',
  '.######....######...',
  '.#################..',
  '.#################..',
  '..###############...',
  '...#############....',
  '....###########.....',
  '.....#########......',
  '......#######.......',
  '.......#####........',
  '........###.........',
  '.........#..........',
  '....................',
  '....................',
]

const SAMPLES: Record<string, PixelMap> = {
  star: STAR,
  cat: CAT,
  heart: HEART,
}

export type SampleName = keyof typeof SAMPLES

export function listSamples(): SampleName[] {
  return Object.keys(SAMPLES) as SampleName[]
}

export function renderSampleDataUrl(
  name: SampleName = 'star',
  pixelSize = 10,
): string {
  const map = SAMPLES[name] ?? STAR
  const rows = map.length
  const cols = map[0].length
  const canvas = document.createElement('canvas')
  canvas.width = cols * pixelSize
  canvas.height = rows * pixelSize
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.fillStyle = '#0a0a0a'
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (map[y][x] === '#') {
        ctx.fillRect(x * pixelSize, y * pixelSize, pixelSize, pixelSize)
      }
    }
  }
  return canvas.toDataURL('image/png')
}

export async function sampleAsFile(name: SampleName = 'star'): Promise<File> {
  const dataUrl = renderSampleDataUrl(name)
  const res = await fetch(dataUrl)
  const blob = await res.blob()
  return new File([blob], `sample-${name}.png`, { type: 'image/png' })
}

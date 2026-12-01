/** Trigger a browser download for a blob or string. */
export function downloadBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.rel = 'noopener'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

export function downloadSvg(filename: string, svg: string) {
  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' })
  downloadBlob(filename, blob)
}

/**
 * Printable PDF: square page with the disk centered.
 * Renders SVG via canvas for reliable embedding.
 */
export async function downloadPdf(
  filename: string,
  svg: string,
  sizeMm = 180,
): Promise<void> {
  const { jsPDF } = await import('jspdf')
  const svgBlob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' })
  const url = URL.createObjectURL(svgBlob)
  try {
    const img = await loadHtmlImage(url)
    const canvas = document.createElement('canvas')
    const px = 1600
    canvas.width = px
    canvas.height = px
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, px, px)
    ctx.drawImage(img, 0, 0, px, px)
    const png = canvas.toDataURL('image/png')

    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
    })
    const pageW = pdf.internal.pageSize.getWidth()
    const pageH = pdf.internal.pageSize.getHeight()
    const x = (pageW - sizeMm) / 2
    const y = (pageH - sizeMm) / 2
    pdf.setFontSize(9)
    pdf.setTextColor(120)
    pdf.text(
      'Rotadraw template — cut along dark shapes · pin through center',
      pageW / 2,
      Math.max(12, y - 6),
      { align: 'center' },
    )
    pdf.addImage(png, 'PNG', x, y, sizeMm, sizeMm)
    pdf.setFontSize(8)
    pdf.text('Print at 100% · no fit-to-page', pageW / 2, y + sizeMm + 8, {
      align: 'center',
    })
    pdf.save(filename)
  } finally {
    URL.revokeObjectURL(url)
  }
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('SVG rasterize failed'))
    img.src = src
  })
}

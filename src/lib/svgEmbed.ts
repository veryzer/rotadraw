/** Strip XML prolog / doctype so SVG can be inlined via innerHTML. */
export function embeddableSvg(svg: string): string {
  return svg
    .replace(/<\?xml[^?]*\?>\s*/i, '')
    .replace(/<!DOCTYPE[^>]*>\s*/i, '')
    .trim()
}

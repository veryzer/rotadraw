import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from 'react'
import './App.css'
import { buildDiskSvgFromParts, silhouetteSvg } from './lib/diskGeometry'
import { downloadPdf, downloadSvg } from './lib/export'
import { embeddableSvg } from './lib/svgEmbed'
import {
  extractContours,
  extractPartContours,
  imageToImageData,
  loadImage,
  maskToCanvas,
  morphClose,
  segmentMaskIntoParts,
  toBinaryMask,
  type Contour,
  type ProcessOptions,
} from './lib/imageProcessing'
import { listSamples, sampleAsFile, type SampleName } from './lib/samplePixel'

type Stage = 'hero' | 'workshop'

type Processed = {
  width: number
  height: number
  maskUrl: string
  contours: Contour[]
  diskSvg: string
  silSvg: string
}

const INITIAL: ProcessOptions = {
  contrast: 110,
  threshold: 128,
  invert: false,
}

function DemoDisk({ spinning }: { spinning: boolean }) {
  // Placeholder: separate numbered parts, not repeated copies of one shape
  const parts = [
    'M-18,-6 L18,-6 L18,6 L-18,6 Z',
    'M-14,-14 L14,-14 L4,14 L-4,14 Z',
    'M0,-16 L12,10 L-12,10 Z',
    'M-16,0 Q0,-18 16,0 Q0,18 -16,0 Z',
    'M-10,-12 L10,-12 L16,0 L10,12 L-10,12 L-16,0 Z',
    'M-18,-4 L0,-14 L18,-4 L10,14 L-10,14 Z',
    'M-8,-16 L8,-16 L8,16 L-8,16 Z',
    'M-14,-8 L14,-8 L8,12 L-8,12 Z',
  ]
  return (
    <svg
      className={`demo-disk ${spinning ? 'is-spinning' : ''}`}
      viewBox="0 0 400 400"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id="demoPlate" cx="36%" cy="30%" r="70%">
          <stop offset="0%" stopColor="#fffaf3" />
          <stop offset="55%" stopColor="#f2ebe0" />
          <stop offset="100%" stopColor="#cfc3b0" />
        </radialGradient>
      </defs>
      <circle cx="200" cy="200" r="176" fill="url(#demoPlate)" stroke="#1a1814" strokeWidth="3" />
      <circle cx="200" cy="200" r="14" fill="#1a1814" />
      <circle cx="200" cy="200" r="24" fill="none" stroke="#1a1814" strokeWidth="1.5" opacity="0.4" />
      {parts.map((d, i) => {
        const a = (i / parts.length) * Math.PI * 2 - Math.PI / 2
        const x = 200 + Math.cos(a) * 100
        const y = 200 + Math.sin(a) * 100
        return (
          <g key={i} transform={`translate(${x} ${y}) rotate(${(a * 180) / Math.PI + 90})`}>
            <path d={d} fill="#1a1814" opacity="0.9" />
            <text
              x="0"
              y="1"
              textAnchor="middle"
              dominantBaseline="central"
              fill="#f2ebe0"
              fontFamily="ui-monospace, monospace"
              fontSize="9"
              fontWeight="700"
            >
              {i + 1}
            </text>
          </g>
        )
      })}
      {parts.map((_, i) => {
        const a = (i / parts.length) * Math.PI * 2 - Math.PI / 2
        const x1 = 200 + Math.cos(a) * 158
        const y1 = 200 + Math.sin(a) * 158
        const x2 = 200 + Math.cos(a) * 170
        const y2 = 200 + Math.sin(a) * 170
        const tx = 200 + Math.cos(a) * 148
        const ty = 200 + Math.sin(a) * 148
        return (
          <g key={`n${i}`}>
            <line
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke="#1a1814"
              strokeWidth="3"
              strokeLinecap="round"
              opacity="0.7"
            />
            <text
              x={tx}
              y={ty}
              textAnchor="middle"
              dominantBaseline="central"
              fill="#1a1814"
              fillOpacity="0.55"
              fontFamily="ui-monospace, monospace"
              fontSize="8"
              fontWeight="600"
            >
              {i + 1}
            </text>
          </g>
        )
      })}
      <text
        x="200"
        y="248"
        textAnchor="middle"
        fill="#1a1814"
        fillOpacity="0.28"
        fontFamily="ui-monospace, monospace"
        fontSize="9"
        letterSpacing="0.35em"
      >
        ROTADRAW
      </text>
    </svg>
  )
}

export default function App() {
  const inputId = useId()
  const fileRef = useRef<HTMLInputElement>(null)
  const workshopRef = useRef<HTMLElement>(null)

  const [stage, setStage] = useState<Stage>('hero')
  const [dragging, setDragging] = useState(false)
  const [busy, setBusy] = useState(false)
  const [fileName, setFileName] = useState<string | null>(null)
  const [sourceUrl, setSourceUrl] = useState<string | null>(null)
  const [imageEl, setImageEl] = useState<HTMLImageElement | null>(null)
  const [opts, setOpts] = useState<ProcessOptions>(INITIAL)
  const [steps, setSteps] = useState(8)
  const [processed, setProcessed] = useState<Processed | null>(null)
  const [reveal, setReveal] = useState(false)
  const [exporting, setExporting] = useState<'svg' | 'pdf' | null>(null)
  const [error, setError] = useState<string | null>(null)

  const processImage = useCallback(
    async (img: HTMLImageElement, options: ProcessOptions, stepCount: number) => {
      const { data } = imageToImageData(img, 480)
      const rawMask = toBinaryMask(data, options)
      const mask = morphClose(rawMask, data.width, data.height, 2)
      const maskCanvas = maskToCanvas(mask, data.width, data.height)
      const contours = extractContours(mask, data.width, data.height, 10)
      const partMasks = segmentMaskIntoParts(mask, data.width, data.height, stepCount)
      const partContours = extractPartContours(partMasks, data.width, data.height)
      const diskSvg = buildDiskSvgFromParts(partContours, {
        steps: stepCount,
        label: 'ROTADRAW',
      })
      const silSvg = silhouetteSvg(contours, data.width, data.height)
      setProcessed({
        width: data.width,
        height: data.height,
        maskUrl: maskCanvas.toDataURL('image/png'),
        contours,
        diskSvg,
        silSvg,
      })
      setReveal(false)
      requestAnimationFrame(() => {
        requestAnimationFrame(() => setReveal(true))
      })
    },
    [],
  )

  useEffect(() => {
    if (!imageEl) return
    let cancelled = false
    ;(async () => {
      setBusy(true)
      setError(null)
      try {
        await processImage(imageEl, opts, steps)
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Processing failed')
      } finally {
        if (!cancelled) setBusy(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [imageEl, opts, steps, processImage])

  const ingestFile = useCallback(async (file: File) => {
    if (!file.type.startsWith('image/')) {
      setError('Please drop a PNG, JPG, GIF, or WebP image.')
      return
    }
    setBusy(true)
    setError(null)
    setFileName(file.name)
    try {
      const url = URL.createObjectURL(file)
      setSourceUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev)
        return url
      })
      const img = await loadImage(file)
      setImageEl(img)
      setStage('workshop')
      setTimeout(() => {
        workshopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }, 80)
    } catch {
      setError('Could not read that image.')
    } finally {
      setBusy(false)
    }
  }, [])

  const onInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]
    if (f) void ingestFile(f)
  }

  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    setDragging(false)
    const f = e.dataTransfer.files?.[0]
    if (f) void ingestFile(f)
  }

  const loadSample = async (name: SampleName) => {
    const file = await sampleAsFile(name)
    await ingestFile(file)
  }

  const handleExportSvg = () => {
    if (!processed) return
    setExporting('svg')
    downloadSvg(`rotadraw-${(fileName ?? 'disk').replace(/\.\w+$/, '')}.svg`, processed.diskSvg)
    setTimeout(() => setExporting(null), 600)
  }

  const handleExportPdf = async () => {
    if (!processed) return
    setExporting('pdf')
    try {
      await downloadPdf(
        `rotadraw-${(fileName ?? 'disk').replace(/\.\w+$/, '')}.pdf`,
        processed.diskSvg,
      )
    } catch {
      setError('PDF export failed — try SVG instead.')
    } finally {
      setExporting(null)
    }
  }

  return (
    <div className="app">
      <div className="atmosphere" aria-hidden="true" />

      <header className="topbar">
        <a className="wordmark" href="#top">
          Rotadraw
        </a>
        {stage === 'workshop' && (
          <button
            type="button"
            className="ghost-btn"
            onClick={() => fileRef.current?.click()}
          >
            New image
          </button>
        )}
      </header>

      <main id="top">
        <section className="hero" aria-labelledby="hero-title">
          <div className="hero-copy">
            <p className="brand">Rotadraw</p>
            <h1 id="hero-title">A drawing, split into a Rotadraw disk.</h1>
            <p className="lede">
              Drop a high-contrast image. We carve it into separate shaped parts — a hand, a
              forearm, a hair mass — numbered on a pin-centered disk. Align each rim notch,
              trace the matching cut-out, and the full picture locks into place.
            </p>

            <div
              className={`dropzone ${dragging ? 'is-dragging' : ''} ${busy ? 'is-busy' : ''}`}
              onDragEnter={(e) => {
                e.preventDefault()
                setDragging(true)
              }}
              onDragOver={(e) => e.preventDefault()}
              onDragLeave={() => setDragging(false)}
              onDrop={onDrop}
            >
              <input
                ref={fileRef}
                id={inputId}
                type="file"
                accept="image/*"
                onChange={onInputChange}
                hidden
              />
              <label htmlFor={inputId} className="drop-cta">
                <span className="drop-cta-label">Drop image or browse</span>
                <span className="drop-cta-hint">PNG · JPG · WebP — clear shapes with distinct parts work best</span>
              </label>
            </div>

            <div className="sample-row">
              <span className="sample-label">Or try a sample</span>
              {listSamples().map((name) => (
                <button
                  key={name}
                  type="button"
                  className="sample-chip"
                  onClick={() => void loadSample(name)}
                >
                  {name}
                </button>
              ))}
            </div>

            {error && stage === 'hero' && <p className="error-banner">{error}</p>}
          </div>

          <div className="hero-visual" aria-hidden={stage === 'workshop'}>
            <div className="disk-stage">
              {processed && stage === 'workshop' ? (
                <div className={`live-disk ${reveal ? 'is-revealed' : ''}`}>
                  <div
                    className="live-disk-spin"
                    dangerouslySetInnerHTML={{
                      __html: embeddableSvg(processed.diskSvg),
                    }}
                  />
                </div>
              ) : (
                <DemoDisk spinning />
              )}
              <div className="disk-glow" />
            </div>
          </div>
        </section>

        {stage === 'workshop' && (
          <section
            ref={workshopRef}
            className="workshop"
            aria-labelledby="workshop-title"
          >
            <div className="section-head">
              <p className="eyebrow">Refine</p>
              <h2 id="workshop-title">Threshold the silhouette</h2>
              <p className="section-lede">
                Tune contrast and threshold until the shape is clean. Invert if your art is light
                on dark.
              </p>
            </div>

            <div className="refine-grid">
              <div className="source-pane">
                <p className="pane-label">Source → silhouette</p>
                <div className="thumb-pair">
                  {sourceUrl && (
                    <img src={sourceUrl} alt="Uploaded source" className="thumb" />
                  )}
                  {processed && (
                    <img
                      src={processed.maskUrl}
                      alt="Thresholded silhouette"
                      className={`thumb sil ${reveal ? 'is-revealed' : ''}`}
                    />
                  )}
                </div>
                {fileName && <p className="file-meta">{fileName}</p>}
              </div>

              <div className="controls">
                <label className="control">
                  <span>Contrast</span>
                  <input
                    type="range"
                    min={50}
                    max={200}
                    value={opts.contrast}
                    onChange={(e) =>
                      setOpts((o) => ({ ...o, contrast: Number(e.target.value) }))
                    }
                  />
                  <em>{opts.contrast}%</em>
                </label>
                <label className="control">
                  <span>Threshold</span>
                  <input
                    type="range"
                    min={20}
                    max={220}
                    value={opts.threshold}
                    onChange={(e) =>
                      setOpts((o) => ({ ...o, threshold: Number(e.target.value) }))
                    }
                  />
                  <em>{opts.threshold}</em>
                </label>
                <label className="control">
                  <span>Steps (notches)</span>
                  <input
                    type="range"
                    min={4}
                    max={16}
                    step={1}
                    value={steps}
                    onChange={(e) => setSteps(Number(e.target.value))}
                  />
                  <em>{steps}</em>
                </label>
                <label className="toggle">
                  <input
                    type="checkbox"
                    checked={opts.invert}
                    onChange={(e) =>
                      setOpts((o) => ({ ...o, invert: e.target.checked }))
                    }
                  />
                  <span>Invert (light ink on dark)</span>
                </label>
                {processed && (
                  <p className="contour-meta">
                    {steps} shaped part{steps === 1 ? '' : 's'} ·{' '}
                    {processed.contours.length} outline
                    {processed.contours.length === 1 ? '' : 's'}
                    {busy ? ' · updating…' : ''}
                  </p>
                )}
                {error && <p className="error-banner">{error}</p>}
              </div>
            </div>
          </section>
        )}

        {stage === 'workshop' && processed && (
          <section className="preview-section" aria-labelledby="preview-title">
            <div className="section-head">
              <p className="eyebrow">Preview</p>
              <h2 id="preview-title">Your Rotadraw disk</h2>
              <p className="section-lede">
                Pin the center. Mark a reference on the paper. Align each numbered notch in turn
                and trace only the cut-outs with that number — step by step until the full image
                appears.
              </p>
            </div>

            <div className={`preview-disk ${reveal ? 'is-revealed' : ''}`}>
              <div
                className="preview-svg"
                dangerouslySetInnerHTML={{
                  __html: embeddableSvg(processed.diskSvg),
                }}
              />
            </div>
          </section>
        )}

        {stage === 'workshop' && processed && (
          <section className="export-section" aria-labelledby="export-title">
            <div className="section-head">
              <p className="eyebrow">Export</p>
              <h2 id="export-title">Download & print</h2>
              <p className="section-lede">
                SVG for editing or laser-cutting. PDF for a clean A4 print at 100%.
              </p>
            </div>
            <div className="export-actions">
              <button
                type="button"
                className="primary-btn"
                onClick={handleExportSvg}
                disabled={!!exporting}
              >
                {exporting === 'svg' ? 'Saving…' : 'Download SVG'}
              </button>
              <button
                type="button"
                className="secondary-btn"
                onClick={() => void handleExportPdf()}
                disabled={!!exporting}
              >
                {exporting === 'pdf' ? 'Building PDF…' : 'Printable PDF'}
              </button>
            </div>
          </section>
        )}
      </main>

      <footer className="footer">
        <span>Rotadraw</span>
        <span className="footer-sep">·</span>
        <span>Client-side · nothing uploads</span>
      </footer>
    </div>
  )
}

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
import { buildDiskSvg, silhouetteSvg } from './lib/diskGeometry'
import { downloadPdf, downloadSvg } from './lib/export'
import { embeddableSvg } from './lib/svgEmbed'
import {
  extractContours,
  imageToImageData,
  loadImage,
  maskToCanvas,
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
  // Decorative placeholder disk for the hero before upload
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
      {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
        const a = (i / 8) * Math.PI * 2 - Math.PI / 2
        const x = 200 + Math.cos(a) * 108
        const y = 200 + Math.sin(a) * 108
        return (
          <g key={i} transform={`translate(${x} ${y}) rotate(${(a * 180) / Math.PI + 90})`}>
            <path
              d="M0,-22 L6,-6 L22,-6 L10,4 L14,20 L0,10 L-14,20 L-10,4 L-22,-6 L-6,-6 Z"
              fill="#1a1814"
            />
          </g>
        )
      })}
      {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
        const a = (i / 8) * Math.PI * 2 - Math.PI / 2 + Math.PI / 8
        const x1 = 200 + Math.cos(a) * 158
        const y1 = 200 + Math.sin(a) * 158
        const x2 = 200 + Math.cos(a) * 170
        const y2 = 200 + Math.sin(a) * 170
        return (
          <line
            key={`t${i}`}
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            stroke="#1a1814"
            strokeWidth="3"
            strokeLinecap="round"
            opacity="0.55"
          />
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
  const [copies, setCopies] = useState(8)
  const [processed, setProcessed] = useState<Processed | null>(null)
  const [reveal, setReveal] = useState(false)
  const [exporting, setExporting] = useState<'svg' | 'pdf' | null>(null)
  const [error, setError] = useState<string | null>(null)

  const processImage = useCallback(
    async (img: HTMLImageElement, options: ProcessOptions, copyCount: number) => {
      const { data } = imageToImageData(img, 220)
      const mask = toBinaryMask(data, options)
      const maskCanvas = maskToCanvas(mask, data.width, data.height)
      const contours = extractContours(mask, data.width, data.height, 10)
      const diskSvg = buildDiskSvg(contours, {
        copies: copyCount,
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
        await processImage(imageEl, opts, copies)
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Processing failed')
      } finally {
        if (!cancelled) setBusy(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [imageEl, opts, copies, processImage])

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
            <h1 id="hero-title">Pixel art, spun into a cut template.</h1>
            <p className="lede">
              Drop a high-contrast drawing. We carve it into a printable disk with a center pin
              and radial cut-outs — ready to spin.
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
                <span className="drop-cta-hint">PNG · JPG · WebP — crisp silhouettes work best</span>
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
                  <span>Radial copies</span>
                  <input
                    type="range"
                    min={4}
                    max={16}
                    step={1}
                    value={copies}
                    onChange={(e) => setCopies(Number(e.target.value))}
                  />
                  <em>{copies}</em>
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
                    {processed.contours.length} contour
                    {processed.contours.length === 1 ? '' : 's'} traced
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
              <h2 id="preview-title">Your template disk</h2>
              <p className="section-lede">
                Center hole for the pin. Shapes punched as cut-outs around the rim — print, cut,
                spin.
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

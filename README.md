# Rotadraw

Turn a high-contrast pixel/raster drawing into a printable Rotadraw-style template disk (center pin hole + radial cut-outs). Pure client-side.

**Live (GitHub Pages):** https://veryzer.github.io/rotadraw/ — after this repo’s Pages deploy is enabled and the workflow has succeeded.

## Develop

```bash
npm install
npm run dev
```

## Build

```bash
npm run build
npm run preview
```

## GitHub Pages

Deploy is automated on push to `main` via `.github/workflows/deploy-pages.yml`.

One-time setup on GitHub: **Settings → Pages → Build and deployment → Source: GitHub Actions**.

Vite `base` is `/rotadraw/` so assets resolve under the project site path.

See project docs for the processing pipeline (threshold → contours → SVG disk → PDF).

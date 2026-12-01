# Rotadraw

Turn a high-contrast drawing into a printable **Rotadraw** disk: the image is split into separate **shaped parts** (hand, forearm, hair mass, …), numbered on the disk. Pin the center, align each rim notch with a paper reference mark, and trace the matching cut-out — rotating step-by-step until the full image locks into place. Pure client-side.

**Live (GitHub Pages):** https://veryzer.github.io/rotadraw/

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

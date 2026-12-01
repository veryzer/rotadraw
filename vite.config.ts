import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  // Project Pages URL: https://veryzer.github.io/rotadraw/
  base: '/rotadraw/',
  plugins: [react()],
})

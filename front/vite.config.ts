import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import electron from 'vite-plugin-electron'

// The built app loads only its own files and talks only to the keyboard analyzer on this PC.
const APP_POLICY = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval' blob:",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "frame-src 'none'",
  "worker-src 'self' blob:",
  "connect-src 'self' http://127.0.0.1:* ws://127.0.0.1:*",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ')

// https://vite.dev/config/
export default defineConfig(({ mode, command }) => ({
  base: './',
  cacheDir: './.vite-cache-screenshots',
  // The licences of the packages in the page go into the zip's licenses folder (package.json build.extraFiles).
  build: { license: true, rollupOptions: { input: { index: 'index.html', overlay: 'overlay.html' } } },
  // ONNX Runtime Web finds its wasm next to its own module; pre-bundling would move the module away from it.
  optimizeDeps: { exclude: ['onnxruntime-web'] },
  plugins: [
    {
      name: 'moti-desktop-policy',
      transformIndexHtml: {
        order: 'pre',
        handler(html, context) {
          if (command !== 'build' || mode === 'browser' || context.path !== '/index.html') return html
          return { html, tags: [{ tag: 'meta', injectTo: 'head-prepend',
            attrs: { 'http-equiv': 'Content-Security-Policy', content: APP_POLICY } }] }
        },
      },
    },
    tailwindcss(),
    react(),
    ...(mode === 'browser' ? [] : electron([
      // Main-Process entry file of the Electron App.
      { entry: 'electron/main.ts' },
      {
        entry: 'electron/preload.ts',
        vite: {
          build: {
            lib: false,
            rollupOptions: { input: 'electron/preload.ts', output: { format: 'cjs', entryFileNames: 'preload.cjs' } },
          },
        },
      },
    ])),
  ],
}))

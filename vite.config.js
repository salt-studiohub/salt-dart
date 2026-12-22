import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

// './' keeps asset paths relative so the build works on GitHub Pages
// whatever the repository is called. The target covers current and
// recent versions of Chrome, Edge, Firefox and Safari (including iOS).
//
// The service worker only stores DART's own files (the page, scripts, styles, fonts, icons), so the app opens instantly
// and can be installed on a phone. Data always comes live from Firebase and is never cached here.
export default defineConfig({
  base: './',
  build: { target: ['es2020', 'chrome87', 'edge88', 'firefox78', 'safari14'] },
  plugins: [
    VitePWA({
      registerType: 'prompt', // a new version waits until the person chooses to reload, so nobody loses a half-typed message
      injectRegister: false, manifest: false, // the manifest is public/manifest.webmanifest
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff,woff2,webmanifest}'],
        navigateFallback: 'index.html', cleanupOutdatedCaches: true, maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
      },
    }),
  ],
});

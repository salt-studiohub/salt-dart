import { defineConfig } from 'vite';

// './' keeps asset paths relative so the build works on GitHub Pages
// whatever the repository is called. The target covers current and
// recent versions of Chrome, Edge, Firefox and Safari (including iOS).
export default defineConfig({
  base: './',
  build: { target: ['es2020', 'chrome87', 'edge88', 'firefox78', 'safari14'] },
});

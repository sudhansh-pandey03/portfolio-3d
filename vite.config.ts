import { defineConfig } from "vite";

export default defineConfig({
  build: {
    target: "es2022",
    // three.js alone is ~170 KB gzipped once tree-shaken; it gets its own long-cached chunk.
    chunkSizeWarningLimit: 700,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: "three", test: /node_modules[\\/]three[\\/]/ },
            { name: "motion", test: /node_modules[\\/](gsap|lenis)[\\/]/ },
          ],
        },
      },
    },
  },
});

import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    chunkSizeWarningLimit: 3600,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'vendor-rapier', test: /node_modules\/@dimforge\/rapier2d-compat/, priority: 30 },
            { name: 'vendor-pixi', test: /node_modules\/pixi\.js/, priority: 20 },
            { name: 'vendor-react', test: /node_modules\/(react|react-dom|scheduler)/, priority: 15 },
            { name: 'vendor-zod', test: /node_modules\/zod/, priority: 10 },
          ],
        },
      },
    },
  },
});

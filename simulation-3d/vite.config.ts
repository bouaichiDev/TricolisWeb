/// <reference types="vitest/config" />
import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

/**
 * Simulateur 3D Tricolis : application de démonstration autonome.
 *
 * Elle ne parle à aucune API : toutes les données viennent du jeu fictif
 * `src/sim/data`, rejoué par un moteur local. Rien n'est écrit en base.
 */
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': path.resolve(import.meta.dirname, './src') },
  },
  server: { port: 5190 },
  // Pré-optimisation explicite : sans elle, Vite découvre three/R3F au premier
  // chargement, ré-optimise et sert deux copies de React (« Invalid hook call »).
  optimizeDeps: {
    include: ['react', 'react-dom', 'react-dom/client', 'react/jsx-runtime', 'three', '@react-three/fiber', '@react-three/drei', 'lucide-react', 'clsx'],
  },
  build: {
    chunkSizeWarningLimit: 1600,
    rollupOptions: {
      output: {
        manualChunks: (id: string) => (id.includes('node_modules/three') ? 'three' : undefined),
      },
    },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: false,
    exclude: ['node_modules/**', 'dist/**', 'e2e/**'],
  },
})

import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// HashRouter を使うので相対パス配信で GitHub Pages のサブパスでも動く
export default defineConfig({
  base: './',
  plugins: [react()],
  test: {
    include: ['src/**/*.test.ts'],
  },
} as any);

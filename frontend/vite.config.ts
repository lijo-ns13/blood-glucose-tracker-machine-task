import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    exclude: ['backend/**', 'dist/**', 'node_modules/**'],
    coverage: {
      provider: 'v8',
      include: ['src/features/readings/components/**/*.tsx'],
      reporter: ['text', 'html'],
    },
  },
});

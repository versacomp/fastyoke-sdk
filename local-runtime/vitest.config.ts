import { defineConfig } from 'vitest/config';

// Self-contained vitest config so the package doesn't pick up
// frontend/vite.config.ts (which sets up jsdom + a setup file for
// the React-side admin shell). The sidecar is plain Node — no DOM,
// no global setup needed.
export default defineConfig({
  test: {
    environment: 'node',
    globals: false,
    include: ['**/__tests__/**/*.test.ts'],
  },
});

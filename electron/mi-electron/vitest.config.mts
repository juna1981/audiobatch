import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/unit/**/*.test.ts', 'tests/integration/**/*.test.ts'],
    // Las pruebas de integración lanzan FFmpeg de verdad.
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
});

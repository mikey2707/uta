import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      'blake3-wasm/browser.js': path.resolve(__dirname, 'src/utils/blake3-shim.ts')
    }
  },
  define: {
    __BUILD_TARGET__: JSON.stringify('web')
  },
  test: {
    environment: 'jsdom',
    globals: true,
    testTimeout: 30000
  }
});

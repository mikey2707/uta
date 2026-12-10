import path from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, type Plugin } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function patchSiglumEnginePlugin(): Plugin {
  const compilerIdPattern = /@siglum[/\\]engine[/\\]src[/\\]compiler\.js$/;
  const bundlesIdPattern = /@siglum[/\\]engine[/\\]src[/\\]bundles\.js$/;
  const fallbackPattern =
    /if\s*\(\s*!workerUrl\s*\)\s*\{[\s\S]*?new URL\(\s*['"]\.\/worker\.js['"]\s*,\s*import\.meta\.url\s*\)[\s\S]*?URL\.createObjectURL\([^)]*\)\s*;?\s*\}/;
  const bundleEncodingPattern =
    /const contentEncoding = response\.headers\.get\('Content-Encoding'\);\s*const format = contentEncoding === 'br' \? 'none' : 'gzip';/;

  return {
    name: 'uta-patch-siglum-engine',
    enforce: 'pre',
    transform(code, id) {
      const cleanId = id.split('?')[0];
      if (compilerIdPattern.test(cleanId)) {
        if (!fallbackPattern.test(code)) return null;
        return {
          code: code.replace(
            fallbackPattern,
            "if (!workerUrl) { throw new Error('workerUrl is required for offline CSP compliance'); }"
          ),
          map: null
        };
      }
      if (bundlesIdPattern.test(cleanId)) {
        if (!bundleEncodingPattern.test(code)) return null;
        return {
          code: code.replace(
            bundleEncodingPattern,
            "const contentEncoding = (response.headers.get('Content-Encoding') || '').trim().toLowerCase();\n        const format = (contentEncoding === 'br' || contentEncoding === 'gzip') ? 'none' : 'gzip';"
          ),
          map: null
        };
      }
      return null;
    }
  };
}

export default defineConfig({
  base: '/',
  plugins: [patchSiglumEnginePlugin(), react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      'blake3-wasm/browser.js': path.resolve(__dirname, 'src/utils/blake3-shim.ts')
    }
  },
  optimizeDeps: {
    exclude: ['@ffmpeg/ffmpeg', '@ffmpeg/util']
  },
  define: {
    __BUILD_TARGET__: JSON.stringify('web')
  },
  server: {
    host: true,
    port: 3000,
    proxy: {
      '/api': {
        target: 'http://localhost:8000',
        changeOrigin: true,
        secure: false
      }
    }
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    target: 'es2022',
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/react/') || id.includes('node_modules/react-dom/')) {
            return 'vendor-react';
          }
          if (id.includes('node_modules/pdf-lib/')) {
            return 'vendor-pdf-lib';
          }
          if (id.includes('node_modules/framer-motion/')) {
            return 'vendor-motion';
          }
          if (id.includes('node_modules/lucide-react/')) {
            return 'vendor-icons';
          }
          return undefined;
        }
      }
    }
  }
});

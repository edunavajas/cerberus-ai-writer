import preact from '@preact/preset-vite';
import { copyFileSync, mkdirSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { build as viteBuild, defineConfig, type Plugin } from 'vite';

function copyExtensionAssets(): Plugin {
  return {
    name: 'copy-extension-assets',
    writeBundle() {
      const projectRoot = process.cwd();
      const distRoot = resolve(projectRoot, 'dist');
      const iconSource = resolve(projectRoot, 'assets/icons');
      const iconTarget = resolve(distRoot, 'assets/icons');

      mkdirSync(iconTarget, { recursive: true });
      copyFileSync(resolve(projectRoot, 'manifest.json'), resolve(distRoot, 'manifest.json'));

      for (const fileName of readdirSync(iconSource)) {
        copyFileSync(resolve(iconSource, fileName), resolve(iconTarget, fileName));
      }
    }
  };
}

function buildClassicContentScript(): Plugin {
  return {
    name: 'build-classic-content-script',
    apply: 'build',
    async closeBundle() {
      await viteBuild({
        configFile: false,
        publicDir: false,
        plugins: [copyExtensionAssets()],
        build: {
          emptyOutDir: false,
          outDir: 'dist',
          rollupOptions: {
            input: resolve(__dirname, 'src/content/index.ts'),
            output: {
              format: 'iife',
              name: 'CerberusContentScript',
              inlineDynamicImports: true,
              entryFileNames: 'src/content.js',
              assetFileNames: 'assets/[name]-[hash][extname]'
            }
          }
        }
      });
    }
  };
}

export default defineConfig({
  plugins: [preact(), buildClassicContentScript()],
  build: {
    emptyOutDir: true,
    outDir: 'dist',
    rollupOptions: {
      input: {
        serviceWorker: resolve(__dirname, 'src/background/service-worker.ts'),
        options: resolve(__dirname, 'src/options/index.html')
      },
      output: {
        format: 'es',
        entryFileNames: 'src/[name].js',
        chunkFileNames: 'src/chunks/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash][extname]'
      }
    }
  },
  test: {
    environment: 'jsdom',
    globals: true,
    include: ['tests/unit/**/*.test.ts']
  }
});

import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import { defineConfig, type Plugin } from 'vite';

export const CANONICAL_APP_VERSION = '3.0.0';

const ISOLATED_ATTACHMENT_PUBLIC_SUBDIRS = [
  ['assets', 'aistudio'],
  ['chat-attachments'],
  ['conversation-attachments'],
];

function excludeAiStudioAttachmentsPlugin(): Plugin {
  let resolvedOutDir = path.resolve(__dirname, 'dist');
  const stripIsolatedDirs = () => {
    for (const segments of ISOLATED_ATTACHMENT_PUBLIC_SUBDIRS) {
      const target = path.join(resolvedOutDir, ...segments);
      if (fs.existsSync(target)) {
        fs.rmSync(target, { recursive: true, force: true });
      }
    }
  };

  return {
    name: 'exclude-aistudio-attachments',
    apply: 'build',
    enforce: 'pre',
    configResolved(config) {
      resolvedOutDir = path.resolve(config.root, config.build.outDir);
    },
    writeBundle() {
      stripIsolatedDirs();
    },
    closeBundle() {
      stripIsolatedDirs();
    },
  };
}

export default defineConfig(() => {
  const isElectronBuild = process.env.ELECTRON_BUILD === 'true';

  const baseBuildNumber = 300;
  // GITHUB_RUN_NUMBER is PER-WORKFLOW: publish-ota's counter is unrelated
  // to the APK build number Abdo tracks, and baking it in made the diag
  // log report a bogus/backwards build after an OTA update. Only the
  // Build Android APK workflow's counter is the canonical build number;
  // OTA/Vercel builds keep the base unless APP_BUILD_NUMBER is set
  // explicitly (publish-ota should pass 300+<latest apk run>).
  const githubRunNumber =
    process.env.GITHUB_WORKFLOW === 'Build Android APK' && process.env.GITHUB_RUN_NUMBER
      ? parseInt(process.env.GITHUB_RUN_NUMBER, 10)
      : 0;
  const buildNumber = process.env.APP_BUILD_NUMBER || (
    githubRunNumber > 0 ? String(baseBuildNumber + githubRunNumber) : String(baseBuildNumber)
  );
  const buildTime = process.env.APP_BUILD_TIME || new Date().toISOString();

  return {
    base: isElectronBuild ? './' : '/',
    define: {
      __APP_VERSION__: JSON.stringify(CANONICAL_APP_VERSION),
      __APP_BUILD_NUMBER__: JSON.stringify(buildNumber),
      __APP_BUILD_TIME__: JSON.stringify(buildTime),
      __OTA_VERSION__: JSON.stringify(process.env.OTA_VERSION || process.env.VERCEL_GIT_COMMIT_SHA || process.env.GITHUB_SHA || 'bundled')
    },
    // R14-10: no VitePWA. Its selfDestroying worker overwrote
    // public/sw.js (the notification service worker) in web/local
    // builds, so notifications silently died there. The manifest is
    // the static public/manifest.webmanifest linked from index.html.
    plugins: [
      excludeAiStudioAttachmentsPlugin(),
      react(),
      tailwindcss(),
    ],
    optimizeDeps: {
      entries: ['index.html'],
    },
    esbuild: {
      pure: ['console.log'],
    },
    build: {
      cssMinify: true,
      minify: 'esbuild' as const,
      chunkSizeWarningLimit: 2000,
      rollupOptions: {
        input: {
          main: path.resolve(__dirname, 'index.html')
        },
        output: {
          chunkFileNames: (chunkInfo) =>
            'assets/[name]-[hash].js',
          assetFileNames: (assetInfo) =>
            'assets/[name]-[hash].[ext]',
          manualChunks(id) {
            if (id.includes('node_modules')) {
              if (id.includes('lucide-react')) {
                return 'vendor-icons';
              }
              if (id.includes('recharts')) {
                return 'vendor-charts';
              }
              if (id.includes('jspdf') || id.includes('html2canvas') || id.includes('canvas-confetti')) {
                return 'vendor-export-pdf';
              }
              if (id.includes('@capacitor') || id.includes('localforage')) {
                return 'vendor-capacitor-storage';
              }
              if (id.includes('firebase') || id.includes('@firebase')) {
                return 'vendor-firebase';
              }
              if (id.includes('motion')) {
                return 'vendor-motion';
              }
              if (id.includes('peerjs')) {
                return 'vendor-peerjs';
              }
            }
          }
        }
      }
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modifyâfile watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});

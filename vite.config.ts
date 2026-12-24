import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import { defineConfig, type Plugin } from 'vite';

export const CANONICAL_APP_VERSION = '3.0.0';

// Build-only CSP <meta>: the Vercel/server header CSP never reaches the
// Android WebView (Capacitor) or Electron file:// page, so those ran
// with no CSP at all. Injecting at build time (not in index.html) keeps
// the Vite dev server / HMR working. frame-ancestors is dropped: it is
// ignored in a <meta> policy. Keep in sync with vercel.json/server.ts —
// review20Build.test.ts pins all three equal (modulo frame-ancestors).
const META_CSP =
  "default-src 'self'; script-src 'self' 'wasm-unsafe-eval' https://cdn.jsdelivr.net/npm/ 'sha256-hga5OHrGaYbDZh0ZITurLK0kvY41RZv3sDwGnu/w6LA=' 'sha256-pUqNYQNIAmDwFXLkQszAfgmxa6vOvmaxuw/dFTLEU9Y=' 'sha256-NL6WuhU2kx5ZUkBKtFm+XLTujoPf9LXzwtneiwG/GDA=' https://www.google.com https://www.gstatic.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob: https:; media-src 'self' blob: data: https://cdn.islamic.network; connect-src 'self' https://cdn.jsdelivr.net/npm/ https://huggingface.co https://*.hf.co https://*.huggingface.co https://api.open-meteo.com https://api.alquran.cloud https://er4-race.er4-mgr.workers.dev https://firestore.googleapis.com https://firebase.googleapis.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://firebasestorage.googleapis.com https://firebaseinstallations.googleapis.com https://www.googleapis.com https://api.github.com https://release-assets.githubusercontent.com https://0.peerjs.com wss://0.peerjs.com https://glueck-c8621.firebaseapp.com https://www.google.com https://www.gstatic.com https://firebaseappcheck.googleapis.com https://firebasevertexai.googleapis.com https://fonts.googleapis.com https://fonts.gstatic.com https://connectivitycheck.gstatic.com https://1.1.1.1 https://dns.google https://github.com https://gluck-froh-und-n-br5l.vercel.app wss://firestore.googleapis.com; frame-src 'self' https://glueck-c8621.firebaseapp.com https://www.google.com https://geo.dailymotion.com https://www.youtube-nocookie.com; object-src 'none'; base-uri 'self'; form-action 'self'; worker-src 'self' blob:";

function cspMetaPlugin(): Plugin {
  return {
    name: 'csp-meta',
    apply: 'build',
    transformIndexHtml(html) {
      return html.replace(
        '<meta charset="UTF-8" />',
        '<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="' +
          META_CSP +
          '" />',
      );
    },
  };
}

// Dead public/ assets: copied into every dist/APK/OTA/Electron package
// but referenced nowhere in src/index.html/manifest (logo.svg is the
// 304K duplicate of icon.svg; alsunLogo.svg is superseded by the inline
// alsunLogoData; asset_provenance.json is build metadata). Strip from
// the build output; deleting the sources is a separate connector
// delete commit (integrator).
const DEAD_PUBLIC_FILES = [
  'logo.svg',
  'alsunLogo.svg',
  path.join('assets', 'games', 'asset_provenance.json'),
];

const ISOLATED_ATTACHMENT_PUBLIC_SUBDIRS = [
  ['assets', 'aistudio'],
  ['chat-attachments'],
  ['conversation-attachments'],
];

function excludeAiStudioAttachmentsPlugin(): Plugin {
  let resolvedOutDir = path.resolve(__dirname, 'dist');
  const stripIsolatedDirs = () => {
    for (const rel of DEAD_PUBLIC_FILES) {
      const target = path.join(resolvedOutDir, rel);
      if (fs.existsSync(target)) fs.rmSync(target, { force: true });
    }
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

// Stamp the per-build asset-cache name into dist/sw.js (2026-12-23):
// public/sw.js cache-firsts content-hashed /assets/*.(js|css) so lazy
// tab chunks persist across launches despite Capacitor's no-cache
// local serving. The stamp makes every build a new service worker,
// whose activate purges the previous build's asset cache — storage
// stays bounded instead of growing ~24 MB per OTA. Same
// writeBundle+closeBundle double-run as the strip plugin above,
// because public/ copying races bundle writing.
function stampServiceWorkerBuildPlugin(stamp: string): Plugin {
  let resolvedOutDir = path.resolve(__dirname, 'dist');
  const safeStamp = stamp.replace(/[^A-Za-z0-9._-]/g, '-');
  const stampSw = () => {
    const target = path.join(resolvedOutDir, 'sw.js');
    if (!fs.existsSync(target)) return;
    const source = fs.readFileSync(target, 'utf8');
    if (!source.includes('__GLUCK_BUILD__')) return;
    fs.writeFileSync(target, source.split('__GLUCK_BUILD__').join(safeStamp));
  };
  return {
    name: 'stamp-service-worker-build',
    apply: 'build',
    configResolved(config) {
      resolvedOutDir = path.resolve(config.root, config.build.outDir);
    },
    writeBundle() {
      stampSw();
    },
    closeBundle() {
      stampSw();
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
      cspMetaPlugin(),
      excludeAiStudioAttachmentsPlugin(),
      stampServiceWorkerBuildPlugin(
        process.env.OTA_VERSION ||
          process.env.VERCEL_GIT_COMMIT_SHA ||
          process.env.GITHUB_SHA ||
          buildTime,
      ),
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
              // Perf 2026-12-22: without an explicit react chunk, Rollup
              // parked react/react-dom inside vendor-charts (a manual
              // chunk that depends on them), so the entry statically
              // imported all of recharts at startup. Pin react first.
              if (/node_modules\/(react|react-dom|scheduler|react-is)\//.test(id)) {
                return 'vendor-react';
              }
              if (id.includes('lucide-react')) {
                return 'vendor-icons';
              }
              if (id.includes('recharts')) {
                return 'vendor-charts';
              }
              // Hang hunt team 5 (2026-12-24): jspdf/html2canvas are
              // dynamic-imported at export time (loadJsPdf /
              // renderWithHtml2Canvas). Do NOT pin them into one
              // manual chunk: that forced a 580 KB vendor-export-pdf
              // parse on first entry into six tabs (static export-util
              // chains) and would still make a PNG-only export parse
              // jspdf too. Unpinned, each gets its own lazy chunk.
              // canvas-confetti: homework-only, follows its lazy chunk.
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

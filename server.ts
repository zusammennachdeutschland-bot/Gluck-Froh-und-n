import express from 'express';
import path from 'path';
import expressApp from './src/api/expressApp';

async function startServer() {
  const app = express();
  // S8-145: honour PORT/HOST from the environment and bind loopback by
  // default instead of every interface on a fixed port. A host that
  // really needs external binding opts in explicitly with HOST=0.0.0.0.
  const parsedPort = Number(process.env.PORT);
  const PORT = Number.isInteger(parsedPort) && parsedPort > 0 && parsedPort <= 65535
    ? parsedPort
    : 3000;
  const HOST = String(process.env.HOST || '').trim() || '127.0.0.1';
  // S8-145: the bundled server (node dist/server.cjs, i.e. `npm start`)
  // is production even when NODE_ENV was never set — previously it fell
  // into the Vite dev-middleware branch. `npm run dev` (tsx server.ts)
  // keeps the dev branch.
  const isProduction =
    process.env.NODE_ENV === 'production' ||
    String(process.argv[1] || '').endsWith('server.cjs');

  // Security headers mirroring vercel.json (S8-145: the self-hosted
  // production server previously sent none). CSP is production-only:
  // the Vite dev middleware needs inline scripts / HMR websockets.
  app.use((_req, res, next) => {
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    // Review23: only the app itself may use camera/mic (QR pairing,
    // Boody voice/photo); everything else powerful stays off.
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=(), payment=(), usb=(), bluetooth=(), serial=()');
    if (isProduction) {
      res.setHeader('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');
      // Mirror of vercel.json CSP (review20: this copy had drifted —
      // missing the inline-script hashes, so the pre-paint scripts were
      // blocked, plus Quran/race/AI/fonts/ping/OTA hosts). Keep the two
      // strings identical; review20Build.test.ts pins them equal.
      res.setHeader('Content-Security-Policy',
        "default-src 'self'; script-src 'self' 'wasm-unsafe-eval' https://cdn.jsdelivr.net/npm/ 'sha256-hga5OHrGaYbDZh0ZITurLK0kvY41RZv3sDwGnu/w6LA=' 'sha256-pUqNYQNIAmDwFXLkQszAfgmxa6vOvmaxuw/dFTLEU9Y=' 'sha256-NL6WuhU2kx5ZUkBKtFm+XLTujoPf9LXzwtneiwG/GDA=' https://www.google.com https://www.gstatic.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob: https:; media-src 'self' blob: data: https://cdn.islamic.network; connect-src 'self' https://cdn.jsdelivr.net/npm/ https://huggingface.co https://*.hf.co https://*.huggingface.co https://api.open-meteo.com https://api.alquran.cloud https://er4-race.er4-mgr.workers.dev https://firestore.googleapis.com https://firebase.googleapis.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://firebasestorage.googleapis.com https://firebaseinstallations.googleapis.com https://www.googleapis.com https://api.github.com https://release-assets.githubusercontent.com https://0.peerjs.com wss://0.peerjs.com https://glueck-c8621.firebaseapp.com https://www.google.com https://www.gstatic.com https://firebaseappcheck.googleapis.com https://firebasevertexai.googleapis.com https://fonts.googleapis.com https://fonts.gstatic.com https://connectivitycheck.gstatic.com https://1.1.1.1 https://dns.google https://github.com https://gluck-froh-und-n-br5l.vercel.app wss://firestore.googleapis.com; frame-src 'self' https://glueck-c8621.firebaseapp.com https://www.google.com https://geo.dailymotion.com https://www.youtube-nocookie.com; frame-ancestors 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; worker-src 'self' blob:");
    }
    next();
  });

  // Mount API endpoints
  app.use(expressApp);

  // Vite middleware for development or static serving for production
  if (!isProduction) {
    // Dynamic import: vite is a devDependency, and the bundled
    // dist/server.cjs (--packages=external) must start under a
    // production-only install where vite is absent. A static import
    // made `npm start` crash with ERR_MODULE_NOT_FOUND there.
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    // dist/server.cjs is this server's own bundle — never serve it
    // (vercel.json redirects it away for the same reason).
    app.get(['/server.cjs', '/server.cjs.map'], (_req, res) => {
      res.redirect('/');
    });
    app.use(express.static(distPath, {
      setHeaders: (res, filePath) => {
        // Hashed bundle assets are content-addressed: cache forever.
        // Entry points must revalidate so an update is picked up.
        if (/\/assets\/[^/]+\.(?:js|css)$/.test(filePath)) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        } else if (/(?:index\.html|sw\.js|manifest\.webmanifest)$/.test(filePath)) {
          res.setHeader('Cache-Control', 'no-cache');
        }
      },
    }));
    app.get('*', (req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`Server running on http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

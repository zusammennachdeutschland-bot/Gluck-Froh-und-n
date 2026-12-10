import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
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
    if (isProduction) {
      res.setHeader('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'self'; script-src 'self' https://www.google.com https://www.gstatic.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob: https:; media-src 'self' blob: data:; connect-src 'self' https://firestore.googleapis.com https://firebase.googleapis.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://firebasestorage.googleapis.com https://firebaseinstallations.googleapis.com https://www.googleapis.com https://api.github.com https://0.peerjs.com wss://0.peerjs.com https://glueck-c8621.firebaseapp.com https://www.google.com https://www.gstatic.com https://firebaseappcheck.googleapis.com; frame-src 'self' https://www.google.com https://geo.dailymotion.com https://www.youtube-nocookie.com; frame-ancestors 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; worker-src 'self'"
      );
    }
    next();
  });

  // Mount API endpoints
  app.use(expressApp);

  // Vite middleware for development or static serving for production
  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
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

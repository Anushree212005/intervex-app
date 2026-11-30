import express, { Request, Response, NextFunction } from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { apiRouter } from './server/routes.ts';
import { checkDbHealth } from './server/db.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function isAllowedCorsOrigin(origin: string, reqHost?: string): boolean {
  try {
    const parsed = new URL(origin);
    if (reqHost && parsed.host === reqHost) return true;
    if (process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL') {
      const appParsed = new URL(process.env.APP_URL);
      if (parsed.origin === appParsed.origin) return true;
    }
    if (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') {
      return true;
    }
    if (parsed.hostname.endsWith('.run.app') || parsed.hostname === 'aistudio.google.com') {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

async function startServer() {
  const app = express();
  const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;

  // Trust Cloud Run / reverse proxy headers for HTTPS cookie & rate-limit IP detection
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  // Security & CORS middleware
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self)');

    const origin = req.get('origin');
    if (origin && isAllowedCorsOrigin(origin, req.get('host'))) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Origin, X-Requested-With, Content-Type, Accept, Authorization'
      );
    }

    if (req.method === 'OPTIONS') {
      return res.sendStatus(204);
    }
    next();
  });

  // Body parsers
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true, limit: '10mb' }));

  // Health probe verifying DB connectivity
  app.get('/healthz', async (_req: Request, res: Response) => {
    const dbOk = await checkDbHealth();
    if (!dbOk) {
      return res.status(503).json({
        status: 'unhealthy',
        database: 'error',
        timestamp: new Date().toISOString(),
      });
    }
    res.json({
      status: 'healthy',
      database: 'connected',
      timestamp: new Date().toISOString(),
    });
  });

  // Mount API routes
  app.use('/api', apiRouter);

  const isProduction = process.env.NODE_ENV === 'production';

  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  // Centralized error handler — never expose internal stack traces to clients
  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[Intervex Server Error]:', err?.message || err);
    if (res.headersSent) return;
    const statusCode = typeof err?.status === 'number' ? err.status : 500;
    res.status(statusCode).json({
      error: statusCode >= 500 ? 'An internal server error occurred.' : err?.message || 'Request error.',
    });
  });

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Intervex server running on port ${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Intervex server:', err);
  process.exit(1);
});

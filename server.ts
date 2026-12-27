import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { verifyEitaaInitData } from './server/eitaaAuth.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

function getMaxAgeSeconds(): number {
  const parsed = Number(process.env.EITAA_INIT_DATA_MAX_AGE_SEC);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 86_400;
}

async function startServer() {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Strict JSON body limit for authentication endpoint
  app.use('/api', express.json({ limit: '32kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      eitaaAuthConfigured: Boolean(process.env.EITAA_BOT_TOKEN?.trim()),
    });
  });

  app.post('/api/eitaa/auth', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');

    const body = req.body as { initData?: unknown } | undefined;
    const result = verifyEitaaInitData(body?.initData, process.env.EITAA_BOT_TOKEN, {
      maxAgeSeconds: getMaxAgeSeconds(),
    });

    if (!result.isValid) {
      if (result.error === 'missing_bot_token') {
        res.status(503).json({
          ok: false,
          error: result.error,
          message: 'توکن ربات ایتا روی سرور تنظیم نشده است.',
        });
        return;
      }

      const status =
        result.error === 'missing_init_data' || result.error === 'init_data_too_large'
          ? 400
          : 401;

      res.status(status).json({
        ok: false,
        error: result.error,
        message: 'اعتبارسنجی داده‌های ایتا انجام نشد.',
      });
      return;
    }

    res.status(200).json({
      ok: true,
      user: result.user,
      authDate: result.authDate,
    });
  });

  // Handle malformed JSON safely without leaking stack traces
  app.use(
    (
      err: { status?: number; type?: string },
      req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (req.path.startsWith('/api') && (err?.type === 'entity.parse.failed' || err?.status === 400)) {
        res.status(400).json({ ok: false, error: 'invalid_json', message: 'درخواست نامعتبر است.' });
        return;
      }
      next(err);
    }
  );

  // Unknown API route 404
  app.use('/api', (_req, res) => {
    res.status(404).json({ ok: false, error: 'not_found' });
  });

  if (!IS_PRODUCTION) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get(/.*/, (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`KamHajmKon server listening on http://${HOST}:${PORT} (${IS_PRODUCTION ? 'prod' : 'dev'})`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

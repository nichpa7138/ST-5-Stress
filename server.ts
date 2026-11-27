import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { getRealtimeSheetsPayload } from './api/sheets/data.ts';
import {
  forwardWriteToAppsScript,
  getConfiguredAppsScriptUrl,
} from './api/sheets/write.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

async function startServer() {
  const app = express();
  app.use(express.json());

  app.get('/api/sheets/data', async (_req, res) => {
    try {
      const payload = await getRealtimeSheetsPayload();
      res.setHeader('Cache-Control', 'no-store');
      res.json(payload);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'ไม่สามารถดึงข้อมูลจาก Google Sheets ได้';
      res.status(502).json({ error: message });
    }
  });

  app.get('/api/sheets/write', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      appsScriptConfigured: Boolean(getConfiguredAppsScriptUrl()),
    });
  });

  app.post('/api/sheets/write', async (req, res) => {
    try {
      const result = await forwardWriteToAppsScript(req.body ?? {});
      res.setHeader('Cache-Control', 'no-store');
      res.status(result.status).json(result.payload);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'ไม่สามารถส่งข้อมูลไปยัง Google Apps Script ได้';
      res.status(502).json({ error: 'PROXY_ERROR', message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();

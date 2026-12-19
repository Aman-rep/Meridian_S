import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import {
  getLiveQuote,
  getMarketData,
  getProviderStatus,
  getScannerData,
  parsePreset,
  parseTimeframe,
} from './server/marketData';
import { getMarketCatalysts } from './server/catalysts';
import {
  getBridgeOrderStatus,
  getExnessStatus,
  handleBridgeAck,
  handleBridgeSync,
  placeExnessOrder,
  verifyBridgeSecret,
} from './server/broker';
import { MERIDIAN_BRIDGE_MQ5 } from './server/mt5EaTemplate';
import {
  getAutoTraderStatus,
  runAutoTraderCycle,
  updateAutoTraderConfig,
} from './server/autoTrader';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '16kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/market/providers', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(getProviderStatus());
  });

  app.get('/api/market/quote', async (req, res) => {
    try {
      const symbol = typeof req.query.symbol === 'string' ? req.query.symbol : 'BTC-USD';
      const quote = await getLiveQuote(symbol);
      res.setHeader('Cache-Control', 'no-store');
      res.json(quote);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to fetch live quote.';
      const status = message.toLowerCase().includes('invalid ticker') ? 400 : 502;
      res.status(status).json({ error: message });
    }
  });

  app.get('/api/market/ohlcv', async (req, res) => {
    try {
      const symbol = typeof req.query.symbol === 'string' ? req.query.symbol : 'BTC-USD';
      const timeframe = parseTimeframe(req.query.timeframe);
      const preset = parsePreset(req.query.preset);
      const refresh = req.query.refresh === '1';

      const data = await getMarketData(symbol, timeframe, preset, refresh);
      res.setHeader('Cache-Control', 'no-store');
      res.json(data);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to fetch market data.';
      const status = message.toLowerCase().includes('invalid ticker') ? 400 : 502;
      res.status(status).json({ error: message });
    }
  });

  app.get('/api/market/scanner', async (req, res) => {
    try {
      const timeframe = parseTimeframe(req.query.timeframe);
      const preset = parsePreset(req.query.preset);
      const refresh = req.query.refresh === '1';

      const data = await getScannerData(timeframe, preset, refresh);
      res.setHeader('Cache-Control', 'no-store');
      res.json(data);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to scan markets.';
      res.status(502).json({ error: message });
    }
  });

  app.get('/api/market/catalysts', async (req, res) => {
    try {
      const symbol = typeof req.query.symbol === 'string' ? req.query.symbol : 'BTC-USD';
      const refresh = req.query.refresh === '1';
      const data = await getMarketCatalysts(symbol, refresh);
      res.setHeader('Cache-Control', 'no-store');
      res.json(data);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to fetch market catalysts.';
      const status = message.toLowerCase().includes('invalid ticker') ? 400 : 502;
      res.status(status).json({ error: message });
    }
  });

  app.get('/api/broker/exness/status', async (_req, res) => {
    try {
      const status = await getExnessStatus();
      res.setHeader('Cache-Control', 'no-store');
      res.json(status);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to read Exness broker status.';
      res.status(502).json({ error: message });
    }
  });

  const verifySameOrigin = (req: express.Request, res: express.Response): boolean => {
    const origin = req.headers.origin;
    if (typeof origin !== 'string' || !origin.trim()) return true;
    const forwardedHost =
      typeof req.headers['x-forwarded-host'] === 'string'
        ? req.headers['x-forwarded-host'].split(',')[0].trim()
        : '';
    const host = forwardedHost || (typeof req.headers.host === 'string' ? req.headers.host : '');
    try {
      const originHost = new URL(origin).host;
      if (host && originHost !== host) {
        res.status(403).json({
          ok: false,
          orderId: null,
          stringCode: 'ORIGIN_MISMATCH',
          message: 'Cross-origin requests are not permitted.',
        });
        return false;
      }
      return true;
    } catch {
      res.status(403).json({
        ok: false,
        orderId: null,
        stringCode: 'INVALID_ORIGIN',
        message: 'Invalid request origin.',
      });
      return false;
    }
  };

  app.post('/api/broker/exness/order', async (req, res) => {
    if (!verifySameOrigin(req, res)) return;

    const { status, result } = await placeExnessOrder(req.body);
    res.setHeader('Cache-Control', 'no-store');
    res.status(status).json(result);
  });

  app.get('/api/broker/exness/autotrader', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(getAutoTraderStatus());
  });

  app.post('/api/broker/exness/autotrader', async (req, res) => {
    if (!verifySameOrigin(req, res)) return;
    const { status, data } = await updateAutoTraderConfig(req.body);
    res.setHeader('Cache-Control', 'no-store');
    res.status(status).json(data);
  });

  app.post('/api/broker/exness/autotrader/scan', async (req, res) => {
    if (!verifySameOrigin(req, res)) return;
    const data = await runAutoTraderCycle(true);
    res.setHeader('Cache-Control', 'no-store');
    res.json(data);
  });

  app.get('/api/broker/exness/order/:id', (req, res) => {
    const order = getBridgeOrderStatus(req.params.id);
    res.setHeader('Cache-Control', 'no-store');
    if (!order) {
      res.status(404).json({ ok: false, error: 'Order not found.' });
      return;
    }
    res.json(order);
  });

  app.get('/api/broker/mt5/ea', (_req, res) => {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="MeridianBridge.mq5"');
    res.setHeader('Cache-Control', 'no-store');
    res.send(MERIDIAN_BRIDGE_MQ5);
  });

  const extractBridgeSecret = (req: express.Request): string | undefined => {
    const header = req.headers['x-bridge-secret'];
    if (typeof header === 'string' && header.trim()) return header.trim();
    const auth = req.headers.authorization;
    if (typeof auth === 'string' && auth.toLowerCase().startsWith('bearer ')) {
      return auth.slice(7).trim();
    }
    return undefined;
  };

  app.post('/api/broker/mt5/sync', (req, res) => {
    const auth = verifyBridgeSecret(extractBridgeSecret(req));
    res.setHeader('Cache-Control', 'no-store');
    if (!auth.configured) {
      res.status(503).json({
        ok: false,
        error: 'MT5_BRIDGE_SECRET is not configured yet in Settings → Secrets.',
      });
      return;
    }
    if (!auth.valid) {
      res.status(401).json({ ok: false, error: 'Invalid bridge secret.' });
      return;
    }
    const { status, body } = handleBridgeSync(req.body);
    res.status(status).json(body);
  });

  app.post('/api/broker/mt5/ack', (req, res) => {
    const auth = verifyBridgeSecret(extractBridgeSecret(req));
    res.setHeader('Cache-Control', 'no-store');
    if (!auth.configured) {
      res.status(503).json({
        ok: false,
        error: 'MT5_BRIDGE_SECRET is not configured yet in Settings → Secrets.',
      });
      return;
    }
    if (!auth.valid) {
      res.status(401).json({ ok: false, error: 'Invalid bridge secret.' });
      return;
    }
    const { status, body } = handleBridgeAck(req.body);
    res.status(status).json(body);
  });


  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, '../dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Meridian Signal listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});

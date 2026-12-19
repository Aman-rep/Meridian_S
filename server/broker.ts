import crypto from 'crypto';
import {
  isAllowedMetaApiRegion,
  isValidMetaApiAccountId,
  maskAccountId,
  validateBridgeAckPayload,
  validateBridgeSyncPayload,
  validateOrderRequest,
} from '../src/lib/broker';
import type {
  BrokerAccountInfo,
  BrokerOrderResult,
  BrokerPosition,
  BrokerStatusResponse,
} from '../src/lib/types';

const MT5_BRIDGE_LABEL = 'Exness MT5 (Free EA Bridge)';
const METAAPI_LABEL = 'Exness (MT5 via MetaApi)';
const PROVISIONING_BASE = 'https://mt-provisioning-api-v1.agiliumtrade.ai';
const FETCH_TIMEOUT_MS = 10_000;
const HEARTBEAT_TTL_MS = 45_000;
const ORDER_EXPIRY_MS = 60_000;
const ORDER_WAIT_MS = 6_000;

interface QueuedBridgeOrder {
  id: string;
  symbol: string;
  side: 'BUY' | 'SELL';
  volume: number;
  stopLoss: number | null;
  takeProfit: number | null;
  status: 'QUEUED' | 'SENT' | 'EXECUTED' | 'REJECTED' | 'EXPIRED';
  ticket: string | null;
  stringCode: string | null;
  message: string;
  createdAt: number;
  createdAtIso: string;
  sentAt: number | null;
  resolvedAt: number | null;
}

interface BridgeRuntimeState {
  account: BrokerAccountInfo | null;
  positions: BrokerPosition[];
  lastHeartbeatAt: number | null;
  orders: QueuedBridgeOrder[];
}

const bridgeState: BridgeRuntimeState = {
  account: null,
  positions: [],
  lastHeartbeatAt: null,
  orders: [],
};

interface CachedRegion {
  accountId: string;
  region: string;
  expiresAt: number;
}

let cachedRegion: CachedRegion | null = null;

function readBridgeSecret(): string {
  return (process.env.MT5_BRIDGE_SECRET ?? '').trim();
}

function readMetaApiConfig(): {
  token: string;
  accountId: string;
  regionOverride: string;
} {
  return {
    token: (process.env.METAAPI_TOKEN ?? '').trim(),
    accountId: (process.env.METAAPI_ACCOUNT_ID ?? '').trim(),
    regionOverride: (process.env.METAAPI_REGION ?? '').trim().toLowerCase(),
  };
}

/**
 * Constant-time secret verification against MT5_BRIDGE_SECRET.
 */
export function verifyBridgeSecret(provided: string | undefined): {
  configured: boolean;
  valid: boolean;
} {
  const expected = readBridgeSecret();
  if (!expected) {
    return { configured: false, valid: false };
  }
  const candidate = (provided ?? '').trim();
  if (!candidate) {
    return { configured: true, valid: false };
  }
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(candidate, 'utf8');
  if (a.length !== b.length) {
    return { configured: true, valid: false };
  }
  return { configured: true, valid: crypto.timingSafeEqual(a, b) };
}

function pruneOrders(now: number): void {
  for (const order of bridgeState.orders) {
    if (
      (order.status === 'QUEUED' || order.status === 'SENT') &&
      now - order.createdAt > ORDER_EXPIRY_MS
    ) {
      order.status = 'EXPIRED';
      order.stringCode = 'EXPIRED';
      order.message = 'Order expired before your Exness MT5 terminal acknowledged it.';
      order.resolvedAt = now;
    }
  }
  if (bridgeState.orders.length > 25) {
    bridgeState.orders = bridgeState.orders.slice(-25);
  }
}

function toOrderResult(order: QueuedBridgeOrder): BrokerOrderResult {
  return {
    ok: order.status === 'EXECUTED' || order.status === 'QUEUED' || order.status === 'SENT',
    orderId: order.id,
    stringCode: order.stringCode,
    message: order.message,
    symbol: order.symbol,
    side: order.side,
    volume: order.volume,
    status: order.status,
    ticket: order.ticket,
    createdAt: order.createdAtIso,
  };
}

export function getBridgeOrderStatus(orderId: string): BrokerOrderResult | null {
  pruneOrders(Date.now());
  const found = bridgeState.orders.find((o) => o.id === orderId);
  return found ? toOrderResult(found) : null;
}

export function handleBridgeSync(rawBody: unknown): {
  status: number;
  body: Record<string, unknown>;
} {
  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  pruneOrders(now);

  const parsed = validateBridgeSyncPayload(rawBody, nowIso);
  if (!parsed.ok) {
    return { status: 400, body: { ok: false, error: parsed.error } };
  }

  bridgeState.account = parsed.data.account;
  bridgeState.positions = parsed.data.positions;
  bridgeState.lastHeartbeatAt = now;

  // Dispatch queued orders once (mark SENT immediately to prevent duplicate execution)
  const ordersToSend = bridgeState.orders
    .filter((o) => o.status === 'QUEUED')
    .map((o) => {
      o.status = 'SENT';
      o.sentAt = now;
      o.stringCode = 'SENT_TO_MT5';
      o.message = 'Sent to your Exness MT5 terminal — awaiting confirmation…';
      return {
        id: o.id,
        symbol: o.symbol,
        side: o.side,
        volume: o.volume,
        stopLoss: o.stopLoss,
        takeProfit: o.takeProfit,
      };
    });

  return {
    status: 200,
    body: {
      ok: true,
      serverTime: nowIso,
      orders: ordersToSend,
    },
  };
}

export function handleBridgeAck(rawBody: unknown): {
  status: number;
  body: Record<string, unknown>;
} {
  const now = Date.now();
  pruneOrders(now);

  const parsed = validateBridgeAckPayload(rawBody);
  if (!parsed.ok) {
    return { status: 400, body: { ok: false, error: parsed.error } };
  }

  const target = bridgeState.orders.find((o) => o.id === parsed.data.orderId);
  if (!target) {
    return { status: 404, body: { ok: false, error: 'Order ID not found.' } };
  }

  target.status = parsed.data.ok ? 'EXECUTED' : 'REJECTED';
  target.ticket = parsed.data.ticket;
  target.stringCode = parsed.data.retcode !== null ? `RETCODE_${parsed.data.retcode}` : parsed.data.ok ? 'EXECUTED' : 'REJECTED';
  target.message = parsed.data.message;
  target.resolvedAt = now;

  return { status: 200, body: { ok: true } };
}

function getBridgeStatusSnapshot(): BrokerStatusResponse {
  const now = Date.now();
  const fetchedAt = new Date(now).toISOString();
  pruneOrders(now);

  const lastHb = bridgeState.lastHeartbeatAt;
  const isFresh = lastHb !== null && now - lastHb <= HEARTBEAT_TTL_MS;
  const maskedLogin =
    bridgeState.account?.login !== null && bridgeState.account?.login !== undefined
      ? maskAccountId(String(bridgeState.account.login))
      : null;

  const recentOrders = [...bridgeState.orders]
    .slice(-5)
    .reverse()
    .map(toOrderResult);

  const pendingOrdersCount = bridgeState.orders.filter(
    (o) => o.status === 'QUEUED' || o.status === 'SENT',
  ).length;

  if (isFresh && bridgeState.account) {
    return {
      configured: true,
      connected: true,
      mode: 'mt5-bridge',
      broker: MT5_BRIDGE_LABEL,
      region: 'Direct MT5',
      accountIdMasked: maskedLogin,
      state: 'CONNECTED',
      fetchedAt,
      lastHeartbeatAt: new Date(lastHb).toISOString(),
      pendingOrdersCount,
      account: bridgeState.account,
      positions: bridgeState.positions,
      recentOrders,
    };
  }

  if (lastHb !== null) {
    return {
      configured: true,
      connected: false,
      mode: 'mt5-bridge',
      broker: MT5_BRIDGE_LABEL,
      region: 'Direct MT5',
      accountIdMasked: maskedLogin,
      state: 'DISCONNECTED',
      fetchedAt,
      lastHeartbeatAt: new Date(lastHb).toISOString(),
      pendingOrdersCount,
      account: bridgeState.account,
      positions: bridgeState.positions,
      recentOrders,
      error:
        'Your MT5 terminal stopped syncing (>45s ago). Keep Exness MT5 open with MeridianBridge attached and Algo Trading on.',
    };
  }

  return {
    configured: true,
    connected: false,
    mode: 'mt5-bridge',
    broker: MT5_BRIDGE_LABEL,
    region: 'Direct MT5',
    accountIdMasked: null,
    state: 'WAITING_EA',
    fetchedAt,
    lastHeartbeatAt: null,
    pendingOrdersCount: 0,
    account: null,
    positions: [],
    recentOrders: [],
    error:
      'Bridge secret is set! Now attach MeridianBridge.mq5 to any chart in your Exness MT5 desktop app to start live syncing.',
  };
}

function sanitizeUpstreamMessage(status: number, fallback: string): string {
  if (status === 401 || status === 403) {
    return 'MetaApi authentication failed. Verify METAAPI_TOKEN in Settings → Secrets.';
  }
  if (status === 404) {
    return 'MetaApi account not found. Verify METAAPI_ACCOUNT_ID and METAAPI_REGION.';
  }
  if (status === 429) {
    return 'MetaApi rate limit reached. Wait a moment and try again.';
  }
  return fallback;
}

async function resolveAccountRegion(
  token: string,
  accountId: string,
  regionOverride: string,
): Promise<{ region: string; connectionStatus?: string }> {
  if (regionOverride) {
    if (!isAllowedMetaApiRegion(regionOverride)) {
      throw new Error(
        'METAAPI_REGION must be a valid MetaApi region (e.g. new-york, london, singapore, vint-hill).',
      );
    }
    return { region: regionOverride };
  }

  if (
    cachedRegion &&
    cachedRegion.accountId === accountId &&
    Date.now() < cachedRegion.expiresAt
  ) {
    return { region: cachedRegion.region };
  }

  const url = `${PROVISIONING_BASE}/users/current/accounts/${encodeURIComponent(accountId)}`;
  const res = await fetch(url, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      'auth-token': token,
    },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });

  if (!res.ok) {
    throw new Error(
      sanitizeUpstreamMessage(
        res.status,
        `Could not resolve MetaApi region (HTTP ${res.status}).`,
      ),
    );
  }

  const data = (await res.json()) as {
    region?: unknown;
    connectionStatus?: unknown;
  };

  const region = typeof data.region === 'string' ? data.region.trim().toLowerCase() : '';
  if (!isAllowedMetaApiRegion(region)) {
    throw new Error(
      'MetaApi returned an unsupported region. Set METAAPI_REGION explicitly in Settings → Secrets.',
    );
  }

  cachedRegion = {
    accountId,
    region,
    expiresAt: Date.now() + 10 * 60_000,
  };

  const connectionStatus =
    typeof data.connectionStatus === 'string' ? data.connectionStatus : undefined;
  return { region, connectionStatus };
}

function buildClientBase(region: string): string {
  if (!isAllowedMetaApiRegion(region)) {
    throw new Error('Invalid MetaApi region.');
  }
  return `https://mt-client-api-v1.${region}.agiliumtrade.ai`;
}

function parseFinite(value: unknown, fallback = 0): number {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function parseNullableFinite(value: unknown): number | null {
  if (value === undefined || value === null || value === '') return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

export async function getExnessStatus(): Promise<BrokerStatusResponse> {
  const fetchedAt = new Date().toISOString();

  // Priority 1: 100% Free Local MT5 EA Bridge
  if (readBridgeSecret()) {
    return getBridgeStatusSnapshot();
  }

  // Priority 2: Optional MetaApi Cloud fallback
  const { token, accountId, regionOverride } = readMetaApiConfig();
  if (!token || !accountId) {
    return {
      configured: false,
      connected: false,
      mode: 'none',
      broker: MT5_BRIDGE_LABEL,
      region: null,
      accountIdMasked: null,
      state: 'UNCONFIGURED',
      fetchedAt,
      account: null,
      positions: [],
    };
  }

  if (!isValidMetaApiAccountId(accountId)) {
    return {
      configured: true,
      connected: false,
      mode: 'metaapi',
      broker: METAAPI_LABEL,
      region: null,
      accountIdMasked: maskAccountId(accountId),
      state: 'ERROR',
      fetchedAt,
      account: null,
      positions: [],
      error: 'METAAPI_ACCOUNT_ID format is invalid. Copy the UUID shown inside MetaApi.',
    };
  }

  try {
    const { region } = await resolveAccountRegion(token, accountId, regionOverride);
    const clientBase = buildClientBase(region);
    const encodedId = encodeURIComponent(accountId);
    const headers = {
      Accept: 'application/json',
      'auth-token': token,
    };

    const [infoRes, posRes] = await Promise.all([
      fetch(`${clientBase}/users/current/accounts/${encodedId}/account-information`, {
        method: 'GET',
        headers,
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      }),
      fetch(`${clientBase}/users/current/accounts/${encodedId}/positions`, {
        method: 'GET',
        headers,
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      }),
    ]);

    if (!infoRes.ok) {
      return {
        configured: true,
        connected: false,
        mode: 'metaapi',
        broker: METAAPI_LABEL,
        region,
        accountIdMasked: maskAccountId(accountId),
        state: 'DISCONNECTED',
        fetchedAt,
        account: null,
        positions: [],
        error: sanitizeUpstreamMessage(
          infoRes.status,
          `Exness MT5 account is not reachable yet (HTTP ${infoRes.status}).`,
        ),
      };
    }

    const rawInfo = (await infoRes.json()) as Record<string, unknown>;
    const account: BrokerAccountInfo = {
      login: parseNullableFinite(rawInfo.login),
      name: typeof rawInfo.name === 'string' ? rawInfo.name : 'Exness MT5 Account',
      server: typeof rawInfo.server === 'string' ? rawInfo.server : 'Exness-MT5',
      platform: typeof rawInfo.platform === 'string' ? rawInfo.platform.toUpperCase() : 'MT5',
      currency: typeof rawInfo.currency === 'string' ? rawInfo.currency : 'USD',
      balance: parseFinite(rawInfo.balance, 0),
      equity: parseFinite(rawInfo.equity, 0),
      margin: parseFinite(rawInfo.margin, 0),
      freeMargin: parseFinite(rawInfo.freeMargin, 0),
      marginLevel: parseNullableFinite(rawInfo.marginLevel),
      leverage: parseNullableFinite(rawInfo.leverage),
      tradeAllowed: Boolean(rawInfo.tradeAllowed ?? true),
    };

    let positions: BrokerPosition[] = [];
    if (posRes.ok) {
      const rawPositions = await posRes.json();
      if (Array.isArray(rawPositions)) {
        positions = rawPositions
          .slice(0, 50)
          .map((item): BrokerPosition | null => {
            if (!item || typeof item !== 'object') return null;
            const p = item as Record<string, unknown>;
            const rawType = typeof p.type === 'string' ? p.type.toUpperCase() : '';
            const type: 'BUY' | 'SELL' = rawType.includes('SELL') ? 'SELL' : 'BUY';
            return {
              id: String(p.id ?? ''),
              symbol: typeof p.symbol === 'string' ? p.symbol : '',
              type,
              volume: parseFinite(p.volume, 0),
              openPrice: parseFinite(p.openPrice, 0),
              currentPrice: parseFinite(p.currentPrice, 0),
              stopLoss: parseNullableFinite(p.stopLoss),
              takeProfit: parseNullableFinite(p.takeProfit),
              profit: parseFinite(p.profit, 0),
              openTime: typeof p.time === 'string' ? p.time : fetchedAt,
            };
          })
          .filter((p): p is BrokerPosition => p !== null && Boolean(p.id));
      }
    }

    return {
      configured: true,
      connected: true,
      mode: 'metaapi',
      broker: METAAPI_LABEL,
      region,
      accountIdMasked: maskAccountId(accountId),
      state: 'CONNECTED',
      fetchedAt,
      account,
      positions,
    };
  } catch (err) {
    return {
      configured: true,
      connected: false,
      mode: 'metaapi',
      broker: METAAPI_LABEL,
      region: regionOverride && isAllowedMetaApiRegion(regionOverride) ? regionOverride : null,
      accountIdMasked: maskAccountId(accountId),
      state: 'ERROR',
      fetchedAt,
      account: null,
      positions: [],
      error: err instanceof Error ? err.message : 'Unable to reach MetaApi Cloud.',
    };
  }
}

async function waitForBridgeOrderAck(orderId: string, timeoutMs: number): Promise<QueuedBridgeOrder | null> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const order = bridgeState.orders.find((o) => o.id === orderId);
    if (!order) return null;
    if (order.status === 'EXECUTED' || order.status === 'REJECTED' || order.status === 'EXPIRED') {
      return order;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return bridgeState.orders.find((o) => o.id === orderId) ?? null;
}

export async function placeExnessOrder(
  rawBody: unknown,
): Promise<{ status: number; result: BrokerOrderResult }> {
  const validation = validateOrderRequest(rawBody);
  if (!validation.ok || !validation.normalized) {
    return {
      status: 400,
      result: {
        ok: false,
        orderId: null,
        stringCode: 'VALIDATION_ERROR',
        message: validation.error || 'Invalid order parameters.',
      },
    };
  }

  const order = validation.normalized;

  // Priority 1: Free Local MT5 EA Bridge
  if (readBridgeSecret()) {
    const now = Date.now();
    const isFresh =
      bridgeState.lastHeartbeatAt !== null && now - bridgeState.lastHeartbeatAt <= HEARTBEAT_TTL_MS;

    if (!isFresh) {
      return {
        status: 503,
        result: {
          ok: false,
          orderId: null,
          stringCode: 'BRIDGE_OFFLINE',
          message:
            'Your Exness MT5 terminal is not currently connected. Open MT5 with MeridianBridge attached and wait for it to show Connected.',
        },
      };
    }

    const queued: QueuedBridgeOrder = {
      id: `mt5_${crypto.randomBytes(6).toString('hex')}`,
      symbol: order.symbol,
      side: order.side,
      volume: order.volume,
      stopLoss: order.stopLoss ?? null,
      takeProfit: order.takeProfit ?? null,
      status: 'QUEUED',
      ticket: null,
      stringCode: 'QUEUED_FOR_MT5',
      message: 'Queued for your Exness MT5 terminal (executes on next ~3s sync)…',
      createdAt: now,
      createdAtIso: new Date(now).toISOString(),
      sentAt: null,
      resolvedAt: null,
    };

    bridgeState.orders.push(queued);
    pruneOrders(now);

    const settled = await waitForBridgeOrderAck(queued.id, ORDER_WAIT_MS);
    const finalOrder = settled ?? queued;
    if (finalOrder.status === 'REJECTED' || finalOrder.status === 'EXPIRED') {
      return { status: 422, result: toOrderResult(finalOrder) };
    }
    if (finalOrder.status === 'EXECUTED') {
      return { status: 200, result: toOrderResult(finalOrder) };
    }
    return { status: 202, result: toOrderResult(finalOrder) };
  }

  // Priority 2: MetaApi Cloud fallback
  const { token, accountId, regionOverride } = readMetaApiConfig();
  if (!token || !accountId) {
    return {
      status: 503,
      result: {
        ok: false,
        orderId: null,
        stringCode: 'UNCONFIGURED',
        message:
          'Exness MT5 bridge is not set up yet. Add MT5_BRIDGE_SECRET in Settings → Secrets and attach MeridianBridge.mq5 inside Exness MT5.',
      },
    };
  }

  if (!isValidMetaApiAccountId(accountId)) {
    return {
      status: 400,
      result: {
        ok: false,
        orderId: null,
        stringCode: 'INVALID_ACCOUNT_ID',
        message: 'METAAPI_ACCOUNT_ID format is invalid.',
      },
    };
  }

  try {
    const { region } = await resolveAccountRegion(token, accountId, regionOverride);
    const clientBase = buildClientBase(region);
    const payload: Record<string, unknown> = {
      actionType: order.side === 'BUY' ? 'ORDER_TYPE_BUY' : 'ORDER_TYPE_SELL',
      symbol: order.symbol,
      volume: order.volume,
    };
    if (order.stopLoss !== null && order.stopLoss !== undefined) {
      payload.stopLoss = order.stopLoss;
    }
    if (order.takeProfit !== null && order.takeProfit !== undefined) {
      payload.takeProfit = order.takeProfit;
    }

    const res = await fetch(
      `${clientBase}/users/current/accounts/${encodeURIComponent(accountId)}/trade`,
      {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          'auth-token': token,
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(15_000),
      },
    );

    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      const upstreamMsg =
        typeof data.message === 'string' && data.message.length < 200
          ? data.message
          : sanitizeUpstreamMessage(res.status, `Broker rejected order (HTTP ${res.status}).`);
      return {
        status: 502,
        result: {
          ok: false,
          orderId: null,
          stringCode: typeof data.stringCode === 'string' ? data.stringCode : null,
          message: upstreamMsg,
          symbol: order.symbol,
          side: order.side,
          volume: order.volume,
        },
      };
    }

    const stringCode = typeof data.stringCode === 'string' ? data.stringCode : null;
    const numericCode = parseNullableFinite(data.numericCode);
    const orderId =
      data.orderId !== undefined && data.orderId !== null ? String(data.orderId) : null;
    const executed =
      numericCode === 10009 ||
      stringCode === 'TRADE_RETCODE_DONE' ||
      stringCode === 'TRADE_RETCODE_PLACED';

    return {
      status: executed ? 200 : 422,
      result: {
        ok: executed,
        orderId,
        stringCode,
        status: executed ? 'EXECUTED' : 'REJECTED',
        ticket: orderId,
        message:
          typeof data.message === 'string' && data.message.trim()
            ? data.message
            : executed
              ? `Order executed on Exness (${order.side} ${order.volume} ${order.symbol}).`
              : `Order returned status ${stringCode ?? 'UNKNOWN'}.`,
        symbol: order.symbol,
        side: order.side,
        volume: order.volume,
      },
    };
  } catch (err) {
    return {
      status: 502,
      result: {
        ok: false,
        orderId: null,
        stringCode: 'NETWORK_ERROR',
        message:
          err instanceof Error ? err.message : 'Unable to send order to MetaApi Cloud.',
        symbol: order.symbol,
        side: order.side,
        volume: order.volume,
      },
    };
  }
}

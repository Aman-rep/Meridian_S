import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampLotSize,
  isAllowedMetaApiRegion,
  isValidMetaApiAccountId,
  mapToExnessSymbol,
  maskAccountId,
  validateBridgeAckPayload,
  validateBridgeSyncPayload,
  validateOrderRequest,
} from './broker';

test('mapToExnessSymbol maps crypto, FX, metals, and equities cleanly', () => {
  assert.equal(mapToExnessSymbol('BTC-USD'), 'BTCUSD');
  assert.equal(mapToExnessSymbol('eth-usd'), 'ETHUSD');
  assert.equal(mapToExnessSymbol('EURUSD=X'), 'EURUSD');
  assert.equal(mapToExnessSymbol('GC=F'), 'XAUUSD');
  assert.equal(mapToExnessSymbol('GOLD'), 'XAUUSD');
  assert.equal(mapToExnessSymbol('NVDA'), 'NVDA');
  assert.equal(mapToExnessSymbol('DOGE-USD'), 'DOGEUSD');
});

test('isAllowedMetaApiRegion strictly allowlists known regions to block SSRF', () => {
  assert.equal(isAllowedMetaApiRegion('new-york'), true);
  assert.equal(isAllowedMetaApiRegion('london'), true);
  assert.equal(isAllowedMetaApiRegion('singapore-b'), true);
  assert.equal(isAllowedMetaApiRegion('127.0.0.1'), false);
  assert.equal(isAllowedMetaApiRegion('new-york.evil.com'), false);
  assert.equal(isAllowedMetaApiRegion('http://169.254.169.254'), false);
});

test('isValidMetaApiAccountId accepts UUID-like IDs and rejects traversal/host chars', () => {
  assert.equal(isValidMetaApiAccountId('f4b2a9d1-3c4e-4b11-9d2a-112233445566'), true);
  assert.equal(isValidMetaApiAccountId('../admin'), false);
  assert.equal(isValidMetaApiAccountId('abc'), false);
  assert.equal(isValidMetaApiAccountId('id?foo=bar'), false);
});

test('maskAccountId never exposes full account IDs', () => {
  assert.equal(maskAccountId('f4b2a9d1-3c4e-4b11-9d2a-112233445566'), 'f4b2…5566');
  assert.equal(maskAccountId('123456'), '12••••');
  assert.equal(maskAccountId(''), null);
});

test('validateOrderRequest enforces confirmation, bounds, and SL/TP geometry', () => {
  const validBuy = validateOrderRequest({
    symbol: 'BTCUSD',
    side: 'BUY',
    volume: 0.05,
    stopLoss: 64000,
    takeProfit: 68000,
    confirmed: true,
  });
  assert.equal(validBuy.ok, true);
  assert.equal(validBuy.normalized?.side, 'BUY');
  assert.equal(validBuy.normalized?.volume, 0.05);

  const missingConfirm = validateOrderRequest({
    symbol: 'BTCUSD',
    side: 'BUY',
    volume: 0.05,
    confirmed: false,
  });
  assert.equal(missingConfirm.ok, false);

  const badBuyGeometry = validateOrderRequest({
    symbol: 'BTCUSD',
    side: 'BUY',
    volume: 0.1,
    stopLoss: 70000,
    takeProfit: 65000,
    confirmed: true,
  });
  assert.equal(badBuyGeometry.ok, false);

  const badSellGeometry = validateOrderRequest({
    symbol: 'EURUSD',
    side: 'SELL',
    volume: 0.1,
    stopLoss: 1.05,
    takeProfit: 1.1,
    confirmed: true,
  });
  assert.equal(badSellGeometry.ok, false);

  const oversized = validateOrderRequest({
    symbol: 'XAUUSD',
    side: 'BUY',
    volume: 100,
    confirmed: true,
  });
  assert.equal(oversized.ok, false);

  const badSymbol = validateOrderRequest({
    symbol: 'BTC;DROP',
    side: 'BUY',
    volume: 0.1,
    confirmed: true,
  });
  assert.equal(badSymbol.ok, false);

  assert.equal(clampLotSize(0), 0.01);
  assert.equal(clampLotSize(99), 50);
  assert.equal(clampLotSize(0.126), 0.13);
});

test('validateBridgeSyncPayload normalizes valid MT5 snapshot and rejects malformed input', () => {
  const valid = validateBridgeSyncPayload(
    {
      account: {
        login: 492040969,
        name: 'Demo Trader\u0007',
        server: 'Exness-MT5Trial9',
        currency: 'usd',
        balance: 10000.5,
        equity: 10025.25,
        margin: 120,
        freeMargin: 9905.25,
        marginLevel: 8354.3,
        leverage: 2000,
        tradeAllowed: true,
      },
      positions: [
        {
          id: '123456',
          symbol: 'btcusdm',
          type: 'POSITION_TYPE_BUY',
          volume: 0.02,
          openPrice: 67000,
          currentPrice: 67500,
          stopLoss: 66000,
          takeProfit: 70000,
          profit: 10,
          openTime: '2026-12-19T10:00:00Z',
        },
      ],
    },
    '2026-12-19T10:05:00Z',
  );
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.data.account.name, 'Demo Trader');
    assert.equal(valid.data.account.currency, 'USD');
    assert.equal(valid.data.positions.length, 1);
    assert.equal(valid.data.positions[0].symbol, 'BTCUSDM');
    assert.equal(valid.data.positions[0].type, 'BUY');
  }

  assert.equal(validateBridgeSyncPayload({}, '2026-12-19T10:05:00Z').ok, false);
  assert.equal(
    validateBridgeSyncPayload({ account: { balance: 'NaN', equity: 100 } }, '2026-12-19T10:05:00Z').ok,
    false,
  );
});

test('validateBridgeAckPayload validates order acks safely', () => {
  const okAck = validateBridgeAckPayload({
    orderId: 'ord-123',
    ok: true,
    ticket: 998877,
    retcode: 10009,
    message: 'Done',
  });
  assert.equal(okAck.ok, true);
  if (okAck.ok) {
    assert.equal(okAck.data.ticket, '998877');
    assert.equal(okAck.data.retcode, 10009);
  }
  assert.equal(validateBridgeAckPayload({ ok: true }).ok, false);
});

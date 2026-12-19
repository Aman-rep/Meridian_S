import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeHeadlineSentiment,
  computeCatalystAlignment,
  computeMacroRegime,
  decodeHtmlEntities,
  sanitizeExternalUrl,
  stripPublisherSuffix,
} from './catalysts';
import { MacroDriver } from './types';

test('analyzeHeadlineSentiment classifies bullish, bearish, negated, and macro headlines accurately', () => {
  const bull = analyzeHeadlineSentiment('Bitcoin surges to record high after ETF approval');
  assert.equal(bull.sentiment, 'BULLISH');
  assert.ok(bull.score >= 40);
  assert.equal(bull.impact, 'HIGH');

  const bear = analyzeHeadlineSentiment('Federal Reserve raises rates again as inflation persists');
  assert.equal(bear.sentiment, 'BEARISH');
  assert.ok(bear.score <= -40);
  assert.equal(bear.impact, 'HIGH');
  assert.equal(bear.category, 'Macro & Fed');

  const neutral = analyzeHeadlineSentiment('Morning market roundup for December 19');
  assert.equal(neutral.sentiment, 'NEUTRAL');

  const negated = analyzeHeadlineSentiment('Stock fails to rally after muted volume session');
  assert.ok(negated.score <= 0, `expected negated rally to score <= 0, got ${negated.score}`);
});

test('decodeHtmlEntities and stripPublisherSuffix clean Google News titles safely', () => {
  const cleaned = stripPublisherSuffix(
    decodeHtmlEntities('Fed signals &amp; rates: What&#39;s next? - CNBC'),
    'CNBC',
  );
  assert.equal(cleaned, "Fed signals & rates: What's next?");
});

test('sanitizeExternalUrl permits http(s) and rejects unsafe schemes', () => {
  assert.equal(sanitizeExternalUrl('https://example.com/article?a=1'), 'https://example.com/article?a=1');
  assert.equal(sanitizeExternalUrl('javascript:alert(1)'), '');
  assert.equal(sanitizeExternalUrl('data:text/html,hi'), '');
});

test('computeMacroRegime and computeCatalystAlignment compute expected risk regimes', () => {
  const headwindDrivers: MacroDriver[] = [
    {
      id: 'vix',
      symbol: '^VIX',
      name: 'VIX',
      value: 28,
      change: 5,
      changePercent: 21,
      unit: '',
      signal: 'HEADWIND',
      impactNote: 'Elevated fear',
    },
    {
      id: 'tnx',
      symbol: '^TNX',
      name: '10Y Yield',
      value: 5.0,
      change: 0.2,
      changePercent: 4.1,
      unit: '%',
      signal: 'HEADWIND',
      impactNote: 'Rising yields',
    },
  ];
  const regime = computeMacroRegime(headwindDrivers, {
    value: 15,
    classification: 'Extreme Fear',
    updatedAt: new Date().toISOString(),
  });
  assert.equal(regime.regime, 'Risk-Off');
  assert.ok(regime.score < -22);

  const div = computeCatalystAlignment('LONG', -30, regime.regime);
  assert.equal(div.label, 'Divergent');

  const aligned = computeCatalystAlignment('SHORT', -30, regime.regime);
  assert.equal(aligned.label, 'Aligned');
});

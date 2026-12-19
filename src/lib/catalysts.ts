import {
  CatalystCategory,
  CatalystImpact,
  FearGreedReading,
  MacroDriver,
  NewsSentiment,
  SignalAction,
} from './types';

export interface HeadlineAnalysis {
  sentiment: NewsSentiment;
  score: number;
  impact: CatalystImpact;
  category: CatalystCategory;
}

const BULLISH_PHRASES: Array<[string, number]> = [
  ['all-time high', 45],
  ['record high', 42],
  ['rate cut', 40],
  ['cuts rates', 40],
  ['etf approval', 48],
  ['approved etf', 48],
  ['etf inflows', 38],
  ['beats expectations', 42],
  ['beat estimates', 42],
  ['raises guidance', 40],
  ['short squeeze', 32],
  ['strong demand', 28],
  ['bullish', 26],
  ['upgrade', 28],
  ['upgraded', 28],
  ['breakout', 26],
  ['rally', 26],
  ['rallies', 26],
  ['surge', 30],
  ['surges', 30],
  ['soars', 30],
  ['jumps', 22],
  ['gains', 18],
  ['rebound', 22],
  ['recovery', 22],
  ['adoption', 24],
  ['partnership', 20],
  ['buyback', 24],
  ['accumulate', 22],
  ['accumulation', 22],
  ['cooling inflation', 34],
  ['inflation cools', 34],
  ['dovish', 30],
];

const BEARISH_PHRASES: Array<[string, number]> = [
  ['raises rates', -42],
  ['rate hike', -42],
  ['hikes rates', -42],
  ['interest rate hike', -44],
  ['etf outflows', -38],
  ['misses expectations', -42],
  ['missed estimates', -42],
  ['cuts guidance', -40],
  ['lowers guidance', -40],
  ['bankruptcy', -55],
  ['insolvent', -55],
  ['hack', -45],
  ['hacked', -45],
  ['exploit', -40],
  ['lawsuit', -35],
  ['sued', -34],
  ['sec charges', -44],
  ['investigation', -30],
  ['probe', -28],
  ['tariff', -30],
  ['tariffs', -30],
  ['sanctions', -28],
  ['recession', -38],
  ['inflation persists', -34],
  ['hot inflation', -36],
  ['hawkish', -32],
  ['downgrade', -30],
  ['downgraded', -30],
  ['sell-off', -32],
  ['selloff', -32],
  ['liquidation', -34],
  ['liquidations', -34],
  ['plunge', -34],
  ['plunges', -34],
  ['tumbles', -28],
  ['slips', -20],
  ['drops', -22],
  ['falls', -20],
  ['crash', -44],
  ['bearish', -28],
  ['risk-off', -26],
  ['war', -35],
  ['conflict', -24],
  ['outflows', -24],
  ['warning', -22],
  ['layoffs', -22],
  ['ban', -34],
  ['banned', -34],
];

const HIGH_IMPACT_TERMS = [
  'federal reserve',
  'fed ',
  'fomc',
  'cpi',
  'inflation',
  'interest rate',
  'rate hike',
  'rate cut',
  'raises rates',
  'earnings',
  'guidance',
  'sec ',
  'etf',
  'tariff',
  'recession',
  'bankruptcy',
  'hack',
  'war',
  'sanctions',
  'payrolls',
  'jobs report',
  'gdp',
];

const MEDIUM_IMPACT_TERMS = [
  'upgrade',
  'downgrade',
  'analyst',
  'target',
  'treasury',
  'yield',
  'dollar',
  'oil',
  'opec',
  'rally',
  'sell-off',
  'liquidation',
  'outflows',
  'inflows',
  'whale',
  'lawsuit',
  'probe',
];

const NEGATION_TOKENS = ['not ', 'no ', 'fails to ', 'failed to ', 'without ', 'unlikely to '];

function hasPrecedingNegation(haystack: string, matchIndex: number): boolean {
  const windowStart = Math.max(0, matchIndex - 18);
  const prefix = haystack.slice(windowStart, matchIndex);
  return NEGATION_TOKENS.some((tok) => prefix.includes(tok));
}

function classifyCategory(lower: string): CatalystCategory {
  if (
    lower.includes('fed') ||
    lower.includes('fomc') ||
    lower.includes('cpi') ||
    lower.includes('inflation') ||
    lower.includes('interest rate') ||
    lower.includes('treasury') ||
    lower.includes('yield') ||
    lower.includes('jobs report') ||
    lower.includes('gdp') ||
    lower.includes('payroll')
  ) {
    return 'Macro & Fed';
  }
  if (
    lower.includes('earnings') ||
    lower.includes('revenue') ||
    lower.includes('guidance') ||
    lower.includes('quarter') ||
    lower.includes('q1') ||
    lower.includes('q2') ||
    lower.includes('q3') ||
    lower.includes('q4') ||
    lower.includes('eps')
  ) {
    return 'Earnings';
  }
  if (
    lower.includes('sec') ||
    lower.includes('lawsuit') ||
    lower.includes('regulation') ||
    lower.includes('regulatory') ||
    lower.includes('bill') ||
    lower.includes('ban') ||
    lower.includes('court') ||
    lower.includes('congress')
  ) {
    return 'Regulation';
  }
  if (
    lower.includes('tariff') ||
    lower.includes('war') ||
    lower.includes('sanction') ||
    lower.includes('geopolit') ||
    lower.includes('election') ||
    lower.includes('opec') ||
    lower.includes('china') ||
    lower.includes('iran')
  ) {
    return 'Geopolitics';
  }
  if (
    lower.includes('bitcoin') ||
    lower.includes('ethereum') ||
    lower.includes('crypto') ||
    lower.includes('blockchain') ||
    lower.includes('defi') ||
    lower.includes('solana') ||
    lower.includes('xrp') ||
    lower.includes('stablecoin') ||
    lower.includes('halving')
  ) {
    return 'Crypto';
  }
  return 'Market Flow';
}

/** Deterministic financial headline sentiment, category, and market-impact scoring. */
export function analyzeHeadlineSentiment(title: string): HeadlineAnalysis {
  const lower = ` ${title.toLowerCase()} `;
  let total = 0;

  for (const [phrase, weight] of BULLISH_PHRASES) {
    const idx = lower.indexOf(phrase);
    if (idx !== -1) {
      total += hasPrecedingNegation(lower, idx) ? -weight * 0.65 : weight;
    }
  }
  for (const [phrase, weight] of BEARISH_PHRASES) {
    const idx = lower.indexOf(phrase);
    if (idx !== -1) {
      total += hasPrecedingNegation(lower, idx) ? -weight * 0.55 : weight;
    }
  }

  const score = Math.max(-100, Math.min(100, Math.round(total)));
  const sentiment: NewsSentiment =
    score >= 16 ? 'BULLISH' : score <= -16 ? 'BEARISH' : 'NEUTRAL';

  let impact: CatalystImpact = 'LOW';
  if (HIGH_IMPACT_TERMS.some((term) => lower.includes(term)) || Math.abs(score) >= 42) {
    impact = 'HIGH';
  } else if (MEDIUM_IMPACT_TERMS.some((term) => lower.includes(term)) || Math.abs(score) >= 22) {
    impact = 'MEDIUM';
  }

  return {
    sentiment,
    score,
    impact,
    category: classifyCategory(lower),
  };
}

/** Safely decode standard XML/HTML entities in RSS titles and publisher strings. */
export function decodeHtmlEntities(raw: string): string {
  return raw
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&#x27;/gi, "'")
    .replace(/&#x2019;/gi, '’')
    .replace(/&#x2018;/gi, '‘')
    .replace(/&#x2014;/gi, '—')
    .replace(/&#(\d+);/g, (_, num: string) => {
      const code = Number(num);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : '';
    })
    .trim();
}

export function stripPublisherSuffix(title: string, publisher: string): string {
  if (!publisher) return title.trim();
  const suffix = ` - ${publisher}`;
  if (title.endsWith(suffix)) {
    return title.slice(0, -suffix.length).trim();
  }
  return title.trim();
}

export function sanitizeExternalUrl(raw: string): string {
  const trimmed = raw.trim();
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // Reject invalid URLs
  }
  return '';
}

export function computeMacroRegime(
  drivers: MacroDriver[],
  fearGreed: FearGreedReading | null,
): { regime: 'Risk-On' | 'Mixed' | 'Risk-Off'; score: number; summary: string } {
  let score = 0;
  let weightSum = 0;

  for (const d of drivers) {
    if (d.signal === 'TAILWIND') {
      score += 30;
    } else if (d.signal === 'HEADWIND') {
      score -= 30;
    }
    weightSum += 30;
  }

  if (fearGreed) {
    // Map 0..100 into -35..+35
    score += ((fearGreed.value - 50) / 50) * 35;
    weightSum += 35;
  }

  const normalized = weightSum > 0 ? Math.max(-100, Math.min(100, Math.round((score / weightSum) * 100))) : 0;

  if (normalized >= 22) {
    return {
      regime: 'Risk-On',
      score: normalized,
      summary: 'Cross-asset conditions favor risk appetite (contained volatility, softer yields, or easing dollar pressure).',
    };
  }
  if (normalized <= -22) {
    return {
      regime: 'Risk-Off',
      score: normalized,
      summary: 'Macro headwinds are elevated (higher yields, firmer dollar, oil pressure, or fearful sentiment). Size positions defensively.',
    };
  }
  return {
    regime: 'Mixed',
    score: normalized,
    summary: 'Macro drivers are sending offsetting signals; rely more heavily on price structure and stop discipline.',
  };
}

export function computeCatalystAlignment(
  technicalAction: SignalAction,
  newsScore: number,
  macroRegime: 'Risk-On' | 'Mixed' | 'Risk-Off',
): { label: 'Aligned' | 'Mixed' | 'Divergent'; detail: string } {
  if (technicalAction === 'NEUTRAL') {
    return {
      label: 'Mixed',
      detail: 'Technicals are neutral while news and macro catalysts set the next directional cue.',
    };
  }

  const newsDir = newsScore >= 16 ? 1 : newsScore <= -16 ? -1 : 0;
  const macroDir = macroRegime === 'Risk-On' ? 1 : macroRegime === 'Risk-Off' ? -1 : 0;
  const techDir = technicalAction === 'LONG' ? 1 : -1;

  const totalAlign = (newsDir === techDir ? 1 : newsDir === 0 ? 0 : -1) + (macroDir === techDir ? 1 : macroDir === 0 ? 0 : -1);

  if (totalAlign >= 1) {
    return {
      label: 'Aligned',
      detail: `News and macro tone support the technical ${technicalAction} signal.`,
    };
  }
  if (totalAlign <= -1) {
    return {
      label: 'Divergent',
      detail: `News or macro headwinds conflict with the technical ${technicalAction} signal — use tighter risk control.`,
    };
  }
  return {
    label: 'Mixed',
    detail: `Catalysts are split relative to the ${technicalAction} technical signal.`,
  };
}

export function formatRelativeTime(isoDate: string): string {
  const ts = Date.parse(isoDate);
  if (!Number.isFinite(ts)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

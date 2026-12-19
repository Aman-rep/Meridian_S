export type Timeframe = '15m' | '1h' | '4h' | '1d' | '1w';

export type AssetClass = 'Crypto' | 'Equities' | 'ETFs & Macro';

export type SignalAction = 'LONG' | 'SHORT' | 'NEUTRAL';

export type ConvictionTier =
  | 'Strong Long'
  | 'Moderate Long'
  | 'Neutral'
  | 'Moderate Short'
  | 'Strong Short';

export type StrategyPreset = 'balanced' | 'trend' | 'mean_reversion';

export interface Candle {
  /** Unix timestamp in milliseconds (UTC) */
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface InstrumentMeta {
  symbol: string;
  displaySymbol: string;
  name: string;
  assetClass: AssetClass;
  providerKind: 'crypto' | 'yahoo';
  yahooSymbol?: string;
  binanceSymbol?: string;
  coinbaseProduct?: string;
  krakenPair?: string;
  quoteCurrency: string;
  decimals: number;
}

export type DataSourceId = 'alpaca' | 'polygon' | 'binance' | 'coinbase' | 'kraken' | 'yahoo';

export interface ProviderStatusItem {
  id: DataSourceId;
  name: string;
  tier: 'Dedicated API' | 'Keyless Public Feed';
  assetCoverage: string;
  requiresKey: boolean;
  configured: boolean;
  note: string;
}

export interface ProviderStatusResponse {
  activeEquitiesPrimary: DataSourceId;
  activeCryptoPrimary: DataSourceId;
  alpacaFeed: 'iex' | 'sip';
  providers: ProviderStatusItem[];
}

export interface MarketDataResponse {
  instrument: InstrumentMeta;
  timeframe: Timeframe;
  source: DataSourceId;
  fetchedAt: string;
  lastTradeTime: string;
  marketState: 'LIVE' | 'CLOSED';
  candles: Candle[];
  price: number;
  previousClose: number;
  change: number;
  changePercent: number;
  high24h: number;
  low24h: number;
  volumeLatest: number;
  volume24h: number | null;
  analysis: MarketAnalysis;
}

export interface LiveQuoteResponse {
  symbol: string;
  source: DataSourceId;
  price: number;
  lastTradeTime: string;
  marketState: 'LIVE' | 'CLOSED';
  volume24h: number | null;
}

export interface IndicatorSeries {
  ema9: (number | null)[];
  ema21: (number | null)[];
  ema50: (number | null)[];
  ema200: (number | null)[];
  rsi14: (number | null)[];
  macdLine: (number | null)[];
  macdSignal: (number | null)[];
  macdHistogram: (number | null)[];
  bbUpper: (number | null)[];
  bbMiddle: (number | null)[];
  bbLower: (number | null)[];
  bbPercentB: (number | null)[];
  atr14: (number | null)[];
  volumeSma20: (number | null)[];
}

export interface SignalFactor {
  id: 'trend' | 'momentum' | 'macd' | 'volatility' | 'volume' | 'structure';
  name: string;
  weight: number;
  /** Signed score from -100 (strongly bearish) to +100 (strongly bullish) */
  score: number;
  /** Weighted contribution toward the final confluence score */
  contribution: number;
  bias: SignalAction;
  reading: string;
  explanation: string;
}

export interface TradePlan {
  action: SignalAction;
  entryPrice: number;
  entryLow: number;
  entryHigh: number;
  stopLoss: number;
  stopDistance: number;
  stopPercent: number;
  tp1: number;
  tp2: number;
  tp3: number;
  riskRewardTp1: number;
  riskRewardTp2: number;
  riskRewardTp3: number;
  invalidationRule: string;
}

export interface OptimalSlTpCandidate {
  stopAtrMultiplier: number;
  targetRMultiple: number;
  totalTrades: number;
  wins: number;
  losses: number;
  winRatePct: number;
  expectancyR: number;
  profitFactor: number | null;
}

export interface OptimalSlTpRecommendation {
  /** Whether stats were derived from only the active side or all directional signals */
  sampleBasis: 'LONG' | 'SHORT' | 'COMBINED';
  /** Direction used to project concrete SL/TP prices (LONG for NEUTRAL reference) */
  projectedAction: 'LONG' | 'SHORT';
  stopAtrMultiplier: number;
  targetRMultiple: number;
  totalTrades: number;
  wins: number;
  losses: number;
  winRatePct: number;
  expectancyR: number;
  profitFactor: number | null;
  stopLoss: number;
  stopDistance: number;
  stopPercent: number;
  takeProfit: number;
  takeProfitPercent: number;
  evaluatedCombos: number;
  topCandidates: OptimalSlTpCandidate[];
}

export interface HistoricalMarker {
  index: number;
  time: number;
  price: number;
  action: 'LONG' | 'SHORT';
  score: number;
  tier: ConvictionTier;
}

export interface SupportResistance {
  nearestSupport: number | null;
  nearestResistance: number | null;
  supportLevels: number[];
  resistanceLevels: number[];
}

export interface MarketAnalysis {
  preset: StrategyPreset;
  action: SignalAction;
  tier: ConvictionTier;
  /** Signed net score from -100 to +100 */
  score: number;
  /** Directional conviction magnitude (0 to 100) */
  confidence: number;
  bullishCount: number;
  bearishCount: number;
  neutralCount: number;
  factors: SignalFactor[];
  tradePlan: TradePlan | null;
  optimalSlTp: OptimalSlTpRecommendation | null;
  levels: SupportResistance;
  latestIndicators: {
    ema9: number | null;
    ema21: number | null;
    ema50: number | null;
    ema200: number | null;
    rsi14: number | null;
    macdLine: number | null;
    macdSignal: number | null;
    macdHistogram: number | null;
    bbUpper: number | null;
    bbMiddle: number | null;
    bbLower: number | null;
    bbPercentB: number | null;
    atr14: number | null;
    atrPercent: number | null;
    volumeRatio: number | null;
  };
  summary: string;
  markers: HistoricalMarker[];
  series: IndicatorSeries;
}

export interface ScannerRow {
  instrument: InstrumentMeta;
  timeframe: Timeframe;
  source: DataSourceId;
  price: number;
  changePercent: number;
  action: SignalAction;
  tier: ConvictionTier;
  score: number;
  confidence: number;
  rsi14: number | null;
  macdHistogram: number | null;
  volumeRatio: number | null;
  atrPercent: number | null;
  entryPrice: number | null;
  stopLoss: number | null;
  tp1: number | null;
  tp2: number | null;
  riskRewardTp2: number | null;
  trendLabel: 'Uptrend' | 'Downtrend' | 'Range';
}

export interface ScannerResponse {
  timeframe: Timeframe;
  fetchedAt: string;
  rows: ScannerRow[];
  failedSymbols: string[];
  breadth: {
    total: number;
    longCount: number;
    shortCount: number;
    neutralCount: number;
    avgRsi: number | null;
  };
}

export interface PositionSizeInput {
  accountSize: number;
  riskPercent: number;
  entryPrice: number;
  stopLoss: number;
  tp1: number;
  tp2: number;
  action: SignalAction;
}

export interface PositionSizeResult {
  valid: boolean;
  riskAmount: number;
  perUnitRisk: number;
  units: number;
  positionValue: number;
  leverageRequired: number;
  profitAtTp1: number;
  profitAtTp2: number;
}

export interface BacktestParams {
  preset: StrategyPreset;
  initialCapital: number;
  riskPercent: number;
  entryThreshold: number;
  stopAtrMultiplier: number;
  targetRMultiple: number;
  feeBps: number;
}

export interface BacktestTrade {
  id: number;
  side: 'LONG' | 'SHORT';
  entryIndex: number;
  exitIndex: number;
  entryTime: number;
  exitTime: number;
  entryPrice: number;
  exitPrice: number;
  stopLoss: number;
  takeProfit: number;
  units: number;
  exitReason: 'Target Hit' | 'Stop Loss' | 'Signal Flip' | 'End of Sample';
  grossPnl: number;
  fees: number;
  netPnl: number;
  returnPct: number;
  rMultiple: number;
}

export interface EquityPoint {
  time: number;
  equity: number;
  buyHoldEquity: number;
}

export interface BacktestResult {
  params: BacktestParams;
  trades: BacktestTrade[];
  equityCurve: EquityPoint[];
  initialCapital: number;
  finalEquity: number;
  netReturnPct: number;
  buyHoldReturnPct: number;
  totalTrades: number;
  winCount: number;
  lossCount: number;
  winRatePct: number;
  profitFactor: number | null;
  maxDrawdownPct: number;
  avgRMultiple: number;
  longTrades: number;
  longWinRatePct: number;
  shortTrades: number;
  shortWinRatePct: number;
  avgBarsHeld: number;
}

export type NewsSentiment = 'BULLISH' | 'BEARISH' | 'NEUTRAL';

export type CatalystImpact = 'HIGH' | 'MEDIUM' | 'LOW';

export type CatalystCategory =
  | 'Macro & Fed'
  | 'Earnings'
  | 'Regulation'
  | 'Crypto'
  | 'Geopolitics'
  | 'Market Flow';

export interface NewsItem {
  id: string;
  title: string;
  url: string;
  publisher: string;
  publishedAt: string;
  scope: 'ASSET' | 'MACRO';
  sourceFeed: 'alpaca' | 'google-news';
  sentiment: NewsSentiment;
  sentimentScore: number;
  impact: CatalystImpact;
  category: CatalystCategory;
}

export interface MacroDriver {
  id: 'vix' | 'dxy' | 'tnx' | 'oil';
  symbol: string;
  name: string;
  value: number;
  change: number;
  changePercent: number;
  unit: string;
  signal: 'HEADWIND' | 'TAILWIND' | 'NEUTRAL';
  impactNote: string;
}

export interface FearGreedReading {
  value: number;
  classification: string;
  updatedAt: string;
}

export interface CatalystsResponse {
  symbol: string;
  displaySymbol: string;
  fetchedAt: string;
  newsSentimentScore: number;
  newsSentimentLabel: NewsSentiment;
  bullishCount: number;
  bearishCount: number;
  neutralCount: number;
  highImpactCount: number;
  macroRegime: 'Risk-On' | 'Mixed' | 'Risk-Off';
  macroScore: number;
  macroSummary: string;
  fearGreed: FearGreedReading | null;
  macroDrivers: MacroDriver[];
  assetNews: NewsItem[];
  macroNews: NewsItem[];
}

export interface BrokerAccountInfo {
  login: number | null;
  name: string;
  server: string;
  platform: string;
  currency: string;
  balance: number;
  equity: number;
  margin: number;
  freeMargin: number;
  marginLevel: number | null;
  leverage: number | null;
  tradeAllowed: boolean;
}

export interface BrokerPosition {
  id: string;
  symbol: string;
  type: 'BUY' | 'SELL';
  volume: number;
  openPrice: number;
  currentPrice: number;
  stopLoss: number | null;
  takeProfit: number | null;
  profit: number;
  openTime: string;
}

export interface BrokerStatusResponse {
  configured: boolean;
  connected: boolean;
  mode: 'mt5-bridge' | 'metaapi' | 'none';
  broker: string;
  region: string | null;
  accountIdMasked: string | null;
  state: 'UNCONFIGURED' | 'WAITING_EA' | 'CONNECTED' | 'DISCONNECTED' | 'ERROR';
  fetchedAt: string;
  lastHeartbeatAt?: string | null;
  pendingOrdersCount?: number;
  account: BrokerAccountInfo | null;
  positions: BrokerPosition[];
  recentOrders?: BrokerOrderResult[];
  error?: string;
}

export interface BrokerOrderRequest {
  symbol: string;
  side: 'BUY' | 'SELL';
  volume: number;
  stopLoss?: number | null;
  takeProfit?: number | null;
  confirmed: boolean;
}

export interface BrokerOrderResult {
  ok: boolean;
  orderId: string | null;
  stringCode: string | null;
  message: string;
  symbol?: string;
  side?: 'BUY' | 'SELL';
  volume?: number;
  status?: 'QUEUED' | 'SENT' | 'EXECUTED' | 'REJECTED' | 'EXPIRED';
  ticket?: string | null;
  createdAt?: string;
}

export interface AutoTraderConfig {
  enabled: boolean;
  symbols: string[];
  timeframe: Timeframe;
  preset: StrategyPreset;
  useOptimalSlTp: boolean;
  minScore: number;
  riskPercent: number;
  maxLots: number;
  maxOpenPositions: number;
  maxDailyLossPercent: number;
  cooldownMinutes: number;
}

export interface AutoTraderDecisionLog {
  id: string;
  time: string;
  symbol: string;
  exnessSymbol: string;
  action: 'LONG' | 'SHORT' | 'SKIP' | 'HALTED';
  score: number;
  volume: number | null;
  entryPrice: number | null;
  stopLoss: number | null;
  takeProfit: number | null;
  reason: string;
  orderId?: string | null;
  orderStatus?: string | null;
}

export interface AutoTraderStatusResponse {
  config: AutoTraderConfig;
  state: 'OFF' | 'SCANNING' | 'WAITING_BROKER' | 'PAUSED_DAILY_LOSS';
  lastScanAt: string | null;
  nextScanAt: string | null;
  startingDayEquity: number | null;
  dailyDrawdownPct: number;
  tradesToday: number;
  logs: AutoTraderDecisionLog[];
}


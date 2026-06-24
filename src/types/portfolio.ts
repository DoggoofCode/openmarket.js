export type InstrumentType = 'stock' | 'etf' | 'fixed-coupon';

export interface Portfolio {
  id:            string;
  name:          string;
  color:         string;
  instrumentIds: string[];
}
export type AccountType = 'brokerage' | 'isa' | 'pension';
export type TradeType = 'buy' | 'sell';
export type TimeRange = '1M' | '3M' | '6M' | '1Y' | 'All';
export type AppView = 'overview' | 'history' | 'instruments' | 'settings';
export type SortKey = 'symbol' | 'name' | 'type' | 'dayChange' | 'totalReturn' | 'pnl' | 'marketValue';
export type SortDir = 'asc' | 'desc';

export interface Instrument {
  id: string;
  symbol: string;
  name: string;
  type: InstrumentType;
  currency: string;
  exchange?: string;
  couponRate?: number;    // annual %, for fixed-coupon
  maturityDate?: string;  // ISO date, for fixed-coupon
}

export interface TradeEvent {
  id: string;
  date: string;         // ISO date YYYY-MM-DD
  instrumentId: string;
  accountId: string;
  type: TradeType;
  quantity: number;     // shares; for bonds = face value / 100
  price: number;        // per unit / per 100 face for bonds
}

export interface Account {
  id: string;
  name: string;
  institution: string;
  type: AccountType;
}

export interface PricePoint {
  date: string;
  price: number;
}

export interface PortfolioPoint {
  date: string;
  ts: number;           // Date.getTime() for Recharts numeric x-axis
  value: number;
}

export interface TradeMarker {
  tradeId: string;
  ts: number;
  portfolioValue: number;
  type: TradeType;
  accountId: string;
  instrumentSymbol: string;
  quantity: number;
  price: number;
}

export interface HoldingRow {
  instrumentId: string;
  accountId: string;
  symbol: string;
  name: string;
  type: InstrumentType;
  currency: string;
  quantity: number;
  currentPrice: number;
  avgCostBasis: number;
  dayChangePct: number;
  totalReturnPct: number;
  marketValue: number;
  couponRate?: number;
  maturityDate?: string;
}

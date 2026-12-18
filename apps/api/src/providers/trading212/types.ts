export type Trading212Summary = {
  id: number;
  currency: string;
  totalValue: number;
  cash: { availableToTrade: number; inPies: number; reservedForOrders: number };
  investments: { currentValue: number; totalCost: number };
};

export type Trading212Instrument = {
  ticker: string;
  name: string;
  isin?: string;
  currency: string;
};

export type Trading212Position = {
  instrument: Trading212Instrument;
  quantity: number;
  /** In the currency of the account, so exchange rates are already worked out. */
  walletImpact: { currency: string; currentValue: number; totalCost: number };
};

export type Trading212Dividend = {
  amount: number;
  currency: string;
  paidOn: string;
  reference?: string;
  ticker: string;
  instrument?: Trading212Instrument;
};

export type Trading212Movement = {
  amount: number;
  currency: string;
  dateTime: string;
  reference?: string;
  type: "WITHDRAW" | "DEPOSIT" | "FEE" | "TRANSFER" | "INTEREST_ON_FREE_CASH" | "LENDING_INTEREST";
};

export type Trading212Order = {
  order: {
    id: number;
    side: "BUY" | "SELL";
    ticker: string;
    instrument?: Trading212Instrument;
  };
  /** Missing on an order that never went through. */
  fill?: {
    id: number;
    filledAt: string;
    quantity: number;
    /** "TRADE", or something a company did with its shares, such as "STOCK_SPLIT". */
    type: string;
    walletImpact?: {
      currency: string;
      netValue: number;
      realisedProfitLoss?: number;
      taxes?: { currency: string; quantity: number }[];
    };
  };
};

export type Trading212Activity = {
  dividends: Trading212Dividend[];
  movements: Trading212Movement[];
};

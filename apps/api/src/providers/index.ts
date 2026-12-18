import { EnableBankingProvider } from "./enablebanking/provider";
import { LunchFlowProvider } from "./lunchflow/provider";
import { SnapTradeProvider } from "./snaptrade/provider";
import { TellerProvider } from "./teller/provider";
import { Trading212Provider } from "./trading212/provider";
import type { IProvider, ProviderName } from "./types";

export function getProvider(name: ProviderName): IProvider {
  switch (name) {
    case "EnableBanking":
      return new EnableBankingProvider();
    case "SnapTrade":
      return new SnapTradeProvider();
    case "Teller":
      return new TellerProvider();
    case "LunchFlow":
      return new LunchFlowProvider();
    case "Trading212":
      return new Trading212Provider();
    default:
      throw new Error(`Provider "${name}" not implemented`);
  }
}

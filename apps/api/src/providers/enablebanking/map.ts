import { AccountSubtypeEnum, AccountTypeEnum } from "../../db/schema/enums";
import { parseProviderTimestamp } from "../../lib/provider-timestamp";
import type { ProviderTransaction } from "../types";
import type { AccountResource, BalanceResource, Transaction } from "./types";

/** bunq calls a current account a card. One with an IBAN and no credit limit holds your own money. */
export function accountKind(details: AccountResource) {
  const isCreditCard = !details.account_id?.iban || Number(details.credit_limit?.amount ?? 0) > 0;
  if (details.cash_account_type === "LOAN")
    return { type: AccountTypeEnum.liability, subtype: AccountSubtypeEnum.loan };
  if (details.cash_account_type === "CARD" && isCreditCard)
    return { type: AccountTypeEnum.liability, subtype: AccountSubtypeEnum.creditcard };
  return { type: AccountTypeEnum.asset, subtype: AccountSubtypeEnum.depository };
}

/** `name` is the account holder, so it is never used: every account would be called the same. */
export function accountName(details: AccountResource, bank: string): string {
  const given = details.details?.trim() || details.product?.trim();
  if (given) return given.slice(0, 100);
  const number = details.account_id?.iban ?? details.account_id?.other?.identification;
  return (number ? `${bank} ${number.slice(-4)}` : bank).slice(0, 100);
}

/** Banks answer with several. The booked one now matches the transactions; the rest are guesses. */
const BALANCE_ORDER = ["ITBD", "CLBD", "ITAV", "CLAV", "XPCD"];

export function pickBalance(balances: BalanceResource[]): BalanceResource | undefined {
  for (const type of BALANCE_ORDER) {
    const found = balances.find((item) => item.balance_type === type);
    if (found) return found;
  }
  return balances[0];
}

function describe(item: Transaction): string {
  const isOut = item.credit_debit_indicator === "DBIT";
  const other = (isOut ? item.creditor?.name : item.debtor?.name)?.trim();
  const note = (item.remittance_information ?? [])
    .map((line) => line.trim())
    .filter(Boolean)
    .join(", ");
  if (!other || note.toLowerCase().includes(other.toLowerCase())) {
    return note || item.bank_transaction_code?.description?.trim() || "Transaction";
  }
  return note ? `${other}, ${note}` : other;
}

/**
 * Booked payments only: pending ones come back later with other details. Not every bank numbers
 * its transactions, so those get an id made from what they are, counting twins on the same day.
 */
export function transactionRows(
  items: Transaction[],
  accountId: number,
  knownIds: ReadonlySet<string | null>,
): ProviderTransaction[] {
  const twins = new Map<string, number>();
  return items
    .filter((item) => item.status === "BOOK")
    .map((item) => {
      const isOut = item.credit_debit_indicator === "DBIT";
      const amount = Math.abs(Number(item.transaction_amount.amount)) * (isOut ? -1 : 1);
      const description = describe(item);
      const date = item.booking_date ?? item.value_date ?? item.transaction_date;

      let id = item.entry_reference || item.transaction_id;
      // Earlier versions saved this one, which can change between visits.
      if (item.transaction_id && knownIds.has(item.transaction_id)) id = item.transaction_id;
      if (!id) {
        const key = `${date}:${amount}:${description}`.slice(0, 240);
        const seen = twins.get(key) ?? 0;
        twins.set(key, seen + 1);
        id = `${key}:${seen}`;
      }

      return {
        account_id: accountId,
        amount: String(amount),
        currency: item.transaction_amount.currency,
        // The day you paid says more than the day the bank got to it.
        timestamp: parseProviderTimestamp(item.transaction_date ?? date ?? "") ?? new Date(),
        description,
        provider_transaction_id: id,
        merchant_name: isOut ? (item.creditor?.name ?? null) : null,
        provider_category: item.merchant_category_code ?? null,
      };
    });
}

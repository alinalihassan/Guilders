import { AccountTypeEnum } from "../db/schema/enums";

/** Some banks write what you owe as a plain number. Here a debt is always below zero. */
export function signedBalance(type: AccountTypeEnum, amount: string): string {
  const owed = Math.abs(Number(amount));
  return type === AccountTypeEnum.liability && owed ? String(-owed) : amount;
}

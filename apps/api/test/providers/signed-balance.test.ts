import { expect, it } from "vitest";

import { AccountTypeEnum } from "../../src/db/schema/enums";
import { signedBalance } from "../../src/providers/signed-balance";

it("keeps debts below zero, however the bank writes them", () => {
  expect(signedBalance(AccountTypeEnum.liability, "250.10")).toBe("-250.1");
  expect(signedBalance(AccountTypeEnum.liability, "-250.10")).toBe("-250.1");
  expect(signedBalance(AccountTypeEnum.liability, "0.00")).toBe("0.00");
  expect(signedBalance(AccountTypeEnum.asset, "-12.00")).toBe("-12.00");
});

import { defineRelations } from "drizzle-orm";

import { account } from "./accounts";
import {
  apikey,
  oauthAccessToken,
  oauthClient,
  oauthClientAssertion,
  oauthClientResource,
  oauthConsent,
  oauthRefreshToken,
  oauthResource,
  passkey,
  session,
  subscription,
  twoFactor,
  user,
  user_account,
  verification,
} from "./auth";
import { accountBalance } from "./balances";
import { category } from "./categories";
import { conversation } from "./conversations";
import { country } from "./countries";
import { currency } from "./currencies";
import { document } from "./documents";
import { institutionConnection } from "./institution-connections";
import { institution } from "./institutions";
import { merchant } from "./merchants";
import { providerConnection } from "./provider-connections";
import { provider } from "./providers";
import { rate } from "./rates";
import { rule, ruleAccount } from "./rules";
import { ruleTag, tag, transactionTag } from "./tags";
import { trade } from "./trades";
import { transaction } from "./transactions";
import { transfer } from "./transfers";
import { webhook } from "./webhooks";

const schema = {
  user_account,
  session,
  user,
  apikey,
  twoFactor,
  passkey,
  oauthClient,
  oauthResource,
  oauthClientResource,
  oauthRefreshToken,
  oauthAccessToken,
  oauthConsent,
  oauthClientAssertion,
  subscription,
  conversation,
  category,
  account,
  accountBalance,
  country,
  currency,
  document,
  institutionConnection,
  institution,
  merchant,
  providerConnection,
  provider,
  rate,
  rule,
  ruleAccount,
  ruleTag,
  tag,
  transactionTag,
  trade,
  transaction,
  transfer,
  verification,
  webhook,
};

export const relations = defineRelations(schema, (r) => ({
  user: {
    sessions: r.many.session({
      from: r.user.id,
      to: r.session.userId,
    }),
    accounts: r.many.user_account({
      from: r.user.id,
      to: r.user_account.userId,
    }),
    conversations: r.many.conversation({
      from: r.user.id,
      to: r.conversation.user_id,
    }),
    categories: r.many.category({
      from: r.user.id,
      to: r.category.user_id,
    }),
    merchants: r.many.merchant({
      from: r.user.id,
      to: r.merchant.user_id,
    }),
    apikeys: r.many.apikey({
      from: r.user.id,
      to: r.apikey.referenceId,
    }),
    twoFactors: r.many.twoFactor({
      from: r.user.id,
      to: r.twoFactor.userId,
    }),
    passkeys: r.many.passkey({
      from: r.user.id,
      to: r.passkey.userId,
    }),
    oauthClients: r.many.oauthClient({
      from: r.user.id,
      to: r.oauthClient.userId,
    }),
    oauthRefreshTokens: r.many.oauthRefreshToken({
      from: r.user.id,
      to: r.oauthRefreshToken.userId,
    }),
    oauthAccessTokens: r.many.oauthAccessToken({
      from: r.user.id,
      to: r.oauthAccessToken.userId,
    }),
    oauthConsents: r.many.oauthConsent({
      from: r.user.id,
      to: r.oauthConsent.userId,
    }),
    subscriptions: r.many.subscription({
      from: r.user.id,
      to: r.subscription.referenceId,
    }),
    documents: r.many.document({
      from: r.user.id,
      to: r.document.user_id,
    }),
    webhooks: r.many.webhook({
      from: r.user.id,
      to: r.webhook.user_id,
    }),
    tags: r.many.tag({
      from: r.user.id,
      to: r.tag.user_id,
    }),
    rules: r.many.rule({
      from: r.user.id,
      to: r.rule.user_id,
    }),
    countryRel: r.one.country({
      from: r.user.country,
      to: r.country.code,
      alias: "userCountry",
    }),
  },
  subscription: {
    user: r.one.user({
      from: r.subscription.referenceId,
      to: r.user.id,
    }),
  },
  conversation: {
    user: r.one.user({
      from: r.conversation.user_id,
      to: r.user.id,
    }),
  },
  session: {
    user: r.one.user({
      from: r.session.userId,
      to: r.user.id,
    }),
    oauthRefreshTokens: r.many.oauthRefreshToken({
      from: r.session.id,
      to: r.oauthRefreshToken.sessionId,
    }),
    oauthAccessTokens: r.many.oauthAccessToken({
      from: r.session.id,
      to: r.oauthAccessToken.sessionId,
    }),
  },
  user_account: {
    user: r.one.user({
      from: r.user_account.userId,
      to: r.user.id,
    }),
  },
  apikey: {
    user: r.one.user({
      from: r.apikey.referenceId,
      to: r.user.id,
    }),
  },
  twoFactor: {
    user: r.one.user({
      from: r.twoFactor.userId,
      to: r.user.id,
    }),
  },
  passkey: {
    user: r.one.user({
      from: r.passkey.userId,
      to: r.user.id,
    }),
  },
  oauthClient: {
    user: r.one.user({
      from: r.oauthClient.userId,
      to: r.user.id,
    }),
    oauthClientResources: r.many.oauthClientResource({
      from: r.oauthClient.clientId,
      to: r.oauthClientResource.clientId,
    }),
    oauthRefreshTokens: r.many.oauthRefreshToken({
      from: r.oauthClient.clientId,
      to: r.oauthRefreshToken.clientId,
    }),
    oauthAccessTokens: r.many.oauthAccessToken({
      from: r.oauthClient.clientId,
      to: r.oauthAccessToken.clientId,
    }),
    oauthConsents: r.many.oauthConsent({
      from: r.oauthClient.clientId,
      to: r.oauthConsent.clientId,
    }),
  },
  oauthResource: {
    oauthClientResources: r.many.oauthClientResource({
      from: r.oauthResource.identifier,
      to: r.oauthClientResource.resourceId,
    }),
  },
  oauthClientResource: {
    oauthClient: r.one.oauthClient({
      from: r.oauthClientResource.clientId,
      to: r.oauthClient.clientId,
    }),
    oauthResource: r.one.oauthResource({
      from: r.oauthClientResource.resourceId,
      to: r.oauthResource.identifier,
    }),
  },
  oauthRefreshToken: {
    oauthClient: r.one.oauthClient({
      from: r.oauthRefreshToken.clientId,
      to: r.oauthClient.clientId,
    }),
    session: r.one.session({
      from: r.oauthRefreshToken.sessionId,
      to: r.session.id,
    }),
    user: r.one.user({
      from: r.oauthRefreshToken.userId,
      to: r.user.id,
    }),
    oauthAccessTokens: r.many.oauthAccessToken({
      from: r.oauthRefreshToken.id,
      to: r.oauthAccessToken.refreshId,
    }),
  },
  oauthAccessToken: {
    oauthClient: r.one.oauthClient({
      from: r.oauthAccessToken.clientId,
      to: r.oauthClient.clientId,
    }),
    session: r.one.session({
      from: r.oauthAccessToken.sessionId,
      to: r.session.id,
    }),
    user: r.one.user({
      from: r.oauthAccessToken.userId,
      to: r.user.id,
    }),
    oauthRefreshToken: r.one.oauthRefreshToken({
      from: r.oauthAccessToken.refreshId,
      to: r.oauthRefreshToken.id,
    }),
  },
  oauthConsent: {
    oauthClient: r.one.oauthClient({
      from: r.oauthConsent.clientId,
      to: r.oauthClient.clientId,
    }),
    user: r.one.user({
      from: r.oauthConsent.userId,
      to: r.user.id,
    }),
  },
  account: {
    currencyRel: r.one.currency({
      from: r.account.currency,
      to: r.currency.code,
      alias: "currencyRel",
    }),
    institutionConnection: r.one.institutionConnection({
      from: r.account.institution_connection_id,
      to: r.institutionConnection.id,
    }),
    transactions: r.many.transaction({
      from: r.account.id,
      to: r.transaction.account_id,
    }),
  },
  category: {
    user: r.one.user({
      from: r.category.user_id,
      to: r.user.id,
    }),
    transactions: r.many.transaction({
      from: r.category.id,
      to: r.transaction.category_id,
    }),
  },
  merchant: {
    user: r.one.user({
      from: r.merchant.user_id,
      to: r.user.id,
    }),
    transactions: r.many.transaction({
      from: r.merchant.id,
      to: r.transaction.merchant_id,
    }),
  },
  transaction: {
    account: r.one.account({
      from: r.transaction.account_id,
      to: r.account.id,
    }),
    currencyRel: r.one.currency({
      from: r.transaction.currency,
      to: r.currency.code,
      alias: "currencyRel",
    }),
    category: r.one.category({
      from: r.transaction.category_id,
      to: r.category.id,
    }),
    merchant: r.one.merchant({
      from: r.transaction.merchant_id,
      to: r.merchant.id,
    }),
    transactionTags: r.many.transactionTag({
      from: r.transaction.id,
      to: r.transactionTag.transaction_id,
    }),
  },
  transfer: {
    outflow: r.one.transaction({
      from: r.transfer.outflow_id,
      to: r.transaction.id,
    }),
    inflow: r.one.transaction({
      from: r.transfer.inflow_id,
      to: r.transaction.id,
    }),
  },
  tag: {
    user: r.one.user({
      from: r.tag.user_id,
      to: r.user.id,
    }),
    transactionTags: r.many.transactionTag({
      from: r.tag.id,
      to: r.transactionTag.tag_id,
    }),
    ruleTags: r.many.ruleTag({
      from: r.tag.id,
      to: r.ruleTag.tag_id,
    }),
  },
  transactionTag: {
    transaction: r.one.transaction({
      from: r.transactionTag.transaction_id,
      to: r.transaction.id,
    }),
    tag: r.one.tag({
      from: r.transactionTag.tag_id,
      to: r.tag.id,
    }),
  },
  rule: {
    user: r.one.user({
      from: r.rule.user_id,
      to: r.user.id,
    }),
    category: r.one.category({
      from: r.rule.set_category_id,
      to: r.category.id,
    }),
    ruleAccounts: r.many.ruleAccount({
      from: r.rule.id,
      to: r.ruleAccount.rule_id,
    }),
    ruleTags: r.many.ruleTag({
      from: r.rule.id,
      to: r.ruleTag.rule_id,
    }),
  },
  ruleAccount: {
    rule: r.one.rule({
      from: r.ruleAccount.rule_id,
      to: r.rule.id,
    }),
    account: r.one.account({
      from: r.ruleAccount.account_id,
      to: r.account.id,
    }),
  },
  ruleTag: {
    rule: r.one.rule({
      from: r.ruleTag.rule_id,
      to: r.rule.id,
    }),
    tag: r.one.tag({
      from: r.ruleTag.tag_id,
      to: r.tag.id,
    }),
  },
  currency: {
    accounts: r.many.account({
      from: r.currency.code,
      to: r.account.currency,
    }),
    rates: r.many.rate({
      from: r.currency.code,
      to: r.rate.currency_code,
    }),
    transactions: r.many.transaction({
      from: r.currency.code,
      to: r.transaction.currency,
    }),
    countries: r.many.country({
      from: r.currency.code,
      to: r.country.currency_code,
    }),
  },
  rate: {
    currencyRel: r.one.currency({
      from: r.rate.currency_code,
      to: r.currency.code,
      alias: "currencyRel",
    }),
  },
  providerConnection: {
    provider: r.one.provider({
      from: r.providerConnection.provider_id,
      to: r.provider.id,
    }),
    institutionConnections: r.many.institutionConnection({
      from: r.providerConnection.id,
      to: r.institutionConnection.provider_connection_id,
    }),
  },
  institutionConnection: {
    providerConnection: r.one.providerConnection({
      from: r.institutionConnection.provider_connection_id,
      to: r.providerConnection.id,
    }),
    institution: r.one.institution({
      from: r.institutionConnection.institution_id,
      to: r.institution.id,
    }),
    accounts: r.many.account({
      from: r.institutionConnection.id,
      to: r.account.institution_connection_id,
    }),
  },
  institution: {
    provider: r.one.provider({
      from: r.institution.provider_id,
      to: r.provider.id,
    }),
    institutionConnections: r.many.institutionConnection({
      from: r.institution.id,
      to: r.institutionConnection.institution_id,
    }),
    countryRel: r.one.country({
      from: r.institution.country,
      to: r.country.code,
      alias: "countryRel",
    }),
  },
  provider: {
    providerConnections: r.many.providerConnection({
      from: r.provider.id,
      to: r.providerConnection.provider_id,
    }),
    institutions: r.many.institution({
      from: r.provider.id,
      to: r.institution.provider_id,
    }),
  },
  document: {
    user: r.one.user({
      from: r.document.user_id,
      to: r.user.id,
    }),
  },
  webhook: {
    user: r.one.user({
      from: r.webhook.user_id,
      to: r.user.id,
    }),
  },
  country: {
    institutions: r.many.institution({
      from: r.country.code,
      to: r.institution.country,
    }),
    currencyRel: r.one.currency({
      from: r.country.currency_code,
      to: r.currency.code,
      alias: "currencyRel",
    }),
    users: r.many.user({
      from: r.country.code,
      to: r.user.country,
    }),
  },
}));

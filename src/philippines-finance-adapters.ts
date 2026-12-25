export type PhilippinesFinanceProvider = "maya" | "gcash";
export type PhilippinesFinanceOperation = "consumer_crypto_balances" | "consumer_crypto_trade" | "merchant_payments" | "partner_transfers" | "consumer_wallet_transfer";

export type PartnerAdapterCapability = {
  provider: PhilippinesFinanceProvider;
  operation: PhilippinesFinanceOperation;
  status: "public_api_documented_partner_only" | "not_publicly_documented" | "partner_access_unverified";
  executable: false;
  reason: string;
};

/**
 * Publicly documented API surface only. These declarations intentionally do
 * not implement consumer-wallet trading or payment execution. Partner-only
 * business products require provider-issued credentials, written approval,
 * and product-specific documentation before an executable adapter exists.
 */
export const PHILIPPINES_FINANCE_ADAPTERS: PartnerAdapterCapability[] = [
  {
    provider: "maya", operation: "consumer_crypto_balances", status: "not_publicly_documented",
    executable: false, reason: "No public third-party API for a customer's personal Maya Crypto portfolio was verified."
  },
  {
    provider: "maya", operation: "consumer_crypto_trade", status: "not_publicly_documented",
    executable: false, reason: "Maya consumer-app crypto buy/sell features do not establish a third-party trading API."
  },
  {
    provider: "maya", operation: "merchant_payments", status: "public_api_documented_partner_only",
    executable: false, reason: "Maya documents merchant checkout and Pay with Maya APIs. These are merchant payment products, not permission to trade or spend a user's personal wallet balance."
  },
  {
    provider: "maya", operation: "partner_transfers", status: "public_api_documented_partner_only",
    executable: false, reason: "Maya documents remittance and unified transfer products for onboarded partners; eligibility, use case, credentials, and settlement rules require Maya approval."
  },
  {
    provider: "maya", operation: "consumer_wallet_transfer", status: "partner_access_unverified",
    executable: false, reason: "No user-authorized general-purpose personal-wallet transfer API was verified for EPLER AI."
  },
  {
    provider: "gcash", operation: "consumer_crypto_balances", status: "not_publicly_documented",
    executable: false, reason: "No public third-party API for a customer's GCrypto holdings was verified."
  },
  {
    provider: "gcash", operation: "consumer_crypto_trade", status: "not_publicly_documented",
    executable: false, reason: "GCrypto consumer-app buy/sell features do not establish a third-party trading API."
  },
  {
    provider: "gcash", operation: "merchant_payments", status: "public_api_documented_partner_only",
    executable: false, reason: "GCash documents a partner API portal with access restricted to selected partner organizations; merchant/payment access is not GCrypto trading access."
  },
  {
    provider: "gcash", operation: "partner_transfers", status: "partner_access_unverified",
    executable: false, reason: "Any transfer integration requires the exact GCash product, partner eligibility, and provider-issued API authorization to be confirmed."
  },
  {
    provider: "gcash", operation: "consumer_wallet_transfer", status: "partner_access_unverified",
    executable: false, reason: "No general-purpose consumer-wallet transfer API for EPLER AI was verified."
  }
];

export function getPhilippinesFinanceCapability(
  provider: PhilippinesFinanceProvider,
  operation: PhilippinesFinanceOperation
): PartnerAdapterCapability {
  const capability = PHILIPPINES_FINANCE_ADAPTERS.find(item => item.provider === provider && item.operation === operation);
  if (!capability) throw new Error("Unknown Philippines financial provider operation.");
  return capability;
}
